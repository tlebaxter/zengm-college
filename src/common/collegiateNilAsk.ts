import { COLLEGIATE_ROSTER_THRESHOLDS } from "./collegiateProgramProfile.ts";

export const COLLEGIATE_NIL_MAX_CONTRACT = 12000;
export const COLLEGIATE_NIL_RETENTION_MULTIPLIER = 0.7;
export const COLLEGIATE_NIL_CONTRACT_LENGTH_GROWTH = 1.8;

const P4_BANDS = COLLEGIATE_ROSTER_THRESHOLDS.highP4;

type NilAskAnchor = {
	ovr: number;
	amount: number;
};

// Thousands of dollars. Log-space interpolation between these P4-absolute bands.
const OVR_ANCHORS: readonly NilAskAnchor[] = [
	{ ovr: 25, amount: 5 },
	{ ovr: P4_BANDS.rolePlayer, amount: 30 },
	{ ovr: P4_BANDS.starter, amount: 722 },
	{ ovr: P4_BANDS.allLeague, amount: 1778 },
	{ ovr: P4_BANDS.mvpCandidate, amount: 3333 },
	{ ovr: P4_BANDS.allTimeGreat, amount: 5000 },
	{ ovr: 90, amount: COLLEGIATE_NIL_MAX_CONTRACT },
];

export type CollegiateMarketAskInput = {
	ovr: number;
	pos?: string;
	eligibilityRemaining?: number;
	maxContract?: number;
	retention?: boolean;
};

const ROLE_PLAYER_ANCHOR = OVR_ANCHORS[1]!;

// Inside the spots a school pays for, a one-year ask stays a walk-on until the
// chart's base amount, before position multipliers, reaches the role-player anchor.
export const isCollegiateNilChartBaseSubstantial = (ovr: number) => {
	return interpolateOvrAmount(ovr) >= ROLE_PLAYER_ANCHOR.amount;
};

const interpolateOvrAmount = (ovr: number) => {
	const first = OVR_ANCHORS[0]!;
	const lastAnchor = OVR_ANCHORS.at(-1)!;
	if (ovr < first.ovr) {
		return 0;
	}
	if (ovr >= lastAnchor.ovr) {
		return lastAnchor.amount;
	}

	for (let i = 0; i < OVR_ANCHORS.length - 1; i++) {
		const lower = OVR_ANCHORS[i]!;
		const upper = OVR_ANCHORS[i + 1]!;
		if (ovr > upper.ovr) {
			continue;
		}
		if (ovr === lower.ovr) {
			return lower.amount;
		}
		if (ovr === upper.ovr) {
			return upper.amount;
		}

		const t = (ovr - lower.ovr) / (upper.ovr - lower.ovr);
		const logAmount =
			Math.log(lower.amount) +
			t * (Math.log(upper.amount) - Math.log(lower.amount));
		return Math.exp(logAmount);
	}

	return lastAnchor.amount;
};

export const getCollegiateNilPositionMultiplier = (
	pos: string | undefined,
	ovr: number,
) => {
	if (pos === "QB") {
		return 1.8;
	}
	if (pos === "WR" || pos === "OL") {
		return 1.2;
	}
	if (pos === "RB") {
		return 0.55;
	}
	if (pos === "K" || pos === "P") {
		return ovr >= P4_BANDS.allLeague ? 0.15 : 0;
	}
	return 1;
};

export const getCollegiateNilOneYearMultiplier = (
	ovr: number,
	eligibilityRemaining: number | undefined,
) => {
	if (eligibilityRemaining !== 1) {
		return 1;
	}
	if (ovr >= P4_BANDS.allLeague) {
		return 1.1;
	}
	if (ovr >= P4_BANDS.starter) {
		return 1;
	}
	return 0.25;
};

// Negotiation: a typical returner (stay score around 5) asks 0.9 times his market
// demand. Loyal players can ask 0.75. A money-first player who does not want to
// stay can ask 1.15. Roster generation passes no score and keeps the flat 30% cut.
export const getCollegiateNilRetentionMultiplier = (options?: {
	stayScore: number;
	moneyFirst?: boolean;
}) => {
	if (!options) {
		return COLLEGIATE_NIL_RETENTION_MULTIPLIER;
	}

	const fromStay = 0.9 - 0.03 * (options.stayScore - 5);
	const withMoney = options.moneyFirst ? fromStay + 0.15 : fromStay;
	return Math.min(1.15, Math.max(0.75, withMoney));
};

export const getCollegiateNilContractLengthMultiplier = (years: number) => {
	if (years <= 1) {
		return 1;
	}
	return COLLEGIATE_NIL_CONTRACT_LENGTH_GROWTH ** (years - 1);
};

export const getCollegiateMarketAsk = ({
	ovr,
	pos,
	eligibilityRemaining,
	maxContract = COLLEGIATE_NIL_MAX_CONTRACT,
	retention = false,
}: CollegiateMarketAskInput) => {
	const baseAmount = interpolateOvrAmount(ovr);
	if (baseAmount <= 0) {
		return 0;
	}

	const positionMultiplier = getCollegiateNilPositionMultiplier(pos, ovr);
	if (positionMultiplier <= 0) {
		return 0;
	}

	const oneYearMultiplier = getCollegiateNilOneYearMultiplier(
		ovr,
		eligibilityRemaining,
	);
	if (oneYearMultiplier <= 0) {
		return 0;
	}

	const retentionMultiplier = retention
		? getCollegiateNilRetentionMultiplier()
		: 1;

	return Math.min(
		maxContract,
		baseAmount * positionMultiplier * oneYearMultiplier * retentionMultiplier,
	);
};
