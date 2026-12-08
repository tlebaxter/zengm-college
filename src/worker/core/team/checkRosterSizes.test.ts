import { assert, beforeAll, test } from "vitest";
import { PHASE, PLAYER } from "../../../common/constants.ts";
import { resetCache, resetG } from "../../../test/helpers.ts";
import { player, team } from "../index.ts";
import { idb } from "../../db/index.ts";
import { g, helpers } from "../../util/index.ts";
import type { PlayerWithoutKey } from "../../../common/types.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";

beforeAll(() => {
	resetG(); // Two teams: user and AI

	g.setWithoutSavingToDB("numTeams", 2);
	g.setWithoutSavingToDB("numActiveTeams", 2);
});

// resetCacheWithPlayers({0: 10, 1: 9, [PLAYER.FREE_AGENT]: 1}) will make 10 players on team 0, 9 on team 1, and	// 1 free agent with a minimum contract.
const resetCacheWithPlayers = async (info: Map<number, number>) => {
	const players: PlayerWithoutKey[] = [];

	for (const [tid, numPlayers] of info) {
		for (let i = 0; i < numPlayers; i++) {
			const p = player.generate(tid, 30, 2017, true, DEFAULT_LEVEL);

			if (tid === PLAYER.FREE_AGENT) {
				p.contractDemand!.amount = g.get("minContract");
			}

			players.push(p);
		}
	}

	const numTeams = Array.from(info.keys()).filter((tid) => tid >= 0).length;
	const teamsDefault = helpers.getTeamsDefault();
	const teams = teamsDefault.slice(0, numTeams).map(team.generate);

	await resetCache({
		players,
		teams,
	});
};

test("add players to AI team under roster limit without returning error message", async () => {
	await resetCacheWithPlayers(
		new Map([
			[0, 10],
			[1, 9],
			[PLAYER.FREE_AGENT, 1],
		]),
	);

	// Confirm roster size under limit
	let players = await idb.cache.players.indexGetAll("playersByTid", 1);
	assert.strictEqual(players.length, 9);
	const userTeamSizeError = await team.checkRosterSizes("user");
	await team.checkRosterSizes("other");
	assert.strictEqual(userTeamSizeError, undefined);

	// Confirm players added up to limit
	players = await idb.cache.players.indexGetAll("playersByTid", 1);
	assert.strictEqual(players.length, g.get("minRosterSize"));
});

test("automatically create a scrub when AI team needs to add a player but there is none", async () => {
	await resetCacheWithPlayers(
		new Map([
			[0, 10],
			[1, 9],
		]),
	);

	// Confirm roster size under limit
	const userTeamSizeError = await team.checkRosterSizes("user");
	await team.checkRosterSizes("other");
	assert.strictEqual(userTeamSizeError, undefined);

	const players = await idb.cache.players.indexGetAll("playersByTid", 1);
	assert.strictEqual(players.length, g.get("minRosterSize"));
});

test("remove players to AI team over roster limit without returning error message", async () => {
	await resetCacheWithPlayers(
		new Map([
			[0, 10],
			[1, 24],
		]),
	);

	// Confirm roster size over limit
	let players = await idb.cache.players.indexGetAll("playersByTid", 1);
	assert.strictEqual(players.length, 24); // Confirm no error message and roster size pruned to limit

	const userTeamSizeError = await team.checkRosterSizes("user");
	await team.checkRosterSizes("other");
	assert.strictEqual(userTeamSizeError, undefined);
	players = await idb.cache.players.indexGetAll("playersByTid", 1);
	assert.strictEqual(players.length, 15);
});

test("return error message when user team is under roster limit", async () => {
	await resetCacheWithPlayers(
		new Map([
			[0, 9],
			[1, 10],
			[PLAYER.FREE_AGENT, 1],
		]),
	);

	// Confirm roster size under limit
	let players = await idb.cache.players.indexGetAll(
		"playersByTid",
		g.get("userTid"),
	);
	assert.strictEqual(players.length, 9); // Confirm roster size error and no auto-signing of players

	const userTeamSizeError = await team.checkRosterSizes("user");
	assert.strictEqual(typeof userTeamSizeError, "string");
	if (userTeamSizeError) {
		assert(userTeamSizeError.includes("less"));
		assert(userTeamSizeError.includes("minimum"));
	}
	players = await idb.cache.players.indexGetAll(
		"playersByTid",
		g.get("userTid"),
	);
	assert.strictEqual(players.length, 9);
});

test("return error message when user team is over roster limit", async () => {
	await resetCacheWithPlayers(
		new Map([
			[0, 24],
			[1, 10],
		]),
	);

	// Confirm roster size over limit
	let players = await idb.cache.players.indexGetAll(
		"playersByTid",
		g.get("userTid"),
	);
	assert.strictEqual(players.length, 24); // Confirm roster size error and no auto-release of players

	const userTeamSizeError = await team.checkRosterSizes("user");
	assert.strictEqual(typeof userTeamSizeError, "string");
	if (userTeamSizeError) {
		assert(userTeamSizeError.includes("more"));
		assert(userTeamSizeError.includes("maximum"));
	}
	players = await idb.cache.players.indexGetAll(
		"playersByTid",
		g.get("userTid"),
	);
	assert.strictEqual(players.length, 24);
});

test("skips a collegiate free agent whose contract exceeds remaining eligibility", async () => {
	await resetCacheWithPlayers(
		new Map([
			[0, 10],
			[1, 9],
			[PLAYER.FREE_AGENT, 1],
		]),
	);

	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("phase", PHASE.REGULAR_SEASON);

	const freeAgents = await idb.cache.players.indexGetAll(
		"playersByTid",
		PLAYER.FREE_AGENT,
	);
	const illegalFa = freeAgents[0];
	if (!illegalFa) {
		throw new Error("Expected a free agent");
	}

	const season = g.get("season");
	illegalFa.contractDemand!.amount = 0;
	illegalFa.contractDemand!.exp = season + 5;
	illegalFa.highSchoolClassYear = season - 4;
	illegalFa.collegiateSeasonsUsed = undefined;
	illegalFa.stats = [
		{ gp: 1, playoffs: false, season: season - 4, tid: 2 },
		{ gp: 1, playoffs: false, season: season - 3, tid: 2 },
		{ gp: 1, playoffs: false, season: season - 2, tid: 2 },
		{ gp: 1, playoffs: false, season: season - 1, tid: 2 },
	] as typeof illegalFa.stats;
	await idb.cache.players.put(illegalFa);

	const userTeamSizeError = await team.checkRosterSizes("user");
	await team.checkRosterSizes("other");
	assert.strictEqual(userTeamSizeError, undefined);

	const aiRoster = await idb.cache.players.indexGetAll("playersByTid", 1);
	assert.strictEqual(aiRoster.length, g.get("minRosterSize"));
	assert.strictEqual(
		aiRoster.some((p) => p.pid === illegalFa.pid),
		false,
	);

	const stillFreeAgent = await idb.cache.players.get(illegalFa.pid);
	assert.strictEqual(stillFreeAgent?.tid, PLAYER.FREE_AGENT);

	g.setWithoutSavingToDB("collegiateMode", false);
});

test("college mode fills from min-contract portal players, not only $0 walk-ons", async () => {
	resetG();
	g.setWithoutSavingToDB("numTeams", 2);
	g.setWithoutSavingToDB("numActiveTeams", 2);
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("phase", PHASE.REGULAR_SEASON);
	g.setWithoutSavingToDB("minRosterSize", 3);
	g.setWithoutSavingToDB("maxRosterSize", 5);
	g.setWithoutSavingToDB("minContract", 15);

	const players: PlayerWithoutKey[] = [];
	for (let i = 0; i < 3; i++) {
		players.push(player.generate(0, 20, 2014, true, DEFAULT_LEVEL));
	}
	for (let i = 0; i < 2; i++) {
		players.push(player.generate(1, 20, 2014, true, DEFAULT_LEVEL));
	}
	const fa = player.generate(PLAYER.FREE_AGENT, 18, 2016, true, DEFAULT_LEVEL);
	fa.contractDemand!.amount = 15;
	fa.contractDemand!.exp = g.get("season");
	fa.highSchoolClassYear = 2014;
	players.push(fa);

	const teamsDefault = helpers.getTeamsDefault();
	const teams = teamsDefault.slice(0, 2).map(team.generate);
	await resetCache({
		players,
		teams,
	});

	const userTeamSizeError = await team.checkRosterSizes("user");
	await team.checkRosterSizes("other");
	assert.strictEqual(userTeamSizeError, undefined);

	const aiRoster = await idb.cache.players.indexGetAll("playersByTid", 1);
	assert.strictEqual(aiRoster.length, 3);
	assert.ok(aiRoster.some((p) => p.pid === fa.pid));

	g.setWithoutSavingToDB("collegiateMode", false);
});

test("does not release a Navy junior to get under the roster cap", async () => {
	resetG();
	g.setWithoutSavingToDB("numTeams", 2);
	g.setWithoutSavingToDB("numActiveTeams", 2);
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("phase", PHASE.REGULAR_SEASON);
	g.setWithoutSavingToDB("minRosterSize", 2);
	g.setWithoutSavingToDB("maxRosterSize", 3);
	g.setWithoutSavingToDB("minContract", 15);

	const season = g.get("season");
	const players: PlayerWithoutKey[] = [];
	for (let i = 0; i < 3; i++) {
		players.push(player.generate(0, 20, 2014, true, DEFAULT_LEVEL));
	}
	for (let i = 0; i < 3; i++) {
		const p = player.generate(1, 20, season - 2, true, DEFAULT_LEVEL);
		p.highSchoolClassYear = season - 2;
		p.draft.year = season - 2;
		p.collegiateSeasonsUsed = undefined;
		p.stats = [
			{ gp: 1, playoffs: false, season: season - 2, tid: 1 },
			{ gp: 1, playoffs: false, season: season - 1, tid: 1 },
			{ gp: 1, playoffs: false, season, tid: 1 },
		] as typeof p.stats;
		p.value = 40 + i;
		p.ratings[p.ratings.length - 1]!.pos = "WR";
		players.push(p);
	}
	const sophomore = player.generate(1, 19, season - 1, true, DEFAULT_LEVEL);
	sophomore.highSchoolClassYear = season - 1;
	sophomore.draft.year = season - 1;
	sophomore.collegiateSeasonsUsed = undefined;
	sophomore.stats = [
		{ gp: 1, playoffs: false, season: season - 1, tid: 1 },
		{ gp: 1, playoffs: false, season, tid: 1 },
	] as typeof sophomore.stats;
	sophomore.value = 10;
	sophomore.ratings[sophomore.ratings.length - 1]!.pos = "WR";
	players.push(sophomore);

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

	const before = await idb.cache.players.indexGetAll("playersByTid", 1);
	const sophomorePid = before.find((p) => p.value === 10)?.pid;
	assert.ok(sophomorePid !== undefined);

	const userTeamSizeError = await team.checkRosterSizes("user");
	await team.checkRosterSizes("other");
	assert.strictEqual(userTeamSizeError, undefined);

	const aiRoster = await idb.cache.players.indexGetAll("playersByTid", 1);
	assert.strictEqual(aiRoster.length, 3);
	assert.ok(aiRoster.every((p) => p.pid !== sophomorePid));

	g.setWithoutSavingToDB("collegiateMode", false);
});
