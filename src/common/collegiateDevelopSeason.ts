import { coachingEffect, DEFAULT_LEVEL } from "./budgetLevels.ts";
import type { CollegiateClass } from "./collegiateEligibility.ts";
import type { CollegeGrowthArchetype } from "./collegiateRecruitProfile.ts";
import { helpers } from "./helpers.ts";

export type CollegeRole = "unknown" | "buried" | "rotation" | "starter";

type CollegeRatings = {
	hgt: number;
	ovr: number;
	pot: number;
	pos: string;
	spd?: number;
	[key: string]: unknown;
};

const PHYSICAL_KEYS = ["stre", "endu"] as const;
const SKILL_KEYS = [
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

const OL_TE_SKILL_KEYS = ["rbk", "pbk", "hnd"] as const;

export const getCollegeRole = (gp: number | undefined): CollegeRole => {
	if (gp === undefined) {
		return "unknown";
	}
	if (gp <= 3) {
		return "buried";
	}
	if (gp <= 8) {
		return "rotation";
	}
	return "starter";
};

export const getLastSeasonGamesPlayed = (
	stats:
		| readonly {
				season: number;
				gp?: number;
				playoffs?: boolean | "combined";
		  }[]
		| undefined,
	season: number,
): number | undefined => {
	if (stats === undefined || stats.length === 0) {
		return undefined;
	}
	let games = 0;
	let found = false;
	for (const row of stats) {
		if (row.season === season - 1 && !row.playoffs) {
			games += row.gp ?? 0;
			found = true;
		}
	}
	return found ? games : undefined;
};

export const isInLeapWindow = (
	pos: string,
	collegiateClass: CollegiateClass,
) => {
	if (pos === "K" || pos === "P") {
		return false;
	}
	if (pos === "QB" || pos === "OL" || pos === "TE") {
		return collegiateClass === "So" || collegiateClass === "Jr";
	}
	if (pos === "LB" || pos === "S") {
		return collegiateClass === "So";
	}
	return collegiateClass === "Fr" || collegiateClass === "So";
};

export const isPhysicalOnlyFreshman = (
	pos: string,
	collegiateClass: CollegiateClass,
) => {
	return collegiateClass === "Fr" && (pos === "OL" || pos === "TE");
};

const canFreshmanBoom = (
	ratings: CollegeRatings,
	collegiateClass: CollegiateClass,
) => {
	if (collegiateClass !== "Fr") {
		return false;
	}
	const pos = ratings.pos;
	if (pos !== "RB" && pos !== "WR" && pos !== "CB" && pos !== "DL") {
		return false;
	}
	const spd = typeof ratings.spd === "number" ? ratings.spd : 0;
	return spd >= 70 || ratings.hgt >= 70;
};

const getRating = (ratings: CollegeRatings, key: string): number => {
	const value = ratings[key];
	return typeof value === "number" ? value : 0;
};

const setRating = (ratings: CollegeRatings, key: string, value: number) => {
	ratings[key] = helpers.bound(Math.floor(value), 0, 100);
};

export const getTargetOvrDelta = ({
	pos,
	collegiateClass,
	archetype,
	role,
	lastCollegeOvrDelta,
	coachingLevel = DEFAULT_LEVEL,
	canBoomAsFreshman,
	random = Math.random,
}: {
	pos: string;
	collegiateClass: CollegiateClass;
	archetype: CollegeGrowthArchetype;
	role: CollegeRole;
	lastCollegeOvrDelta?: number;
	coachingLevel?: number;
	canBoomAsFreshman: boolean;
	random?: () => number;
}): number => {
	if (pos === "K" || pos === "P") {
		return Math.round(random() * 2 - 1);
	}

	if ((lastCollegeOvrDelta ?? 0) >= 8) {
		return Math.round(random() * 3);
	}

	if (archetype === "earlyStar" && collegiateClass !== "Fr") {
		return Math.round(random() * 3 - 2);
	}

	const inWindow = isInLeapWindow(pos, collegiateClass) || canBoomAsFreshman;
	if (!inWindow) {
		return Math.round(random() * 3 - 2);
	}

	if (role === "buried") {
		return Math.round(random() * 2);
	}

	if (archetype === "bust" && collegiateClass !== "Fr" && random() > 0.15) {
		return Math.round(random() * 2);
	}

	let leapChance = 0.55;
	if (archetype === "boom") {
		leapChance = 0.8;
	} else if (archetype === "bust") {
		leapChance = 0.2;
	} else if (archetype === "earlyStar") {
		leapChance = 0.7;
	}
	if (role === "rotation") {
		leapChance *= 0.6;
	}
	leapChance += coachingEffect(coachingLevel) * 0.5;
	leapChance = helpers.bound(leapChance, 0, 0.95);

	if (random() > leapChance) {
		return Math.round(random() * 2);
	}

	if (archetype === "boom" && random() < 0.35) {
		return Math.round(10 + random() * 6);
	}
	return Math.round(5 + random() * 7);
};

export const updateCollegeDisplayedPot = ({
	currentPot,
	ovr,
	targetDelta,
	role,
	random = Math.random,
}: {
	currentPot: number;
	ovr: number;
	targetDelta: number;
	role: CollegeRole;
	random?: () => number;
}): number => {
	let pot = currentPot;
	if (role === "buried" || targetDelta <= 1) {
		pot -= Math.round(8 + random() * 7);
	} else if (targetDelta >= 8) {
		pot = Math.max(pot, ovr + Math.round(2 + random() * 4));
	}
	return helpers.bound(Math.round(pot), ovr, 99);
};

export const collegiateDevelopSeason = ({
	ratings,
	age,
	collegiateClass,
	archetype = "normal",
	role = "unknown",
	lastCollegeOvrDelta,
	coachingLevel = DEFAULT_LEVEL,
	random = Math.random,
}: {
	ratings: CollegeRatings;
	age: number;
	collegiateClass: CollegiateClass;
	archetype?: CollegeGrowthArchetype;
	role?: CollegeRole;
	lastCollegeOvrDelta?: number;
	coachingLevel?: number;
	random?: () => number;
}): { targetDelta: number; role: CollegeRole; physicalOnly: boolean } => {
	if (age <= 21 && random() > 0.99 && ratings.hgt <= 99) {
		ratings.hgt += 1;
	}

	const physicalOnly =
		role === "buried" || isPhysicalOnlyFreshman(ratings.pos, collegiateClass);
	const targetDelta = getTargetOvrDelta({
		pos: ratings.pos,
		collegiateClass,
		archetype,
		role,
		lastCollegeOvrDelta,
		coachingLevel,
		canBoomAsFreshman: canFreshmanBoom(ratings, collegiateClass),
		random,
	});

	const afterLeap = (lastCollegeOvrDelta ?? 0) >= 8;
	const minChange = afterLeap ? 0 : targetDelta <= 1 ? -2 : -1;
	const maxChange = afterLeap ? 3 : Math.max(2, targetDelta + 2);

	const applyKey = (key: string, scale: number) => {
		const change = helpers.bound(
			targetDelta * scale * (0.4 + random() * 1.0),
			minChange,
			maxChange,
		);
		setRating(ratings, key, getRating(ratings, key) + change);
	};

	if (physicalOnly) {
		for (const key of PHYSICAL_KEYS) {
			applyKey(key, 0.7);
		}
		if (isPhysicalOnlyFreshman(ratings.pos, collegiateClass)) {
			for (const key of OL_TE_SKILL_KEYS) {
				const current = getRating(ratings, key);
				setRating(
					ratings,
					key,
					current + helpers.bound(random() * 2 - 0.5, -1, 1),
				);
			}
		}
		return { targetDelta, role, physicalOnly };
	}

	for (const key of SKILL_KEYS) {
		if (
			(key === "thv" || key === "tha") &&
			ratings.pos === "QB" &&
			!isInLeapWindow("QB", collegiateClass)
		) {
			const current = getRating(ratings, key);
			setRating(
				ratings,
				key,
				current + helpers.bound(random() * 2 - 0.5, -1, 1),
			);
			continue;
		}
		applyKey(key, 1);
	}

	return { targetDelta, role, physicalOnly };
};
