import type { PrimaryPosition } from "../../../common/types.football.ts";
import g from "../../util/g.ts";
import ovrByPosFactory from "./ovrByPosFactory.ts";

// See analysis/team-ovr-football

const intercept = -86.54640888008547;

// minLength - number of players at this position who typically play in a game, barring injuries. These are the only players used when wholeRoster is false (normal power rankings).
const weights: Record<PrimaryPosition, number[]> = {
	QB: [0.12532827],
	RB: [0.05026595],
	TE: [0.01575013],
	WR: [0.03875859, 0.0255889, 0.0225721],
	OL: [0.0960952, 0.08972395, 0.08625102, 0.08229491, 0.06087159],
	CB: [0.06117803, 0.05999902],
	S: [0.04259323, 0.03714586],
	LB: [0.06662287, 0.04751449],
	DL: [0.14884036, 0.10259512, 0.09146753, 0.03329344],
	K: [0.03444709],
	P: [0.01899517],
};

const weightSum = Object.values(weights).reduce(
	(sum, row) => sum + row.reduce((rowSum, weight) => rowSum + weight, 0),
	0,
);

const proScale = (predictedMOV: number) => {
	// Translate from -10/10 to 0/100 scale
	const rawOVR = (predictedMOV * 100) / 20 + 42;
	return Math.round(rawOVR);
};

// The pro formula was fit to NFL starters and prints negative numbers for a
// college roster. Map the same weighted starters onto 0-100: a high Power 4
// group lands in the 70s or 80s, and a low Group of 6 group lands in the 40s.
const collegeScale = (predictedMOV: number) => {
	const starterAverage = (predictedMOV - intercept) / weightSum;
	const raw = 45 + (starterAverage - 48) * (35 / 22);
	return Math.round(Math.min(100, Math.max(0, raw)));
};

const scale = (predictedMOV: number) => {
	if (Object.hasOwn(g, "collegiateMode") && g.get("collegiateMode")) {
		return collegeScale(predictedMOV);
	}
	return proScale(predictedMOV);
};

const { ovr, prepareWholeRoster } = ovrByPosFactory(weights, intercept, scale);
export { ovr, prepareWholeRoster };
