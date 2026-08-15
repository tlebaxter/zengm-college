import { assert, beforeEach, test } from "vitest";
import { PHASE, PLAYER } from "../../../common/constants.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import type { Player } from "../../../common/types.ts";
import { player } from "../index.ts";
import { idb } from "../../db/index.ts";
import { g } from "../../util/index.ts";
import { resetCache, resetG } from "../../../test/helpers.ts";
import retireCollegiateOutOfEligibilityPlayers from "./retireCollegiateOutOfEligibilityPlayers.ts";

beforeEach(async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("season", 2024);
	g.setWithoutSavingToDB("feederEnabled", false);
});

const makeFinishingSenior = (): Player => {
	const generated = player.generate(0, 22, 2020, false, DEFAULT_LEVEL);
	return {
		...generated,
		pid: 1,
		tid: 0,
		draft: {
			...generated.draft,
			year: 2020,
		},
		stats: [
			{ season: 2020, tid: 0, gp: 8, playoffs: false },
			{ season: 2021, tid: 0, gp: 8, playoffs: false },
			{ season: 2022, tid: 0, gp: 8, playoffs: false },
			{ season: 2023, tid: 0, gp: 8, playoffs: false },
			{ season: 2024, tid: 0, gp: 8, playoffs: false },
		],
	};
};

test("does not retire finishing seniors during the regular season", async () => {
	g.setWithoutSavingToDB("phase", PHASE.REGULAR_SEASON);
	const p = makeFinishingSenior();
	await resetCache({ players: [p] });

	await retireCollegiateOutOfEligibilityPlayers();

	const after = await idb.cache.players.get(1);
	assert.strictEqual(after?.tid, 0);
});

test("does not retire finishing seniors during the playoffs", async () => {
	g.setWithoutSavingToDB("phase", PHASE.PLAYOFFS);
	const p = makeFinishingSenior();
	await resetCache({ players: [p] });

	await retireCollegiateOutOfEligibilityPlayers();

	const after = await idb.cache.players.get(1);
	assert.strictEqual(after?.tid, 0);
});

test("retires finishing seniors after the season", async () => {
	g.setWithoutSavingToDB("phase", PHASE.FREE_AGENCY);
	const p = makeFinishingSenior();
	await resetCache({ players: [p] });

	await retireCollegiateOutOfEligibilityPlayers();

	const after = await idb.cache.players.get(1);
	assert.strictEqual(after?.tid, PLAYER.RETIRED);
});
