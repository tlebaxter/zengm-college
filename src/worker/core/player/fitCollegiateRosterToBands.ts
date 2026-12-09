import type { RosterThresholds } from "../../../common/collegiateProgramProfile.ts";
import { orderBy } from "../../../common/utils.ts";
import ovr from "./ovr.football.ts";

type BandRatings = {
	ovr: number;
	ovrs?: Record<string, number>;
	pos: string;
	pot: number;
	[key: string]: unknown;
};

type BandPlayer = {
	collegePeakOvr?: number;
	ratings: BandRatings[];
};

const SKIP_RATING_KEYS = new Set([
	"fuzz",
	"hgt",
	"injuryIndex",
	"ovr",
	"pos",
	"pot",
	"season",
	"skills",
]);

const boundRating = (value: number) => Math.max(0, Math.min(100, value));

export const collegiateRosterTargetOvr = (
	rank: number,
	count: number,
	thresholds: RosterThresholds,
) => {
	if (count <= 1) {
		return thresholds.allTimeGreat;
	}

	const t = rank / (count - 1);
	const floor = Math.max(12, thresholds.rolePlayer - 28);
	if (t <= 0.02) {
		return thresholds.allTimeGreat;
	}
	if (t <= 0.08) {
		return thresholds.mvpCandidate;
	}
	if (t <= 0.25) {
		const u = (t - 0.08) / 0.17;
		return Math.round(
			thresholds.mvpCandidate +
				u * (thresholds.allLeague - thresholds.mvpCandidate),
		);
	}
	if (t <= 0.45) {
		const u = (t - 0.25) / 0.2;
		return Math.round(
			thresholds.allLeague + u * (thresholds.starter - thresholds.allLeague),
		);
	}

	const u = (t - 0.45) / 0.55;
	return Math.round(
		thresholds.rolePlayer + u * (floor - thresholds.rolePlayer),
	);
};

const ratingOvr = (ratings: BandRatings) => {
	return ovr(ratings as unknown as Parameters<typeof ovr>[0]);
};

const applyBump = (ratings: BandRatings, bump: number) => {
	for (const key of Object.keys(ratings)) {
		if (SKIP_RATING_KEYS.has(key)) {
			continue;
		}
		const current = ratings[key];
		if (typeof current === "number") {
			ratings[key] = boundRating(current + bump);
		}
	}
};

const ovrAfterBump = (ratings: BandRatings, bump: number) => {
	const copy: BandRatings = { ...ratings, ovrs: undefined };
	applyBump(copy, bump);
	return ratingOvr(copy);
};

const bumpToTarget = (ratings: BandRatings, target: number) => {
	let low = -80;
	let high = 80;
	let bestBump = 0;
	let bestDistance = Math.abs(ratingOvr(ratings) - target);
	for (let i = 0; i < 12; i++) {
		const mid = (low + high) / 2;
		const next = ovrAfterBump(ratings, mid);
		const distance = Math.abs(next - target);
		if (distance < bestDistance) {
			bestDistance = distance;
			bestBump = mid;
		}
		if (next < target) {
			low = mid;
		} else {
			high = mid;
		}
	}
	return bestBump;
};

export const fitCollegiateRosterToBands = <T extends BandPlayer>(
	roster: T[],
	thresholds: RosterThresholds,
) => {
	const ordered = orderBy(roster, (p) => p.ratings.at(-1)?.ovr ?? 0, "desc");
	for (const [rank, p] of ordered.entries()) {
		const ratings = p.ratings.at(-1);
		if (!ratings) {
			continue;
		}
		const target = collegiateRosterTargetOvr(rank, ordered.length, thresholds);
		const oldOvr = ratings.ovr;
		const bump = bumpToTarget(ratings, target);
		applyBump(ratings, bump);
		const nextOvr = ratingOvr(ratings);
		const delta = nextOvr - oldOvr;
		ratings.ovr = nextOvr;
		if (ratings.ovrs) {
			for (const key of Object.keys(ratings.ovrs)) {
				ratings.ovrs[key] = Math.round(
					boundRating((ratings.ovrs[key] ?? 0) + delta),
				);
			}
		}
		const gap = Math.max(0, ratings.pot - oldOvr);
		ratings.pot = Math.round(boundRating(nextOvr + gap));
		p.collegePeakOvr = nextOvr;
	}
};
