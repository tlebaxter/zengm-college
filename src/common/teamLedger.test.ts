import { assert, describe, test } from "vitest";
import { PHASE } from "./constants.ts";
import type { LedgerSnapshot } from "./collegiateFinance.ts";
import {
	breakEvenNilSpend,
	buildTeamLedger,
	profitAtNilBudget,
	type LedgerSeasonInput,
} from "./teamLedger.ts";

const season = (
	overrides: Partial<LedgerSeasonInput> & Pick<LedgerSeasonInput, "season">,
): LedgerSeasonInput => ({
	revenues: {},
	expenses: {},
	cash: 0,
	won: 0,
	lost: 0,
	tied: 0,
	otl: 0,
	hype: 0.5,
	att: 0,
	gpHome: 0,
	stadiumCapacity: 0,
	expenseLevels: { coaching: 0, facilities: 0, health: 0, scouting: 0 },
	...overrides,
});

const options = {
	currentSeason: 2026,
	phase: PHASE.REGULAR_SEASON,
	limit: 10,
	football: false,
};

const amount = (
	ledger: ReturnType<typeof buildTeamLedger>,
	key: string,
	index: number,
) => ledger.rows.find((row) => row.key === key)?.cells[index]?.amount;

describe("posted operating statement", () => {
	test("sums every posted line, including guarantees and unused NIL", () => {
		const ledger = buildTeamLedger(
			[
				season({
					season: 2025,
					revenues: { ticket: 1_000, guarantee: 500, nationalTv: 100 },
					expenses: {
						salary: 400,
						nilUnused: 200,
						guarantee: 100,
						luxuryTax: 50,
					},
				}),
			],
			options,
		);

		assert.equal(amount(ledger, "total.profit", 0), 850);
		assert.equal(
			ledger.rows.some((row) => row.key === "revenues.guarantee"),
			true,
		);
		assert.equal(
			ledger.rows.some((row) => row.key === "expenses.nilUnused"),
			true,
		);
	});

	test("NIL underspend nets to zero and overspend reduces profit by the overage", () => {
		const underspend = buildTeamLedger(
			[
				season({
					season: 2025,
					revenues: { nilFunding: 10_000 },
					expenses: { salary: 6_000, nilUnused: 4_000 },
				}),
			],
			options,
		);
		const overspend = buildTeamLedger(
			[
				season({
					season: 2025,
					revenues: { nilFunding: 10_000 },
					expenses: { salary: 13_000, nilUnused: 0 },
				}),
			],
			options,
		);

		assert.equal(amount(underspend, "total.profit", 0), 0);
		assert.equal(amount(overspend, "total.profit", 0), -3_000);
		assert.equal(amount(underspend, "revenues.donations", 0), 10_000);
		assert.equal(
			underspend.rows.some((row) => row.key === "revenues.nilFunding"),
			false,
		);
	});

	test("combined donations stay in profit when the roster spends less", () => {
		const ledger = buildTeamLedger(
			[
				season({
					season: 2025,
					revenues: { donations: 18_000, nilFunding: 0 },
					expenses: { salary: 6_000 },
				}),
			],
			options,
		);

		assert.equal(amount(ledger, "revenues.donations", 0), 18_000);
		assert.equal(amount(ledger, "total.profit", 0), 12_000);
		assert.equal(
			ledger.rows.some((row) => row.key === "expenses.nilUnused"),
			false,
		);
	});

	test("a separate donor NIL line still claws unspent funding back", () => {
		const snapshot: LedgerSnapshot = {
			conferenceTv: 0,
			cfp: 0,
			tickets: 20_000,
			donations: 0,
			nilFunding: 10_000,
			subsidy: 0,
			federal: 0,
			sponsor: 0,
			merch: 0,
			bowl: 0,
			salary: 6_000,
			coaching: 5_000,
			scouting: 0,
			health: 0,
			facilities: 0,
			scholarships: 0,
			otherSports: 0,
			debtService: 0,
		};

		assert.equal(profitAtNilBudget(snapshot, 6_000), 15_000);
		assert.equal(profitAtNilBudget(snapshot, 10_000), 15_000);
		assert.equal(profitAtNilBudget(snapshot, 12_000), 13_000);
		assert.equal(breakEvenNilSpend(snapshot), 25_000);
		assert.equal(breakEvenNilSpend({ ...snapshot, tickets: 0 }), undefined);
	});

	test("roster spending reduces profit one dollar at a time", () => {
		const snapshot: LedgerSnapshot = {
			conferenceTv: 0,
			cfp: 0,
			tickets: 20_000,
			donations: 10_000,
			nilFunding: 0,
			subsidy: 0,
			federal: 0,
			sponsor: 0,
			merch: 0,
			bowl: 0,
			salary: 6_000,
			coaching: 5_000,
			scouting: 0,
			health: 0,
			facilities: 0,
			scholarships: 0,
			otherSports: 0,
			debtService: 0,
		};

		assert.equal(profitAtNilBudget(snapshot, 6_000), 19_000);
		assert.equal(profitAtNilBudget(snapshot, 10_000), 15_000);
		assert.equal(profitAtNilBudget(snapshot, 12_000), 13_000);
		assert.equal(breakEvenNilSpend(snapshot), 25_000);
		assert.equal(
			breakEvenNilSpend({ ...snapshot, tickets: 0, donations: 0 }),
			undefined,
		);
	});
});

describe("year to year changes", () => {
	test("names the factors behind donations, tickets, subsidy, and debt", () => {
		const ledger = buildTeamLedger(
			[
				season({
					season: 2024,
					revenues: {
						donations: 5_000,
						ticket: 1_000,
						merch: 150,
						conferenceTv: 5_000,
						subsidy: 0,
					},
					expenses: { debtService: 800 },
					won: 6,
					lost: 6,
					hype: 0.4,
					att: 240_000,
					gpHome: 6,
					stadiumCapacity: 50_000,
					prestige: 71,
					alumniWealth: 62,
					boosterStrength: 18,
					stadiumDebt: 10_000,
					collegiateTier: "G6",
				}),
				season({
					season: 2025,
					revenues: {
						donations: 8_000,
						ticket: 4_000,
						merch: 600,
						conferenceTv: 5_000,
						subsidy: 13_000,
					},
					expenses: { debtService: 1_600 },
					won: 10,
					lost: 2,
					hype: 0.8,
					att: 420_000,
					gpHome: 6,
					stadiumCapacity: 60_000,
					prestige: 74,
					alumniWealth: 67,
					boosterStrength: 40,
					stadiumDebt: 20_000,
					collegiateTier: "G6",
				}),
			],
			{
				...options,
				deal: {
					media: {
						kind: "conference",
						annualPayout: 5_000,
						endSeason: 2031,
					},
				},
			},
		);

		const detail = (key: string) =>
			ledger.changes.find((change) => change.key === key)?.detail;

		assert.equal(
			detail("revenues.donations"),
			"Alumni wealth 62 to 67, prestige 71 to 74, booster momentum 18 to 40.",
		);
		assert.equal(
			detail("revenues.ticket"),
			"Average attendance 40,000 to 70,000. Hype 0.40 to 0.80. Record 6-6 to 10-2. Capacity 50,000 to 60,000.",
		);
		assert.equal(
			detail("revenues.merch"),
			"Merchandising is 15% of ticket revenue. Average attendance 40,000 to 70,000. Hype 0.40 to 0.80. Record 6-6 to 10-2. Capacity 50,000 to 60,000.",
		);
		assert.equal(
			detail("revenues.subsidy"),
			"Earned operating revenue is under the Group of 6 floor.",
		);
		assert.equal(
			detail("expenses.debtService"),
			"Stadium debt $10M to $20M at 8%.",
		);
		assert.equal(ledger.comparison?.label, "2025 vs 2024");
		assert.deepEqual(ledger.dealNotes, [
			"Conference media deal pays $5M a year through 2031.",
		]);
	});

	test("leaves the in-progress season out of the change column", () => {
		const seasons = [
			season({ season: 2024, revenues: { ticket: 4_000 } }),
			season({ season: 2025, revenues: { ticket: 5_000 } }),
			season({
				season: 2026,
				revenues: { ticket: 100 },
				collegiateAnnualPosted: true,
			}),
		];
		const inProgress = buildTeamLedger(seasons, options);
		assert.equal(inProgress.comparison?.season, 2025);
		assert.equal(inProgress.comparison?.priorSeason, 2024);
		assert.equal(inProgress.seasons[2]?.closed, false);
		assert.equal(
			inProgress.changeNote,
			"Change compares 2025 vs 2024. 2026 is still in progress, so it is not part of that comparison.",
		);
		assert.equal(
			inProgress.rows.find((row) => row.key === "total.profit")?.cells[2]?.hint,
			"Year to date",
		);
		assert.equal(
			inProgress.changes.find((change) => change.key === "revenues.ticket")
				?.delta,
			1_000,
		);

		const closed = buildTeamLedger(seasons, {
			...options,
			phase: PHASE.DRAFT_LOTTERY,
		});
		assert.equal(closed.comparison?.season, 2026);
		assert.equal(closed.seasons[2]?.closed, true);
		assert.equal(closed.changeNote, undefined);
		assert.equal(
			closed.changes.find((change) => change.key === "revenues.ticket")?.delta,
			-4_900,
		);
	});

	test("reports cash that moved outside the operating statement", () => {
		const ledger = buildTeamLedger(
			[
				season({ season: 2024, cash: 10_000, stadiumDebt: 0 }),
				season({
					season: 2025,
					cash: 40_000,
					revenues: { ticket: 20_000 },
					expenses: { salary: 5_000 },
					stadiumDebt: 5_000,
				}),
			],
			options,
		);

		const outside = ledger.rows.find((row) => row.key === "cash.outside");
		assert.equal(outside?.cells[0]?.text, "—");
		assert.equal(outside?.cells[1]?.amount, 15_000);
		assert.equal(outside?.cells[1]?.hint, "Stadium debt $0M to $5M.");
		assert.notEqual(outside?.cells[1]?.hint?.includes("15"), true);
	});

	test("folds historical donor NIL into donations and keeps the clawback expense", () => {
		const ledger = buildTeamLedger(
			[
				season({
					season: 2024,
					revenues: { nilFunding: 10_000 },
					expenses: { salary: 0, nilUnused: 10_000 },
					alumniWealth: 50,
					prestige: 60,
				}),
				season({
					season: 2025,
					revenues: { nilFunding: 8_000 },
					expenses: { salary: 0, nilUnused: 8_000 },
					alumniWealth: 40,
					prestige: 60,
				}),
			],
			options,
		);
		const detail = (key: string) =>
			ledger.changes.find((change) => change.key === key)?.detail ?? "";

		assert.equal(amount(ledger, "revenues.donations", 0), 10_000);
		assert.equal(amount(ledger, "revenues.donations", 1), 8_000);
		assert.equal(
			ledger.rows.some((row) => row.key === "revenues.nilFunding"),
			false,
		);
		assert.equal(detail("revenues.donations"), "Alumni wealth 50 to 40.");
		assert.equal(
			detail("expenses.nilUnused"),
			"Unused donor funding is clawed back at the end of the season and does not become profit.",
		);
	});

	test("does not pad a short history with empty seasons", () => {
		const ledger = buildTeamLedger(
			[season({ season: 2024 }), season({ season: 2025 })],
			options,
		);

		assert.deepEqual(
			ledger.seasons.map((row) => row.season),
			[2024, 2025],
		);
	});
});
