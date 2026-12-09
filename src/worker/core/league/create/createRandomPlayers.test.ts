import { assert, test } from "vitest";
import { resetG } from "../../../../test/helpers.ts";
import {
	assignGeneratedNilContractsToRoster,
	keepRosterWithinNilPool,
} from "./createRandomPlayers.ts";
import { COLLEGIATE_NIL_MAX_CONTRACT } from "../../../../common/collegiateNilAsk.ts";

const POSITION_COUNTS: Record<string, number> = {
	QB: 6,
	RB: 8,
	WR: 14,
	TE: 6,
	OL: 18,
	DL: 18,
	LB: 14,
	CB: 10,
	S: 9,
	K: 1,
	P: 1,
};

const makeMixedRoster = () => {
	const roster: {
		value: number;
		ratings: { ovr: number; pot?: number; pos: string }[];
		recruitStars?: 2 | 3 | 4 | 5;
		contractDemand: { amount: number; exp: number };
	}[] = [];

	for (const [pos, count] of Object.entries(POSITION_COUNTS)) {
		for (let i = 0; i < count; i++) {
			roster.push({
				value: 70 - i,
				ratings: [{ ovr: 70 - i * 3, pos }],
				contractDemand: { amount: 100, exp: 2026 },
			});
		}
	}

	return roster;
};

test("allows zero NIL contracts for zero-pool collegiate rosters", () => {
	resetG();

	const roster = [
		{ value: 80, contractDemand: { amount: 100, exp: 2026 } },
		{ value: 60, contractDemand: { amount: 50, exp: 2026 } },
		{ value: 40, contractDemand: { amount: 15, exp: 2026 } },
	];

	keepRosterWithinNilPool(roster, 0);

	assert.deepStrictEqual(
		roster.map((p) => p.contractDemand!.amount),
		[0, 0, 0],
	);
});

test("zeroes a finalized academy contract when the NIL pool is $0", () => {
	resetG();

	const roster = [
		{
			value: 80,
			contractDemand: undefined,
			contracts: [
				{
					type: "unknown" as const,
					start: 2015,
					amounts: [20, 15, 15],
					payments: [],
				},
			],
		},
	];

	keepRosterWithinNilPool(roster, 0);

	assert.deepStrictEqual(roster[0]!.contracts[0]!.amounts, [20, 0, 0]);
});

test("scales NIL contracts under a positive pool while preserving contracts", () => {
	resetG();

	const roster = [
		{ value: 80, contractDemand: { amount: 100, exp: 2026 } },
		{ value: 60, contractDemand: { amount: 50, exp: 2026 } },
		{ value: 40, contractDemand: { amount: 25, exp: 2026 } },
	];

	keepRosterWithinNilPool(roster, 100);

	const payroll = roster.reduce((sum, p) => sum + p.contractDemand!.amount, 0);

	assert(payroll <= 100);
	assert(roster.every((p) => p.contractDemand!.amount > 0));
	assert(
		roster[0]!.contractDemand!.amount >= roster[1]!.contractDemand!.amount,
	);
	assert(
		roster[1]!.contractDemand!.amount >= roster[2]!.contractDemand!.amount,
	);
});

test("zeroes lowest-value NIL contracts when rounding would exceed the pool", () => {
	resetG();

	const roster = [
		{ value: 80, contractDemand: { amount: 100, exp: 2026 } },
		{ value: 60, contractDemand: { amount: 100, exp: 2026 } },
		{ value: 40, contractDemand: { amount: 100, exp: 2026 } },
	];

	keepRosterWithinNilPool(roster, 25);

	const payroll = roster.reduce((sum, p) => sum + p.contractDemand!.amount, 0);

	assert(payroll <= 25);
	assert.strictEqual(roster[2]!.contractDemand!.amount, 0);
	assert(roster.some((p) => p.contractDemand!.amount > 0));
});

test("assigns generated NIL contracts under the pool with unpaid depth", () => {
	resetG();

	const roster = makeMixedRoster();

	assignGeneratedNilContractsToRoster(roster, 1000, {
		random: () => 0.5,
	});

	const payroll = roster.reduce((sum, p) => sum + p.contractDemand!.amount, 0);
	const paidCount = roster.filter((p) => p.contractDemand!.amount > 0).length;

	assert(payroll <= 1000);
	assert(paidCount > 0);
	assert(paidCount < roster.length / 2);
	assert(roster.some((p) => p.contractDemand!.amount === 0));
});

test("rich NIL programs pay past a P4 two-deep while low-budget teams pay fewer", () => {
	resetG();

	const lowBudgetRoster = makeMixedRoster();
	const highBudgetRoster = makeMixedRoster();

	assignGeneratedNilContractsToRoster(lowBudgetRoster, 1000, {
		random: () => 0.5,
	});
	assignGeneratedNilContractsToRoster(highBudgetRoster, 40000, {
		random: () => 0.5,
	});

	const lowPaidCount = lowBudgetRoster.filter(
		(p) => p.contractDemand!.amount > 0,
	).length;
	const highPaidCount = highBudgetRoster.filter(
		(p) => p.contractDemand!.amount > 0,
	).length;
	const highPayroll = highBudgetRoster.reduce(
		(sum, p) => sum + p.contractDemand!.amount,
		0,
	);
	const highTopAmount = Math.max(
		...highBudgetRoster.map((p) => p.contractDemand!.amount),
	);

	assert(highPaidCount > lowPaidCount);
	assert(highBudgetRoster.some((p) => p.contractDemand!.amount === 0));
	assert(highPayroll <= 40000 * 0.75);
	assert(highPayroll > 10000);
	assert(highTopAmount <= COLLEGIATE_NIL_MAX_CONTRACT);
	assert(highTopAmount <= 40000 * 0.35);
});

test("rich pools pay leftover high-pot prospects that mid pools skip", () => {
	resetG();

	const makeRoster = () => [
		{
			value: 70,
			ratings: [{ ovr: 70, pot: 70, pos: "QB" }],
			contractDemand: { amount: 100, exp: 2026 },
		},
		{
			value: 68,
			ratings: [{ ovr: 68, pot: 68, pos: "QB" }],
			contractDemand: { amount: 100, exp: 2026 },
		},
		{
			value: 66,
			ratings: [{ ovr: 66, pot: 66, pos: "QB" }],
			contractDemand: { amount: 100, exp: 2026 },
		},
		{
			value: 64,
			ratings: [{ ovr: 64, pot: 64, pos: "QB" }],
			contractDemand: { amount: 100, exp: 2026 },
		},
		{
			value: 30,
			ratings: [{ ovr: 30, pot: 80, pos: "QB" }],
			recruitStars: 4 as const,
			contractDemand: { amount: 100, exp: 2026 },
		},
	];

	const richRoster = makeRoster();
	const midRoster = makeRoster();

	assignGeneratedNilContractsToRoster(richRoster, 40000, {
		random: () => 0.5,
	});
	assignGeneratedNilContractsToRoster(midRoster, 5000, {
		random: () => 0.5,
	});

	assert(richRoster[4]!.contractDemand!.amount > 0);
	assert.strictEqual(midRoster[4]!.contractDemand!.amount, 0);
});
