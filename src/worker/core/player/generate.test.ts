import { assert, test } from "vitest";
import player from "./index.ts";
import { resetG } from "../../../test/helpers.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { g } from "../../util/index.ts";

test("create player with no stats", () => {
	resetG();
	const p = player.generate(-2, 19, 2012, false, DEFAULT_LEVEL);
	assert.strictEqual(p.stats.length, 0);
});

test("allows zero dollar collegiate free agent asks", () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);

	const p = player.generate(-1, 19, 2012, false, DEFAULT_LEVEL);
	p.value = 0;

	assert.strictEqual(player.genContract(p).amount, 0);
});
