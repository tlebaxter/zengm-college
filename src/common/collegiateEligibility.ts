import { PHASE } from "./constants.ts";
import { getCollegiateNilContractLengthMultiplier } from "./collegiateNilAsk.ts";
import type { Phase } from "./types.ts";

export const COLLEGIATE_ELIGIBILITY_SEASONS = 5;
export const COLLEGIATE_ELIGIBILITY_CLOCK_YEARS = 5;
export const COLLEGIATE_SEASON_GAMES_PLAYED_THRESHOLD = 1;

type CollegiateStatsRow = {
	gp?: number;
	playoffs?: boolean | "combined";
	season: number;
	tid?: number;
};

type CollegiateRosterTransaction = {
	phase?: Phase;
	season: number;
	tid: number;
	type: string;
};

type CollegiateEndedContract = {
	endedEarly?: {
		phase: Phase;
		season: number;
		tid?: number;
	};
};

type CollegiateEligibilityInput = {
	draft: {
		year: number;
	};
	highSchoolClassYear?: number;
	collegiatePreLeagueSeasonsUsed?: number;
	collegiateSeasonsUsed?: number;
	contracts?: readonly CollegiateEndedContract[];
	stats?: readonly CollegiateStatsRow[] | Record<string, unknown>;
	transactions?: readonly CollegiateRosterTransaction[];
};

export type CollegiateClass = "HS" | "Fr" | "So" | "Jr" | "Sr" | "Grad";

const ELIGIBILITY_REMAINING_BY_CLASS: Record<CollegiateClass, number> = {
	HS: 5,
	Fr: 4,
	So: 3,
	Jr: 2,
	Sr: 1,
	Grad: 1,
};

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
	const preLeagueSeasonsUsed =
		typeof p.collegiatePreLeagueSeasonsUsed === "number"
			? p.collegiatePreLeagueSeasonsUsed
			: 0;
	return preLeagueSeasonsUsed + seasonsUsed;
};

export const isCollegiateStubStatsRow = (row: object) => {
	return !Object.hasOwn(row, "min");
};

const getResolvedCollegiateSeasonsUsed = (
	p: CollegiateEligibilityInput,
	season: number,
) => {
	if (Array.isArray(p.stats)) {
		return getCollegiateSeasonsUsed(p, season);
	}
	if (typeof p.collegiateSeasonsUsed === "number") {
		return p.collegiateSeasonsUsed;
	}
	return getCollegiateSeasonsUsed(p, season);
};

const getClassYear = (p: CollegiateEligibilityInput) =>
	p.highSchoolClassYear ?? p.draft.year;

const isRosterStatsRow = (row: CollegiateStatsRow) => {
	if (row.playoffs) {
		return false;
	}
	return row.tid === undefined || row.tid >= 0;
};

const rosterSeasonForSigning = (season: number, phase?: Phase) => {
	if (phase === undefined) {
		return season;
	}
	return phase > PHASE.AFTER_TRADE_DEADLINE ? season + 1 : season;
};

const hasRosterSeason = (p: CollegiateEligibilityInput, season: number) => {
	for (const row of getCollegiateStatsRows(p.stats)) {
		if (row.season === season && isRosterStatsRow(row)) {
			return true;
		}
	}

	for (const transaction of p.transactions ?? []) {
		if (
			transaction.type !== "freeAgent" &&
			transaction.type !== "draft" &&
			transaction.type !== "godMode"
		) {
			continue;
		}
		if (transaction.tid < 0) {
			continue;
		}
		if (
			rosterSeasonForSigning(transaction.season, transaction.phase) === season
		) {
			return true;
		}
	}

	return false;
};

// Pre-league seasons, or a roster season in the high-school class year, mean
// college started that year. A later signing does not rewrite the class year.
const wasEnrolledAtClassYear = (
	p: CollegiateEligibilityInput,
	season: number,
) => {
	const classYear = getClassYear(p);
	if (
		typeof p.collegiatePreLeagueSeasonsUsed === "number" &&
		p.collegiatePreLeagueSeasonsUsed > 0
	) {
		return true;
	}
	if (classYear > season) {
		return false;
	}
	return hasRosterSeason(p, classYear);
};

// A signing-class recruit who never rostered in the class year starts college
// the next season. The portal year stays HS and does not spend a clock year.
const getCollegeClockStart = (
	p: CollegiateEligibilityInput,
	season: number,
) => {
	const classYear = getClassYear(p);
	if (
		p.highSchoolClassYear !== undefined &&
		!wasEnrolledAtClassYear(p, season)
	) {
		return classYear + 1;
	}
	return classYear;
};

export const isCollegiateHsRecruit = (
	p: CollegiateEligibilityInput,
	season: number,
) => {
	const classYear = getClassYear(p);
	if (wasEnrolledAtClassYear(p, season)) {
		return false;
	}
	const seasonsUsed = getResolvedCollegiateSeasonsUsed(p, season);
	return classYear === season && seasonsUsed === 0;
};

export const isCollegiateInSeasonPhase = (phase: Phase) =>
	phase >= PHASE.REGULAR_SEASON && phase <= PHASE.PLAYOFFS;

const isCollegiatePostRolloverPhase = (phase: Phase) =>
	phase >= PHASE.PRESEASON && phase <= PHASE.AFTER_TRADE_DEADLINE;

export const getCollegiateEligibilityInfo = (
	p: CollegiateEligibilityInput,
	season: number,
	phase?: Phase,
) => {
	const clockStart = getCollegeClockStart(p, season);
	const currentGamesPlayed = getCollegiateGamesPlayed(
		getCollegiateStatsRows(p.stats),
		season,
	);
	const playedCurrent =
		currentGamesPlayed >= COLLEGIATE_SEASON_GAMES_PLAYED_THRESHOLD;
	const completedYears = Math.max(0, season - clockStart);
	const seasonIsOver = phase !== undefined && phase > PHASE.PLAYOFFS;
	const burnCurrentSit =
		!playedCurrent && seasonIsOver && hasRosterSeason(p, season);
	const seasonsUsed = Math.max(
		getResolvedCollegiateSeasonsUsed(p, season),
		completedYears + (playedCurrent || burnCurrentSit ? 1 : 0),
	);
	const seasonsSinceDraft = Math.max(0, season - clockStart);
	const consumeCompletedClockYear =
		(phase === undefined ||
			(!isCollegiateInSeasonPhase(phase) &&
				!isCollegiatePostRolloverPhase(phase))) &&
		season > clockStart &&
		!isCollegiateHsRecruit(p, season);
	const effectiveClockYears =
		seasonsSinceDraft + (consumeCompletedClockYear ? 1 : 0);
	const clockExpired =
		effectiveClockYears >= COLLEGIATE_ELIGIBILITY_CLOCK_YEARS;
	const usedFinalSeasonThisYear =
		seasonsUsed >= COLLEGIATE_ELIGIBILITY_SEASONS &&
		currentGamesPlayed >= COLLEGIATE_SEASON_GAMES_PLAYED_THRESHOLD;
	const delayGraduation =
		phase !== undefined &&
		isCollegiateInSeasonPhase(phase) &&
		usedFinalSeasonThisYear &&
		!clockExpired;
	const outOfEligibility =
		!delayGraduation &&
		(seasonsUsed >= COLLEGIATE_ELIGIBILITY_SEASONS || clockExpired);
	const classes: readonly CollegiateClass[] = ["Fr", "So", "Jr", "Sr", "Grad"];
	const classIndex = seasonsUsed > 0 ? seasonsUsed - 1 : 0;
	const yearInSchool = Math.max(0, season - clockStart);
	const enrolledAtClassYear = wasEnrolledAtClassYear(p, season);
	const classFollowsCollegeStart =
		enrolledAtClassYear || p.highSchoolClassYear !== undefined;
	const collegiateClass = outOfEligibility
		? "Grad"
		: !enrolledAtClassYear && isCollegiateHsRecruit(p, season)
			? "HS"
			: classFollowsCollegeStart
				? classes[Math.min(yearInSchool, classes.length - 1)]!
				: classes[Math.min(classIndex, classes.length - 1)]!;
	const eligibilityRemaining = outOfEligibility
		? 0
		: ELIGIBILITY_REMAINING_BY_CLASS[collegiateClass];

	return {
		clockExpired,
		collegiateClass,
		currentGamesPlayed,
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
	phase?: Phase,
) => {
	const eligibilityInfo = getCollegiateEligibilityInfo(
		Array.isArray(p.stats)
			? {
					...p,
					collegiateSeasonsUsed: getCollegiateSeasonsUsed(p, season),
				}
			: p,
		season,
		phase,
	);
	p.collegiateSeasonsUsed = eligibilityInfo.seasonsUsed;
	p.collegiateEligibilityRemaining = eligibilityInfo.eligibilityRemaining;
	p.collegiateClass = eligibilityInfo.collegiateClass;
	return eligibilityInfo;
};

export const getCollegiateContractStartSeason = (
	season: number,
	phase: Phase,
) => {
	return phase > PHASE.AFTER_TRADE_DEADLINE ? season + 1 : season;
};

export const getCollegiatePreferredContractExp = (
	season: number,
	phase: Phase,
) => {
	return getCollegiateContractStartSeason(season, phase);
};

// A two-year deal costs 1.8x per year. Offer it only when the school is betting
// that a young player at a hard-to-replace spot becomes more than he is today.
export const shouldOfferCollegiateDevelopmentDeal = (input: {
	collegiateClass: CollegiateClass;
	ovr: number;
	pos: string;
	pot: number;
}) => {
	if (input.pot < input.ovr + 10) {
		return false;
	}
	if (input.ovr >= 75) {
		return false;
	}
	if (input.collegiateClass !== "Fr" && input.collegiateClass !== "So") {
		return false;
	}
	return (
		input.pos === "QB" ||
		input.pos === "OL" ||
		input.pos === "TE" ||
		input.pos === "DL"
	);
};

export const getCollegiateDevelopmentContract = (input: {
	amount: number;
	collegiateClass: CollegiateClass;
	exp: number;
	maxAmount: number;
	ovr: number;
	pos: string;
	pot: number;
}) => {
	if (!shouldOfferCollegiateDevelopmentDeal(input)) {
		return {
			amount: input.amount,
			exp: input.exp,
		};
	}

	return {
		amount: Math.min(
			input.maxAmount,
			Math.round(input.amount * getCollegiateNilContractLengthMultiplier(2)),
		),
		exp: input.exp + 1,
	};
};

export const COLLEGIATE_WALK_ON_MAX_CONTRACT_LENGTH = 1;

export const getCollegiateWalkOnMaxContractExp = (
	season: number,
	phase: Phase,
) => {
	return (
		getCollegiateContractStartSeason(season, phase) +
		COLLEGIATE_WALK_ON_MAX_CONTRACT_LENGTH -
		1
	);
};

export const getCollegiatePortalMaxContractExp = (
	p: CollegiateEligibilityInput,
	season: number,
	phase: Phase,
) => {
	const eligibilityInfo = getCollegiateEligibilityInfo(p, season, phase);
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

export const clampCollegiateContractExp = (
	p: CollegiateEligibilityInput,
	exp: number,
	season: number,
	phase: Phase,
	amount?: number,
) => {
	const contractStart = getCollegiateContractStartSeason(season, phase);
	const eligibilityMaxExp = getCollegiatePortalMaxContractExp(p, season, phase);
	if (eligibilityMaxExp === undefined) {
		return;
	}

	const walkOnMaxExp =
		amount === 0 ? getCollegiateWalkOnMaxContractExp(season, phase) : undefined;
	const maxExp =
		walkOnMaxExp === undefined
			? eligibilityMaxExp
			: Math.min(eligibilityMaxExp, walkOnMaxExp);
	const clampedExp = Math.min(exp, maxExp);
	if (clampedExp < contractStart) {
		return;
	}

	return clampedExp;
};

export const getCollegiatePortalContractBlockReason = (
	p: CollegiateEligibilityInput,
	exp: number,
	season: number,
	phase: Phase,
	amount?: number,
) => {
	const contractStart = getCollegiateContractStartSeason(season, phase);
	if (exp < contractStart) {
		return "Contract cannot cover a season before the current college season.";
	}

	const eligibilityMaxExp = getCollegiatePortalMaxContractExp(p, season, phase);
	if (eligibilityMaxExp === undefined) {
		return "This player has no college eligibility remaining and cannot be signed.";
	}

	const walkOnMaxExp =
		amount === 0 ? getCollegiateWalkOnMaxContractExp(season, phase) : undefined;
	const maxExp =
		walkOnMaxExp === undefined
			? eligibilityMaxExp
			: Math.min(eligibilityMaxExp, walkOnMaxExp);

	if (exp > maxExp) {
		if (
			walkOnMaxExp !== undefined &&
			exp > walkOnMaxExp &&
			exp <= eligibilityMaxExp
		) {
			return "Walk-on ($0 NIL) contracts can only be for 1 season.";
		}

		const seasons = maxExp - contractStart + 1;
		return `Contract cannot extend beyond this player's remaining eligibility (${seasons} ${seasons === 1 ? "season" : "seasons"}).`;
	}
};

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

// A preseason release writes a 0-game roster row so the year still counts, and
// records the cut on the contract. That row is not a season already played.
const isPreseasonCutRosterRow = (
	p: CollegiateEligibilityInput,
	row: CollegiateStatsRow,
) => {
	if ((row.gp ?? 0) > 0 || typeof row.tid !== "number") {
		return false;
	}

	return (p.contracts ?? []).some(
		(contract) =>
			contract.endedEarly?.season === row.season &&
			contract.endedEarly.phase === PHASE.PRESEASON &&
			contract.endedEarly.tid === row.tid,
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

	const hasBlockingRosterRecord = getCollegiateStatsRows(p.stats).some(
		(row) =>
			row.season === season &&
			!row.playoffs &&
			typeof row.tid === "number" &&
			row.tid !== signingTid &&
			!isPreseasonCutRosterRow(p, row),
	);
	if (!hasBlockingRosterRecord) {
		return;
	}

	return "This player already has a roster record with another team this season and cannot be signed.";
};
