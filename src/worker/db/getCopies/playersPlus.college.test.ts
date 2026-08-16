import { assert, beforeEach, test } from "vitest";
import { PHASE, PLAYER } from "../../../common/constants.ts";
import { resetCache, resetG } from "../../../test/helpers.ts";
import { player } from "../../core/index.ts";
import { idb } from "../index.ts";
import { g } from "../../util/index.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import type { Player } from "../../../common/types.ts";

beforeEach(() => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("season", 2027);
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

test("hides invented pre-league stats rows that have games but no minutes", async () => {
	const p = makePlayer({
		stats: [
			{ season: 2025, tid: 3, gp: 10, playoffs: false },
			{
				season: 2026,
				tid: 3,
				gp: 2,
				playoffs: false,
				min: 30,
				pss: 50,
				pssYds: 189,
			},
		],
	});
	await resetCache({ players: [p] });

	const pf = await idb.getCopy.playersPlus(p, {
		attrs: ["pid"],
		stats: ["season", "gp", "min", "tid"],
		playoffs: false,
		regularSeason: true,
		disableAbbrevsCacheDatabaseAccess: true,
	});
	if (!pf) {
		throw new Error("Missing player");
	}

	assert.strictEqual(pf.stats.length, 1);
	assert.strictEqual(pf.stats[0].season, 2026);
	assert.strictEqual(pf.stats[0].gp, 2);
	assert.strictEqual(pf.careerStats.gp, 2);
});

test("fills ratings team from a same-season signing when there is no stats row", async () => {
	const fromTeam = g.get("teamInfoCache")[3]!;
	const p = makePlayer({
		ratings: [
			{
				...player.generate(PLAYER.FREE_AGENT, 18, 2026, false, DEFAULT_LEVEL)
					.ratings[0]!,
				season: 2026,
			},
		],
		transactions: [
			{
				season: 2026,
				phase: PHASE.PRESEASON,
				tid: 3,
				type: "freeAgent",
			},
		],
	});
	await resetCache({ players: [p] });

	const pf = await idb.getCopy.playersPlus(p, {
		attrs: ["pid"],
		ratings: ["season", "abbrev", "tid"],
		stats: ["season", "tid", "playoffs"],
		disableAbbrevsCacheDatabaseAccess: true,
	});
	if (!pf) {
		throw new Error("Missing player");
	}

	assert.strictEqual(pf.ratings[0].season, 2026);
	assert.strictEqual(pf.ratings[0].tid, 3);
	assert.strictEqual(pf.ratings[0].abbrev, fromTeam.abbrev);
});
