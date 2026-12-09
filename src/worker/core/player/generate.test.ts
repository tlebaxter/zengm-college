import { assert, test } from "vitest";
import player from "./index.ts";
import { resetG } from "../../../test/helpers.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { g } from "../../util/index.ts";
import { last } from "../../../common/utils.ts";
import { COLLEGIATE_NIL_MAX_CONTRACT } from "../../../common/collegiateNilAsk.ts";

test("create player with no stats", () => {
	resetG();
	const p = player.generate(-2, 19, 2012, false, DEFAULT_LEVEL);
	assert.strictEqual(p.stats.length, 0);
});

test("allows zero dollar collegiate free agent asks", () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("maxContract", COLLEGIATE_NIL_MAX_CONTRACT);

	const p = player.generate(-1, 19, 2012, false, DEFAULT_LEVEL);
	p.value = 0;
	const ratings = last(p.ratings);
	ratings.ovr = 0;
	ratings.pos = "RB";

	assert.strictEqual(player.genContract(p, false).amount, 0);
});

test("prices collegiate portal asks on a convex P4 ovr curve", () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("minContract", 0);
	g.setWithoutSavingToDB("maxContract", COLLEGIATE_NIL_MAX_CONTRACT);

	const season = g.get("season");
	const starter = player.generate(-1, 18, season, false, DEFAULT_LEVEL);
	const mvp = player.generate(-1, 18, season, false, DEFAULT_LEVEL);
	starter.highSchoolClassYear = season;
	mvp.highSchoolClassYear = season;
	last(starter.ratings).ovr = 55;
	last(starter.ratings).pos = "LB";
	last(mvp.ratings).ovr = 75;
	last(mvp.ratings).pos = "LB";

	const starterAsk = player.genContract(starter, false).amount;
	const mvpAsk = player.genContract(mvp, false).amount;

	assert.strictEqual(starterAsk, 722);
	assert.strictEqual(mvpAsk, 3333);
	assert(mvpAsk / starterAsk > 4);
});
