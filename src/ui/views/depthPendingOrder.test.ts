import { assert, test } from "vitest";
import { shouldClearPendingDepthOrder } from "./depthPendingOrder.ts";

test("clears a pending depth order once the refresh matches it", () => {
	assert.strictEqual(shouldClearPendingDepthOrder([2, 1, 3], [2, 1, 3]), true);
});

test("keeps a pending depth order when a stale refresh has the same players", () => {
	assert.strictEqual(shouldClearPendingDepthOrder([2, 1, 3], [1, 2, 3]), false);
});

test("clears a pending depth order when the roster changes", () => {
	assert.strictEqual(shouldClearPendingDepthOrder([2, 1, 3], [2, 1]), true);
	assert.strictEqual(shouldClearPendingDepthOrder([2, 1, 3], [2, 1, 4]), true);
});

test("clears when nothing is pending", () => {
	assert.strictEqual(shouldClearPendingDepthOrder(undefined, [1, 2]), true);
});
