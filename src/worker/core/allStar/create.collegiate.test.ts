import { assert, describe, test } from "vitest";
import {
	getCollegiateEligibilityInfo,
	isCollegiateSeniorBowlEligible,
} from "../../../common/collegiateEligibility.ts";
import {
	getExhibitionAwardType,
	getExhibitionTeamNamesDefault,
} from "../../../common/exhibitionGame.ts";

const makePlayer = (
	stats: { gp: number; season: number }[],
	highSchoolClassYear?: number,
) => ({
	draft: { year: 2020 },
	...(highSchoolClassYear !== undefined ? { highSchoolClassYear } : {}),
	stats,
});

describe("collegiate senior bowl roster rules", () => {
	test("uses Senior Bowl award and team names", () => {
		assert.strictEqual(getExhibitionAwardType(true), "Senior Bowl");
		assert.deepStrictEqual(getExhibitionTeamNamesDefault(true), [
			"American",
			"National",
		]);
	});

	test("pool excludes underclassmen and includes final-year seniors", () => {
		const season = 2023;
		const players = [
			makePlayer(
				[
					{ gp: 1, season: 2021 },
					{ gp: 1, season: 2022 },
				],
				2021,
			),
			makePlayer(
				[
					{ gp: 1, season: 2020 },
					{ gp: 1, season: 2021 },
					{ gp: 1, season: 2022 },
					{ gp: 1, season: 2023 },
				],
				2020,
			),
			makePlayer([{ gp: 1, season: 2023 }], 2023),
		];

		const pool = players.filter((p) =>
			isCollegiateSeniorBowlEligible(p, season),
		);

		assert.strictEqual(pool.length, 1);
		assert.strictEqual(
			getCollegiateEligibilityInfo(pool[0]!, season).collegiateClass,
			"Sr",
		);
	});
});
