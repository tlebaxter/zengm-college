import { assert, test } from "vitest";
import { PHASE, PLAYER } from "../../../common/constants.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { getContractSummaryOrThrow } from "../contract/index.ts";
import { resetCache, resetG } from "../../../test/helpers.ts";
import { idb } from "../../db/index.ts";
import { g, helpers } from "../../util/index.ts";
import { contractNegotiation, player, team } from "../index.ts";

const cacheFreeAgent = async (phase: (typeof PHASE)[keyof typeof PHASE]) => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("phase", phase);
	g.setWithoutSavingToDB("numTeams", 2);
	g.setWithoutSavingToDB("numActiveTeams", 2);
	g.setWithoutSavingToDB("userTid", 0);
	g.setWithoutSavingToDB("userTids", [0]);

	const generated = player.generate(
		PLAYER.FREE_AGENT,
		20,
		g.get("season") - 4,
		true,
		DEFAULT_LEVEL,
	);
	generated.tid = PLAYER.FREE_AGENT;
	generated.highSchoolClassYear = g.get("season") - 3;
	generated.collegiateSeasonsUsed = undefined;
	generated.stats = [
		{
			gp: 1,
			playoffs: false,
			season: g.get("season") - 3,
			tid: 1,
		},
		{
			gp: 1,
			playoffs: false,
			season: g.get("season") - 2,
			tid: 1,
		},
		{
			gp: 1,
			playoffs: false,
			season: g.get("season") - 1,
			tid: 1,
		},
	] as typeof generated.stats;

	const teams = helpers.getTeamsDefault().slice(0, 2).map(team.generate);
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
		players: [generated],
		teams,
	});

	const cached = (await idb.cache.players.getAll())[0];
	if (!cached) {
		throw new Error("Expected a cached player");
	}
	return cached;
};

const signWalkOn = async (
	p: Awaited<ReturnType<typeof cacheFreeAgent>>,
	phase: (typeof PHASE)[keyof typeof PHASE],
) => {
	await player.sign(
		p,
		g.get("userTid"),
		{
			amount: 0,
			exp: g.get("season") + 1,
		},
		phase,
	);
};

test("rejects a college free agent signing during the playoffs", async () => {
	const p = await cacheFreeAgent(PHASE.PLAYOFFS);
	const negotiation = await contractNegotiation.create(p.pid, false);
	assert.strictEqual(
		negotiation,
		"You're not allowed to sign free agents now.",
	);

	let thrown: unknown;
	try {
		await signWalkOn(p, PHASE.PLAYOFFS);
	} catch (error) {
		thrown = error;
	}
	assert.ok(thrown instanceof Error);
	assert.strictEqual(
		thrown.message,
		"Players cannot be signed during the playoffs.",
	);
	assert.strictEqual(p.tid, PLAYER.FREE_AGENT);
});

test("signs a college free agent during free agency", async () => {
	const p = await cacheFreeAgent(PHASE.FREE_AGENCY);

	await signWalkOn(p, PHASE.FREE_AGENCY);

	assert.strictEqual(p.tid, g.get("userTid"));
	assert.strictEqual(getContractSummaryOrThrow(p).exp, g.get("season") + 1);
});

test("signs a college free agent during re-signing", async () => {
	const p = await cacheFreeAgent(PHASE.RESIGN_PLAYERS);

	await signWalkOn(p, PHASE.RESIGN_PLAYERS);

	assert.strictEqual(p.tid, g.get("userTid"));
	assert.strictEqual(getContractSummaryOrThrow(p).exp, g.get("season") + 1);
});
