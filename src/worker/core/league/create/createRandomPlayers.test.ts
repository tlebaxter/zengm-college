import { assert, test } from "vitest";
import { resetG } from "../../../../test/helpers.ts";
import {
	assignGeneratedNilContractsToRoster,
	keepRosterWithinNilPool,
} from "./createRandomPlayers.ts";

const makeRoster = (count: number) =>
	Array.from({ length: count }, (_, i) => ({
		value: 100 - i,
		contract: { amount: 100, exp: 2026 },
	}));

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

test("assigns generated NIL contracts under the pool with unpaid depth", () => {
	resetG();

	const roster = makeRoster(105);

	assignGeneratedNilContractsToRoster(roster, 1000, {
		random: () => 0.5,
	});

	const payroll = roster.reduce((sum, p) => sum + p.contract.amount, 0);
	const paidCount = roster.filter((p) => p.contract.amount > 0).length;

	assert(payroll <= 1000);
	assert(paidCount > 0);
	assert(paidCount < 105 / 4);
	assert(roster.some((p) => p.contract.amount === 0));
	assert(roster[0]!.contract.amount <= 650);
});

test("rich NIL programs pay more generated roster depth", () => {
	resetG();

	const lowBudgetRoster = makeRoster(105);
	const highBudgetRoster = makeRoster(105);

	assignGeneratedNilContractsToRoster(lowBudgetRoster, 1000, {
		random: () => 0.5,
	});
	assignGeneratedNilContractsToRoster(highBudgetRoster, 40000, {
		random: () => 0.5,
	});

	const lowPaidCount = lowBudgetRoster.filter(
		(p) => p.contract.amount > 0,
	).length;
	const highPaidCount = highBudgetRoster.filter(
		(p) => p.contract.amount > 0,
	).length;
	const highPayroll = highBudgetRoster.reduce(
		(sum, p) => sum + p.contract.amount,
		0,
	);

	assert(highPaidCount > lowPaidCount);
	assert(highPayroll <= 40000);
	assert(highBudgetRoster[0]!.contract.amount <= 40000 * 0.35);
});
