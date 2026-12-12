import {
	DEFAULT_LEVEL,
	facilitiesEffectWeight,
} from "../../../common/budgetLevels.ts";
import { effectiveFrameFit } from "../../../common/collegiateRecruitProfile.ts";
import { realGauss } from "../../../common/random.ts";
import type { PrimaryPosition } from "../../../common/types.football.ts";
import { g, helpers } from "../../util/index.ts";
import heightToRating from "./heightToRating.ts";

const RUNNING_QB_SPEED = 14;
const RUNNING_QB_WEIGHT = 12;

const OUTLIER_RATE = 0.0015;
const SECOND_AXIS_RATE = 0.1;

const AXES = ["height", "weight", "athleticism"] as const;

type FrameAxis = (typeof AXES)[number];
type AthleticTrait = "spd" | "stre";

type FrameProfile = {
	heightMean: number;
	heightSd: number;
	weightMean: number;
	weightSd: number;
	lbsPerInch: number;
	youthGap: number;
	streMean: number;
	streSd: number;
	spdMean: number;
	spdSd: number;
	strePerMassSd: number;
	spdPerMassSd: number;
	idealHeight: [number, number];
	heightFalloff: number;
	idealWeight: [number, number];
	weightFalloff: number;
	fillCap: number;
	fillFraction: number;
	cutCap: number;
	cutFraction: number;
	bigBody: boolean;
};

const profiles: Record<PrimaryPosition, FrameProfile> = {
	QB: {
		heightMean: 75,
		heightSd: 1.35,
		weightMean: 220,
		weightSd: 10,
		lbsPerInch: 5,
		youthGap: 8,
		streMean: 14,
		streSd: 6,
		spdMean: 44,
		spdSd: 7,
		strePerMassSd: 4,
		spdPerMassSd: 7,
		idealHeight: [73, 77],
		heightFalloff: 3,
		idealWeight: [205, 235],
		weightFalloff: 22,
		fillCap: 6,
		fillFraction: 0.4,
		cutCap: 7,
		cutFraction: 0.35,
		bigBody: false,
	},
	RB: {
		heightMean: 71,
		heightSd: 1.25,
		weightMean: 215,
		weightSd: 10,
		lbsPerInch: 5,
		youthGap: 10,
		streMean: 18,
		streSd: 6,
		spdMean: 58,
		spdSd: 6,
		strePerMassSd: 5,
		spdPerMassSd: 8,
		idealHeight: [69, 73],
		heightFalloff: 2.5,
		idealWeight: [200, 230],
		weightFalloff: 20,
		fillCap: 6,
		fillFraction: 0.4,
		cutCap: 8,
		cutFraction: 0.4,
		bigBody: false,
	},
	WR: {
		heightMean: 73,
		heightSd: 1.4,
		weightMean: 200,
		weightSd: 9,
		lbsPerInch: 4,
		youthGap: 8,
		streMean: 12,
		streSd: 5,
		spdMean: 50,
		spdSd: 6,
		strePerMassSd: 4,
		spdPerMassSd: 8,
		idealHeight: [71, 76],
		heightFalloff: 3,
		idealWeight: [185, 215],
		weightFalloff: 18,
		fillCap: 5,
		fillFraction: 0.4,
		cutCap: 8,
		cutFraction: 0.4,
		bigBody: false,
	},
	TE: {
		heightMean: 76,
		heightSd: 1.15,
		weightMean: 250,
		weightSd: 10,
		lbsPerInch: 6,
		youthGap: 16,
		streMean: 34,
		streSd: 6,
		spdMean: 32,
		spdSd: 6,
		strePerMassSd: 5,
		spdPerMassSd: 7,
		idealHeight: [75, 79],
		heightFalloff: 2.5,
		idealWeight: [238, 265],
		weightFalloff: 22,
		fillCap: 9,
		fillFraction: 0.45,
		cutCap: 5,
		cutFraction: 0.2,
		bigBody: true,
	},
	OL: {
		heightMean: 77,
		heightSd: 1.05,
		weightMean: 312,
		weightSd: 11,
		lbsPerInch: 7,
		youthGap: 27,
		streMean: 50,
		streSd: 5,
		spdMean: 20,
		spdSd: 5,
		strePerMassSd: 4,
		spdPerMassSd: 8,
		idealHeight: [76, 79],
		heightFalloff: 2.5,
		idealWeight: [300, 330],
		weightFalloff: 25,
		fillCap: 12,
		fillFraction: 0.55,
		cutCap: 5,
		cutFraction: 0.18,
		bigBody: true,
	},
	DL: {
		heightMean: 76,
		heightSd: 1.2,
		weightMean: 285,
		weightSd: 13,
		lbsPerInch: 7,
		youthGap: 22,
		streMean: 58,
		streSd: 5,
		spdMean: 24,
		spdSd: 6,
		strePerMassSd: 4,
		spdPerMassSd: 7,
		idealHeight: [74, 78],
		heightFalloff: 2.5,
		idealWeight: [268, 305],
		weightFalloff: 24,
		fillCap: 10,
		fillFraction: 0.5,
		cutCap: 5,
		cutFraction: 0.18,
		bigBody: true,
	},
	LB: {
		heightMean: 74,
		heightSd: 1.2,
		weightMean: 240,
		weightSd: 10,
		lbsPerInch: 5,
		youthGap: 12,
		streMean: 22,
		streSd: 6,
		spdMean: 38,
		spdSd: 6,
		strePerMassSd: 5,
		spdPerMassSd: 7,
		idealHeight: [72, 76],
		heightFalloff: 2.5,
		idealWeight: [225, 255],
		weightFalloff: 20,
		fillCap: 7,
		fillFraction: 0.45,
		cutCap: 7,
		cutFraction: 0.3,
		bigBody: false,
	},
	CB: {
		heightMean: 71,
		heightSd: 1.2,
		weightMean: 190,
		weightSd: 8,
		lbsPerInch: 4,
		youthGap: 6,
		streMean: 12,
		streSd: 5,
		spdMean: 80,
		spdSd: 5,
		strePerMassSd: 4,
		spdPerMassSd: 8,
		idealHeight: [69, 74],
		heightFalloff: 2.5,
		idealWeight: [180, 205],
		weightFalloff: 16,
		fillCap: 4,
		fillFraction: 0.4,
		cutCap: 8,
		cutFraction: 0.4,
		bigBody: false,
	},
	S: {
		heightMean: 72,
		heightSd: 1.15,
		weightMean: 205,
		weightSd: 8,
		lbsPerInch: 4,
		youthGap: 8,
		streMean: 20,
		streSd: 5,
		spdMean: 70,
		spdSd: 5,
		strePerMassSd: 4,
		spdPerMassSd: 7,
		idealHeight: [70, 74],
		heightFalloff: 2.5,
		idealWeight: [195, 218],
		weightFalloff: 16,
		fillCap: 5,
		fillFraction: 0.4,
		cutCap: 7,
		cutFraction: 0.35,
		bigBody: false,
	},
	K: {
		heightMean: 72,
		heightSd: 1.6,
		weightMean: 195,
		weightSd: 10,
		lbsPerInch: 4,
		youthGap: 4,
		streMean: 14,
		streSd: 5,
		spdMean: 30,
		spdSd: 6,
		strePerMassSd: 3,
		spdPerMassSd: 5,
		idealHeight: [70, 75],
		heightFalloff: 3,
		idealWeight: [180, 215],
		weightFalloff: 20,
		fillCap: 3,
		fillFraction: 0.35,
		cutCap: 5,
		cutFraction: 0.3,
		bigBody: false,
	},
	P: {
		heightMean: 73,
		heightSd: 1.6,
		weightMean: 200,
		weightSd: 10,
		lbsPerInch: 4,
		youthGap: 4,
		streMean: 16,
		streSd: 5,
		spdMean: 34,
		spdSd: 6,
		strePerMassSd: 3,
		spdPerMassSd: 5,
		idealHeight: [71, 76],
		heightFalloff: 3,
		idealWeight: [185, 220],
		weightFalloff: 20,
		fillCap: 3,
		fillFraction: 0.35,
		cutCap: 5,
		cutFraction: 0.3,
		bigBody: false,
	},
};

export type FootballBody = {
	pos: string;
	heightInInches: number;
	weight: number;
	frameWeight: number;
	hgt: number;
	stre: number;
	spd: number;
	frameFit: number;
	physicalOutlier: boolean;
	streFloor: number;
	streCap: number;
	spdFloor: number;
	spdCap: number;
};

const profileFor = (pos: string): FrameProfile => {
	if (Object.hasOwn(profiles, pos)) {
		return profiles[pos as PrimaryPosition];
	}
	return profiles.WR;
};

const boundRating = (value: number, min: number, max: number) => {
	return helpers.bound(
		Math.round(value),
		Math.min(min, max),
		Math.max(min, max),
	);
};

const scoreWindow = (
	value: number,
	min: number,
	max: number,
	falloff: number,
) => {
	if (value >= min && value <= max) {
		return 1;
	}
	const distance = value < min ? min - value : value - max;
	if (falloff <= 0) {
		return 0;
	}
	return Math.max(0, 1 - distance / falloff);
};

export const deriveFrameWeight = (pos: string, heightInInches: number) => {
	const profile = profileFor(pos);
	const expected =
		profile.weightMean +
		(heightInInches - profile.heightMean) * profile.lbsPerInch;
	return Math.round(helpers.bound(expected, 160, 380));
};

export const footballFrameFit = ({
	pos,
	heightInInches,
	weight,
	frameWeight,
}: {
	pos: string;
	heightInInches: number;
	weight: number;
	frameWeight: number;
}) => {
	const profile = profileFor(pos);
	const heightScore = scoreWindow(
		heightInInches,
		profile.idealHeight[0],
		profile.idealHeight[1],
		profile.heightFalloff,
	);
	const weightScore = scoreWindow(
		frameWeight,
		profile.idealWeight[0],
		profile.idealWeight[1],
		profile.weightFalloff,
	);
	let fit = heightScore * 0.62 + weightScore * 0.38;
	const room = frameWeight - weight;
	if (room >= 12 && weightScore >= 0.8 && heightScore >= 0.75) {
		fit += 0.06;
	}
	if (weight >= profile.idealWeight[1] && heightScore < 0.75) {
		fit -= 0.08;
	}
	return helpers.bound(Math.round(fit * 1000) / 1000, 0, 1);
};

const rollAxes = (random: () => number): FrameAxis[] => {
	if (random() >= OUTLIER_RATE) {
		return [];
	}
	const first = AXES[Math.floor(random() * AXES.length)]!;
	const axes: FrameAxis[] = [first];
	if (random() < SECOND_AXIS_RATE) {
		const rest = AXES.filter((axis) => axis !== first);
		axes.push(rest[Math.floor(random() * rest.length)]!);
	}
	return axes;
};

const gaussInBand = (
	mu: number,
	sigma: number,
	random: () => number,
	min: number,
	max: number,
) => {
	for (let i = 0; i < 50; i++) {
		const value = realGauss(mu, sigma, random);
		if (value >= min && value <= max) {
			return value;
		}
	}
	return helpers.bound(mu, min, max);
};

export const footballLeagueScales = () => {
	const female = g.get("gender") === "female";
	return {
		bodyScale: g.get("weightFactor") * (female ? 0.75 : 1),
		heightScale: g.get("heightFactor") * (female ? 0.92 : 1),
	};
};

export type FootballPhysicalBounds = {
	streMean: number;
	spdMean: number;
	streFloor: number;
	streCap: number;
	spdFloor: number;
	spdCap: number;
};

export const footballPhysicalBounds = ({
	pos,
	heightInInches,
	weight,
	frameWeight,
	strengthOutlier = false,
	speedOutlier = false,
	runningQb = false,
}: {
	pos: string;
	heightInInches: number;
	weight: number;
	frameWeight: number;
	strengthOutlier?: boolean;
	speedOutlier?: boolean;
	runningQb?: boolean;
}): FootballPhysicalBounds => {
	const profile = profileFor(pos);
	const runner = runningQb && pos === "QB";
	const spdMeanBase = profile.spdMean + (runner ? RUNNING_QB_SPEED : 0);
	const weightMean = profile.weightMean - (runner ? RUNNING_QB_WEIGHT : 0);
	const expectedWeight =
		weightMean + (heightInInches - profile.heightMean) * profile.lbsPerInch;
	const massSd = (frameWeight - expectedWeight) / profile.weightSd;
	const absoluteMassSd = (weight - weightMean) / profile.weightSd;
	const frameMassSd = (frameWeight - weightMean) / profile.weightSd;
	const heightSdOffset =
		(heightInInches - profile.heightMean) / profile.heightSd;
	const heavy = Math.max(0, massSd);
	const light = Math.max(0, -massSd);
	const absoluteHeavy = Math.max(0, absoluteMassSd);
	const frameLight = Math.max(0, -frameMassSd);
	const short = Math.max(0, -heightSdOffset);

	const streMean =
		profile.streMean +
		(strengthOutlier ? massSd * 0.35 : massSd) * profile.strePerMassSd +
		(strengthOutlier ? 0 : 0.45 * heightSdOffset * profile.strePerMassSd) +
		(strengthOutlier ? 0 : 0.25 * frameMassSd * profile.strePerMassSd);
	const spdMean =
		spdMeanBase -
		(speedOutlier ? heavy * 0.35 : heavy) * profile.spdPerMassSd -
		(speedOutlier ? 0 : absoluteHeavy * profile.spdPerMassSd * 0.5) +
		(speedOutlier ? 0 : light * 2);
	const streCap = boundRating(
		profile.streMean +
			18 -
			(strengthOutlier ? 0 : light * 4 + short * 3 + frameLight * 2) +
			(strengthOutlier ? 26 : 0),
		0,
		100,
	);
	const spdCap = boundRating(
		spdMeanBase +
			14 -
			(speedOutlier ? 0 : heavy * 6 + absoluteHeavy * 5) +
			(speedOutlier ? 26 : 0),
		0,
		100,
	);

	return {
		streMean,
		spdMean,
		streFloor: boundRating(profile.streMean - 24, 0, streCap),
		streCap,
		spdFloor: boundRating(spdMeanBase - 18, 0, spdCap),
		spdCap,
	};
};

const capNewGain = (previous: number, next: number, cap: number) => {
	if (next > cap && next > previous) {
		return Math.max(previous, cap);
	}
	return next;
};

const poundSteps = (pounds: number, poundsPerStep: number) => {
	return Math.floor(Math.abs(pounds) / poundsPerStep);
};

export const applyFootballAthleticFeedback = ({
	pos,
	heightInInches,
	weightBefore,
	weightAfter,
	frameWeight,
	streBefore,
	spdBefore,
	stre,
	spd,
	physicalOutlier = false,
}: {
	pos: string;
	heightInInches: number;
	weightBefore: number;
	weightAfter: number;
	frameWeight: number;
	streBefore: number;
	spdBefore: number;
	stre: number;
	spd: number;
	physicalOutlier?: boolean;
}) => {
	const measured = footballPhysicalBounds({
		pos,
		heightInInches,
		weight: weightAfter,
		frameWeight,
	});
	const bounds = physicalOutlier
		? footballPhysicalBounds({
				pos,
				heightInInches,
				weight: weightAfter,
				frameWeight,
				strengthOutlier: stre > measured.streCap,
				speedOutlier: spd > measured.spdCap,
			})
		: measured;
	const delta = weightAfter - weightBefore;
	let nextStre = stre;
	let nextSpd = spd;

	if (delta > 0 && weightBefore < frameWeight) {
		const good = Math.min(delta, frameWeight - weightBefore);
		const bad = delta - good;
		nextStre += poundSteps(good, 7);
		nextSpd -= poundSteps(bad, 5);
	} else if (delta > 0) {
		nextSpd -= poundSteps(delta, 5);
	} else if (delta < 0 && weightBefore > frameWeight) {
		const cut = Math.min(-delta, weightBefore - frameWeight);
		const lost = -delta - cut;
		nextSpd += poundSteps(cut, 6);
		nextStre -= poundSteps(lost, 7);
	} else if (delta < 0) {
		nextStre -= poundSteps(-delta, 7);
	}

	return {
		stre: boundRating(capNewGain(streBefore, nextStre, bounds.streCap), 0, 100),
		spd: boundRating(capNewGain(spdBefore, nextSpd, bounds.spdCap), 0, 100),
	};
};

export const adjustFootballPotForFrame = ({
	pot,
	ovr,
	age,
	pos,
	frameFit,
	physicalOutlier,
}: {
	pot: number;
	ovr: number;
	age: number;
	pos: string;
	frameFit: number | undefined;
	physicalOutlier?: boolean;
}) => {
	if (age >= 29 || frameFit === undefined) {
		return pot;
	}
	const fit = effectiveFrameFit(frameFit, physicalOutlier);
	if (fit === undefined) {
		return pot;
	}
	const ageScale = helpers.bound((29 - age) / 11, 0, 1);
	const shifted = pot + (fit - 0.65) * 10 * ageScale;
	const specialtyMax = pos === "K" || pos === "P" ? 75 : 100;
	const floor = Math.min(ovr, specialtyMax);
	return helpers.bound(Math.round(shifted), floor, specialtyMax);
};

export const sampleFootballBody = (
	pos: string,
	random: () => number = Math.random,
	options?: {
		runningQb?: boolean;
	},
): FootballBody => {
	const profile = profileFor(pos);
	const runningQb = options?.runningQb === true && pos === "QB";
	const axes = rollAxes(random);
	const athletic: AthleticTrait | undefined = axes.includes("athleticism")
		? random() < 0.5
			? "stre"
			: "spd"
		: undefined;
	const strengthOutlier = athletic === "stre";
	const speedOutlier = athletic === "spd";

	let height = gaussInBand(
		profile.heightMean,
		profile.heightSd,
		random,
		profile.heightMean - 2.6 * profile.heightSd,
		profile.heightMean + 2.6 * profile.heightSd,
	);
	if (axes.includes("height")) {
		const sign = random() < 0.5 ? -1 : 1;
		height =
			profile.heightMean + sign * profile.heightSd * (3.2 + random() * 4.5);
	}
	const heightInInches = Math.round(helpers.bound(height, 64, 82));

	const weightMean = profile.weightMean - (runningQb ? RUNNING_QB_WEIGHT : 0);
	const expectedWeight =
		weightMean + (heightInInches - profile.heightMean) * profile.lbsPerInch;
	let frameWeight = gaussInBand(
		expectedWeight,
		profile.weightSd,
		random,
		expectedWeight - 2.4 * profile.weightSd,
		expectedWeight + 2.4 * profile.weightSd,
	);
	if (axes.includes("weight")) {
		const sign = random() < 0.5 ? -1 : 1;
		frameWeight =
			expectedWeight + sign * profile.weightSd * (3.2 + random() * 4);
	}
	frameWeight = Math.round(helpers.bound(frameWeight, 160, 380));

	let weight = frameWeight - profile.youthGap + realGauss(0, 3, random);
	weight = Math.round(helpers.bound(weight, 150, frameWeight + 5));

	const bounds = footballPhysicalBounds({
		pos,
		heightInInches,
		weight,
		frameWeight,
		strengthOutlier,
		speedOutlier,
		runningQb,
	});

	let stre = bounds.streMean + realGauss(0, profile.streSd, random);
	let spd = bounds.spdMean + realGauss(0, profile.spdSd, random);
	if (strengthOutlier) {
		stre = bounds.streCap - random() * 8;
	}
	if (speedOutlier) {
		spd = bounds.spdCap - random() * 8;
	}

	return {
		pos,
		heightInInches,
		weight,
		frameWeight,
		hgt: heightToRating(heightInInches),
		stre: boundRating(stre, bounds.streFloor, bounds.streCap),
		spd: boundRating(spd, bounds.spdFloor, bounds.spdCap),
		frameFit: footballFrameFit({
			pos,
			heightInInches,
			weight,
			frameWeight,
		}),
		physicalOutlier: axes.length > 0,
		streFloor: bounds.streFloor,
		streCap: bounds.streCap,
		spdFloor: bounds.spdFloor,
		spdCap: bounds.spdCap,
	};
};

export const capFootballPhysicals = (
	stre: number,
	spd: number,
	body: FootballBody,
) => {
	return {
		stre: boundRating(stre, body.streFloor, body.streCap),
		spd: boundRating(spd, body.spdFloor, body.spdCap),
	};
};

export const advanceFootballWeight = ({
	pos,
	age,
	weight,
	frameWeight,
	strengthGain,
	missedSeason,
	facilitiesLevel = DEFAULT_LEVEL,
	bodyScale = 1,
	random = Math.random,
}: {
	pos: string;
	age: number;
	weight: number;
	frameWeight: number;
	strengthGain: number;
	missedSeason: boolean;
	facilitiesLevel?: number;
	bodyScale?: number;
	random?: () => number;
}) => {
	const profile = profileFor(pos);
	const scale = facilitiesEffectWeight(facilitiesLevel);
	let towardFrame = 0;
	let awayFromFrame = 0;

	if (age <= 23 && weight < frameWeight - 1) {
		const gap = frameWeight - weight;
		towardFrame += Math.min(gap * profile.fillFraction, profile.fillCap);
	} else if (weight > frameWeight + 8) {
		const gap = weight - frameWeight;
		towardFrame -= Math.min(gap * profile.cutFraction, profile.cutCap);
	}

	if (strengthGain > 0 && weight < frameWeight) {
		towardFrame += 1 + random() * 3;
	}

	if (weight < frameWeight && random() < 0.005) {
		towardFrame += 8 + random() * 7;
	}

	if (age >= 28) {
		const roll = random();
		if (roll < 0.25) {
			awayFromFrame += 2 + random() * 6;
		} else if (roll < 0.4) {
			awayFromFrame -= 2 + random() * 4;
		}
	}

	if (age >= 32 && random() < 0.3) {
		if (random() < 0.5) {
			awayFromFrame -= 2 + random() * 4;
		} else {
			awayFromFrame += 3 + random() * 5;
		}
	}

	if (missedSeason && random() < 0.2) {
		if (profile.bigBody) {
			awayFromFrame += 2 + random() * 4;
		} else {
			awayFromFrame -= 3 + random() * 5;
		}
	}

	const scaledToward = helpers.bound(
		towardFrame * scale,
		-12 * scale,
		15 * scale,
	);
	const scaledAway = helpers.bound(awayFromFrame, -10, 12);
	let next = weight + scaledToward + scaledAway;
	if (towardFrame > 0 && weight < frameWeight && next > frameWeight + 10) {
		next = Math.max(weight, frameWeight + 10);
	}
	const scaleFloor = Math.max(bodyScale, 0.05);
	return Math.round(helpers.bound(next, 140 * scaleFloor, 400 * scaleFloor));
};
