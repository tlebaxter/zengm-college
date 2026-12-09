import { assert, test } from "vitest";
import { planPlayerReuse, sameContractAmounts } from "./reusePlayerRows.ts";

const rows = [{ pid: 1 }, { pid: 2 }, { pid: 3 }];

test("keeps the players who stayed and names the ones who arrived", () => {
	assert.deepStrictEqual(planPlayerReuse(rows, [1, 3, 4]), {
		kept: [{ pid: 1 }, { pid: 3 }],
		addedPids: [4],
	});
});

test("does not reuse a list whose players did not change", () => {
	assert.strictEqual(planPlayerReuse(rows, [1, 2, 3]), undefined);
});

test("does not reuse a list when too many players moved", () => {
	assert.strictEqual(planPlayerReuse(rows, [4, 5, 6], 2), undefined);
});

test("does not reuse a list with a duplicate player", () => {
	assert.strictEqual(planPlayerReuse(rows, [1, 1, 2]), undefined);
});

test("reuses rows only when the players who stayed have the same ask", () => {
	const kept = [
		{ pid: 1, contractAmountBeforeMood: 100 },
		{ pid: 2, contractAmountBeforeMood: 200 },
	];
	assert.strictEqual(
		sameContractAmounts(
			kept,
			new Map([
				[1, 100],
				[2, 200],
			]),
		),
		true,
	);
	assert.strictEqual(
		sameContractAmounts(
			kept,
			new Map([
				[1, 100],
				[2, 250],
			]),
		),
		false,
	);
	assert.strictEqual(
		sameContractAmounts([{ pid: 1 }], new Map([[1, 100]])),
		false,
	);
});
