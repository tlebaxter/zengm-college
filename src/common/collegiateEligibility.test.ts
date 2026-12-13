import { assert, describe, test } from "vitest";
import { PHASE } from "./constants.ts";
import {
	clampCollegiateContractExp,
	getCollegiateContractStartSeason,
	getCollegiateGhostTransferBlockReason,
	getCollegiateEligibilityInfo,
	getCollegiatePortalContractBlockReason,
	getCollegiatePortalMaxContractExp,
	getCollegiatePreferredContractExp,
	getCollegiateWalkOnMaxContractExp,
	hasCollegiateSeasonStatsWithOtherTeam,
	isCollegiateHsRecruit,
	isCollegiateInSeasonPhase,
	isCollegiateSeniorBowlEligible,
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

describe("isCollegiateInSeasonPhase", () => {
	test("treats regular season and playoffs as in-season", () => {
		assert.strictEqual(isCollegiateInSeasonPhase(PHASE.REGULAR_SEASON), true);
		assert.strictEqual(isCollegiateInSeasonPhase(PHASE.PLAYOFFS), true);
	});

	test("treats preseason, resign, and portal as offseason", () => {
		assert.strictEqual(isCollegiateInSeasonPhase(PHASE.PRESEASON), false);
		assert.strictEqual(isCollegiateInSeasonPhase(PHASE.RESIGN_PLAYERS), false);
		assert.strictEqual(isCollegiateInSeasonPhase(PHASE.FREE_AGENCY), false);
	});
});

describe("isCollegiateSeniorBowlEligible", () => {
	test("includes final-year seniors", () => {
		const p = makePlayer([
			{ gp: 1, season: 2020 },
			{ gp: 1, season: 2021 },
			{ gp: 1, season: 2022 },
			{ gp: 1, season: 2023 },
		]);

		assert.strictEqual(isCollegiateSeniorBowlEligible(p, 2023), true);
	});

	test("excludes juniors", () => {
		const p = makePlayer([
			{ gp: 1, season: 2020 },
			{ gp: 1, season: 2021 },
		]);

		assert.strictEqual(isCollegiateSeniorBowlEligible(p, 2022), false);
	});

	test("excludes players with more than one season of eligibility remaining", () => {
		const p = makePlayer([
			{ gp: 1, season: 2020 },
			{ gp: 1, season: 2021 },
		]);

		assert.strictEqual(isCollegiateSeniorBowlEligible(p, 2022), false);
	});

	test("includes graduate players", () => {
		const p = makePlayer([
			{ gp: 1, season: 2020 },
			{ gp: 1, season: 2021 },
			{ gp: 1, season: 2022 },
			{ gp: 1, season: 2023 },
		]);

		assert.strictEqual(isCollegiateSeniorBowlEligible(p, 2024), true);
	});
});

describe("getCollegiateEligibilityInfo", () => {
	test("starts with five seasons remaining in the high-school class year", () => {
		const info = getCollegiateEligibilityInfo(
			{
				draft: { year: 2025 },
				highSchoolClassYear: 2025,
				stats: [],
			},
			2025,
		);

		assert.strictEqual(info.seasonsUsed, 0);
		assert.strictEqual(info.eligibilityRemaining, 5);
		assert.strictEqual(info.collegiateClass, "HS");
	});

	test("keeps a rostered sit-out as a freshman until the season ends", () => {
		const p = makePlayer([{ gp: 0, season: 2020, tid: 5 }]);

		const inClassYear = getCollegiateEligibilityInfo(
			p,
			2020,
			PHASE.REGULAR_SEASON,
		);
		assert.strictEqual(inClassYear.seasonsUsed, 0);
		assert.strictEqual(inClassYear.eligibilityRemaining, 4);
		assert.strictEqual(inClassYear.collegiateClass, "Fr");
		assert.strictEqual(isCollegiateHsRecruit(p, 2020), false);

		const portal = getCollegiateEligibilityInfo(p, 2020, PHASE.FREE_AGENCY);
		assert.strictEqual(portal.seasonsUsed, 1);
		assert.strictEqual(portal.eligibilityRemaining, 4);
		assert.strictEqual(portal.collegiateClass, "Fr");
	});

	test("labels the year after a rostered sit-out as So", () => {
		const info = getCollegiateEligibilityInfo(
			makePlayer([
				{ gp: 0, season: 2020, tid: 5 },
				{ gp: 0, season: 2021, tid: 5 },
			]),
			2021,
			PHASE.REGULAR_SEASON,
		);

		assert.strictEqual(info.seasonsUsed, 1);
		assert.strictEqual(info.eligibilityRemaining, 3);
		assert.strictEqual(info.collegiateClass, "So");
	});

	test("shows three seasons remaining in the preseason after a sit-out year", () => {
		const info = getCollegiateEligibilityInfo(
			makePlayer([{ gp: 0, season: 2028, tid: 5 }], 2028),
			2029,
			PHASE.PRESEASON,
		);

		assert.strictEqual(info.seasonsUsed, 1);
		assert.strictEqual(info.eligibilityRemaining, 3);
		assert.strictEqual(info.collegiateClass, "So");
	});

	test("uses eligibility for seasons with at least one game", () => {
		const info = getCollegiateEligibilityInfo(
			makePlayer([
				{ gp: 0, season: 2020 },
				{ gp: 1, season: 2021 },
				{ gp: 12, season: 2022 },
			]),
			2022,
			PHASE.REGULAR_SEASON,
		);

		assert.strictEqual(info.seasonsUsed, 3);
		assert.strictEqual(info.eligibilityRemaining, 2);
		assert.strictEqual(info.collegiateClass, "Jr");
	});

	test("labels the fifth academic year as Grad during the season", () => {
		const info = getCollegiateEligibilityInfo(
			makePlayer([
				{ gp: 1, season: 2020 },
				{ gp: 1, season: 2021 },
				{ gp: 1, season: 2022 },
				{ gp: 1, season: 2023 },
			]),
			2024,
			PHASE.REGULAR_SEASON,
		);

		assert.strictEqual(info.seasonsUsed, 4);
		assert.strictEqual(info.outOfEligibility, false);
		assert.strictEqual(info.eligibilityRemaining, 1);
		assert.strictEqual(info.collegiateClass, "Grad");
	});

	test("exhausts eligibility after five used seasons", () => {
		const info = getCollegiateEligibilityInfo(
			makePlayer([
				{ gp: 1, season: 2020 },
				{ gp: 1, season: 2021 },
				{ gp: 1, season: 2022 },
				{ gp: 1, season: 2023 },
				{ gp: 1, season: 2024 },
			]),
			2024,
		);

		assert.strictEqual(info.outOfEligibility, true);
		assert.strictEqual(info.eligibilityRemaining, 0);
		assert.strictEqual(info.collegiateClass, "Grad");
	});

	test("keeps finishing fifth-year players on the roster during the season", () => {
		const p = makePlayer([
			{ gp: 1, season: 2020 },
			{ gp: 1, season: 2021 },
			{ gp: 1, season: 2022 },
			{ gp: 1, season: 2023 },
			{ gp: 1, season: 2024 },
		]);

		const inSeason = getCollegiateEligibilityInfo(
			p,
			2024,
			PHASE.REGULAR_SEASON,
		);
		assert.strictEqual(inSeason.outOfEligibility, false);
		assert.strictEqual(inSeason.eligibilityRemaining, 1);
		assert.strictEqual(inSeason.collegiateClass, "Grad");

		const playoffs = getCollegiateEligibilityInfo(p, 2024, PHASE.PLAYOFFS);
		assert.strictEqual(playoffs.outOfEligibility, false);
		assert.strictEqual(playoffs.collegiateClass, "Grad");
	});

	test("marks finishing fifth-year players as out of eligibility after the season", () => {
		const p = makePlayer([
			{ gp: 1, season: 2020 },
			{ gp: 1, season: 2021 },
			{ gp: 1, season: 2022 },
			{ gp: 1, season: 2023 },
			{ gp: 1, season: 2024 },
		]);

		const offseason = getCollegiateEligibilityInfo(
			p,
			2024,
			PHASE.RESIGN_PLAYERS,
		);
		assert.strictEqual(offseason.outOfEligibility, true);
		assert.strictEqual(offseason.eligibilityRemaining, 0);
		assert.strictEqual(offseason.collegiateClass, "Grad");
	});

	test("expires eligibility after the five-year clock", () => {
		const info = getCollegiateEligibilityInfo(
			makePlayer([{ gp: 0, season: 2020 }]),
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
			],
			2022,
		);

		const info2026InSeason = getCollegiateEligibilityInfo(
			p,
			2026,
			PHASE.REGULAR_SEASON,
		);
		assert.strictEqual(info2026InSeason.seasonsUsed, 4);
		assert.strictEqual(info2026InSeason.eligibilityRemaining, 1);
		assert.strictEqual(info2026InSeason.outOfEligibility, false);
		assert.strictEqual(info2026InSeason.collegiateClass, "Grad");

		const info2026Fa = getCollegiateEligibilityInfo(p, 2026, PHASE.FREE_AGENCY);
		assert.strictEqual(info2026Fa.seasonsUsed, 4);
		assert.strictEqual(info2026Fa.eligibilityRemaining, 0);
		assert.strictEqual(info2026Fa.outOfEligibility, true);
		assert.strictEqual(info2026Fa.collegiateClass, "Grad");

		const info2027 = getCollegiateEligibilityInfo(p, 2027, PHASE.PRESEASON);
		assert.strictEqual(info2027.seasonsUsed, 5);
		assert.strictEqual(info2027.eligibilityRemaining, 0);
		assert.strictEqual(info2027.outOfEligibility, true);
		assert.strictEqual(info2027.collegiateClass, "Grad");
	});

	test("keeps five years for HS recruits during their class-year portal window", () => {
		const p = {
			draft: { year: 2025 },
			highSchoolClassYear: 2025,
			stats: [] as { gp: number; season: number }[],
		};

		const info = getCollegiateEligibilityInfo(p, 2025, PHASE.FREE_AGENCY);
		assert.strictEqual(info.seasonsUsed, 0);
		assert.strictEqual(info.eligibilityRemaining, 5);
		assert.strictEqual(info.outOfEligibility, false);
		assert.strictEqual(info.collegiateClass, "HS");
		assert.strictEqual(
			getCollegiatePortalMaxContractExp(p, 2025, PHASE.FREE_AGENCY),
			2030,
		);
	});

	test("uses high school class year for the five-year clock when present", () => {
		const info = getCollegiateEligibilityInfo(
			makePlayer([{ gp: 0, season: 2020 }], 2022),
			2025,
		);

		assert.strictEqual(info.clockExpired, false);
		assert.strictEqual(info.outOfEligibility, false);
		assert.strictEqual(info.collegiateClass, "Jr");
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
		assert.strictEqual(info.collegiateClass, "So");
		assert.strictEqual(info.currentGamesPlayed, 0);
	});

	test("burns a rostered class-year sit in the portal and is a sophomore the next season", () => {
		const p = makePlayer([{ gp: 0, season: 2026, tid: 5 }], 2026);

		const inSeason = getCollegiateEligibilityInfo(
			p,
			2026,
			PHASE.REGULAR_SEASON,
		);
		assert.strictEqual(inSeason.collegiateClass, "Fr");
		assert.strictEqual(inSeason.seasonsUsed, 0);
		assert.strictEqual(inSeason.eligibilityRemaining, 4);

		const portal = getCollegiateEligibilityInfo(p, 2026, PHASE.FREE_AGENCY);
		assert.strictEqual(portal.collegiateClass, "Fr");
		assert.strictEqual(portal.seasonsUsed, 1);
		assert.strictEqual(portal.eligibilityRemaining, 4);

		const nextSeason = getCollegiateEligibilityInfo(p, 2027, PHASE.PRESEASON);
		assert.strictEqual(nextSeason.collegiateClass, "So");
		assert.strictEqual(nextSeason.seasonsUsed, 1);
		assert.strictEqual(nextSeason.eligibilityRemaining, 3);

		const played = getCollegiateEligibilityInfo(
			makePlayer(
				[
					{ gp: 0, season: 2026, tid: 5 },
					{ gp: 1, season: 2027, tid: 5 },
				],
				2026,
			),
			2027,
			PHASE.REGULAR_SEASON,
		);
		assert.strictEqual(played.collegiateClass, "So");
		assert.strictEqual(played.seasonsUsed, 2);
		assert.strictEqual(played.eligibilityRemaining, 3);

		const satAgain = getCollegiateEligibilityInfo(
			makePlayer(
				[
					{ gp: 0, season: 2026, tid: 5 },
					{ gp: 0, season: 2027, tid: 5 },
				],
				2026,
			),
			2027,
			PHASE.FREE_AGENCY,
		);
		assert.strictEqual(satAgain.collegiateClass, "So");
		assert.strictEqual(satAgain.seasonsUsed, 2);
		assert.strictEqual(satAgain.eligibilityRemaining, 3);
	});

	test("a signing transaction enrolls a player who never appeared in a box score", () => {
		const p = {
			draft: { year: 2026 },
			highSchoolClassYear: 2026,
			stats: [] as { gp: number; season: number }[],
			transactions: [
				{
					phase: PHASE.REGULAR_SEASON,
					season: 2026,
					tid: 5,
					type: "freeAgent",
				},
			],
		};

		const portal = getCollegiateEligibilityInfo(p, 2026, PHASE.FREE_AGENCY);
		assert.strictEqual(isCollegiateHsRecruit(p, 2026), false);
		assert.strictEqual(portal.collegiateClass, "Fr");
		assert.strictEqual(portal.seasonsUsed, 1);
		assert.strictEqual(portal.eligibilityRemaining, 4);

		const nextSeason = getCollegiateEligibilityInfo(p, 2027, PHASE.PRESEASON);
		assert.strictEqual(nextSeason.collegiateClass, "So");
		assert.strictEqual(nextSeason.eligibilityRemaining, 3);
	});

	test("a portal signing for next season does not enroll the current season", () => {
		const p = {
			draft: { year: 2026 },
			highSchoolClassYear: 2026,
			stats: [] as { gp: number; season: number }[],
			transactions: [
				{
					phase: PHASE.FREE_AGENCY,
					season: 2026,
					tid: 5,
					type: "freeAgent",
				},
			],
		};

		const portal = getCollegiateEligibilityInfo(p, 2026, PHASE.FREE_AGENCY);
		assert.strictEqual(isCollegiateHsRecruit(p, 2026), true);
		assert.strictEqual(portal.collegiateClass, "HS");
		assert.strictEqual(portal.seasonsUsed, 0);
		assert.strictEqual(portal.eligibilityRemaining, 5);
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

	test("labels an unenrolled signing-class recruit as Fr after the season rolls over", () => {
		const p = {
			draft: { year: 2025 },
			highSchoolClassYear: 2025,
			stats: [] as { gp: number; season: number }[],
		};

		const info = getCollegiateEligibilityInfo(p, 2026, PHASE.PRESEASON);
		assert.strictEqual(isCollegiateHsRecruit(p, 2026), false);
		assert.strictEqual(info.collegiateClass, "Fr");
		assert.strictEqual(info.seasonsUsed, 0);
		assert.strictEqual(info.eligibilityRemaining, 4);
		assert.strictEqual(info.clockExpired, false);
	});

	test("keeps a signing-class recruit a freshman after playing in the first college season", () => {
		const p = {
			draft: { year: 2025 },
			highSchoolClassYear: 2025,
			stats: [{ gp: 1, season: 2026, tid: 5 }],
		};

		const played = getCollegiateEligibilityInfo(p, 2026, PHASE.REGULAR_SEASON);
		assert.strictEqual(played.collegiateClass, "Fr");
		assert.strictEqual(played.seasonsUsed, 1);
		assert.strictEqual(played.eligibilityRemaining, 4);
		assert.strictEqual(played.outOfEligibility, false);

		const nextSeason = getCollegiateEligibilityInfo(p, 2027, PHASE.PRESEASON);
		assert.strictEqual(nextSeason.collegiateClass, "So");
		assert.strictEqual(nextSeason.seasonsUsed, 1);
		assert.strictEqual(nextSeason.eligibilityRemaining, 3);
	});

	test("develops a signing-class recruit as a freshman while free agency phase is still current", () => {
		const unsigned = {
			draft: { year: 2025 },
			highSchoolClassYear: 2025,
			stats: [] as { gp: number; season: number }[],
		};
		const signed = {
			...unsigned,
			transactions: [
				{
					phase: PHASE.FREE_AGENCY,
					season: 2025,
					tid: 5,
					type: "freeAgent",
				},
			],
		};

		const developLookup = getCollegiateEligibilityInfo(
			unsigned,
			2026,
			PHASE.FREE_AGENCY,
		);
		assert.strictEqual(developLookup.collegiateClass, "Fr");
		assert.strictEqual(developLookup.seasonsUsed, 0);
		assert.strictEqual(developLookup.eligibilityRemaining, 4);

		const signedLookup = getCollegiateEligibilityInfo(
			signed,
			2026,
			PHASE.FREE_AGENCY,
		);
		assert.strictEqual(signedLookup.collegiateClass, "Fr");
		assert.notStrictEqual(signedLookup.collegiateClass, "So");
		assert.strictEqual(signedLookup.eligibilityRemaining, 4);
	});

	test("lets a portal signing play the grad season and expires the clock the next preseason", () => {
		const p = {
			draft: { year: 2025 },
			highSchoolClassYear: 2025,
			stats: [
				{ gp: 1, season: 2026, tid: 5 },
				{ gp: 1, season: 2027, tid: 5 },
				{ gp: 1, season: 2028, tid: 5 },
				{ gp: 1, season: 2029, tid: 5 },
			],
			transactions: [
				{
					phase: PHASE.FREE_AGENCY,
					season: 2025,
					tid: 5,
					type: "freeAgent",
				},
			],
		};

		const gradYear = getCollegiateEligibilityInfo(
			p,
			2030,
			PHASE.REGULAR_SEASON,
		);
		assert.strictEqual(gradYear.collegiateClass, "Grad");
		assert.strictEqual(gradYear.clockExpired, false);
		assert.strictEqual(gradYear.outOfEligibility, false);

		const playedGrad = getCollegiateEligibilityInfo(
			{
				...p,
				stats: [...p.stats, { gp: 1, season: 2030, tid: 5 }],
			},
			2030,
			PHASE.REGULAR_SEASON,
		);
		assert.strictEqual(playedGrad.collegiateClass, "Grad");
		assert.strictEqual(playedGrad.outOfEligibility, false);
		assert.strictEqual(playedGrad.seasonsUsed, 5);

		const expired = getCollegiateEligibilityInfo(p, 2031, PHASE.PRESEASON);
		assert.strictEqual(expired.clockExpired, true);
		assert.strictEqual(expired.outOfEligibility, true);
		assert.strictEqual(expired.collegiateClass, "Grad");
	});

	test("does not label players with used eligibility as HS even in their class year", () => {
		const p = makePlayer([{ gp: 4, season: 2025 }], 2025);

		assert.strictEqual(isCollegiateHsRecruit(p, 2025), false);
		assert.notStrictEqual(
			getCollegiateEligibilityInfo(p, 2025).collegiateClass,
			"HS",
		);
	});

	test("counts pre-league seasons used when there are no stats rows", () => {
		const p = {
			...makePlayer([], 2020),
			collegiatePreLeagueSeasonsUsed: 3,
		};

		const info = getCollegiateEligibilityInfo(p, 2023, PHASE.REGULAR_SEASON);

		assert.strictEqual(info.seasonsUsed, 3);
		assert.strictEqual(info.eligibilityRemaining, 1);
		assert.strictEqual(info.collegiateClass, "Sr");
	});

	test("adds simulated seasons on top of pre-league seasons used", () => {
		const p = {
			...makePlayer([{ gp: 8, season: 2023 }], 2020),
			collegiatePreLeagueSeasonsUsed: 3,
		};

		const info = getCollegiateEligibilityInfo(p, 2023, PHASE.REGULAR_SEASON);

		assert.strictEqual(info.seasonsUsed, 4);
		assert.strictEqual(info.eligibilityRemaining, 1);
	});

	test("does not burn a sitting season with zero games on top of pre-league use", () => {
		const p = {
			...makePlayer([{ gp: 0, season: 2023 }], 2020),
			collegiatePreLeagueSeasonsUsed: 3,
		};

		assert.strictEqual(
			getCollegiateEligibilityInfo(p, 2023, PHASE.REGULAR_SEASON).seasonsUsed,
			3,
		);
	});

	test("burns a pre-league sit-out year after the season rolls over", () => {
		const p = {
			...makePlayer([{ gp: 0, season: 2023 }], 2020),
			collegiatePreLeagueSeasonsUsed: 3,
		};

		const info = getCollegiateEligibilityInfo(p, 2024, PHASE.PRESEASON);
		assert.strictEqual(info.seasonsUsed, 4);
		assert.strictEqual(info.eligibilityRemaining, 1);
		assert.strictEqual(info.collegiateClass, "Grad");
	});

	test("gives a pre-league grad one signable season", () => {
		const p = {
			...makePlayer([], 2022),
			collegiatePreLeagueSeasonsUsed: 4,
		};

		const info = getCollegiateEligibilityInfo(p, 2026, PHASE.PRESEASON);
		assert.strictEqual(info.seasonsUsed, 4);
		assert.strictEqual(info.outOfEligibility, false);
		assert.strictEqual(info.eligibilityRemaining, 1);
		assert.strictEqual(info.collegiateClass, "Grad");
		assert.strictEqual(
			getCollegiatePortalMaxContractExp(p, 2026, PHASE.PRESEASON),
			2026,
		);

		const playedFifthYear = {
			...makePlayer([{ gp: 1, season: 2026 }], 2022),
			collegiatePreLeagueSeasonsUsed: 4,
		};
		assert.strictEqual(
			getCollegiatePortalMaxContractExp(
				playedFifthYear,
				2026,
				PHASE.FREE_AGENCY,
			),
			undefined,
		);

		const clockExpired = getCollegiateEligibilityInfo(p, 2027, PHASE.PRESEASON);
		assert.strictEqual(clockExpired.outOfEligibility, true);
		assert.strictEqual(clockExpired.eligibilityRemaining, 0);
		assert.strictEqual(
			getCollegiatePortalMaxContractExp(p, 2027, PHASE.PRESEASON),
			undefined,
		);
	});

	test("still counts stub rows that have games but no minutes", () => {
		const p = makePlayer([
			{ gp: 10, season: 2021 },
			{ gp: 10, season: 2022 },
		]);

		assert.strictEqual(getCollegiateEligibilityInfo(p, 2022).seasonsUsed, 3);
	});
});

describe("syncCollegiateEligibilityFields", () => {
	test("stores derived class and eligibility fields", () => {
		const p: ReturnType<typeof makePlayer> & {
			collegiateClass?: "HS" | "Fr" | "So" | "Jr" | "Sr" | "Grad";
			collegiateEligibilityRemaining?: number;
			collegiateSeasonsUsed?: number;
		} = makePlayer([
			{ gp: 1, season: 2020 },
			{ gp: 0, season: 2021 },
			{ gp: 10, season: 2022 },
		]);

		const info = syncCollegiateEligibilityFields(p, 2022, PHASE.REGULAR_SEASON);

		assert.strictEqual(info.seasonsUsed, 3);
		assert.strictEqual(p.collegiateSeasonsUsed, 3);
		assert.strictEqual(p.collegiateEligibilityRemaining, 2);
		assert.strictEqual(p.collegiateClass, "Jr");
	});

	test("keeps pre-league seasons used when stats are empty", () => {
		const p: ReturnType<typeof makePlayer> & {
			collegiateClass?: "HS" | "Fr" | "So" | "Jr" | "Sr" | "Grad";
			collegiateEligibilityRemaining?: number;
			collegiatePreLeagueSeasonsUsed?: number;
			collegiateSeasonsUsed?: number;
		} = {
			...makePlayer([], 2020),
			collegiatePreLeagueSeasonsUsed: 3,
			collegiateSeasonsUsed: 0,
		};

		syncCollegiateEligibilityFields(p, 2023, PHASE.REGULAR_SEASON);

		assert.strictEqual(p.collegiateSeasonsUsed, 3);
		assert.strictEqual(p.collegiateEligibilityRemaining, 1);
		assert.strictEqual(p.collegiateClass, "Sr");
	});

	test("recomputes seasons used from full stats even when a stored value exists", () => {
		const p: ReturnType<typeof makePlayer> & {
			collegiateClass?: "HS" | "Fr" | "So" | "Jr" | "Sr" | "Grad";
			collegiateEligibilityRemaining?: number;
			collegiateSeasonsUsed?: number;
		} = {
			...makePlayer([
				{ gp: 1, season: 2020 },
				{ gp: 1, season: 2021 },
			]),
			collegiateSeasonsUsed: 0,
		};

		syncCollegiateEligibilityFields(p, 2021, PHASE.REGULAR_SEASON);

		assert.strictEqual(p.collegiateSeasonsUsed, 2);
		assert.strictEqual(p.collegiateEligibilityRemaining, 3);
		assert.strictEqual(p.collegiateClass, "So");
	});

	test("stores Grad for a finishing fifth-year player during the season", () => {
		const p: ReturnType<typeof makePlayer> & {
			collegiateClass?: "HS" | "Fr" | "So" | "Jr" | "Sr" | "Grad";
			collegiateEligibilityRemaining?: number;
			collegiateSeasonsUsed?: number;
		} = makePlayer([
			{ gp: 1, season: 2020 },
			{ gp: 1, season: 2021 },
			{ gp: 1, season: 2022 },
			{ gp: 1, season: 2023 },
			{ gp: 8, season: 2024 },
		]);

		syncCollegiateEligibilityFields(p, 2024, PHASE.REGULAR_SEASON);

		assert.strictEqual(p.collegiateSeasonsUsed, 5);
		assert.strictEqual(p.collegiateEligibilityRemaining, 1);
		assert.strictEqual(p.collegiateClass, "Grad");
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

	test("prefers one-year contracts in portal and re-sign phases", () => {
		assert.strictEqual(
			getCollegiatePreferredContractExp(2024, PHASE.FREE_AGENCY),
			2025,
		);
		assert.strictEqual(
			getCollegiatePreferredContractExp(2024, PHASE.RESIGN_PLAYERS),
			2025,
		);
		assert.strictEqual(
			getCollegiatePreferredContractExp(2024, PHASE.REGULAR_SEASON),
			2024,
		);
	});

	test("caps contract expiration by eligibility remaining", () => {
		const p = makePlayer([
			{ gp: 1, season: 2020 },
			{ gp: 1, season: 2021 },
			{ gp: 1, season: 2022 },
		]);

		assert.strictEqual(
			getCollegiatePortalMaxContractExp(p, 2023, PHASE.FREE_AGENCY),
			2024,
		);
	});

	test("caps contract expiration by the five-year clock", () => {
		const p = makePlayer([{ gp: 1, season: 2020 }]);

		assert.strictEqual(
			getCollegiatePortalMaxContractExp(p, 2023, PHASE.FREE_AGENCY),
			2024,
		);
		assert.strictEqual(
			getCollegiatePortalMaxContractExp(p, 2024, PHASE.FREE_AGENCY),
			undefined,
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
			{ gp: 1, season: 2020 },
			{ gp: 1, season: 2021 },
			{ gp: 1, season: 2022 },
		]);

		assert.strictEqual(
			getCollegiatePortalContractBlockReason(p, 2026, 2023, PHASE.FREE_AGENCY),
			"Contract cannot extend beyond this player's remaining eligibility (1 season).",
		);
	});

	test("blocks a four-season player after the fifth clock year", () => {
		const p = makePlayer(
			[
				{ gp: 10, season: 2023 },
				{ gp: 10, season: 2024 },
				{ gp: 10, season: 2025 },
				{ gp: 2, season: 2026 },
			],
			2023,
		);

		assert.strictEqual(
			getCollegiatePortalMaxContractExp(p, 2027, PHASE.FREE_AGENCY),
			undefined,
		);
		assert.strictEqual(
			getCollegiatePortalContractBlockReason(p, 2028, 2027, PHASE.FREE_AGENCY),
			"This player has no college eligibility remaining and cannot be signed.",
		);
	});

	test("blocks players with no college eligibility remaining", () => {
		const p = makePlayer([
			{ gp: 1, season: 2020 },
			{ gp: 1, season: 2021 },
			{ gp: 1, season: 2022 },
			{ gp: 1, season: 2023 },
			{ gp: 1, season: 2024 },
		]);

		assert.strictEqual(
			getCollegiatePortalMaxContractExp(p, 2024, PHASE.FREE_AGENCY),
			undefined,
		);
		assert.strictEqual(
			getCollegiatePortalContractBlockReason(p, 2025, 2024, PHASE.FREE_AGENCY),
			"This player has no college eligibility remaining and cannot be signed.",
		);
	});

	test("caps walk-on contracts at one season in-season", () => {
		assert.strictEqual(
			getCollegiateWalkOnMaxContractExp(2024, PHASE.REGULAR_SEASON),
			2024,
		);
	});

	test("caps walk-on contracts at one season after the trade deadline", () => {
		assert.strictEqual(
			getCollegiateWalkOnMaxContractExp(2024, PHASE.FREE_AGENCY),
			2025,
		);
	});

	test("blocks multi-year walk-on contracts when eligibility allows more", () => {
		const p = makePlayer([{ gp: 1, season: 2020 }]);

		assert.strictEqual(
			getCollegiatePortalContractBlockReason(
				p,
				2024,
				2022,
				PHASE.FREE_AGENCY,
				0,
			),
			"Walk-on ($0 NIL) contracts can only be for 1 season.",
		);
	});

	test("clamps a multi-year demand down to remaining eligibility", () => {
		const p = makePlayer([
			{ gp: 1, season: 2020 },
			{ gp: 1, season: 2021 },
			{ gp: 1, season: 2022 },
		]);

		assert.strictEqual(
			clampCollegiateContractExp(p, 2028, 2023, PHASE.FREE_AGENCY),
			2024,
		);
	});

	test("returns undefined when clamping a player with no eligibility", () => {
		const p = makePlayer([
			{ gp: 1, season: 2020 },
			{ gp: 1, season: 2021 },
			{ gp: 1, season: 2022 },
			{ gp: 1, season: 2023 },
			{ gp: 1, season: 2024 },
		]);

		assert.strictEqual(
			clampCollegiateContractExp(p, 2025, 2024, PHASE.FREE_AGENCY),
			undefined,
		);
	});

	test("clamps walk-on contracts to one season when eligibility allows more", () => {
		const p = makePlayer([{ gp: 1, season: 2020 }]);

		assert.strictEqual(
			clampCollegiateContractExp(p, 2027, 2022, PHASE.FREE_AGENCY, 0),
			2023,
		);
	});

	test("recomputes seasons used from stats when stored value is stale", () => {
		const p = {
			...makePlayer(
				[
					{ gp: 1, season: 2022 },
					{ gp: 1, season: 2023 },
					{ gp: 1, season: 2024 },
				],
				2022,
			),
			collegiateSeasonsUsed: 0,
		};

		assert.strictEqual(
			getCollegiateEligibilityInfo(p, 2024, PHASE.FREE_AGENCY)
				.eligibilityRemaining,
			2,
		);
		assert.strictEqual(
			getCollegiatePortalMaxContractExp(p, 2024, PHASE.FREE_AGENCY),
			2026,
		);
		assert.strictEqual(
			clampCollegiateContractExp(p, 2028, 2024, PHASE.FREE_AGENCY),
			2026,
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

	test("allows a preseason cut to be signed during the regular season", () => {
		const player = {
			...makePlayer([{ gp: 0, season: 2024, tid: 1 }]),
			contracts: [
				{
					endedEarly: {
						phase: PHASE.PRESEASON,
						season: 2024,
						tid: 1,
					},
				},
			],
		};
		assert.strictEqual(
			getCollegiateGhostTransferBlockReason(
				player,
				2,
				2024,
				PHASE.REGULAR_SEASON,
			),
			undefined,
		);
		assert.strictEqual(
			getCollegiateGhostTransferBlockReason(
				player,
				2,
				2024,
				PHASE.AFTER_TRADE_DEADLINE,
			),
			undefined,
		);
	});

	test("still blocks a regular-season cut before the player plays", () => {
		const player = {
			...makePlayer([{ gp: 0, season: 2024, tid: 1 }]),
			contracts: [
				{
					endedEarly: {
						phase: PHASE.REGULAR_SEASON,
						season: 2024,
						tid: 1,
					},
				},
			],
		};
		assert.strictEqual(
			getCollegiateGhostTransferBlockReason(
				player,
				2,
				2024,
				PHASE.REGULAR_SEASON,
			),
			"This player already has a roster record with another team this season and cannot be signed.",
		);
	});

	test("blocks a preseason cut who also has an in-season roster row", () => {
		const player = {
			...makePlayer([
				{ gp: 0, season: 2024, tid: 1 },
				{ gp: 0, season: 2024, tid: 3 },
			]),
			contracts: [
				{
					endedEarly: {
						phase: PHASE.PRESEASON,
						season: 2024,
						tid: 1,
					},
				},
			],
		};
		assert.strictEqual(
			getCollegiateGhostTransferBlockReason(
				player,
				2,
				2024,
				PHASE.REGULAR_SEASON,
			),
			"This player already has a roster record with another team this season and cannot be signed.",
		);
	});

	test("blocks a preseason contract end when the player has already played", () => {
		const player = {
			...makePlayer([{ gp: 1, season: 2024, tid: 1 }]),
			contracts: [
				{
					endedEarly: {
						phase: PHASE.PRESEASON,
						season: 2024,
						tid: 1,
					},
				},
			],
		};
		assert.strictEqual(
			getCollegiateGhostTransferBlockReason(
				player,
				2,
				2024,
				PHASE.REGULAR_SEASON,
			),
			"This player already has a roster record with another team this season and cannot be signed.",
		);
	});
});
