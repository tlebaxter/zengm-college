import * as fakeIndexedDB from "fake-indexeddb";
import { assert, test } from "vitest";
import { PHASE, PLAYER, SALARY_CAP_SCALE } from "../../../common/constants.ts";
import { getTeamNilPoolLimit } from "../../../common/collegiateNilPool.ts";
import { bySport } from "../../../common/sportFunctions.ts";
import type { Conditions, TeamSeason } from "../../../common/types.ts";
import { idb } from "../../db/index.ts";
import { getPayrollAmount } from "../contract/index.ts";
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
import draftView from "../../views/draft.ts";
import draftHistoryView from "../../views/draftHistory.ts";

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

const seasonRows = async (season: number) => {
	return idb.cache.teamSeasons.indexGetAll("teamSeasonsBySeasonTid", [
		[season],
		[season, "Z"],
	]);
};

const gamesOnRow = (row: TeamSeason) =>
	row.won + row.lost + (row.tied ?? 0) + (row.otl ?? 0);

// National TV is paid every game and scales with this league's salary cap.
const expectedNationalTvPerGame = () => {
	const salaryCap = g.get("salaryCap");
	const numGames = g.get("numGames");
	const factor = salaryCap / SALARY_CAP_SCALE;
	const perGame = bySport({
		football: (factor * 175000) / numGames,
		default: factor * 375,
	});
	const baselineGames = bySport({
		baseball: 162,
		basketball: 82,
		football: 17,
		hockey: 82,
	});
	return perGame * (baselineGames / numGames);
};

const expectedSalaryPaid = async (tid: number) => {
	const roster = await idb.cache.players.indexGetAll("playersByTid", tid);
	const numGames = g.get("numGames");
	let total = 0;
	for (const player of roster) {
		const contract = player.contracts.at(-1);
		if (contract) {
			total += getPayrollAmount(contract) / numGames;
		}
	}
	return total;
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
	assert.equal(g.get("userTid"), 0);
	assert.deepEqual(g.get("userTids"), []);
	assert.equal(g.get("collegiateMode"), false);
	assert.equal(g.get("phase"), PHASE.PRESEASON);
	assert.equal(feederViewOnlyAllowsApi("playMenu", "week"), false);
	assert.equal(feederViewOnlyAllowsApi("main", "releasePlayer"), false);
	assert.equal(feederViewOnlyAllowsApi("main", "getLeagues"), true);

	await league.setGameAttributes({ userTids: [0] });
	await league.loadGameAttributes({ skipUI: true });
	assert.equal(g.get("userTid"), 0);
	assert.deepEqual(g.get("userTids"), []);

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

	assert.equal(g.get("salaryCap"), 15000);
	assert.equal(g.get("minPayroll"), 0);
	const collegeRows = await seasonRows(collegeSeason);
	const collegeTeamsNow = await idb.cache.teams.getAll();
	for (const row of collegeRows) {
		const team = collegeTeamsNow.find((candidate) => candidate.tid === row.tid);
		assert.ok(team);
		assert.ok(getTeamNilPoolLimit(team, row) > 0);
	}
	const collegeNilLimits = collegeRows.map((row) => row.nilPoolLimit);
	const collegePlayers = collegeRows.filter(
		(row) => gamesOnRow(row) === 1 && row.tid !== g.get("userTid"),
	);
	assert.ok(collegePlayers.length > 0);
	for (const row of collegePlayers) {
		assert.ok(row.revenues.ticket >= 0);
		assert.ok(Number.isFinite(row.cash));
		const salary = await expectedSalaryPaid(row.tid);
		assert.ok(
			Math.abs(row.expenses.salary - salary) < 0.01,
			`college salary ${row.expenses.salary} expected ${salary}`,
		);
		if (__SPORT === "football") {
			assert.ok(
				(row.revenues.nationalTv ?? 0) < 1,
				`college national TV ${row.revenues.nationalTv} should not use the pro check`,
			);
			assert.ok(
				(row.revenues.conferenceTv ?? 0) > 0,
				`college conference media ${row.revenues.conferenceTv}`,
			);
		} else {
			assert.ok(
				Math.abs(row.revenues.nationalTv - expectedNationalTvPerGame()) /
					expectedNationalTvPerGame() <
					0.05,
				`college national TV ${row.revenues.nationalTv}`,
			);
		}
	}
	if (__SPORT === "football") {
		assert.ok(collegePlayers.some((row) => row.expenses.salary > 0));
	}
	assert.ok(
		collegeRows.some((row) => row.gpHome > 0 && row.revenues.ticket > 0),
	);

	const proFinance = await runOnLeague(proLid, async () => {
		assert.equal(g.get("collegiateMode"), false);
		const salaryCap = g.get("salaryCap");
		assert.ok(salaryCap > 15000);
		const rows = await seasonRows(collegeSeason);
		const players = rows.filter(
			(row) => gamesOnRow(row) === 1 && row.tid !== g.get("userTid"),
		);
		const tv = expectedNationalTvPerGame();
		return {
			salaryCap,
			players: players.length,
			tv,
			nationalTv: players.map((row) => row.revenues.nationalTv),
			salary: players.map((row) => row.expenses.salary),
			hasNilPool: rows.some((row) => row.nilPoolLimit !== undefined),
			homeTicket: rows.some((row) => row.gpHome > 0 && row.revenues.ticket > 0),
			cashOk: rows.every((row) => Number.isFinite(row.cash)),
		};
	});
	assert.ok(proFinance.players > 0);
	assert.equal(proFinance.hasNilPool, false);
	assert.equal(proFinance.homeTicket, true);
	assert.equal(proFinance.cashOk, true);
	const collegeSalaryPaid = Math.max(
		...collegePlayers.map((row) => row.expenses.salary),
	);
	assert.ok(
		proFinance.salary.every(
			(salary) => salary > Math.max(1, collegeSalaryPaid * 5),
		),
		`pro salary ${proFinance.salary.join(",")} vs college ${collegeSalaryPaid}`,
	);
	for (const nationalTv of proFinance.nationalTv) {
		assert.ok(
			Math.abs(nationalTv - proFinance.tv) / proFinance.tv < 0.05,
			`pro national TV ${nationalTv} expected ${proFinance.tv}`,
		);
	}
	assert.ok(proFinance.tv > expectedNationalTvPerGame() * 2);

	assert.equal(g.get("lid"), collegeLid);
	assert.equal(g.get("salaryCap"), 15000);
	const collegeAfter = await seasonRows(collegeSeason);
	assert.deepEqual(
		collegeAfter.map((row) => row.nilPoolLimit),
		collegeNilLimits,
	);

	const roster = await idb.cache.players.indexGetAll("playersByTid", 0);
	const prospect = roster[0];
	assert.ok(prospect);
	// Generated draft filler uses the same placeholder names. A unique name is
	// the only way to find this player on the pro draft board.
	prospect.firstName = "Ada";
	prospect.lastName = "FeederProspect";
	prospect.proCeiling = 80;
	const prospectRatings = prospect.ratings.at(-1);
	if (prospectRatings) {
		prospectRatings.ovr = 90;
		prospectRatings.pot = 92;
	}
	const prospectSeason = prospect.stats.findLast((row) => !row.playoffs);
	if (prospectSeason) {
		prospectSeason.gp = Math.max(prospectSeason.gp ?? 0, 12);
	}
	const userTeam = g.get("teamInfoCache")[g.get("userTid")];
	assert.ok(userTeam);
	const userCollege = `${userTeam.region} ${userTeam.name}`;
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

	await runOnLeague(proLid, async () => {
		const draftPage = await draftView.load({
			conditions,
			inputs: {},
			prevInputs: undefined,
			prevOutput: {},
			updateEvents: new Set(["firstRun"]),
		});
		assert.ok(draftPage && "undrafted" in draftPage);
		const fromUndrafted = draftPage.undrafted.find(
			(row) =>
				row.firstName === prospect.firstName &&
				row.lastName === prospect.lastName,
		);
		const fromDrafted = draftPage.drafted.find(
			(
				row,
			): row is Extract<
				(typeof draftPage.drafted)[number],
				{ college: string; firstName: string; lastName: string }
			> =>
				row.pid >= 0 &&
				"firstName" in row &&
				row.firstName === prospect.firstName &&
				row.lastName === prospect.lastName,
		);
		const prospectRow = fromUndrafted ?? fromDrafted;
		assert.ok(prospectRow, "exported player missing from the pro draft");
		assert.equal(prospectRow.college, userCollege);
	});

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

		const history = await draftHistoryView.load({
			conditions,
			inputs: { season: collegeSeason },
			prevInputs: undefined,
			prevOutput: {},
			updateEvents: new Set(["firstRun"]),
		});
		assert.ok(history && "players" in history);
		const historyRow = history.players.find(
			(row) =>
				row.firstName === prospect.firstName &&
				row.lastName === prospect.lastName &&
				row.college === userCollege,
		);
		assert.ok(historyRow, "draft history is missing the user's college");
	});
}, 180_000);
