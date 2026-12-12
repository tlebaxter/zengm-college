import { assert, test } from "vitest";
import { getCollegiateAwardName } from "./awardDisplayNames.ts";

test("college football trophy names match the award they describe", () => {
	assert.strictEqual(
		getCollegiateAwardName("Most Valuable Player"),
		"Heisman Trophy",
	);
	assert.strictEqual(
		getCollegiateAwardName("Offensive Player of the Year"),
		"Offensive Player of the Year",
	);
	assert.strictEqual(
		getCollegiateAwardName("Defensive Player of the Year"),
		"Bronko Nagurski Trophy",
	);
	assert.strictEqual(
		getCollegiateAwardName("Protector of the Year"),
		"Outland Trophy",
	);
	assert.strictEqual(
		getCollegiateAwardName("Offensive Rookie of the Year"),
		"Freshman Offensive Player of the Year",
	);
	assert.strictEqual(
		getCollegiateAwardName("Defensive Rookie of the Year"),
		"Freshman Defensive Player of the Year",
	);
	assert.strictEqual(getCollegiateAwardName("All-Rookie"), "All-Freshman");
	assert.strictEqual(
		getCollegiateAwardName("All-Rookie Team"),
		"All-Freshman Team",
	);
	assert.strictEqual(
		getCollegiateAwardName("All-Conference Freshman"),
		"All-Freshman",
	);
});
