export const COLLEGIATE_ELIGIBILITY_SEASONS = 4;
export const COLLEGIATE_ELIGIBILITY_CLOCK_YEARS = 5;
export const COLLEGIATE_SEASON_GAMES_PLAYED_THRESHOLD = 4;

type CollegiateStatsRow = {
	gp?: number;
	playoffs?: boolean;
	season: number;
};

type CollegiateEligibilityInput = {
	draft: {
		year: number;
	};
	highSchoolClassYear?: number;
	stats?: readonly CollegiateStatsRow[];
};

export type CollegiateClass = "Fr" | "So" | "Jr" | "Sr" | "Grad";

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
	for (const row of p.stats ?? []) {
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

export const getCollegiateEligibilityInfo = (
	p: CollegiateEligibilityInput,
	season: number,
) => {
	const seasonsUsed = getCollegiateSeasonsUsed(p, season);
	const classYear = p.highSchoolClassYear ?? p.draft.year;
	const seasonsSinceDraft = season - classYear;
	const clockExpired = seasonsSinceDraft >= COLLEGIATE_ELIGIBILITY_CLOCK_YEARS;
	const outOfEligibility =
		seasonsUsed >= COLLEGIATE_ELIGIBILITY_SEASONS || clockExpired;
	const classes: readonly CollegiateClass[] = ["Fr", "So", "Jr", "Sr"];
	const collegiateClass = outOfEligibility
		? "Grad"
		: classes[Math.min(seasonsUsed, classes.length - 1)]!;

	return {
		clockExpired,
		collegiateClass,
		currentGamesPlayed: getCollegiateGamesPlayed(p.stats, season),
		eligibilityRemaining: Math.max(
			0,
			COLLEGIATE_ELIGIBILITY_SEASONS - seasonsUsed,
		),
		outOfEligibility,
		seasonsSinceDraft,
		seasonsUsed,
	};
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
