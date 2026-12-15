import { assert, test } from "vitest";
import g from "./g.ts";
import helpers from "./helpers.ts";

test("the CFP championship is one game when it sits past the four-round setting", () => {
	g.setWithoutSavingToDB("numGamesPlayoffSeries", [1, 1, 1, 1]);
	g.setWithoutSavingToDB("collegiateMode", true);
	assert.strictEqual(helpers.numGamesToWinRound(4), 1);
	assert.strictEqual(helpers.numGamesToWinRound(0), 1);

	g.setWithoutSavingToDB("collegiateMode", false);
	assert.strictEqual(helpers.numGamesToWinRound(4), 4);
});
