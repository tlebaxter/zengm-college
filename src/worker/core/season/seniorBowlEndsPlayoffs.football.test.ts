import * as fakeIndexedDB from "fake-indexeddb";
import { assert, test } from "vitest";
import { PHASE } from "../../../common/constants.ts";
import type { Conditions } from "../../../common/types.ts";
import { idb } from "../../db/index.ts";
import { game, league } from "../index.ts";
import { g } from "../../util/index.ts";
import { getDefaultSettings } from "../../views/newLeague.ts";
import { getNewLeagueLid } from "../../util/getNewLeagueLid.ts";
import createStreamFromLeagueObject from "../league/create/createStreamFromLeagueObject.ts";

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

test("the Senior Bowl is the last playoff day and then the phase moves on", async () => {
	installIndexedDb();

	const lid = await getNewLeagueLid();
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
		lid,
		name: "Senior Bowl College",
		setLeagueCreationStatus: () => {},
		settings: {
			...getDefaultSettings(),
			collegiateMode: true,
			collegiateIncludeFcs: false,
			feederEnabled: false,
			playIn: false,
			playoffsByConf: false,
		},
		shuffleRosters: false,
		startingSeasonFromInput: "2026",
		teamsFromInput: teams,
		tid: 0,
	});

	const { beforeLeague } = await import("../../util/beforeView.ts");
	await beforeLeague(lid, conditions, {
		skipHeartbeat: true,
		skipUI: true,
	});

	const season = g.get("season");
	await league.setGameAttributes({
		numGamesPlayoffSeries: [1],
		phase: PHASE.PLAYOFFS,
	});
	await idb.cache.schedule.clear();
	const finished = (homeTid: number, awayTid: number) => ({
		home: { cid: 0, seed: 1, tid: homeTid, won: 1, pts: 28 },
		away: { cid: 0, seed: 2, tid: awayTid, won: 0, pts: 17 },
	});
	await idb.cache.playoffSeries.put({
		season,
		currentRound: 4,
		series: [
			[finished(0, 1)],
			[finished(0, 2)],
			[finished(0, 3)],
			[finished(0, 4)],
			[finished(0, 5)],
		],
	});

	await game.play(1, conditions);

	const allStars = await idb.cache.allStars.get(season);
	const schedule = await idb.cache.schedule.getAll();
	assert.notEqual(
		g.get("phase"),
		PHASE.PLAYOFFS,
		`still in playoffs with ${schedule.length} scheduled games, score ${JSON.stringify(allStars?.score)}`,
	);
	assert.ok(allStars?.score, "Senior Bowl never recorded a score");
	assert.ok(
		allStars.score[0] + allStars.score[1] > 0,
		`Senior Bowl was skipped instead of played: ${JSON.stringify(allStars.score)}`,
	);
	assert.equal(
		schedule.some((game) => game.homeTid === -1 && game.awayTid === -2),
		false,
	);
}, 180_000);
