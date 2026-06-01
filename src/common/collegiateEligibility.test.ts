import { assert, describe, test } from "vitest";
import {
	getCollegiateEligibilityInfo,
	shouldPreserveCollegiateEligibility,
} from "./collegiateEligibility.ts";

const makePlayer = (
	stats: { gp: number; playoffs?: boolean; season: number }[],
	highSchoolClassYear?: number,
) => ({
	draft: {
		year: 2020,
	},
	...(highSchoolClassYear !== undefined ? { highSchoolClassYear } : {}),
	stats,
});

describe("getCollegiateEligibilityInfo", () => {
	test("does not use eligibility for seasons with fewer than 4 games", () => {
		const info = getCollegiateEligibilityInfo(
			makePlayer([
				{ gp: 0, season: 2020 },
				{ gp: 3, season: 2021 },
			]),
			2021,
		);

		assert.strictEqual(info.seasonsUsed, 0);
		assert.strictEqual(info.eligibilityRemaining, 4);
		assert.strictEqual(info.collegiateClass, "Fr");
	});

	test("uses eligibility for seasons with at least 4 games", () => {
		const info = getCollegiateEligibilityInfo(
			makePlayer([
				{ gp: 3, season: 2020 },
				{ gp: 4, season: 2021 },
				{ gp: 12, season: 2022 },
			]),
			2022,
		);

		assert.strictEqual(info.seasonsUsed, 2);
		assert.strictEqual(info.eligibilityRemaining, 2);
		assert.strictEqual(info.collegiateClass, "Jr");
	});

	test("exhausts eligibility after four used seasons", () => {
		const info = getCollegiateEligibilityInfo(
			makePlayer([
				{ gp: 4, season: 2020 },
				{ gp: 4, season: 2021 },
				{ gp: 4, season: 2022 },
				{ gp: 4, season: 2023 },
			]),
			2023,
		);

		assert.strictEqual(info.outOfEligibility, true);
		assert.strictEqual(info.eligibilityRemaining, 0);
		assert.strictEqual(info.collegiateClass, "Grad");
	});

	test("expires eligibility after the five-year clock", () => {
		const info = getCollegiateEligibilityInfo(
			makePlayer([{ gp: 3, season: 2020 }]),
			2025,
		);

		assert.strictEqual(info.clockExpired, true);
		assert.strictEqual(info.outOfEligibility, true);
		assert.strictEqual(info.collegiateClass, "Grad");
	});

	test("uses high school class year for the five-year clock when present", () => {
		const info = getCollegiateEligibilityInfo(
			makePlayer([{ gp: 3, season: 2020 }], 2022),
			2025,
		);

		assert.strictEqual(info.clockExpired, false);
		assert.strictEqual(info.outOfEligibility, false);
		assert.strictEqual(info.collegiateClass, "Fr");
	});
});

describe("shouldPreserveCollegiateEligibility", () => {
	test("preserves a player still under the current-season game threshold", () => {
		assert.strictEqual(
			shouldPreserveCollegiateEligibility(
				makePlayer([{ gp: 3, season: 2021 }]),
				2021,
			),
			true,
		);
	});

	test("does not preserve a player who has already used the current season", () => {
		assert.strictEqual(
			shouldPreserveCollegiateEligibility(
				makePlayer([{ gp: 4, season: 2021 }]),
				2021,
			),
			false,
		);
	});
});
