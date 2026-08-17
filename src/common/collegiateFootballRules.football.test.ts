import { assert, test } from "vitest";
import {
	getScrimmageExtraPoint,
	getScrimmageTwoPointConversion,
	isCollegiateFootball,
	isNcaaOtSeriesState,
	isNcaaOtTwoPointState,
	SCRIMMAGE_EXTRA_POINT_NFL,
	SCRIMMAGE_NCAA_OT,
	SCRIMMAGE_PAT_COLLEGE,
	SCRIMMAGE_TWO_POINT_CONVERSION_NFL,
	TOUCHBACK_KICKOFF_COLLEGE,
} from "./collegiateFootballRules.ts";

test("college PAT and 2-point snaps are from the 3", () => {
	assert.strictEqual(isCollegiateFootball(true), true);
	assert.strictEqual(isCollegiateFootball(false), false);
	assert.strictEqual(getScrimmageExtraPoint(true), SCRIMMAGE_PAT_COLLEGE);
	assert.strictEqual(getScrimmageTwoPointConversion(true), SCRIMMAGE_PAT_COLLEGE);
	assert.strictEqual(getScrimmageExtraPoint(false), SCRIMMAGE_EXTRA_POINT_NFL);
	assert.strictEqual(
		getScrimmageTwoPointConversion(false),
		SCRIMMAGE_TWO_POINT_CONVERSION_NFL,
	);
	assert.strictEqual(SCRIMMAGE_NCAA_OT, 75);
	assert.strictEqual(TOUCHBACK_KICKOFF_COLLEGE, 25);
	assert.strictEqual(isNcaaOtSeriesState("ncaaFirstSeries"), true);
	assert.strictEqual(isNcaaOtTwoPointState("ncaaTwoPointFirst"), true);
	assert.strictEqual(isNcaaOtSeriesState("firstPossession"), false);
});
