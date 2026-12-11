import { assert, test } from "vitest";
import { isListedPosition } from "./collegePositionChange.ts";

test("kick and punt returner are not listed positions", () => {
	assert.equal(isListedPosition("WR"), true);
	assert.equal(isListedPosition("KR"), false);
	assert.equal(isListedPosition("PR"), false);
});
