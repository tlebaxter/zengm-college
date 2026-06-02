import { assert, describe, test } from "vitest";
import { PHASE } from "./constants.ts";
import {
	getCollegiateContractStartSeason,
	getCollegiateGhostTransferBlockReason,
	getCollegiateEligibilityInfo,
	getCollegiatePortalContractBlockReason,
	getCollegiatePortalMaxContractExp,
	hasCollegiateSeasonStatsWithOtherTeam,
	isCollegiateHsRecruit,
	isCollegiateSeniorBowlEligible,
	shouldPreserveCollegiateEligibility,
	syncCollegiateEligibilityFields,
} from "./collegiateEligibility.ts";

const makePlayer = (
	stats: { gp: number; playoffs?: boolean; season: number; tid?: number }[],
	highSchoolClassYear?: number,
) => ({
	draft: {
		year: 2020,
	},
	...(highSchoolClassYear !== undefined ? { highSchoolClassYear } : {}),
	stats,
});

describe("isCollegiateSeniorBowlEligible", () => {
	test("includes final-year seniors", () => {
		const p = makePlayer([
			{ gp: 4, season: 2020 },
			{ gp: 4, season: 2021 },
			{ gp: 4, season: 2022 },
			{ gp: 4, season: 2023 },
		]);

		assert.strictEqual(isCollegiateSeniorBowlEligible(p, 2023), true);
	});

	test("excludes juniors", () => {
		const p = makePlayer([
			{ gp: 4, season: 2020 },
			{ gp: 4, season: 2021 },
		]);

		assert.strictEqual(isCollegiateSeniorBowlEligible(p, 2022), false);
	});

	test("excludes players with more than one season of eligibility remaining", () => {
		const p = makePlayer([
			{ gp: 4, season: 2020 },
			{ gp: 4, season: 2021 },
		]);

		assert.strictEqual(isCollegiateSeniorBowlEligible(p, 2022), false);
	});

	test("includes graduate players", () => {
		const p = makePlayer([
			{ gp: 4, season: 2020 },
			{ gp: 4, season: 2021 },
			{ gp: 4, season: 2022 },
			{ gp: 4, season: 2023 },
		]);

		assert.strictEqual(isCollegiateSeniorBowlEligible(p, 2024), true);
	});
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
		assert.strictEqual(info.eligibilityRemaining, 0);
		assert.strictEqual(info.collegiateClass, "Grad");
	});

	test("caps eligibility remaining by the five-year clock", () => {
		const p = makePlayer(
			[
				{ gp: 10, season: 2022 },
				{ gp: 10, season: 2023 },
				{ gp: 10, season: 2024 },
				{ gp: 3, season: 2025 },
				{ gp: 2, season: 2026 },
			],
			2022,
		);

		const info2026 = getCollegiateEligibilityInfo(p, 2026);
		assert.strictEqual(info2026.seasonsUsed, 3);
		assert.strictEqual(info2026.eligibilityRemaining, 1);
		assert.strictEqual(info2026.outOfEligibility, false);
		assert.strictEqual(info2026.collegiateClass, "Sr");

		const info2027 = getCollegiateEligibilityInfo(p, 2027);
		assert.strictEqual(info2027.seasonsUsed, 3);
		assert.strictEqual(info2027.eligibilityRemaining, 0);
		assert.strictEqual(info2027.outOfEligibility, true);
		assert.strictEqual(info2027.collegiateClass, "Grad");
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

	test("ignores non-array stats from playersPlus and uses stored seasons used", () => {
		const info = getCollegiateEligibilityInfo(
			{
				draft: { year: 2020 },
				collegiateSeasonsUsed: 2,
				stats: { gp: 12, min: 400, pts: 10 },
			},
			2022,
		);

		assert.strictEqual(info.seasonsUsed, 2);
		assert.strictEqual(info.collegiateClass, "Jr");
		assert.strictEqual(info.currentGamesPlayed, 0);
	});

	test("labels unsigned signing-class recruits as HS before the season rolls over", () => {
		const p = {
			draft: { year: 2025 },
			highSchoolClassYear: 2025,
			stats: [] as { gp: number; season: number }[],
		};

		assert.strictEqual(isCollegiateHsRecruit(p, 2025), true);
		assert.strictEqual(
			getCollegiateEligibilityInfo(p, 2025).collegiateClass,
			"HS",
		);
	});

	test("labels enrolled freshmen as Fr after the season rolls over", () => {
		const p = {
			draft: { year: 2025 },
			highSchoolClassYear: 2025,
			stats: [] as { gp: number; season: number }[],
		};

		assert.strictEqual(isCollegiateHsRecruit(p, 2026), false);
		assert.strictEqual(
			getCollegiateEligibilityInfo(p, 2026).collegiateClass,
			"Fr",
		);
	});

	test("does not label players with used eligibility as HS even in their class year", () => {
		const p = makePlayer([{ gp: 4, season: 2025 }], 2025);

		assert.strictEqual(isCollegiateHsRecruit(p, 2025), false);
		assert.notStrictEqual(
			getCollegiateEligibilityInfo(p, 2025).collegiateClass,
			"HS",
		);
	});
});

describe("syncCollegiateEligibilityFields", () => {
	test("stores derived class and eligibility fields", () => {
		const p: ReturnType<typeof makePlayer> & {
			collegiateClass?: "HS" | "Fr" | "So" | "Jr" | "Sr" | "Grad";
			collegiateEligibilityRemaining?: number;
			collegiateSeasonsUsed?: number;
		} = makePlayer([
			{ gp: 4, season: 2020 },
			{ gp: 3, season: 2021 },
			{ gp: 10, season: 2022 },
		]);

		const info = syncCollegiateEligibilityFields(p, 2022);

		assert.strictEqual(info.seasonsUsed, 2);
		assert.strictEqual(p.collegiateSeasonsUsed, 2);
		assert.strictEqual(p.collegiateEligibilityRemaining, 2);
		assert.strictEqual(p.collegiateClass, "Jr");
	});

	test("recomputes seasons used from full stats even when a stored value exists", () => {
		const p: ReturnType<typeof makePlayer> & {
			collegiateClass?: "HS" | "Fr" | "So" | "Jr" | "Sr" | "Grad";
			collegiateEligibilityRemaining?: number;
			collegiateSeasonsUsed?: number;
		} = {
			...makePlayer([
				{ gp: 4, season: 2020 },
				{ gp: 4, season: 2021 },
			]),
			collegiateSeasonsUsed: 0,
		};

		syncCollegiateEligibilityFields(p, 2021);

		assert.strictEqual(p.collegiateSeasonsUsed, 2);
		assert.strictEqual(p.collegiateEligibilityRemaining, 2);
		assert.strictEqual(p.collegiateClass, "Jr");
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

describe("collegiate portal contract limits", () => {
	test("starts contracts this season before the playoffs", () => {
		assert.strictEqual(
			getCollegiateContractStartSeason(2024, PHASE.REGULAR_SEASON),
			2024,
		);
	});

	test("starts contracts next season after the trade deadline", () => {
		assert.strictEqual(
			getCollegiateContractStartSeason(2024, PHASE.FREE_AGENCY),
			2025,
		);
	});

	test("caps contract expiration by eligibility remaining", () => {
		const p = makePlayer([
			{ gp: 4, season: 2020 },
			{ gp: 4, season: 2021 },
		]);

		assert.strictEqual(
			getCollegiatePortalMaxContractExp(p, 2022, PHASE.FREE_AGENCY),
			2024,
		);
	});

	test("caps contract expiration by the five-year clock", () => {
		const p = makePlayer([{ gp: 4, season: 2020 }]);

		assert.strictEqual(
			getCollegiatePortalMaxContractExp(p, 2024, PHASE.FREE_AGENCY),
			2025,
		);
	});

	test("blocks previous-season contract expirations", () => {
		const p = makePlayer([]);

		assert.strictEqual(
			getCollegiatePortalContractBlockReason(p, 2024, 2024, PHASE.FREE_AGENCY),
			"Contract cannot cover a season before the current college season.",
		);
	});

	test("blocks contracts beyond remaining eligibility", () => {
		const p = makePlayer([
			{ gp: 4, season: 2020 },
			{ gp: 4, season: 2021 },
			{ gp: 4, season: 2022 },
		]);

		assert.strictEqual(
			getCollegiatePortalContractBlockReason(p, 2025, 2023, PHASE.FREE_AGENCY),
			"Contract cannot extend beyond this player's remaining eligibility (1 season).",
		);
	});

	test("blocks players with no college eligibility remaining", () => {
		const p = makePlayer([
			{ gp: 4, season: 2020 },
			{ gp: 4, season: 2021 },
			{ gp: 4, season: 2022 },
			{ gp: 4, season: 2023 },
		]);

		assert.strictEqual(
			getCollegiatePortalMaxContractExp(p, 2023, PHASE.FREE_AGENCY),
			undefined,
		);
		assert.strictEqual(
			getCollegiatePortalContractBlockReason(p, 2024, 2023, PHASE.FREE_AGENCY),
			"This player has no college eligibility remaining and cannot be signed.",
		);
	});
});

describe("hasCollegiateSeasonStatsWithOtherTeam", () => {
	test("blocks a current-season roster record with another team", () => {
		assert.strictEqual(
			hasCollegiateSeasonStatsWithOtherTeam(
				makePlayer([{ gp: 0, season: 2024, tid: 1 }]),
				2,
				2024,
			),
			true,
		);
	});

	test("allows prior-season roster records with another team", () => {
		assert.strictEqual(
			hasCollegiateSeasonStatsWithOtherTeam(
				makePlayer([{ gp: 12, season: 2023, tid: 1 }]),
				2,
				2024,
			),
			false,
		);
	});

	test("allows returning to the same team after release", () => {
		assert.strictEqual(
			hasCollegiateSeasonStatsWithOtherTeam(
				makePlayer([{ gp: 4, season: 2024, tid: 1 }]),
				1,
				2024,
			),
			false,
		);
	});

	test("allows players with no current-season roster record", () => {
		assert.strictEqual(
			hasCollegiateSeasonStatsWithOtherTeam(makePlayer([]), 1, 2024),
			false,
		);
	});

	test("ignores playoff rows", () => {
		assert.strictEqual(
			hasCollegiateSeasonStatsWithOtherTeam(
				makePlayer([{ gp: 1, playoffs: true, season: 2024, tid: 1 }]),
				2,
				2024,
			),
			false,
		);
	});

	test("returns a block reason only for ghost transfers in-season", () => {
		const player = makePlayer([{ gp: 0, season: 2024, tid: 1 }]);
		assert.strictEqual(
			getCollegiateGhostTransferBlockReason(
				player,
				2,
				2024,
				PHASE.REGULAR_SEASON,
			),
			"This player already has a roster record with another team this season and cannot be signed.",
		);
		assert.strictEqual(
			getCollegiateGhostTransferBlockReason(
				makePlayer([{ gp: 0, season: 2024, tid: 2 }]),
				2,
				2024,
				PHASE.REGULAR_SEASON,
			),
			undefined,
		);
	});

	test("allows ghost transfers during post-season portal phases", () => {
		const player = makePlayer([{ gp: 0, season: 2024, tid: 1 }]);
		assert.strictEqual(
			getCollegiateGhostTransferBlockReason(player, 2, 2024, PHASE.FREE_AGENCY),
			undefined,
		);
		assert.strictEqual(
			getCollegiateGhostTransferBlockReason(
				player,
				2,
				2024,
				PHASE.RESIGN_PLAYERS,
			),
			undefined,
		);
	});
});
