import { assert, test } from "vitest";
import { COLLEGIATE_ROSTER_THRESHOLDS } from "../../../common/collegiateProgramProfile.ts";
import { collegiateRosterTargetOvr } from "./fitCollegiateRosterToBands.ts";

test("a high Power 4 roster reaches its ceiling and a low Group of 6 roster does not", () => {
	const high = COLLEGIATE_ROSTER_THRESHOLDS.highP4;
	const low = COLLEGIATE_ROSTER_THRESHOLDS.lowG6;
	const count = 105;

	assert.strictEqual(
		collegiateRosterTargetOvr(0, count, high),
		high.allTimeGreat,
	);
	assert.ok(
		collegiateRosterTargetOvr(count - 1, count, high) < high.rolePlayer,
	);
	assert.ok(
		collegiateRosterTargetOvr(0, count, low) <
			collegiateRosterTargetOvr(0, count, high),
	);
	assert.ok(
		collegiateRosterTargetOvr(20, count, high) >
			collegiateRosterTargetOvr(80, count, high),
	);
});
