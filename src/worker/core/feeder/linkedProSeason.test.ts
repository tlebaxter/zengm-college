import * as fakeIndexedDB from "fake-indexeddb";
import { assert, test } from "vitest";
import { PHASE, PLAYER } from "../../../common/constants.ts";
import type { Conditions } from "../../../common/types.ts";
import { idb } from "../../db/index.ts";
import { game, league, phase } from "../index.ts";
import { g, helpers } from "../../util/index.ts";
import { getDefaultSettings } from "../../views/newLeague.ts";
import {
	getFeederLidPair,
	getNewLeagueLid,
} from "../../util/getNewLeagueLid.ts";
import createStreamFromLeagueObject from "../league/create/createStreamFromLeagueObject.ts";
import createLinkedProLeague from "./createLinkedProLeague.ts";
import {
	exportGraduatedFeederPlayers,
	graduateIneligibleCollegiatePlayer,
} from "../player/graduateIneligibleCollegiatePlayer.ts";
import {
	finishFeederProOffseason,
	prepareFeederProDraft,
} from "./runFeederProOffseason.ts";
import { feederViewOnlyAllowsApi } from "./feederViewOnly.ts";
import { getFeederDraftExport } from "../../db/feederDraftExports.ts";
import runOnLeague from "../../util/runOnLeague.ts";

const IDB_GLOBALS = [
	"IDBCursor",
	"IDBCursorWithValue",
	"IDBDatabase",
	"IDBIndex",
	"IDBObjectStore",
	"IDBOpenDBRequest",
	"IDBRequest",
	"IDBTransaction",
] as const;

const conditions: Conditions = {};

const installIndexedDb = () => {
	for (const name of IDB_GLOBALS) {
		(globalThis as Record<string, unknown>)[name] = fakeIndexedDB[name];
	}
	globalThis.indexedDB = new fakeIndexedDB.IDBFactory();
};

const gamesPlayed = async (season: number) => {
	const teamSeasons = await idb.cache.teamSeasons.indexGetAll(
		"teamSeasonsBySeasonTid",
		[[season], [season, "Z"]],
	);
	return teamSeasons.reduce(
		(total, row) =>
			total + row.won + row.lost + (row.tied ?? 0) + (row.otl ?? 0),
		0,
	);
};

const keepOneScheduleDay = async () => {
	const schedule = await idb.cache.schedule.getAll();
	if (schedule.length === 0) {
		return;
	}
	const firstDay = Math.min(...schedule.map((game) => game.day));
	await idb.cache.schedule.clear();
	await idb.cache.schedule.addAll(
		schedule.filter((game) => game.day === firstDay),
	);
};

test("college and pro both produce results, college feeds the draft, and pro stays view-only", async () => {
	installIndexedDb();

	const collegeLid = await getNewLeagueLid();
	const { proLid } = getFeederLidPair(collegeLid);
	const teams = [
		["State", "Lions", "STL"],
		["Tech", "Owls", "TCH"],
		["Metro", "Aces", "MET"],
		["Harbor", "Pirates", "HBR"],
		["Valley", "Rams", "VAL"],
		["Ridge", "Hawks", "RDG"],
		["Lake", "Bears", "LAK"],
		["Union", "Knights", "UNI"],
	].map(([region, name, abbrev], tid) => ({
		tid,
		cid: 0,
		did: 0,
		region: region!,
		name: name!,
		abbrev: abbrev!,
		pop: 1,
		popRank: tid + 1,
		colors: ["#003366", "#ffffff", "#cccccc"] as [string, string, string],
	}));

	const settings = {
		...getDefaultSettings(),
		collegiateMode: true,
		collegiateIncludeFcs: false,
		feederEnabled: true,
		feederProLid: proLid,
		playIn: false,
		playoffsByConf: false,
	};

	await league.createStream(createStreamFromLeagueObject({}), {
		conditions,
		confs: [{ cid: 0, name: "Conference", collegiateTier: "P4" }],
		divs: [{ did: 0, cid: 0, name: "Division" }],
		fromFile: {
			gameAttributes: undefined,
			hasRookieContracts: false,
			maxGid: undefined,
			startingSeason: 2026,
			teams: undefined,
			version: undefined,
		},
		getLeagueOptions: undefined,
		keptKeys: new Set([
			"gameAttributes",
			"teams",
			"players",
			"draftPicks",
			"schedule",
			"teamSeasons",
			"teamStats",
		]),
		lid: collegeLid,
		name: "Test College",
		setLeagueCreationStatus: () => {},
		settings,
		shuffleRosters: false,
		startingSeasonFromInput: "2026",
		teamsFromInput: teams,
		tid: 0,
	});

	const collegeTeams = await idb.cache.teams.getAll();
	for (const team of collegeTeams) {
		team.collegiateTier = "P4";
		await idb.cache.teams.put(team);
	}

	await createLinkedProLeague({
		collegeLid,
		collegeName: "Test College",
		conditions,
		proLid,
		startingSeason: 2026,
	});

	assert.equal(g.get("lid"), proLid);
	assert.equal(g.get("feederViewOnly"), true);
	assert.equal(g.get("spectator"), true);
	assert.equal(g.get("collegiateMode"), false);
	assert.equal(g.get("phase"), PHASE.PRESEASON);
	assert.equal(feederViewOnlyAllowsApi("playMenu", "week"), false);
	assert.equal(feederViewOnlyAllowsApi("main", "releasePlayer"), false);
	assert.equal(feederViewOnlyAllowsApi("main", "getLeagues"), true);

	await league.close();
	const { beforeLeague } = await import("../../util/beforeView.ts");
	await beforeLeague(collegeLid, conditions, {
		skipHeartbeat: true,
		skipUI: true,
	});

	assert.equal(g.get("lid"), collegeLid);
	assert.equal(g.get("collegiateMode"), true);
	assert.equal(g.get("feederViewOnly"), false);
	assert.equal(g.get("feederEnabled"), true);
	assert.equal(g.get("feederProLid"), proLid);
	assert.equal(feederViewOnlyAllowsApi("playMenu", "week"), true);
	assert.equal(g.get("userTid"), 0);

	await keepOneScheduleDay();
	await runOnLeague(proLid, async () => {
		await league.setGameAttributes({
			numGamesPlayoffSeries: [1],
			numPlayoffByes: 0,
			playoffsByConf: false,
			playIn: false,
		});
		await keepOneScheduleDay();
	});

	assert.equal(g.get("lid"), collegeLid);
	if (g.get("phase") === PHASE.PRESEASON) {
		await phase.newPhase(PHASE.REGULAR_SEASON, conditions);
	}
	await game.play(1, conditions);

	const collegeSeason = g.get("season");
	const collegeGames = await gamesPlayed(collegeSeason);
	assert.ok(collegeGames > 0, `college games played: ${collegeGames}`);

	const proGames = await runOnLeague(proLid, async () => {
		const played = await gamesPlayed(collegeSeason);
		await keepOneScheduleDay();
		return played;
	});
	assert.ok(proGames > 0, `pro games played: ${proGames}`);
	assert.equal(g.get("lid"), collegeLid);
	assert.equal(g.get("feederViewOnly"), false);

	const roster = await idb.cache.players.indexGetAll("playersByTid", 0);
	const prospect = roster[0];
	assert.ok(prospect);
	const graduated = await graduateIneligibleCollegiatePlayer(
		prospect,
		conditions,
	);
	await idb.cache.players.put(prospect);
	assert.ok(graduated.feederPlayer);
	await exportGraduatedFeederPlayers([graduated.feederPlayer], conditions);

	const queued = await getFeederDraftExport(collegeLid, collegeSeason);
	assert.equal(queued?.status, "pending");
	assert.ok(
		queued?.players.some((player) => player.collegePid === prospect.pid),
	);

	await prepareFeederProDraft({
		collegeLid,
		conditions,
		proLid,
		season: collegeSeason,
	});

	const ingested = await getFeederDraftExport(collegeLid, collegeSeason);
	assert.equal(ingested?.status, "ingested");

	await finishFeederProOffseason({
		collegeLid,
		conditions,
		proLid,
		season: collegeSeason,
	});

	const completed = await getFeederDraftExport(collegeLid, collegeSeason);
	assert.equal(completed?.status, "complete");
	const drafted = completed?.draftResults?.find(
		(result) => result.collegePid === prospect.pid,
	);
	assert.ok(drafted, "college player was not drafted by the pro league");
	assert.ok(drafted.round > 0);
	assert.ok(drafted.pick > 0);

	const collegePlayer = await idb.league.get("players", prospect.pid);
	assert.equal(collegePlayer?.tid, PLAYER.RETIRED);
	assert.equal(collegePlayer?.feederCareer?.lid, proLid);
	assert.equal(collegePlayer?.feederProSummary?.round, drafted.round);
	assert.equal(collegePlayer?.feederProSummary?.pick, drafted.pick);
	assert.equal(g.get("lid"), collegeLid);
	assert.equal(
		helpers.leagueUrl(["roster"]).includes(`/l/${collegeLid}`),
		true,
	);

	await runOnLeague(proLid, async () => {
		assert.equal(g.get("feederViewOnly"), true);
		assert.equal(g.get("spectator"), true);
		assert.equal(g.get("season"), collegeSeason + 1);
		assert.equal(g.get("phase"), PHASE.PRESEASON);
		assert.equal(feederViewOnlyAllowsApi("playMenu", "week"), false);
		assert.equal(feederViewOnlyAllowsApi("main", "releasePlayer"), false);
		assert.equal(
			feederViewOnlyAllowsApi("playMenu", "returnToCollegeResign"),
			true,
		);
		const played = await gamesPlayed(collegeSeason);
		assert.ok(played > 0);
	});
}, 180_000);
