import type { CollegiateClass } from "./collegiateEligibility.ts";
import { helpers } from "./helpers.ts";

export type CollegiateTier = "P4" | "G6" | "FCS";

type AwardRow = {
	type?: string;
	name?: string;
};

type StatRow = {
	season: number;
	playoffs?: boolean | "combined";
	tid?: number;
	gp?: number;
	pssTD?: number;
	pssYds?: number;
	rusYds?: number;
	rusTD?: number;
	recYds?: number;
	recTD?: number;
	defTck?: number;
	defSk?: number;
	defInt?: number;
};

type CollegeRatings = {
	ovr: number;
	pot: number;
	pos: string;
	hgt: number;
	skills?: string[];
	ovrs?: Record<string, number>;
	pots?: Record<string, number>;
	[key: string]: unknown;
};

export type CollegeToProPlayer = {
	awards?: readonly AwardRow[];
	born: {
		year: number;
	};
	collegiateClass?: CollegiateClass;
	proCeiling?: number;
	ratings: readonly CollegeRatings[];
	stats?: readonly StatRow[];
};

export type CollegeToProResult = {
	proOvr: number;
	proPot: number;
	ratings: CollegeRatings;
};

const TRAIT_KEYS = ["hgt", "spd", "stre", "thp"] as const;
const RATING_KEYS = [
	"hgt",
	"stre",
	"spd",
	"endu",
	"thv",
	"thp",
	"tha",
	"bsc",
	"elu",
	"rtr",
	"hnd",
	"rbk",
	"pbk",
	"pcv",
	"tck",
	"prs",
	"rns",
	"kpw",
	"kac",
	"ppw",
	"pac",
] as const;

const getRating = (ratings: CollegeRatings, key: string): number => {
	const value = ratings[key];
	return typeof value === "number" ? value : 0;
};

export const compressCampusOvr = (campusOvr: number): number => {
	const t = helpers.bound((campusOvr - 55) / 40, 0, 1);
	return 48 + t * 28;
};

const getPositionTax = (pos: string, traitScore: number): number => {
	if (pos === "QB") {
		return 0.92;
	}
	if (pos === "LB") {
		return 0.9;
	}
	if (pos === "RB") {
		return 0.88;
	}
	if (pos === "OL") {
		return 0.96;
	}
	if ((pos === "WR" || pos === "CB" || pos === "DL") && traitScore >= 70) {
		return 1.02;
	}
	return 1;
};

const getTierAdj = (tier: CollegiateTier | undefined): number => {
	if (tier === "G6") {
		return -3;
	}
	if (tier === "FCS") {
		return -6;
	}
	return 0;
};

const getTraitScore = (ratings: CollegeRatings): number => {
	const keys =
		ratings.pos === "QB" ? TRAIT_KEYS : (["hgt", "spd", "stre"] as const);
	const total = keys.reduce((sum, key) => sum + getRating(ratings, key), 0);
	return total / keys.length;
};

const getCareerStat = (
	stats: readonly StatRow[] | undefined,
	key: keyof StatRow,
) => {
	if (stats === undefined) {
		return 0;
	}
	let total = 0;
	for (const row of stats) {
		if (row.playoffs) {
			continue;
		}
		const value = row[key];
		if (typeof value === "number") {
			total += value;
		}
	}
	return total;
};

export const getProductionScore = (
	pos: string,
	stats: readonly StatRow[] | undefined,
	tier: CollegiateTier | undefined,
): number => {
	let raw = 0;
	if (pos === "QB") {
		raw =
			getCareerStat(stats, "pssTD") * 4 + getCareerStat(stats, "pssYds") / 80;
	} else if (pos === "RB") {
		raw =
			getCareerStat(stats, "rusYds") / 40 + getCareerStat(stats, "rusTD") * 3;
	} else if (pos === "WR" || pos === "TE") {
		raw =
			getCareerStat(stats, "recYds") / 30 + getCareerStat(stats, "recTD") * 4;
	} else if (pos === "DL") {
		raw =
			getCareerStat(stats, "defSk") * 8 + getCareerStat(stats, "defTck") / 8;
	} else if (pos === "LB" || pos === "S" || pos === "CB") {
		raw =
			getCareerStat(stats, "defTck") / 6 +
			getCareerStat(stats, "defInt") * 6 +
			getCareerStat(stats, "defSk") * 4;
	} else {
		raw = getCareerStat(stats, "gp") / 2;
	}

	const tierScale = tier === "P4" ? 1 : tier === "G6" ? 0.75 : 0.55;
	return helpers.bound(raw * tierScale, 0, 100);
};

const getAwardBonus = (awards: readonly AwardRow[] | undefined): number => {
	if (awards === undefined) {
		return 0;
	}
	let bonus = 0;
	for (const award of awards) {
		const type = (award.type ?? award.name ?? "").toLowerCase();
		if (type.includes("heisman") || type === "mvp") {
			bonus += 4;
		} else if (type.includes("all-american") || type === "best player") {
			bonus += 2;
		} else if (type.includes("all-conference")) {
			bonus += 1;
		}
	}
	return helpers.bound(bonus, 0, 6);
};

const getRemainingNflYears = (
	collegiateClass: CollegiateClass | undefined,
	age: number,
): number => {
	if (collegiateClass === "Fr" || collegiateClass === "HS" || age <= 19) {
		return 4;
	}
	if (collegiateClass === "So" || age <= 20) {
		return 3;
	}
	if (collegiateClass === "Jr" || age <= 21) {
		return 2;
	}
	return 1;
};

const scaleRating = (value: number, isTrait: boolean): number => {
	if (isTrait) {
		return helpers.bound(Math.round(value * 0.85 + 10), 0, 100);
	}
	const compressed = compressCampusOvr(value);
	return helpers.bound(Math.round(compressed), 0, 100);
};

export const getLastCollegeTid = (
	stats:
		| readonly { playoffs?: boolean | "combined"; tid?: number }[]
		| undefined,
	fallbackTid?: number,
): number | undefined => {
	if (stats) {
		for (let i = stats.length - 1; i >= 0; i--) {
			const row = stats[i];
			if (row && !row.playoffs && typeof row.tid === "number" && row.tid >= 0) {
				return row.tid;
			}
		}
	}
	if (fallbackTid !== undefined && fallbackTid >= 0) {
		return fallbackTid;
	}
	return undefined;
};

export const getCollegiateDraftStock = (
	proOvr: number,
	proPot: number,
	age: number,
): number => {
	let score = proOvr * 0.55 + proPot * 0.45;
	if (age <= 21) {
		score += 2;
	}
	if (age >= 24) {
		score -= 3;
	}
	return score;
};

export const shouldDeclareEarly = (
	stock: number,
	random: () => number = Math.random,
): boolean => {
	if (stock >= 70) {
		return random() < 0.95;
	}
	if (stock >= 62) {
		return random() < 0.6;
	}
	return false;
};

export const translateCollegeToPro = (
	p: CollegeToProPlayer,
	{
		season,
		tier,
	}: {
		season: number;
		tier?: CollegiateTier;
	},
): CollegeToProResult => {
	const campus = p.ratings[p.ratings.length - 1];
	if (campus === undefined) {
		throw new Error("Player is missing ratings");
	}
	const traitScore = getTraitScore(campus);
	const compressed = compressCampusOvr(campus.ovr);
	const production = getProductionScore(campus.pos, p.stats, tier);
	const awardBonus = getAwardBonus(p.awards);
	const ceiling = p.proCeiling ?? compressed;
	const production01 = helpers.bound(production / 80, 0, 1);
	const ceilingReveal = ceiling * (0.35 + 0.65 * production01);

	const proOvr = helpers.bound(
		Math.round(
			traitScore * 0.45 +
				compressed * getPositionTax(campus.pos, traitScore) * 0.25 +
				(production + awardBonus) * 0.15 +
				ceilingReveal * 0.15 +
				getTierAdj(tier),
		),
		0,
		100,
	);

	const age = season - p.born.year;
	const remainingYears = getRemainingNflYears(p.collegiateClass, age);
	const mixedCeiling =
		ceiling * (0.35 + 0.15 * remainingYears) +
		proOvr * (0.65 - 0.15 * remainingYears);
	const proPot = helpers.bound(
		Math.round(Math.max(proOvr, mixedCeiling)),
		0,
		100,
	);

	const ratings: CollegeRatings = {
		...campus,
		ovr: proOvr,
		pot: proPot,
	};

	for (const key of RATING_KEYS) {
		const current = getRating(campus, key);
		ratings[key] = scaleRating(
			current,
			key === "hgt" || key === "spd" || key === "stre" || key === "thp",
		);
	}

	if (campus.ovrs) {
		ratings.ovrs = { ...campus.ovrs };
		for (const pos of Object.keys(ratings.ovrs)) {
			ratings.ovrs[pos] = helpers.bound(
				Math.round(
					compressCampusOvr(campus.ovrs[pos] ?? campus.ovr) + getTierAdj(tier),
				),
				0,
				100,
			);
		}
		if (ratings.ovrs[campus.pos] !== undefined) {
			ratings.ovrs[campus.pos] = proOvr;
		}
	}

	if (campus.pots) {
		ratings.pots = { ...campus.pots };
		for (const pos of Object.keys(ratings.pots)) {
			ratings.pots[pos] = proPot;
		}
	}

	return {
		proOvr,
		proPot,
		ratings,
	};
};
