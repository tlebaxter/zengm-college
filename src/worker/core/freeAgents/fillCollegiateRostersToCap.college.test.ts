import { assert, afterEach, test } from "vitest";
import { PHASE, PLAYER } from "../../../common/constants.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { resetCache, resetG } from "../../../test/helpers.ts";
import { g, helpers, local } from "../../util/index.ts";
import { idb } from "../../db/index.ts";
import { player, team } from "../index.ts";
import fillCollegiateRostersToCap from "./fillCollegiateRostersToCap.ts";
import { getContractSummaryOrThrow } from "../contract/index.ts";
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

const makePlayer = (tid: number, amount: number) => {
	const p = player.generate(tid, 18, g.get("season"), true, DEFAULT_LEVEL);
	p.contractDemand!.amount = amount;
	p.contractDemand!.exp = g.get("season") + 1;
	p.value = 50;
	return p;
};

const setupCache = async ({
	userCount,
	aiCount,
	faCount,
	faAmount,
	nilPoolLimit,
}: {
	userCount: number;
	aiCount: number;
	faCount: number;
	faAmount: number;
	nilPoolLimit?: number;
}) => {
	const players: PlayerWithoutKey[] = [];
	for (let i = 0; i < userCount; i++) {
		players.push(makePlayer(0, 15));
	}
	for (let i = 0; i < aiCount; i++) {
		players.push(makePlayer(1, 15));
	}
	for (let i = 0; i < faCount; i++) {
		players.push(makePlayer(PLAYER.FREE_AGENT, faAmount));
	}

	const teamsDefault = helpers.getTeamsDefault();
	const teams = teamsDefault.slice(0, 2).map(team.generate);
	const teamSeasons =
		nilPoolLimit === undefined
			? undefined
			: teams.map((t) => ({
					tid: t.tid,
					season: g.get("season"),
					nilPoolLimit,
				}));

	await resetCache({
		players,
		teams,
		teamSeasons,
	});
};

afterEach(() => {
	local.autoPlayUntil = undefined;
});

test("fills an AI roster to maxRosterSize from the portal", async () => {
	setupCollege();
	await setupCache({
		userCount: 2,
		aiCount: 2,
		faCount: 8,
		faAmount: 15,
	});

	await fillCollegiateRostersToCap();

	const aiRoster = await idb.cache.players.indexGetAll("playersByTid", 1);
	const userRoster = await idb.cache.players.indexGetAll("playersByTid", 0);
	assert.equal(aiRoster.length, 5);
	assert.equal(userRoster.length, 2);
});

test("fills the user roster during autoplay", async () => {
	setupCollege();
	local.autoPlayUntil = {
		...Promise.withResolvers<void>(),
		season: g.get("season") + 1,
		phase: PHASE.PRESEASON,
		start: Date.now(),
	};
	await setupCache({
		userCount: 2,
		aiCount: 2,
		faCount: 10,
		faAmount: 15,
	});

	await fillCollegiateRostersToCap();

	assert.equal(
		(await idb.cache.players.indexGetAll("playersByTid", 0)).length,
		5,
	);
	assert.equal(
		(await idb.cache.players.indexGetAll("playersByTid", 1)).length,
		5,
	);
});

test("Navy fills open spots with walk-ons and still skips portal transfers", async () => {
	setupCollege();
	const players: PlayerWithoutKey[] = [];
	for (let i = 0; i < 5; i++) {
		players.push(makePlayer(0, 15));
	}
	for (let i = 0; i < 2; i++) {
		players.push(makePlayer(1, 15));
	}
	const zeroAsk = makePlayer(PLAYER.FREE_AGENT, 0);
	zeroAsk.lastName = "ZeroAskRecruit";
	zeroAsk.highSchoolClassYear = g.get("season");
	zeroAsk.draft.year = zeroAsk.highSchoolClassYear;
	zeroAsk.stats = [];
	players.push(zeroAsk);
	const paidRecruit = makePlayer(PLAYER.FREE_AGENT, 2000);
	paidRecruit.lastName = "PaidRecruit";
	paidRecruit.highSchoolClassYear = g.get("season");
	paidRecruit.draft.year = paidRecruit.highSchoolClassYear;
	paidRecruit.stats = [];
	players.push(paidRecruit);
	const portalPids: number[] = [];
	for (let i = 0; i < 6; i++) {
		const p = makePlayer(PLAYER.FREE_AGENT, 15);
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

	const portalPlayers = await idb.cache.players.indexGetAll(
		"playersByTid",
		PLAYER.FREE_AGENT,
	);
	for (const p of portalPlayers) {
		if (p.pid !== undefined && p.stats.length > 0) {
			portalPids.push(p.pid);
		}
	}

	await fillCollegiateRostersToCap();

	const aiRoster = await idb.cache.players.indexGetAll("playersByTid", 1);
	assert.equal(aiRoster.length, 5);
	assert.ok(aiRoster.some((p) => p.lastName === "ZeroAskRecruit"));
	const paid = aiRoster.find((p) => p.lastName === "PaidRecruit");
	assert.ok(paid);
	assert.equal(getContractSummaryOrThrow(paid).amount, 0);
	assert.ok(aiRoster.every((p) => !portalPids.includes(p.pid)));
});

test("walk-on signs leftover portal players when the NIL pool is exhausted", async () => {
	setupCollege();
	await setupCache({
		userCount: 5,
		aiCount: 2,
		faCount: 6,
		faAmount: 50000,
		nilPoolLimit: 0,
	});

	await fillCollegiateRostersToCap();

	const aiRoster = await idb.cache.players.indexGetAll("playersByTid", 1);
	assert.equal(aiRoster.length, 5);
	assert.ok(
		aiRoster.filter((p) => getContractSummaryOrThrow(p).amount === 0).length >=
			3,
	);
});
