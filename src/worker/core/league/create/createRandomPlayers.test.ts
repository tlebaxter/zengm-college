import { assert, test } from "vitest";
import { resetG } from "../../../../test/helpers.ts";
import { keepRosterWithinNilPool } from "./createRandomPlayers.ts";

test("allows zero NIL contracts for zero-pool collegiate rosters", () => {
	resetG();

	const roster = [
		{ value: 80, contract: { amount: 100, exp: 2026 } },
		{ value: 60, contract: { amount: 50, exp: 2026 } },
		{ value: 40, contract: { amount: 15, exp: 2026 } },
	];

	keepRosterWithinNilPool(roster, 0);

	assert.deepStrictEqual(
		roster.map((p) => p.contract.amount),
		[0, 0, 0],
	);
});

test("scales NIL contracts under a positive pool while preserving contracts", () => {
	resetG();

	const roster = [
		{ value: 80, contract: { amount: 100, exp: 2026 } },
		{ value: 60, contract: { amount: 50, exp: 2026 } },
		{ value: 40, contract: { amount: 25, exp: 2026 } },
	];

	keepRosterWithinNilPool(roster, 100);

	const payroll = roster.reduce((sum, p) => sum + p.contract.amount, 0);

	assert(payroll <= 100);
	assert(roster.every((p) => p.contract.amount > 0));
	assert(roster[0]!.contract.amount >= roster[1]!.contract.amount);
	assert(roster[1]!.contract.amount >= roster[2]!.contract.amount);
});

test("zeroes lowest-value NIL contracts when rounding would exceed the pool", () => {
	resetG();

	const roster = [
		{ value: 80, contract: { amount: 100, exp: 2026 } },
		{ value: 60, contract: { amount: 100, exp: 2026 } },
		{ value: 40, contract: { amount: 100, exp: 2026 } },
	];

	keepRosterWithinNilPool(roster, 25);

	const payroll = roster.reduce((sum, p) => sum + p.contract.amount, 0);

	assert(payroll <= 25);
	assert.strictEqual(roster[2]!.contract.amount, 0);
	assert(roster.some((p) => p.contract.amount > 0));
});
