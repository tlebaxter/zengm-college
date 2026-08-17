import { isSport } from "./sportFunctions.ts";

export const SCRIMMAGE_EXTRA_POINT_NFL = 85;
export const SCRIMMAGE_TWO_POINT_CONVERSION_NFL = 98;
export const SCRIMMAGE_PAT_COLLEGE = 97;
export const SCRIMMAGE_NCAA_OT = 75;
export const TOUCHBACK_KICKOFF_COLLEGE = 25;
export const TARGETING_PENALTY_NAME = "Targeting";
export const NCAA_OT_TWO_POINT_PERIOD = 3;

export const isCollegiateFootball = (collegiateMode?: boolean) =>
	isSport("football") && collegiateMode === true;

export const getScrimmageExtraPoint = (collegiateMode?: boolean) =>
	isCollegiateFootball(collegiateMode)
		? SCRIMMAGE_PAT_COLLEGE
		: SCRIMMAGE_EXTRA_POINT_NFL;

export const getScrimmageTwoPointConversion = (collegiateMode?: boolean) =>
	isCollegiateFootball(collegiateMode)
		? SCRIMMAGE_PAT_COLLEGE
		: SCRIMMAGE_TWO_POINT_CONVERSION_NFL;

export const isNcaaOtSeriesState = (overtimeState: string | undefined) =>
	overtimeState === "ncaaFirstSeries" || overtimeState === "ncaaSecondSeries";

export const isNcaaOtTwoPointState = (overtimeState: string | undefined) =>
	overtimeState === "ncaaTwoPointFirst" ||
	overtimeState === "ncaaTwoPointSecond";

export const isNcaaOtState = (overtimeState: string | undefined) =>
	isNcaaOtSeriesState(overtimeState) ||
	isNcaaOtTwoPointState(overtimeState) ||
	overtimeState === "ncaaPeriodDone";
