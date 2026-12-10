import { getCollegiateEligibilityInfo } from "./collegiateEligibility.ts";
import { getCollegiateMarketAsk } from "./collegiateNilAsk.ts";
import {
	COLLEGIATE_ROSTER_THRESHOLDS,
	collegiatePlayerFitsProgramBucket,
	type CollegiateProgramBucket,
} from "./collegiateProgramProfile.ts";
import type { Phase } from "./types.ts";

export const HIGH_P4_ASK_DISCOUNT = 0.9;

export type CollegiateMarketSchool = {
	tid: number;
	bucket?: CollegiateProgramBucket;
	rosterCount: number;
	nilRoom: number;
	disabled?: boolean;
};

type OfferPlayer = {
	draft: {
		year: number;
	};
	highSchoolClassYear?: number;
	collegiatePreLeagueSeasonsUsed?: number;
	collegiateSeasonsUsed?: number;
	ratings?:
		| {
				ovr: number;
				pos?: string;
		  }[]
		| Record<string, unknown>;
	stats?:
		| {
				gp?: number;
				playoffs?: boolean | "combined";
				season: number;
				tid?: number;
		  }[]
		| Record<string, unknown>;
	transactions?: {
		phase?: Phase;
		season: number;
		tid: number;
		type: string;
	}[];
};

const latestRating = (p: OfferPlayer) => {
	if (!Array.isArray(p.ratings) || p.ratings.length === 0) {
		return undefined;
	}
	return p.ratings.at(-1);
};

export const getCollegiatePlayerOvr = (p: OfferPlayer) => {
	return latestRating(p)?.ovr ?? 0;
};

export const getCollegiatePlayerChartAsk = (
	p: OfferPlayer,
	season: number,
	phase: Phase,
	maxContract: number,
) => {
	const rating = latestRating(p);
	return getCollegiateMarketAsk({
		ovr: rating?.ovr ?? 0,
		pos: rating?.pos,
		eligibilityRemaining: getCollegiateEligibilityInfo(p, season, phase)
			.eligibilityRemaining,
		maxContract,
	});
};

// Extra dollars on the chart, added to the decayed ask, while a lower school
// is trying to pull a player who still has a bidder at his own level.
export const getCollegiateDropDownAddOn = (gap: number, chartAsk: number) => {
	if (gap <= 0 || chartAsk <= 0) {
		return 0;
	}
	if (gap <= 8) {
		return chartAsk * 0.5;
	}
	if (gap <= 20) {
		return chartAsk;
	}
	return chartAsk * 1.75;
};

export const getCollegiateLevelOffer = ({
	decayedAsk,
	chartAsk,
	bucket,
	ovr,
	fittingBidder,
	maxContract,
	staying = false,
	walkOn = false,
}: {
	decayedAsk: number;
	chartAsk: number;
	bucket: CollegiateProgramBucket | undefined;
	ovr: number;
	fittingBidder: boolean;
	maxContract: number;
	staying?: boolean;
	walkOn?: boolean;
}) => {
	let offer = decayedAsk;
	const fits =
		bucket !== undefined && collegiatePlayerFitsProgramBucket(ovr, bucket);

	if (!staying && bucket !== undefined && !fits && fittingBidder) {
		const gap = ovr - COLLEGIATE_ROSTER_THRESHOLDS[bucket].allTimeGreat;
		offer = decayedAsk + getCollegiateDropDownAddOn(gap, chartAsk);
	} else if (walkOn) {
		offer = 0;
	} else if (fits && bucket === "highP4") {
		offer = decayedAsk * HIGH_P4_ASK_DISCOUNT;
	}

	if (offer < 0) {
		offer = 0;
	}
	if (offer > maxContract) {
		offer = maxContract;
	}
	return offer;
};

// What a school at his level would have to have left to still be a real bidder.
// Uses the chart, not the decayed ask, so a collapsed $0 ask does not turn an
// empty pool into a market.
export const getCollegiateBidderPrice = (
	chartAsk: number,
	bucket: CollegiateProgramBucket,
	ovr: number,
	maxContract: number,
) => {
	return getCollegiateLevelOffer({
		decayedAsk: chartAsk,
		chartAsk,
		bucket,
		ovr,
		fittingBidder: false,
		maxContract,
	});
};

export const hasCollegiateFittingBidder = (
	schools: readonly CollegiateMarketSchool[],
	ovr: number,
	chartAsk: number,
	maxContract: number,
	maxRosterSize: number,
	exceptTid?: number,
) => {
	return schools.some((school) => {
		if (school.disabled || school.bucket === undefined) {
			return false;
		}
		if (exceptTid !== undefined && school.tid === exceptTid) {
			return false;
		}
		if (school.rosterCount >= maxRosterSize) {
			return false;
		}
		if (!collegiatePlayerFitsProgramBucket(ovr, school.bucket)) {
			return false;
		}
		const price = getCollegiateBidderPrice(
			chartAsk,
			school.bucket,
			ovr,
			maxContract,
		);
		return school.nilRoom >= price;
	});
};
