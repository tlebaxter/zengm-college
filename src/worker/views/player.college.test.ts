import { assert, beforeEach, test } from "vitest";
import { PHASE, PLAYER } from "../../common/constants.ts";
import { resetCache, resetG } from "../../test/helpers.ts";
import { player } from "../core/index.ts";
import { g } from "../util/index.ts";
import { DEFAULT_LEVEL } from "../../common/budgetLevels.ts";
import type { Player, PlayerStats } from "../../common/types.ts";
import { getPlayer } from "./player.ts";

beforeEach(() => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("season", 2026);
	g.setWithoutSavingToDB("phase", PHASE.PRESEASON);
});

const makePlayer = (overrides: Partial<Player> = {}): Player => {
	const generated = player.generate(
		PLAYER.FREE_AGENT,
		18,
		2026,
		false,
		DEFAULT_LEVEL,
	);
	return {
		pid: 1,
		...generated,
		tid: 5,
		highSchoolClassYear: 2026,
		statsTids: [],
		stats: [],
		transactions: [],
		...overrides,
	};
};

test("keeps real college seasons and hides invented pre-league stub rows", async () => {
	const p = makePlayer({
		stats: [
			{ season: 2025, tid: 3, gp: 10, playoffs: false },
			{
				season: 2026,
				tid: 3,
				gp: 13,
				playoffs: false,
				min: 0,
				pss: 362,
				pssYds: 2379,
			},
		] as PlayerStats[],
	});
	await resetCache({ players: [p] });

	const pf = await getPlayer(p);
	if (!pf) {
		throw new Error("Missing player");
	}

	const regularSeasonStats = pf.stats.filter((row) => row.playoffs === false);
	assert.strictEqual(regularSeasonStats.length, 1);
	assert.strictEqual(regularSeasonStats[0]!.season, 2026);
	assert.strictEqual(regularSeasonStats[0]!.gp, 13);
	assert.strictEqual(pf.careerStats.gp, 13);
});

test("keeps a zero-game regular season and drops a zero-game playoff row", async () => {
	const p = makePlayer({
		stats: [
			{ season: 2026, tid: 3, gp: 0, playoffs: false, min: 0 },
			{ season: 2026, tid: 3, gp: 0, playoffs: true, min: 0 },
		] as PlayerStats[],
	});
	await resetCache({ players: [p] });

	const pf = await getPlayer(p);
	if (!pf) {
		throw new Error("Missing player");
	}

	const regularSeasonStats = pf.stats.filter((row) => row.playoffs === false);
	const playoffStats = pf.stats.filter((row) => row.playoffs === true);
	assert.strictEqual(regularSeasonStats.length, 1);
	assert.strictEqual(regularSeasonStats[0]!.season, 2026);
	assert.strictEqual(regularSeasonStats[0]!.tid, 3);
	assert.strictEqual(regularSeasonStats[0]!.gp, 0);
	assert.strictEqual(playoffStats.length, 0);
});
