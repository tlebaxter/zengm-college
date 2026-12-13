import { assert, describe, test } from "vitest";
import {
	annualDepartmentCash,
	postedDonorRevenue,
	restrictUnusedNil,
} from "./collegiateLedger.ts";

describe("combined donor revenue", () => {
	test("posts alumni donations and the NIL pool as one donations line", () => {
		assert.equal(postedDonorRevenue(8_000, 12_000), 20_000);
	});

	test("a lower roster budget does not reduce the cash posted with donations", () => {
		const donations = postedDonorRevenue(8_000, 12_000);
		const posted = annualDepartmentCash({
			media: 5_000,
			cfp: 1_000,
			donations,
			subsidy: 0,
			federal: 0,
			scholarships: 4_000,
			otherSports: 3_000,
			debt: 500,
		});

		assert.equal(posted, 18_500);
	});

	test("a combined donations season does not claw unused roster money back", () => {
		const expenses: { salary?: number; nilUnused?: number } = { salary: 6_000 };
		const season = {
			cash: 50_000,
			revenues: { donations: 20_000, nilFunding: 0 },
			expenses,
		};

		restrictUnusedNil(season);

		assert.equal(season.cash, 50_000);
		assert.equal(season.expenses.nilUnused, undefined);
	});

	test("a season already posted with donor NIL still claws back the unused portion", () => {
		const expenses: { salary?: number; nilUnused?: number } = { salary: 6_000 };
		const season = {
			cash: 30_000,
			nilCashPosted: 10_000,
			revenues: { donations: 4_000, nilFunding: 10_000 },
			expenses,
		};

		restrictUnusedNil(season);

		assert.equal(season.cash, 26_000);
		assert.equal(season.nilCashPosted, 6_000);
		assert.equal(season.expenses.nilUnused, 4_000);
	});
});
