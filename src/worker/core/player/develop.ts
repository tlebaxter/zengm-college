import {
	NOT_REAL_POSITIONS,
	PHASE,
	PLAYER,
	POSITIONS,
} from "../../../common/constants.ts";
import {
	developSeason,
	developSeasonSync,
	getRealPlayerDeterminismInfo,
} from "./developSeason.ts";
import ovr from "./ovr.ts";
import pos from "./pos.ts";
import skills from "./skills.ts";
import { isCollegiateFootball } from "../../../common/collegiateFootballRules.ts";
import { g, helpers } from "../../util/index.ts";
import type {
	MinimalPlayerRatings,
	NonEmptyArray,
} from "../../../common/types.ts";
import potEstimator from "./potEstimator.ts";
import { heightToInches } from "./heightToInches.ts";
import {
	adjustFootballPotForFrame,
	advanceFootballWeight,
	applyFootballAthleticFeedback,
	deriveFrameWeight,
	footballFrameFit,
	footballLeagueScales,
} from "./footballFrame.ts";
import { TOO_MANY_TEAMS_TOO_SLOW } from "../season/getInitialNumGamesConfDivSettings.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { bySport } from "../../../common/sportFunctions.ts";
import { last } from "../../../common/utils.ts";
import type { CollegiateClass } from "../../../common/collegiateEligibility.ts";
import { getCollegiateEligibilityInfo } from "../../../common/collegiateEligibility.ts";
import type { CollegeGrowthArchetype } from "../../../common/collegiateRecruitProfile.ts";
import {
	collegiateDevelopSeason,
	getCollegeRole,
	getLastSeasonGamesPlayed,
	updateCollegeDisplayedPot,
} from "../../../common/collegiateDevelopSeason.ts";

// ovrs and pots only exist in sports with position-specific ratings, and there they have a value for every position
const getRatingByPos = (
	ratingsByPos: Record<string, number> | undefined,
	pos: string,
) => ratingsByPos![pos]!;

const NUM_SIMULATIONS = 20; // Higher is more accurate, but slower. Low accuracy is fine, though!

// Repeatedly simulate aging up to 29, and pick the 75th percentile max
export const monteCarloPot = async ({
	ratings,
	age,
	srID,
	pos,
	usePotEstimator,
}: {
	ratings: MinimalPlayerRatings;
	age: number;
	srID?: string;
	pos?: string;
	usePotEstimator?: boolean;
}): Promise<number> => {
	if (age >= 29) {
		return pos ? getRatingByPos(ratings.ovrs, pos) : ratings.ovr;
	}

	if (
		bySport({
			baseball: true,
			basketball:
				usePotEstimator || g.get("numActiveTeams") >= TOO_MANY_TEAMS_TOO_SLOW,
			football: true,
			hockey: true,
		})
	) {
		let ovr;
		let pot;

		if (__SPORT !== "basketball") {
			if (pos === undefined) {
				throw new Error("pos is required for potEstimator");
			}

			ovr = getRatingByPos(ratings.ovrs, pos);
			pot = potEstimator(ovr, age, pos);
		} else {
			ovr = ratings.ovr;
			pot = potEstimator(ovr, age);
		}

		if (ovr > pot) {
			return ovr;
		}

		return helpers.bound(Math.round(pot), 0, 100);
	}

	const maxOvrs = [];

	// Only do the async part once, rather than in every iteration of the loop
	const realPlayerDeterminismInfo = await getRealPlayerDeterminismInfo(
		srID,
		true,
	);

	for (let i = 0; i < NUM_SIMULATIONS; i++) {
		// Shallow copy is sufficient because developSeason (only basketball gets here) only modifies top level numeric ratings
		const copiedRatings = { ...ratings };
		let maxOvr = pos ? getRatingByPos(ratings.ovrs, pos) : ratings.ovr;

		for (let ageTemp = age + 1; ageTemp < 30; ageTemp++) {
			developSeasonSync(
				copiedRatings,
				ageTemp,
				DEFAULT_LEVEL,
				realPlayerDeterminismInfo,
			);

			const currentOvr = ovr(copiedRatings, pos);

			if (currentOvr > maxOvr) {
				maxOvr = currentOvr;
			}
		}

		maxOvrs.push(maxOvr);
	}

	return maxOvrs.sort((a, b) => a - b)[Math.floor(0.75 * NUM_SIMULATIONS)]!;
};

/**
 * Develop (increase/decrease) player's ratings. This operates on whatever the last row of p.ratings is.
 *
 * Make sure to call updateValues after this! Otherwise, player values will be out of sync.
 *
 * @memberOf core.player
 * @param {Object} p Player object.
 * @param {number=} years Number of years to develop (default 1).
 * @param {boolean=} newPlayer Generating a new player? (default false). If true, then the player's age is also updated based on years.
 * @param {number=} coachingLevel
 * @return {Object} Updated player object.
 */
const COLLEGE_CLASSES: readonly CollegiateClass[] = [
	"Fr",
	"So",
	"Jr",
	"Sr",
	"Grad",
];

const applyCollegeOvrAndPos = (
	p: {
		pos?: string;
		ratings: NonEmptyArray<MinimalPlayerRatings>;
	},
	ratings: MinimalPlayerRatings,
) => {
	let nextPos;
	let maxOvr = -Infinity;

	ratings.ovrs = POSITIONS.reduce<Record<string, number>>((ovrs, pos2) => {
		ovrs[pos2] = ovr(ratings, pos2);

		if (!NOT_REAL_POSITIONS.has(pos2) && ovrs[pos2] > maxOvr) {
			nextPos = pos2;
			maxOvr = ovrs[pos2];
		}

		return ovrs;
	}, {});

	if (nextPos === undefined) {
		throw new Error("Should never happen");
	}

	if (typeof p.pos === "string") {
		nextPos = p.pos;
	}

	ratings.ovr = ratings.ovrs[nextPos]!;
	ratings.pos = nextPos;
	return nextPos;
};

const applyCollegeOvrFloor = (
	ratings: MinimalPlayerRatings,
	collegePeakOvr: number | undefined,
) => {
	if (collegePeakOvr === undefined) {
		return;
	}

	const floor = collegePeakOvr - 6;
	if (ratings.ovr >= floor) {
		return;
	}

	const bump = floor - ratings.ovr;
	const skip = new Set(["hgt", "ovr", "pot", "fuzz", "season", "injuryIndex"]);
	for (const key of Object.keys(ratings)) {
		if (skip.has(key)) {
			continue;
		}
		const current = ratings[key as keyof MinimalPlayerRatings];
		if (typeof current === "number") {
			(ratings as unknown as Record<string, number>)[key] = helpers.bound(
				current + bump,
				0,
				100,
			);
		}
	}
};

type DevelopPlayer = {
	born: {
		loc: string;
		year: number;
	};
	draft: {
		ovr: number;
		pot: number;
		skills: string[];
	};
	pos?: string;
	ratings: NonEmptyArray<MinimalPlayerRatings>;
	tid: number;
	hgt?: number;
	weight: number;
	frameWeight?: number;
	physicalOutlier?: boolean;
	srID?: string;
	highSchoolClassYear?: number;
	collegiateSeasonsUsed?: number;
	stats?: {
		season: number;
		gp?: number;
		playoffs?: boolean;
	}[];
	collegeGrowthArchetype?: CollegeGrowthArchetype;
	collegePeakOvr?: number;
	lastCollegeOvrDelta?: number;
	injuries?: {
		season: number;
		games: number;
	}[];
};

const ratingStrength = (ratings: MinimalPlayerRatings) => {
	if ("stre" in ratings && typeof ratings.stre === "number") {
		return ratings.stre;
	}
	return 0;
};

const writeStrength = (ratings: MinimalPlayerRatings, value: number) => {
	if ("stre" in ratings && typeof ratings.stre === "number") {
		ratings.stre = value;
	}
};

const scaledFootballBody = (
	p: DevelopPlayer,
	ratings: MinimalPlayerRatings,
) => {
	const scales = footballLeagueScales();
	const heightScale = Math.max(scales.heightScale, 0.05);
	const bodyScale = Math.max(scales.bodyScale, 0.05);
	const heightInInches =
		(typeof p.hgt === "number" ? p.hgt : heightToInches(ratings.hgt)) /
		heightScale;
	const frameWeight =
		(p.frameWeight ??
			Math.round(deriveFrameWeight(ratings.pos, heightInInches) * bodyScale)) /
		bodyScale;
	return {
		heightScale,
		bodyScale,
		heightInInches,
		weight: p.weight / bodyScale,
		frameWeight,
	};
};

const missedFootballSeason = (p: DevelopPlayer, season: number) => {
	if (
		p.injuries?.some(
			(injury) => injury.season === season - 1 && injury.games >= 6,
		)
	) {
		return true;
	}
	const gamesPlayed = getLastSeasonGamesPlayed(p.stats, season);
	return gamesPlayed !== undefined && gamesPlayed <= 2;
};

const develop = async (
	p: DevelopPlayer,
	years: number = 1,
	newPlayer: boolean = false,
	coachingLevel: number = DEFAULT_LEVEL,
	skipPot: boolean = false, // Only for making testing or core/debug faster
	facilitiesLevel: number = DEFAULT_LEVEL,
) => {
	const ratings = last(p.ratings);
	// A manual position is the one this player develops at. Apply it before growth so the season uses that position, not the previous label.
	if (typeof p.pos === "string") {
		ratings.pos = p.pos;
	}
	let age = ratings.season - p.born.year;
	const collegeFootball = isCollegiateFootball(
		Object.hasOwn(g, "collegiateMode") ? g.get("collegiateMode") : false,
	);

	for (let i = 0; i < years; i++) {
		// (CONFUSING!) Don't increment age for existing players developing one season (i.e. newPhasePreseason) because the season is already incremented before this function is called. But in other scenarios (new league and draft picks), the season is not changing, so age should be incremented every iteration of this loop.
		if (newPlayer || years > 1) {
			age += 1;
		}

		if (!ratings.locked) {
			const heightRatingBefore = ratings.hgt;
			const strengthBefore = ratingStrength(ratings);
			const speedBefore = ratings.spd;
			if (collegeFootball) {
				const ovrBefore = ratings.ovr;
				const collegiateClass =
					newPlayer || years > 1
						? COLLEGE_CLASSES[Math.min(i, COLLEGE_CLASSES.length - 1)]!
						: getCollegiateEligibilityInfo(
								{
									draft: { year: p.highSchoolClassYear ?? ratings.season },
									highSchoolClassYear: p.highSchoolClassYear,
									collegiateSeasonsUsed: p.collegiateSeasonsUsed,
									stats: p.stats,
								},
								ratings.season,
								g.get("phase") ?? PHASE.PRESEASON,
							).collegiateClass;
				const role = getCollegeRole(
					getLastSeasonGamesPlayed(p.stats, ratings.season),
				);
				const developed = collegiateDevelopSeason({
					ratings,
					age,
					collegiateClass,
					archetype: p.collegeGrowthArchetype,
					role,
					lastCollegeOvrDelta: p.lastCollegeOvrDelta,
					coachingLevel,
				});
				applyCollegeOvrAndPos(p, ratings);
				applyCollegeOvrFloor(ratings, p.collegePeakOvr);
				applyCollegeOvrAndPos(p, ratings);
				ratings.pot = updateCollegeDisplayedPot({
					currentPot: ratings.pot,
					ovr: ratings.ovr,
					targetDelta: developed.targetDelta,
					role: developed.role,
				});
				p.lastCollegeOvrDelta = ratings.ovr - ovrBefore;
				p.collegePeakOvr = Math.max(
					p.collegePeakOvr ?? ratings.ovr,
					ratings.ovr,
				);
			} else {
				await developSeason(ratings, age, p.srID, coachingLevel, false);
			}

			if (__SPORT === "football") {
				const scales = footballLeagueScales();
				const heightScale = Math.max(scales.heightScale, 0.05);
				const bodyScale = Math.max(scales.bodyScale, 0.05);
				if (typeof p.hgt === "number" && ratings.hgt !== heightRatingBefore) {
					const nextHeight = heightToInches(ratings.hgt);
					const grew = nextHeight - p.hgt / heightScale;
					p.hgt = Math.round(nextHeight * heightScale);
					if (grew > 0) {
						const currentFrame =
							(p.frameWeight ??
								Math.round(
									deriveFrameWeight(ratings.pos, nextHeight) * bodyScale,
								)) / bodyScale;
						p.frameWeight = Math.round((currentFrame + grew * 5) * bodyScale);
					}
				}
				if (p.frameWeight === undefined) {
					const inches =
						(typeof p.hgt === "number" ? p.hgt : heightToInches(ratings.hgt)) /
						heightScale;
					p.frameWeight = Math.round(
						deriveFrameWeight(ratings.pos, inches) * bodyScale,
					);
				}
				const weightBefore = p.weight / bodyScale;
				const frameWeight = p.frameWeight / bodyScale;
				const weightAfter = advanceFootballWeight({
					pos: ratings.pos,
					age,
					weight: weightBefore,
					frameWeight,
					strengthGain: ratingStrength(ratings) - strengthBefore,
					missedSeason: missedFootballSeason(p, ratings.season),
					facilitiesLevel,
				});
				p.weight = Math.round(weightAfter * bodyScale);
				const heightInInches =
					(typeof p.hgt === "number" ? p.hgt : heightToInches(ratings.hgt)) /
					heightScale;
				const adjusted = applyFootballAthleticFeedback({
					pos: ratings.pos,
					heightInInches,
					weightBefore,
					weightAfter,
					frameWeight,
					streBefore: strengthBefore,
					spdBefore: speedBefore,
					stre: ratingStrength(ratings),
					spd: ratings.spd,
					physicalOutlier: p.physicalOutlier,
				});
				writeStrength(ratings, adjusted.stre);
				ratings.spd = adjusted.spd;
			}
		}
	}

	// years===0 condition is so editing locked player in God Mode will update ovr and pot
	if (!ratings.locked || years === 0) {
		// Run these even for players developing 0 seasons
		if (__SPORT === "basketball") {
			ratings.ovr = ovr(ratings);

			if (!skipPot) {
				ratings.pot = await monteCarloPot({ ratings, age, srID: p.srID });
			}

			if (typeof p.pos === "string") {
				// Must be a custom league player, let's not rock the boat
				ratings.pos = p.pos;
			} else {
				ratings.pos = pos(ratings);
			}
		} else {
			const nextPos = applyCollegeOvrAndPos(p, ratings);

			if (!skipPot) {
				if (collegeFootball) {
					const displayedPot = Math.max(ratings.pot, ratings.ovr);
					ratings.pot = displayedPot;
					ratings.pots = {};
					for (const pos2 of POSITIONS) {
						ratings.pots[pos2] = Math.max(
							displayedPot,
							ratings.ovrs?.[pos2] ?? 0,
						);
					}
				} else {
					ratings.pots = {};
					for (const pos2 of POSITIONS) {
						ratings.pots[pos2] = await monteCarloPot({
							ratings,
							age,
							srID: p.srID,
							pos: pos2,
						});
					}
					if (__SPORT === "football") {
						const body = scaledFootballBody(p, ratings);
						for (const pos2 of POSITIONS) {
							ratings.pots[pos2] = adjustFootballPotForFrame({
								pot: ratings.pots[pos2]!,
								ovr: ratings.ovrs?.[pos2] ?? ratings.ovr,
								age,
								pos: pos2,
								frameFit: footballFrameFit({
									pos: pos2,
									heightInInches: body.heightInInches,
									weight: body.weight,
									frameWeight: body.frameWeight,
								}),
								physicalOutlier: p.physicalOutlier,
							});
						}
					}
					ratings.pot = ratings.pots[nextPos]!;
				}
			}

			ratings.pos = nextPos;
		}
	}

	if (collegeFootball && p.collegePeakOvr === undefined) {
		p.collegePeakOvr = ratings.ovr;
	}

	ratings.skills = skills(ratings);

	if (p.tid === PLAYER.UNDRAFTED) {
		p.draft.ovr = ratings.ovr;

		if (!skipPot) {
			p.draft.pot = ratings.pot;
		}

		p.draft.skills = ratings.skills;
	}

	if (newPlayer) {
		p.born.year -= years;
	}
};

export default develop;
