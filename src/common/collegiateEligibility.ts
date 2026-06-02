import { PHASE } from "./constants.ts";
import type { Phase } from "./types.ts";

export const COLLEGIATE_ELIGIBILITY_SEASONS = 4;
export const COLLEGIATE_ELIGIBILITY_CLOCK_YEARS = 5;
export const COLLEGIATE_SEASON_GAMES_PLAYED_THRESHOLD = 4;

type CollegiateStatsRow = {
	gp?: number;
	playoffs?: boolean;
	season: number;
	tid?: number;
};

type CollegiateEligibilityInput = {
	draft: {
		year: number;
	};
	highSchoolClassYear?: number;
	collegiateSeasonsUsed?: number;
	stats?: readonly CollegiateStatsRow[] | Record<string, unknown>;
};

export type CollegiateClass = "HS" | "Fr" | "So" | "Jr" | "Sr" | "Grad";

type CollegiateEligibilityFields = {
	collegiateClass?: CollegiateClass;
	collegiateEligibilityRemaining?: number;
	collegiateSeasonsUsed?: number;
};

const getCollegiateStatsRows = (
	stats: CollegiateEligibilityInput["stats"],
): readonly CollegiateStatsRow[] => {
	return Array.isArray(stats) ? stats : [];
};

export const getCollegiateGamesPlayed = (
	stats: readonly CollegiateStatsRow[] | undefined,
	season: number,
) => {
	let gamesPlayed = 0;
	for (const row of stats ?? []) {
		if (row.season === season && !row.playoffs) {
			gamesPlayed += row.gp ?? 0;
		}
	}
	return gamesPlayed;
};

export const getCollegiateSeasonsUsed = (
	p: CollegiateEligibilityInput,
	season: number,
) => {
	const gamesPlayedBySeason = new Map<number, number>();
	for (const row of getCollegiateStatsRows(p.stats)) {
		if (row.season <= season && !row.playoffs) {
			gamesPlayedBySeason.set(
				row.season,
				(gamesPlayedBySeason.get(row.season) ?? 0) + (row.gp ?? 0),
			);
		}
	}

	let seasonsUsed = 0;
	for (const gamesPlayed of gamesPlayedBySeason.values()) {
		if (gamesPlayed >= COLLEGIATE_SEASON_GAMES_PLAYED_THRESHOLD) {
			seasonsUsed += 1;
		}
	}
	return seasonsUsed;
};

export const isCollegiateHsRecruit = (
	p: CollegiateEligibilityInput,
	season: number,
) => {
	const classYear = p.highSchoolClassYear ?? p.draft.year;
	const seasonsUsed =
		typeof p.collegiateSeasonsUsed === "number"
			? p.collegiateSeasonsUsed
			: getCollegiateSeasonsUsed(p, season);
	return classYear === season && seasonsUsed === 0;
};

export const getCollegiateEligibilityInfo = (
	p: CollegiateEligibilityInput,
	season: number,
) => {
	const seasonsUsed =
		typeof p.collegiateSeasonsUsed === "number"
			? p.collegiateSeasonsUsed
			: getCollegiateSeasonsUsed(p, season);
	const classYear = p.highSchoolClassYear ?? p.draft.year;
	const seasonsSinceDraft = season - classYear;
	const clockExpired = seasonsSinceDraft >= COLLEGIATE_ELIGIBILITY_CLOCK_YEARS;
	const outOfEligibility =
		seasonsUsed >= COLLEGIATE_ELIGIBILITY_SEASONS || clockExpired;
	const classes: readonly CollegiateClass[] = ["Fr", "So", "Jr", "Sr"];
	const collegiateClass = outOfEligibility
		? "Grad"
		: isCollegiateHsRecruit(p, season)
			? "HS"
			: classes[Math.min(seasonsUsed, classes.length - 1)]!;
	const seasonsBasedRemaining = Math.max(
		0,
		COLLEGIATE_ELIGIBILITY_SEASONS - seasonsUsed,
	);
	const clockEligibilityRemaining =
		COLLEGIATE_ELIGIBILITY_CLOCK_YEARS - seasonsSinceDraft;
	const eligibilityRemaining = Math.max(
		0,
		Math.min(seasonsBasedRemaining, clockEligibilityRemaining),
	);

	return {
		clockExpired,
		collegiateClass,
		currentGamesPlayed: getCollegiateGamesPlayed(
			getCollegiateStatsRows(p.stats),
			season,
		),
		eligibilityRemaining,
		outOfEligibility,
		seasonsSinceDraft,
		seasonsUsed,
	};
};

export const syncCollegiateEligibilityFields = <
	T extends CollegiateEligibilityInput & CollegiateEligibilityFields,
>(
	p: T,
	season: number,
) => {
	const eligibilityInfo = getCollegiateEligibilityInfo(
		Array.isArray(p.stats)
			? {
					...p,
					collegiateSeasonsUsed: getCollegiateSeasonsUsed(p, season),
				}
			: p,
		season,
	);
	p.collegiateSeasonsUsed = eligibilityInfo.seasonsUsed;
	p.collegiateEligibilityRemaining = eligibilityInfo.eligibilityRemaining;
	p.collegiateClass = eligibilityInfo.collegiateClass;
	return eligibilityInfo;
};

export const shouldPreserveCollegiateEligibility = (
	p: CollegiateEligibilityInput,
	season: number,
) => {
	const eligibilityInfo = getCollegiateEligibilityInfo(p, season);
	return (
		!eligibilityInfo.outOfEligibility &&
		eligibilityInfo.currentGamesPlayed <
			COLLEGIATE_SEASON_GAMES_PLAYED_THRESHOLD
	);
};

export const getCollegiateContractStartSeason = (
	season: number,
	phase: Phase,
) => {
	return phase > PHASE.AFTER_TRADE_DEADLINE ? season + 1 : season;
};

export const getCollegiatePortalMaxContractExp = (
	p: CollegiateEligibilityInput,
	season: number,
	phase: Phase,
) => {
	const eligibilityInfo = getCollegiateEligibilityInfo(p, season);
	if (eligibilityInfo.outOfEligibility) {
		return;
	}

	if (eligibilityInfo.eligibilityRemaining <= 0) {
		return;
	}

	return (
		getCollegiateContractStartSeason(season, phase) +
		eligibilityInfo.eligibilityRemaining -
		1
	);
};

export const getCollegiatePortalContractBlockReason = (
	p: CollegiateEligibilityInput,
	exp: number,
	season: number,
	phase: Phase,
) => {
	const contractStart = getCollegiateContractStartSeason(season, phase);
	if (exp < contractStart) {
		return "Contract cannot cover a season before the current college season.";
	}

	const maxExp = getCollegiatePortalMaxContractExp(p, season, phase);
	if (maxExp === undefined) {
		return "This player has no college eligibility remaining and cannot be signed.";
	}

	if (exp > maxExp) {
		const seasons = maxExp - contractStart + 1;
		return `Contract cannot extend beyond this player's remaining eligibility (${seasons} ${seasons === 1 ? "season" : "seasons"}).`;
	}
};

export const isCollegiateInSeasonPhase = (phase: Phase) =>
	phase <= PHASE.PLAYOFFS;

export const hasCollegiateSeasonStatsWithOtherTeam = (
	p: CollegiateEligibilityInput,
	signingTid: number,
	season: number,
) => {
	return getCollegiateStatsRows(p.stats).some(
		(row) =>
			row.season === season &&
			!row.playoffs &&
			typeof row.tid === "number" &&
			row.tid !== signingTid,
	);
};

export const isCollegiateSeniorBowlEligible = (
	p: CollegiateEligibilityInput,
	season: number,
) => {
	const eligibilityInfo = getCollegiateEligibilityInfo(p, season);
	const { collegiateClass } = eligibilityInfo;

	if (collegiateClass !== "Sr" && collegiateClass !== "Grad") {
		return false;
	}

	return (
		eligibilityInfo.outOfEligibility ||
		eligibilityInfo.eligibilityRemaining <= 1
	);
};

export const getCollegiateGhostTransferBlockReason = (
	p: CollegiateEligibilityInput,
	signingTid: number,
	season: number,
	phase: Phase,
) => {
	if (!isCollegiateInSeasonPhase(phase)) {
		return;
	}

	if (!hasCollegiateSeasonStatsWithOtherTeam(p, signingTid, season)) {
		return;
	}

	return "This player already has a roster record with another team this season and cannot be signed.";
};
