import { COLLEGIATE_PROGRAM_CLASS_MAP } from "./collegeProgramClasses.ts";
import { COLLEGIATE_GEO_MAP } from "./collegeTeamGeo.ts";
import {
	isHometownInRecruitingRegion,
	PIPELINE_GEO_FACTOR,
} from "./collegeNameAliases.ts";
import { isCollegiateHsRecruit } from "./collegiateEligibility.ts";
import { getStateAbbrevFromLoc } from "./collegiateRecruitProfile.ts";
import { haversineMiles } from "./haversine.ts";
import { helpers } from "./helpers.ts";
import { getStateCentroid } from "./usStateCentroids.ts";

export const HS_PROXIMITY_RANGE_MILES = 350;
export const ELITE_HS_PROXIMITY_RANGE_MILES = 1100;
export const TRANSFER_PROXIMITY_RANGE_MILES = 600;
export const ELITE_HS_POT_START = 65;
export const ELITE_HS_POT_FULL = 80;
export const HS_PROXIMITY_STRENGTH = 1;
export const ELITE_HS_PROXIMITY_STRENGTH = 0.55;
export const TRANSFER_PROXIMITY_STRENGTH = 0.7;
export const COLLEGIATE_GEO_RANK_WEIGHT = 0.4;

type BornLoc = {
	loc: string;
	lat?: number;
	lon?: number;
};

type ProximityPlayer = {
	born: BornLoc;
	draft: {
		year: number;
	};
	highSchoolClassYear?: number;
	collegiateSeasonsUsed?: number;
	stats?: readonly {
		gp?: number;
		playoffs?: boolean | "combined";
		season: number;
	}[];
	ratings: { pot: number }[];
	proximityWeight?: number;
};

export const getPlayerHometownCoords = (born: BornLoc) => {
	if (born.lat !== undefined && born.lon !== undefined) {
		return { lat: born.lat, lon: born.lon };
	}
	return getStateCentroid(born.loc);
};

export const getCampusCoords = (teamRegion: string) =>
	COLLEGIATE_GEO_MAP[teamRegion];

export const getHometownCampusMiles = (born: BornLoc, teamRegion: string) => {
	const hometown = getPlayerHometownCoords(born);
	const campus = getCampusCoords(teamRegion);
	if (!hometown || !campus) {
		return undefined;
	}
	return haversineMiles(hometown, campus);
};

export const getProximityRangeMiles = ({
	isHsRecruit,
	pot,
}: {
	isHsRecruit: boolean;
	pot: number;
}) => {
	if (!isHsRecruit) {
		return TRANSFER_PROXIMITY_RANGE_MILES;
	}
	const eliteT = helpers.bound(
		(pot - ELITE_HS_POT_START) / (ELITE_HS_POT_FULL - ELITE_HS_POT_START),
		0,
		1,
	);
	return (
		HS_PROXIMITY_RANGE_MILES +
		eliteT * (ELITE_HS_PROXIMITY_RANGE_MILES - HS_PROXIMITY_RANGE_MILES)
	);
};

export const getProximityStrength = ({
	isHsRecruit,
	pot,
}: {
	isHsRecruit: boolean;
	pot: number;
}) => {
	if (!isHsRecruit) {
		return TRANSFER_PROXIMITY_STRENGTH;
	}
	const eliteT = helpers.bound(
		(pot - ELITE_HS_POT_START) / (ELITE_HS_POT_FULL - ELITE_HS_POT_START),
		0,
		1,
	);
	return (
		HS_PROXIMITY_STRENGTH +
		eliteT * (ELITE_HS_PROXIMITY_STRENGTH - HS_PROXIMITY_STRENGTH)
	);
};

export const proximityDecay = ({
	miles,
	isHsRecruit,
	pot,
}: {
	miles: number;
	isHsRecruit: boolean;
	pot: number;
}) => {
	const range = getProximityRangeMiles({ isHsRecruit, pot });
	const strength = getProximityStrength({ isHsRecruit, pot });
	return helpers.bound(1 - miles / range, 0, 1) * strength;
};

export const proximityScore = ({
	miles,
	isHsRecruit,
	pot,
	proximityWeight,
}: {
	miles: number;
	isHsRecruit: boolean;
	pot: number;
	proximityWeight: number;
}) => proximityDecay({ miles, isHsRecruit, pot }) * proximityWeight;

// Preference runs from 0 (wants to leave home) to 1 (wants to stay). The midpoint
// is the market price. On campus that is about 0.85 to stay and 1.15 to leave.
// The Hometown trait can take a full stay down to 0.75. Outside the recruiting
// range, or with no campus coordinates, the ask is unchanged.
const PROXIMITY_ASK_SWING = 0.3;
const PROXIMITY_HOMETOWN_EXTRA = 0.1;

export const getCollegiateProximityAskMultiplier = ({
	miles,
	isHsRecruit,
	pot,
	proximityWeight,
	hometownTrait = false,
}: {
	miles: number | undefined;
	isHsRecruit: boolean;
	pot: number;
	proximityWeight: number;
	hometownTrait?: boolean;
}) => {
	if (miles === undefined) {
		return 1;
	}

	const closeness = proximityDecay({ miles, isHsRecruit, pot });
	if (closeness <= 0) {
		return 1;
	}

	const preference = helpers.bound((proximityWeight + 1) / 3, 0, 1);
	let factor = 1 + (0.5 - preference) * PROXIMITY_ASK_SWING * closeness;
	if (hometownTrait && preference > 0.5) {
		factor -= (preference - 0.5) * 2 * PROXIMITY_HOMETOWN_EXTRA * closeness;
	}
	return helpers.bound(factor, 0.75, 1.15);
};

export const getCollegiateGeoFactor = (
	p: ProximityPlayer,
	teamRegion: string,
	season: number,
) => {
	const miles = getHometownCampusMiles(p.born, teamRegion);
	if (miles === undefined) {
		return 1;
	}
	const decay = proximityDecay({
		miles,
		isHsRecruit: isCollegiateHsRecruit(p, season),
		pot: p.ratings.at(-1)?.pot ?? 0,
	});
	let factor = 1 + decay * COLLEGIATE_GEO_RANK_WEIGHT;
	const program = COLLEGIATE_PROGRAM_CLASS_MAP[teamRegion];
	if (program) {
		const state = getStateAbbrevFromLoc(p.born.loc);
		if (isHometownInRecruitingRegion(state, program.recruitingRegion)) {
			factor *= PIPELINE_GEO_FACTOR[program.pipelineClass];
		}
	}
	return factor;
};
