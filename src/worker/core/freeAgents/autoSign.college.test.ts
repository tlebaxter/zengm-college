import { assert, afterEach, test } from "vitest";
import { PHASE, PLAYER } from "../../../common/constants.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { resetCache, resetG } from "../../../test/helpers.ts";
import { g, helpers, local } from "../../util/index.ts";
import { player, team } from "../index.ts";
import autoSign from "./autoSign.ts";
import { idb } from "../../db/index.ts";
import type { PlayerWithoutKey } from "../../../common/types.ts";

const setupCollege = () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("phase", PHASE.FREE_AGENCY);
	g.setWithoutSavingToDB("minRosterSize", 3);
	g.setWithoutSavingToDB("maxRosterSize", 5);
	g.setWithoutSavingToDB("minContract", 15);
	g.setWithoutSavingToDB("numTeams", 2);
	g.setWithoutSavingToDB("numActiveTeams", 2);
};

const makePlayer = (tid: number) => {
	const p = player.generate(tid, 18, g.get("season"), true, DEFAULT_LEVEL);
	p.contractDemand!.amount = 15;
	p.contractDemand!.exp = g.get("season") + 1;
	p.value = 50;
	return p;
};

const setupCache = async (
	userCount: number,
	aiCount: number,
	faCount: number,
) => {
	const players: PlayerWithoutKey[] = [];
	for (let i = 0; i < userCount; i++) {
		players.push(makePlayer(0));
	}
	for (let i = 0; i < aiCount; i++) {
		players.push(makePlayer(1));
	}
	for (let i = 0; i < faCount; i++) {
		players.push(makePlayer(PLAYER.FREE_AGENT));
	}

	const teamsDefault = helpers.getTeamsDefault();
	const teams = teamsDefault.slice(0, 2).map(team.generate);

	await resetCache({
		players,
		teams,
	});
};

afterEach(() => {
	local.autoPlayUntil = undefined;
});

test("does not skip a college team that is under minRosterSize", async () => {
	setupCollege();
	await setupCache(5, 1, 4);

	const originalRandom = Math.random;
	Math.random = () => 0.99;
	try {
		await autoSign();
	} finally {
		Math.random = originalRandom;
	}

	const aiRoster = await idb.cache.players.indexGetAll("playersByTid", 1);
	assert.equal(aiRoster.length, 2);
});

test("does not sign a portal free agent to Navy", async () => {
	setupCollege();
	const players: PlayerWithoutKey[] = [makePlayer(1)];
	for (let i = 0; i < 4; i++) {
		const p = makePlayer(PLAYER.FREE_AGENT);
		p.highSchoolClassYear = g.get("season") - 2;
		p.draft.year = p.highSchoolClassYear;
		p.collegiateSeasonsUsed = undefined;
		p.stats = [
			{ gp: 1, playoffs: false, season: g.get("season") - 2, tid: 2 },
			{ gp: 1, playoffs: false, season: g.get("season") - 1, tid: 2 },
		] as typeof p.stats;
		players.push(p);
	}

	const teamsDefault = helpers.getTeamsDefault();
	const teams = teamsDefault.slice(0, 2).map(team.generate);
	teams[1]!.region = "Navy";
	teams[1]!.collegiateTier = "G6";
	g.setWithoutSavingToDB(
		"teamInfoCache",
		teams.map((t) => ({
			abbrev: t.abbrev,
			disabled: false,
			imgURL: t.imgURL,
			imgURLSmall: t.imgURLSmall,
			name: t.name,
			region: t.region,
		})),
	);

	await resetCache({
		players,
		teams,
	});

	const originalRandom = Math.random;
	Math.random = () => 0.99;
	try {
		await autoSign();
	} finally {
		Math.random = originalRandom;
	}

	const aiRoster = await idb.cache.players.indexGetAll("playersByTid", 1);
	assert.equal(aiRoster.length, 1);
});

test("Navy signs a $0 recruit during recruiting even when other teams would skip", async () => {
	setupCollege();
	const players: PlayerWithoutKey[] = [];
	for (let i = 0; i < 4; i++) {
		players.push(makePlayer(1));
	}
	const zeroAsk = makePlayer(PLAYER.FREE_AGENT);
	zeroAsk.lastName = "ZeroAskRecruit";
	zeroAsk.contractDemand!.amount = 0;
	zeroAsk.highSchoolClassYear = g.get("season");
	zeroAsk.draft.year = zeroAsk.highSchoolClassYear;
	zeroAsk.stats = [];
	zeroAsk.value = 40;
	players.push(zeroAsk);
	const paidRecruit = makePlayer(PLAYER.FREE_AGENT);
	paidRecruit.lastName = "PaidRecruit";
	paidRecruit.contractDemand!.amount = 2000;
	paidRecruit.highSchoolClassYear = g.get("season");
	paidRecruit.draft.year = paidRecruit.highSchoolClassYear;
	paidRecruit.stats = [];
	paidRecruit.value = 90;
	players.push(paidRecruit);

	const teamsDefault = helpers.getTeamsDefault();
	const teams = teamsDefault.slice(0, 2).map(team.generate);
	teams[1]!.region = "Navy";
	teams[1]!.collegiateTier = "G6";
	g.setWithoutSavingToDB(
		"teamInfoCache",
		teams.map((t) => ({
			abbrev: t.abbrev,
			disabled: false,
			imgURL: t.imgURL,
			imgURLSmall: t.imgURLSmall,
			name: t.name,
			region: t.region,
		})),
	);

	await resetCache({
		players,
		teams,
	});

	const originalRandom = Math.random;
	Math.random = () => 0.99;
	try {
		await autoSign();
	} finally {
		Math.random = originalRandom;
	}

	const aiRoster = await idb.cache.players.indexGetAll("playersByTid", 1);
	assert.equal(aiRoster.length, 5);
	assert.ok(aiRoster.some((p) => p.lastName === "ZeroAskRecruit"));
	assert.ok(aiRoster.every((p) => p.lastName !== "PaidRecruit"));
});

test("signs the user team when autoplay is running", async () => {
	setupCollege();
	local.autoPlayUntil = {
		...Promise.withResolvers<void>(),
		season: g.get("season") + 1,
		phase: PHASE.PRESEASON,
		start: Date.now(),
	};
	await setupCache(1, 5, 4);

	const originalRandom = Math.random;
	Math.random = () => 0.99;
	try {
		await autoSign();
	} finally {
		Math.random = originalRandom;
	}

	const userRoster = await idb.cache.players.indexGetAll("playersByTid", 0);
	assert.equal(userRoster.length, 2);
});
