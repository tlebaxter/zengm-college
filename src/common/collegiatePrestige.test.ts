import { assert, test } from "vitest";
import { driftCollegiatePrestige } from "./collegiatePrestige.ts";

test("a normal bowl season moves prestige a few points off the baseline", () => {
	const next = driftCollegiatePrestige({
		baseline: 89,
		madePostseason: true,
		winp: 7 / 12,
		wonTitle: false,
	});

	assert.strictEqual(next, 91);
});

test("a winless season does not wipe a blue-blood baseline", () => {
	const next = driftCollegiatePrestige({
		baseline: 89,
		madePostseason: false,
		winp: 0,
		wonTitle: false,
	});

	assert.strictEqual(next, 83);
	assert.ok(next > 70);
});

test("a title moves prestige more than a normal season and stays in range", () => {
	const next = driftCollegiatePrestige({
		baseline: 89,
		madePostseason: true,
		winp: 1,
		wonTitle: true,
	});

	assert.strictEqual(next, 97);
	assert.ok(next <= 99);
});
