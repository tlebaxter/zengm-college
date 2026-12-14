import { assert, test } from "vitest";
import { PHASE, PLAYER } from "../../../common/constants.ts";
import { getCollegiateSeasonsUsed } from "../../../common/collegiateEligibility.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { resetCache, resetG } from "../../../test/helpers.ts";
import api from "../../api/index.ts";
import { idb } from "../../db/index.ts";
import { g, helpers } from "../../util/index.ts";
import { player, team } from "../index.ts";

const cachePlayer = async (
	phase: (typeof PHASE)[keyof typeof PHASE],
	collegiateMode: boolean,
) => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", collegiateMode);
	g.setWithoutSavingToDB("phase", phase);
	g.setWithoutSavingToDB("numTeams", 2);
	g.setWithoutSavingToDB("numActiveTeams", 2);

	const generated = player.generate(
		1,
		20,
		g.get("season") - 1,
		true,
		DEFAULT_LEVEL,
	);
	generated.tid = 1;
	generated.stats = [];
	generated.statsTids = [];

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

test("records one zero-game regular season when a player is cut before playing", async () => {
	const p = await cachePlayer(PHASE.REGULAR_SEASON, false);
	const season = g.get("season");

	await player.release(p, false);

	assert.strictEqual(p.tid, PLAYER.FREE_AGENT);
	assert.strictEqual(p.stats.length, 1);
	assert.strictEqual(p.stats[0]!.season, season);
	assert.strictEqual(p.stats[0]!.tid, 1);
	assert.strictEqual(p.stats[0]!.gp, 0);
	assert.strictEqual(p.stats[0]!.playoffs, false);
	assert.strictEqual(p.stats[0]!.min, 0);
	assert.deepStrictEqual(p.statsTids, [1]);
});

test("does not add a second row when the roster season already exists", async () => {
	const p = await cachePlayer(PHASE.REGULAR_SEASON, false);
	player.addStatsRow(p, g.get("season"), false);
	assert.strictEqual(p.stats.length, 1);

	await player.release(p, false);

	assert.strictEqual(p.stats.length, 1);
	assert.strictEqual(p.stats[0]!.gp, 0);
	assert.strictEqual(p.stats[0]!.tid, 1);
});

test("undo restores stats from before the cut", async () => {
	const p = await cachePlayer(PHASE.REGULAR_SEASON, false);
	const undo = await player.release(p, false);
	assert.strictEqual(p.stats.length, 1);

	const undone = await undo();

	assert.strictEqual(undone, true);
	const restored = await idb.cache.players.get(p.pid);
	assert.ok(restored);
	assert.strictEqual(restored.tid, 1);
	assert.strictEqual(restored.stats.length, 0);
	assert.deepStrictEqual(restored.statsTids, []);
});

test("a just-drafted post-draft release uses next season", async () => {
	const p = await cachePlayer(PHASE.AFTER_DRAFT, false);
	const nextSeason = g.get("season") + 1;

	await player.release(p, true);

	assert.strictEqual(p.stats.length, 1);
	assert.strictEqual(p.stats[0]!.season, nextSeason);
	assert.strictEqual(p.stats[0]!.tid, 1);
	assert.strictEqual(p.stats[0]!.gp, 0);
	assert.strictEqual(p.stats[0]!.playoffs, false);
});

test("releases a rostered player who has no contract before cutting anyone else", async () => {
	const broken = await cachePlayer(PHASE.REGULAR_SEASON, true);
	g.setWithoutSavingToDB("userTid", broken.tid);
	broken.contracts = [];
	delete broken.contractDemand;
	await idb.cache.players.put(broken);

	const healthy = player.generate(
		broken.tid,
		20,
		g.get("season") - 1,
		true,
		DEFAULT_LEVEL,
	);
	healthy.tid = broken.tid;
	healthy.stats = [];
	healthy.statsTids = [];
	await idb.cache.players.add(healthy);

	const undoKey = await api.main.releasePlayer({
		pids: [broken.pid, healthy.pid],
	});

	assert.strictEqual(typeof undoKey, "number");
	const releasedBroken = await idb.cache.players.get(broken.pid);
	const releasedHealthy = await idb.cache.players.get(healthy.pid);
	assert.ok(releasedBroken);
	assert.ok(releasedHealthy);
	assert.strictEqual(releasedBroken.tid, PLAYER.FREE_AGENT);
	assert.strictEqual(releasedHealthy.tid, PLAYER.FREE_AGENT);
});

test("a zero-game cut does not spend a college season", async () => {
	const p = await cachePlayer(PHASE.REGULAR_SEASON, true);

	await player.release(p, false);

	assert.strictEqual(getCollegiateSeasonsUsed(p, g.get("season")), 0);
	assert.strictEqual(p.stats.length, 1);
	assert.strictEqual(p.stats[0]!.gp, 0);
});
