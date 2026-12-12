import type { CollegiateClass } from "./collegiateEligibility.ts";
import { helpers } from "./helpers.ts";
import { makeSeededRandom } from "./random.ts";
import { roundContract } from "./roundContract.ts";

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
	pid?: number;
	proCeiling?: number;
	ratings: readonly CollegeRatings[];
	stats?: readonly StatRow[];
};

export type CollegeToProResult = {
	proOvr: number;
	proPot: number;
	production: number;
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

const STAT_KEYS = [
	"gp",
	"pssTD",
	"pssYds",
	"rusYds",
	"rusTD",
	"recYds",
	"recTD",
	"defTck",
	"defSk",
	"defInt",
] as const satisfies readonly (keyof StatRow)[];

const addStat = (total: StatRow, row: StatRow) => {
	for (const key of STAT_KEYS) {
		const value = row[key];
		if (typeof value === "number") {
			const current = total[key];
			total[key] = (typeof current === "number" ? current : 0) + value;
		}
	}
};

const scoreSeasonTotals = (
	pos: string,
	totals: StatRow,
	tier: CollegiateTier | undefined,
) => {
	const stat = (key: keyof StatRow) => {
		const value = totals[key];
		return typeof value === "number" ? value : 0;
	};
	let raw = 0;
	if (pos === "QB") {
		raw = stat("pssTD") * 4 + stat("pssYds") / 80;
	} else if (pos === "RB") {
		raw = stat("rusYds") / 40 + stat("rusTD") * 3;
	} else if (pos === "WR" || pos === "TE") {
		raw = stat("recYds") / 30 + stat("recTD") * 4;
	} else if (pos === "DL") {
		raw = stat("defSk") * 8 + stat("defTck") / 8;
	} else if (pos === "LB" || pos === "S" || pos === "CB") {
		raw = stat("defTck") / 6 + stat("defInt") * 6 + stat("defSk") * 4;
	} else {
		raw = stat("gp") / 2;
	}

	const tierScale = tier === "P4" ? 1 : tier === "G6" ? 0.75 : 0.55;
	return helpers.bound(raw * tierScale, 0, 100);
};

// Best year caps the score. The latest year is weighted more than the rest of
// the career, and one peak season does not fill the cap by itself.
export const getProductionScore = (
	pos: string,
	stats: readonly StatRow[] | undefined,
	tier: CollegiateTier | undefined,
): number => {
	const bySeason = new Map<number, StatRow>();
	for (const row of stats ?? []) {
		if (row.playoffs) {
			continue;
		}
		const totals = bySeason.get(row.season) ?? { season: row.season };
		addStat(totals, row);
		bySeason.set(row.season, totals);
	}
	if (bySeason.size === 0) {
		return 0;
	}

	const seasons = [...bySeason.keys()].sort((a, b) => a - b);
	const scores = seasons.map((season) =>
		scoreSeasonTotals(pos, bySeason.get(season)!, tier),
	);
	const best = Math.max(...scores);
	if (best <= 0) {
		return 0;
	}
	const recent = scores.at(-1)!;
	const bestIndex = scores.indexOf(best);
	const others = scores.filter((_, index) => index !== bestIndex);
	const otherAverage =
		others.length === 0
			? 0
			: others.reduce((sum, score) => sum + score, 0) / others.length;
	const recentPremium = recent >= best - 5 ? 1 : recent / best;
	const careerDepth = Math.min(1, otherAverage / best);
	return helpers.bound(
		best * (0.55 * recentPremium + 0.25 * careerDepth + 0.2),
		0,
		best,
	);
};

const getAwardBonus = (awards: readonly AwardRow[] | undefined): number => {
	if (awards === undefined) {
		return 0;
	}
	let bonus = 0;
	for (const award of awards) {
		const type = (award.type ?? award.name ?? "").toLowerCase();
		if (type.includes("heisman") || type === "mvp") {
			bonus += 8;
		} else if (type.includes("all-american") || type === "best player") {
			bonus += 4;
		} else if (type.includes("all-conference")) {
			bonus += 2;
		}
	}
	return bonus;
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

// Camp stock is the blended grade. Potential and production are separate
// escapes so a high ceiling or a real producer is not retired by that blend.
export const NFL_CAMP_STOCK_FLOOR = 40;
export const NFL_CAMP_POT_FLOOR = 48;
export const NFL_CAMP_PRODUCTION_FLOOR = 60;
// A producer still has to come out of the translation above the backup basement.
// Bottom-ceiling compilers can post a big season and stay under this.
export const NFL_CAMP_PRODUCER_OVR = 40;

export const clearsNflCamp = (
	translated: Pick<CollegeToProResult, "proOvr" | "proPot" | "production">,
	age: number,
): boolean => {
	if (
		getCollegiateDraftStock(translated.proOvr, translated.proPot, age) >=
		NFL_CAMP_STOCK_FLOOR
	) {
		return true;
	}
	if (translated.proPot >= NFL_CAMP_POT_FLOOR) {
		return true;
	}
	return (
		translated.production >= NFL_CAMP_PRODUCTION_FLOOR &&
		translated.proOvr >= NFL_CAMP_PRODUCER_OVR
	);
};

const PRO_TEAMS = 32;
const PRO_ROUNDS = 7;
const PRO_MIN_CONTRACT = 500;
const PRO_MAX_CONTRACT = 30000;
const PRO_FIRST_PICK_PERCENT = 25;
const PRO_SCALE_ROUNDS = 1;

export const PRO_FOOTBALL_DRAFT_PICKS = PRO_TEAMS * PRO_ROUNDS;

const proFootballRookieSalaries = (): number[] => {
	const firstPickSalary = Math.max(
		(PRO_MAX_CONTRACT * PRO_FIRST_PICK_PERCENT) / 100,
		PRO_MIN_CONTRACT,
	);
	const excessSalary = firstPickSalary - PRO_MIN_CONTRACT;
	const numPlayersHighSlope = Math.round(PRO_TEAMS / 3);
	const numPlayersLowSlope =
		PRO_TEAMS * Math.min(PRO_SCALE_ROUNDS, PRO_ROUNDS) - numPlayersHighSlope;
	const numPlayersNoSlope =
		PRO_FOOTBALL_DRAFT_PICKS - numPlayersHighSlope - numPlayersLowSlope;
	const highSlope =
		numPlayersHighSlope > 1
			? -(excessSalary / 2) / (numPlayersHighSlope - 1)
			: -(excessSalary / 2);
	const plusOne = PRO_ROUNDS > PRO_SCALE_ROUNDS ? 1 : 0;
	const lowSlope =
		numPlayersLowSlope > 0
			? -(excessSalary / 2) / (numPlayersLowSlope + plusOne)
			: 0;
	const salaries = [firstPickSalary];
	for (let i = 1; i < numPlayersHighSlope; i++) {
		salaries.push(salaries.at(-1)! + highSlope);
	}
	for (let i = 0; i < numPlayersLowSlope; i++) {
		salaries.push(salaries.at(-1)! + lowSlope);
	}
	for (let i = 0; i < numPlayersNoSlope; i++) {
		salaries.push(PRO_MIN_CONTRACT);
	}
	return salaries.map((salary) => roundContract(salary, PRO_MIN_CONTRACT));
};

const ROOKIE_SALARIES = proFootballRookieSalaries();

// Full rookie contract in thousands of dollars. Past the draft, the slot pays nothing.
export const proFootballRookieDeal = (overallPick: number): number => {
	if (
		!Number.isInteger(overallPick) ||
		overallPick < 1 ||
		overallPick > PRO_FOOTBALL_DRAFT_PICKS
	) {
		return 0;
	}
	const annual = ROOKIE_SALARIES[overallPick - 1] ?? PRO_MIN_CONTRACT;
	const years = overallPick <= PRO_TEAMS ? 3 : 2;
	return annual * years;
};

// 0 below 0.8x NIL, a rising chance through 1.5x, then usually declare.
export const declareProbability = (
	rookieDeal: number,
	nilAsk: number,
): number => {
	if (rookieDeal <= 0) {
		return 0;
	}
	if (nilAsk <= 0) {
		return 0.9;
	}
	const ratio = rookieDeal / nilAsk;
	if (ratio < 0.8) {
		return 0;
	}
	if (ratio >= 1.5) {
		return 0.9;
	}
	const t = (ratio - 0.8) / 0.7;
	return 0.35 + t * 0.55;
};

export const shouldDeclareForMoney = (
	rookieDeal: number,
	nilAsk: number,
	random: () => number,
): boolean => {
	const probability = declareProbability(rookieDeal, nilAsk);
	if (probability <= 0) {
		return false;
	}
	return random() < probability;
};

export const collegiateDeclareRandom = (pid: number, season: number) => {
	return makeSeededRandom(pid * 100003 + season + 17);
};

export type DraftClassEntrant = {
	mustLeave: boolean;
	nilAsk: number;
	pid: number;
	stock: number;
};

export type DraftSlotProjection = {
	declareProbability: number;
	pick: number;
	pid: number;
};

const seededGauss = (random: () => number, sigma: number) => {
	return (random() * 2 - 1 + (random() * 2 - 1) + (random() * 2 - 1)) * sigma;
};

// Rank is among this year's class. Must-leave players count for sure. Other
// juniors and seniors count only as a chance they declare, then a seeded swing.
export const projectCollegiateDraftSlots = (
	entrants: readonly DraftClassEntrant[],
): DraftSlotProjection[] => {
	const sorted = [...entrants].sort(
		(a, b) => b.stock - a.stock || a.pid - b.pid,
	);
	const probabilityByPid = new Map<number, number>();
	for (let i = 0; i < sorted.length; i++) {
		const entrant = sorted[i]!;
		if (entrant.mustLeave) {
			probabilityByPid.set(entrant.pid, 1);
			continue;
		}
		probabilityByPid.set(
			entrant.pid,
			declareProbability(proFootballRookieDeal(i + 1), entrant.nilAsk),
		);
	}

	return sorted.map((entrant, index) => {
		let mustAhead = 0;
		let optionalAhead = 0;
		let optionalExpected = 0;
		for (let j = 0; j < index; j++) {
			const other = sorted[j]!;
			if (other.mustLeave) {
				mustAhead += 1;
			} else {
				optionalAhead += 1;
				optionalExpected += probabilityByPid.get(other.pid) ?? 0;
			}
		}
		let noise = 0;
		if (optionalAhead > 0) {
			const random = makeSeededRandom(entrant.pid * 100003 + 7919);
			const sigma = Math.max(1, optionalExpected * 0.35);
			const limit = Math.max(2, optionalExpected);
			noise = helpers.bound(seededGauss(random, sigma), -limit, limit);
		}
		const pick = Math.max(
			1,
			Math.round(1 + mustAhead + optionalExpected + noise),
		);
		return {
			declareProbability: probabilityByPid.get(entrant.pid) ?? 0,
			pick,
			pid: entrant.pid,
		};
	});
};

const luckBand = (
	collegiateClass: CollegiateClass | undefined,
	age: number,
): { clamp: number; sigma: number } => {
	if (collegiateClass === "Sr") {
		return { clamp: 4, sigma: 1.6 };
	}
	if (
		collegiateClass === "Grad" ||
		getRemainingNflYears(collegiateClass, age) <= 1
	) {
		return { clamp: 3, sigma: 1.2 };
	}
	return { clamp: 6, sigma: 2.4 };
};

const translationLuck = (
	pid: number | undefined,
	season: number,
	collegiateClass: CollegiateClass | undefined,
	age: number,
) => {
	const band = luckBand(collegiateClass, age);
	if (pid === undefined) {
		return { band, luck: 0 };
	}
	const random = makeSeededRandom(pid * 100003 + season);
	const luck = helpers.bound(
		seededGauss(random, band.sigma),
		-band.clamp,
		band.clamp,
	);
	return { band, luck };
};

const isTraitRating = (key: string) => {
	return key === "hgt" || key === "spd" || key === "stre" || key === "thp";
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
	const campus = p.ratings.at(-1);
	if (campus === undefined) {
		throw new Error("Player is missing ratings");
	}
	const traitScore = getTraitScore(campus);
	const compressed = compressCampusOvr(campus.ovr);
	const production = helpers.bound(
		getProductionScore(campus.pos, p.stats, tier) + getAwardBonus(p.awards),
		0,
		100,
	);
	const ceiling = p.proCeiling ?? compressed;
	const base =
		traitScore * 0.45 +
		compressed * getPositionTax(campus.pos, traitScore) * 0.25 +
		getTierAdj(tier) -
		8;
	const room = Math.max(0, ceiling - base);
	const raise = room * (production / 100);
	const age = season - p.born.year;
	const { band, luck } = translationLuck(p.pid, season, p.collegiateClass, age);
	const proOvr = helpers.bound(
		Math.round(base + raise + luck),
		0,
		Math.min(100, Math.max(base, ceiling) + band.clamp),
	);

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

	const skillBonus = Math.round(raise + luck);
	for (const key of RATING_KEYS) {
		const current = getRating(campus, key);
		const scaled = scaleRating(current, isTraitRating(key));
		ratings[key] = isTraitRating(key)
			? scaled
			: helpers.bound(scaled + skillBonus, 0, 100);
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
		production,
		ratings,
	};
};

export const playerClearsNflCamp = (
	p: CollegeToProPlayer,
	season: number,
	tier?: CollegiateTier,
): boolean => {
	const translated = translateCollegeToPro(p, { season, tier });
	return clearsNflCamp(translated, season - p.born.year);
};
