import { assert, test } from "vitest";
import { resetG } from "../../../test/helpers.ts";
import { g } from "../../util/index.ts";
import genPlayersWithoutSaving from "./genPlayersWithoutSaving.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";

test("collegiate football HS class starts at 18 instead of a 2-year predevelop", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);

	const players = await genPlayersWithoutSaving(
		g.get("season"),
		DEFAULT_LEVEL,
		[],
	);
	assert.ok(players.length > 0);
	const ages = players.map((p) => g.get("season") - p.born.year);
	assert.ok(ages.every((age) => age === 18 || age === 19));
	assert.ok(ages.some((age) => age === 18));
});
