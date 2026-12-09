import { assert, test } from "vitest";
import { upgradeCollegiateMinContract } from "./collegiateMinContract.ts";

test("upgrades the legacy collegiate $15k minimum offer to $0", () => {
	assert.strictEqual(upgradeCollegiateMinContract(true, 15), 0);
});

test("leaves a collegiate league that is already at $0 unchanged", () => {
	assert.strictEqual(upgradeCollegiateMinContract(true, 0), 0);
});

test("leaves a custom collegiate minimum unchanged", () => {
	assert.strictEqual(upgradeCollegiateMinContract(true, 250), 250);
});

test("leaves a non-collegiate minimum of 15 unchanged", () => {
	assert.strictEqual(upgradeCollegiateMinContract(false, 15), 15);
});
