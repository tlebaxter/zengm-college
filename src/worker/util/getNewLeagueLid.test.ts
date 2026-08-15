import { assert, test } from "vitest";
import { getFeederLidPair } from "./getNewLeagueLid.ts";

test("getFeederLidPair puts the pro league after the college league", () => {
	assert.deepEqual(getFeederLidPair(1), { collegeLid: 1, proLid: 2 });
	assert.deepEqual(getFeederLidPair(7), { collegeLid: 7, proLid: 8 });
});

test("getFeederLidPair never reuses the college lid for the pro league", () => {
	for (const nextLid of [1, 2, 3, 10, 42, 1000]) {
		const { collegeLid, proLid } = getFeederLidPair(nextLid);
		assert.notEqual(collegeLid, proLid);
	}
});
