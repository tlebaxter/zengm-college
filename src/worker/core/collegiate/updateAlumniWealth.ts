import type { TeamSeasonWithoutKey } from "../../../common/types.ts";

export const MAX_ANNUAL_ALUMNI_MOVE = 1;
export const ALUMNI_SUCCESS_HISTORY_LENGTH = 10;

const ALUMNI_SUCCESS_WEIGHTS = [
	0.14, 0.13, 0.12, 0.11, 0.1, 0.09, 0.08, 0.07, 0.08, 0.08,
];

type UpdateAlumniWealthInput = Pick<
	TeamSeasonWithoutKey,
	"alumniWealth" | "alumniWealthBaseline" | "historyAlumniSuccess"
> & {
	seasonScore: number;
	initialAlumniWealth: number;
};

export type AlumniWealthUpdate = {
	alumniWealth: number;
	alumniWealthBaseline: number;
	historyAlumniSuccess: number[];
	longRunSuccess: number;
};

const bound = (value: number, min: number, max: number) =>
	Math.max(min, Math.min(max, value));

const weightedAverage = (values: number[]) => {
	if (values.length === 0) {
		return 50;
	}

	const weights = ALUMNI_SUCCESS_WEIGHTS.slice(0, values.length);
	const weightSum = weights.reduce((sum, weight) => sum + weight, 0);

	return (
		values.reduce((sum, value, i) => sum + value * weights[i]!, 0) / weightSum
	);
};

export const updateAlumniWealth = ({
	alumniWealth,
	alumniWealthBaseline,
	historyAlumniSuccess,
	initialAlumniWealth,
	seasonScore,
}: UpdateAlumniWealthInput): AlumniWealthUpdate => {
	const nextHistory = [
		bound(seasonScore, 0, 100),
		...(historyAlumniSuccess ?? []),
	].slice(0, ALUMNI_SUCCESS_HISTORY_LENGTH);

	const baseline = alumniWealthBaseline ?? initialAlumniWealth;
	const longRunSuccess = weightedAverage(nextHistory);
	const target = bound(baseline + (longRunSuccess - 50) * 0.15, 10, 100);
	const current = alumniWealth ?? baseline;
	const annualMove = bound(
		target - current,
		-MAX_ANNUAL_ALUMNI_MOVE,
		MAX_ANNUAL_ALUMNI_MOVE,
	);

	return {
		alumniWealth: bound(current + annualMove, 10, 100),
		alumniWealthBaseline: baseline,
		historyAlumniSuccess: nextHistory,
		longRunSuccess,
	};
};
