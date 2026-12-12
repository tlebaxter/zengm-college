import { helpers } from "./helpers.ts";
import { getFootballStateFactor } from "./footballStateFactors.ts";

export type RecruitStars = 2 | 3 | 4 | 5;
export type CollegeGrowthArchetype = "bust" | "normal" | "boom" | "earlyStar";

export type CollegiateRecruitProfile = {
	recruitStars: RecruitStars;
	proCeiling: number;
	collegeGrowthArchetype: CollegeGrowthArchetype;
	displayedPot: number;
};

const DISPLAYED_POT_BY_STARS: Record<RecruitStars, [number, number]> = {
	5: [82, 92],
	4: [72, 84],
	3: [62, 74],
	2: [50, 64],
};

export const getStateAbbrevFromLoc = (bornLoc: string | undefined) => {
	if (bornLoc === undefined) {
		return undefined;
	}
	const comma = bornLoc.lastIndexOf(",");
	if (comma === -1) {
		return undefined;
	}
	const state = bornLoc.slice(comma + 1).trim();
	return /^[A-Z]{2}$/.test(state) ? state : undefined;
};

const starBands = (frameFit: number | undefined) => {
	if (frameFit === undefined || (frameFit >= 0.55 && frameFit <= 0.85)) {
		return { five: 0.01, four: 0.11, three: 0.51 };
	}
	if (frameFit < 0.4) {
		return { five: 0.0005, four: 0.03, three: 0.4 };
	}
	if (frameFit < 0.55) {
		return { five: 0.004, four: 0.06, three: 0.46 };
	}
	return { five: 0.02, four: 0.15, three: 0.55 };
};

export const rollRecruitStars = (
	random: () => number,
	frameFit?: number,
): RecruitStars => {
	const roll = random();
	const bands = starBands(frameFit);
	if (roll < bands.five) {
		return 5;
	}
	if (roll < bands.four) {
		return 4;
	}
	if (roll < bands.three) {
		return 3;
	}
	return 2;
};

export const effectiveFrameFit = (
	frameFit: number | undefined,
	physicalOutlier: boolean | undefined,
) => {
	if (frameFit === undefined) {
		return undefined;
	}
	if (physicalOutlier) {
		return Math.max(frameFit, 0.65);
	}
	return frameFit;
};

const rollBetween = (
	random: () => number,
	min: number,
	max: number,
): number => {
	return min + random() * (max - min);
};

export const rollProCeiling = (
	stars: RecruitStars,
	bornLoc: string | undefined,
	random: () => number,
): number => {
	let ceiling: number;
	const tail = random();

	if (stars === 5) {
		ceiling =
			tail < 0.15 ? rollBetween(random, 58, 68) : rollBetween(random, 68, 88);
	} else if (stars === 4) {
		ceiling =
			tail < 0.08 ? rollBetween(random, 76, 84) : rollBetween(random, 58, 80);
	} else if (stars === 3) {
		ceiling =
			tail < 0.05 ? rollBetween(random, 80, 86) : rollBetween(random, 48, 72);
	} else if (tail < 0.02) {
		ceiling = rollBetween(random, 70, 78);
	} else {
		ceiling = rollBetween(random, 40, 62);
	}

	const state = getStateAbbrevFromLoc(bornLoc);
	if (state !== undefined) {
		ceiling += (getFootballStateFactor(state) - 1) * 2;
	}

	return helpers.bound(Math.round(ceiling), 40, 88);
};

export const rollCollegeGrowthArchetype = (
	stars: RecruitStars,
	random: () => number,
): CollegeGrowthArchetype => {
	const roll = random();
	if (stars === 5) {
		if (roll < 0.2) {
			return "bust";
		}
		if (roll < 0.45) {
			return "earlyStar";
		}
		if (roll < 0.75) {
			return "boom";
		}
		return "normal";
	}
	if (stars === 4) {
		if (roll < 0.2) {
			return "bust";
		}
		if (roll < 0.35) {
			return "earlyStar";
		}
		if (roll < 0.6) {
			return "boom";
		}
		return "normal";
	}
	if (stars === 3) {
		if (roll < 0.25) {
			return "bust";
		}
		if (roll < 0.3) {
			return "earlyStar";
		}
		if (roll < 0.5) {
			return "boom";
		}
		return "normal";
	}
	if (roll < 0.4) {
		return "bust";
	}
	if (roll < 0.5) {
		return "boom";
	}
	return "normal";
};

export const getDisplayedPotFromStars = (
	stars: RecruitStars,
	random: () => number,
): number => {
	const [min, max] = DISPLAYED_POT_BY_STARS[stars];
	return Math.round(rollBetween(random, min, max));
};

export const rollCollegiateRecruitProfile = ({
	bornLoc,
	random = Math.random,
	frameFit,
	physicalOutlier,
}: {
	bornLoc?: string;
	random?: () => number;
	frameFit?: number;
	physicalOutlier?: boolean;
} = {}): CollegiateRecruitProfile => {
	const fit = effectiveFrameFit(frameFit, physicalOutlier);
	const recruitStars = rollRecruitStars(random, fit);
	const shift = fit === undefined ? 0 : (fit - 0.65) * 12;
	return {
		recruitStars,
		proCeiling: helpers.bound(
			Math.round(
				rollProCeiling(recruitStars, bornLoc, random) + shift * (16 / 12),
			),
			40,
			88,
		),
		collegeGrowthArchetype: rollCollegeGrowthArchetype(recruitStars, random),
		displayedPot: helpers.bound(
			Math.round(getDisplayedPotFromStars(recruitStars, random) + shift),
			50,
			92,
		),
	};
};
