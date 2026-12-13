import { COLLEGIATE_GEO_MAP } from "./collegeTeamGeo.ts";
import { COLLEGIATE_PROGRAM_CLASS_MAP } from "./collegeProgramClasses.ts";
import {
	computeExitBuyout,
	conferenceTravelExpense,
	estimateConferenceMarketValue,
	mediaForSchool,
	type CollegiateTier,
	type ConferenceMarketMember,
	type ConferenceMarketValuation,
	type MediaDeal,
	type MediaRevenueSplit,
	type PostseasonDistribution,
} from "./collegiateFinance.ts";
import { haversineMiles } from "./haversine.ts";
import { isServiceAcademy } from "./collegiateServiceAcademy.ts";

export type CollegiateRealignmentPace = "off" | "realistic" | "active";

export type CollegiateRealignmentPendingMove = {
	id: string;
	tid: number;
	fromCid: number;
	toCid: number;
	announcedSeason: number;
	effectiveSeason: number;
	reason: string;
	buyout: number;
	shareWaiverYears?: number;
	rampInYears?: number;
	newConferenceName?: string;
	newConferenceAbbrev?: string;
	newConferenceTier?: CollegiateTier;
	subdivisionChange?: "fcsToFbs" | "fbsToFcs";
	/** P4 independent's chosen CFP distribution. Ignored for Group of 6 and FCS. */
	postseasonDistribution?: PostseasonDistribution;
};

export type CollegiateRealignmentHistoryEntry = {
	id: string;
	season: number;
	effectiveSeason: number;
	kind: "move" | "collapse" | "charter" | "tierChange" | "policy" | "tvDeal";
	tid?: number;
	region?: string;
	fromCid?: number;
	fromConfName?: string;
	toCid?: number;
	toConfName?: string;
	summary: string;
	buyout?: number;
};

export type CollegiateConferencePolicy = {
	cid: number;
	conferenceGames: number | "roundRobin";
	playChampionshipGame: boolean;
	minimumPowerGames: number;
	revenueSplit: MediaRevenueSplit;
	useDivisions: boolean;
	/** Missing values fall back to the conference name: SEC hybrid, ACC performance, everyone else equal. */
	postseasonDistribution?: PostseasonDistribution;
};

export type CollegiateRealignmentUserOffer = {
	id: string;
	kind: "invite" | "expansionVote" | "tvNegotiation" | "policyVote";
	season: number;
	targetCid?: number;
	targetConfName?: string;
	candidateTids?: number[];
	effectiveSeason?: number;
	projectedTvShare?: number;
	buyout?: number;
	rampInYears?: number;
	shareWaiverYears?: number;
	travelDelta?: number;
	summary: string;
};

export type CollegiateConferencePhaseState = {
	season: number;
	active: boolean;
	triggers: string[];
	pendingOffers: CollegiateRealignmentUserOffer[];
};

export type RealignmentSchoolState = {
	tid: number;
	cid: number;
	region: string;
	name: string;
	abbrev: string;
	tier: CollegiateTier;
	prestige: number;
	initialPrestige: number;
	rollingPrestige: number;
	alumniWealth: number;
	pop: number;
	stadiumCapacity: number;
	cash: number;
	profit: number;
	conferenceJoinedSeason: number;
};

export type RealignmentConfState = {
	cid: number;
	name: string;
	abbrev?: string;
	tier: CollegiateTier;
};

export const FBS_MIN_CONFERENCE_SIZE = 6;
export const FBS_MAX_CONFERENCE_SIZE = 20;
export const FCS_MIN_CONFERENCE_SIZE = 6;
export const FCS_MAX_CONFERENCE_SIZE = 16;
export const FBS_TRANSITION_FEE = 5_000; // $5M in thousands

const PROTECTED_CONFERENCES = new Set(["Ivy League"]);

export const isProtectedFromInvoluntaryRealignment = (
	region: string,
	confName: string,
): boolean => {
	if (isServiceAcademy(region)) {
		return true;
	}
	if (region === "Notre Dame") {
		return true;
	}
	if (PROTECTED_CONFERENCES.has(confName)) {
		return true;
	}
	return false;
};

export const evaluateSchoolDrift = (school: RealignmentSchoolState) => {
	const prestigeGap = school.prestige - school.initialPrestige;
	const rollingGap = school.rollingPrestige - school.initialPrestige;
	const sustainedGap = Math.round(0.6 * rollingGap + 0.4 * prestigeGap);
	const risingUp =
		(school.tier === "G6" &&
			school.rollingPrestige >= 68 &&
			sustainedGap >= 8 &&
			school.alumniWealth >= 50) ||
		(school.tier === "FCS" &&
			school.rollingPrestige >= 46 &&
			sustainedGap >= 8 &&
			school.alumniWealth >= 40 &&
			school.stadiumCapacity >= 15_000);
	const lagging =
		(school.tier === "P4" &&
			school.rollingPrestige <= 56 &&
			sustainedGap <= -10) ||
		(school.tier === "G6" &&
			school.rollingPrestige <= 34 &&
			sustainedGap <= -10 &&
			school.profit < -3_000);
	return {
		prestigeGap,
		rollingGap,
		sustainedGap,
		risingUp,
		lagging,
	};
};

const toMarketMember = (s: RealignmentSchoolState): ConferenceMarketMember => ({
	tid: s.tid,
	region: s.region,
	prestige: s.prestige,
	initialPrestige: s.initialPrestige,
	alumniWealth: s.alumniWealth,
	pop: s.pop,
	tier: s.tier,
});

export type ConferenceStabilityReport = {
	cid: number;
	name: string;
	tier: CollegiateTier;
	memberCount: number;
	contractPerSchool: number;
	marketValuation: ConferenceMarketValuation;
	/** > 1 means market exceeds contract (underpaid); < 1 means overpaid (haircut coming). */
	marketToContractRatio: number;
	yearsRemaining: number;
	inRenewalWindow: boolean;
	superConferenceStrain: number;
	belowFloor: boolean;
	suggestedTier: CollegiateTier;
};

export const evaluateConferenceStability = (
	conf: RealignmentConfState,
	members: readonly RealignmentSchoolState[],
	activeDeal: MediaDeal | undefined,
	season: number,
): ConferenceStabilityReport => {
	const marketValuation = estimateConferenceMarketValue(
		members.map(toMarketMember),
		conf.tier,
	);
	const memberCount = members.length;
	const contractPerSchool =
		activeDeal && memberCount > 0
			? Math.round(activeDeal.annualPayout / memberCount)
			: marketValuation.perSchoolPayout;
	const marketToContractRatio =
		contractPerSchool > 0
			? marketValuation.perSchoolPayout / contractPerSchool
			: 1;
	const yearsRemaining = activeDeal
		? Math.max(0, activeDeal.endSeason - season + 1)
		: 0;
	const inRenewalWindow = yearsRemaining <= 2;

	// Super-conference strain climbs past 16 members as travel and revenue spread mount.
	const regions = members.map((m) => m.region);
	const avgTravel =
		memberCount > 1
			? members.reduce(
					(sum, m) =>
						sum + conferenceTravelExpense(m.region, regions, conf.tier),
					0,
				) / memberCount
			: 0;
	const sizeExcess = Math.max(0, memberCount - 16);
	const superConferenceStrain = Math.min(
		1,
		sizeExcess * 0.15 + Math.min(0.4, avgTravel / 10_000),
	);

	const minSize =
		conf.tier === "FCS" ? FCS_MIN_CONFERENCE_SIZE : FBS_MIN_CONFERENCE_SIZE;
	const belowFloor =
		conf.name !== "FBS Independents" &&
		memberCount > 0 &&
		memberCount < minSize;

	let suggestedTier: CollegiateTier = conf.tier;
	if (conf.name !== "FBS Independents" && conf.tier !== "FCS") {
		if (
			conf.tier === "P4" &&
			(memberCount < minSize ||
				(marketValuation.avgPrestige < 62 &&
					marketValuation.perSchoolPayout < 24_000))
		) {
			suggestedTier = "G6";
		} else if (
			conf.tier === "G6" &&
			memberCount >= minSize &&
			marketValuation.avgPrestige >= 68 &&
			marketValuation.perSchoolPayout >= 34_000
		) {
			suggestedTier = "P4";
		}
	}

	return {
		cid: conf.cid,
		name: conf.name,
		tier: conf.tier,
		memberCount,
		contractPerSchool,
		marketValuation,
		marketToContractRatio,
		yearsRemaining,
		inRenewalWindow,
		superConferenceStrain,
		belowFloor,
		suggestedTier,
	};
};

export type ExpansionVoteResult = {
	approved: boolean;
	yesVotes: number;
	noVotes: number;
	requiredVotes: number;
	votesByTid: Record<number, boolean>;
	projectedPerSchoolBefore: number;
	projectedPerSchoolAfter: number;
	avgTravelDelta: number;
};

export const evaluateExpansionVote = ({
	conf,
	incumbents,
	candidates,
	deals,
	season,
	smuWaiverYears = 0,
	rampInYears = 0,
}: {
	conf: RealignmentConfState;
	incumbents: readonly RealignmentSchoolState[];
	candidates: readonly RealignmentSchoolState[];
	deals: readonly MediaDeal[];
	season: number;
	smuWaiverYears?: number;
	rampInYears?: number;
}): ExpansionVoteResult => {
	const beforeVal = estimateConferenceMarketValue(
		incumbents.map(toMarketMember),
		conf.tier,
	);
	const projectedCandidates = candidates.map((c) => ({
		...c,
		tier: conf.tier,
	}));
	const combined = [...incumbents, ...projectedCandidates];
	const afterVal = estimateConferenceMarketValue(
		combined.map(toMarketMember),
		conf.tier,
	);
	const deal = deals.find((d) => d.id === `conf:${conf.cid}`);
	const currentPerSchool =
		deal && incumbents.length > 0
			? Math.round(deal.annualPayout / incumbents.length)
			: beforeVal.perSchoolPayout;

	// Compute incumbent near-term payout considering pro-rata or SMU 0%-share waiver.
	const peerAdding = candidates.every((c) => c.tier === conf.tier);
	const effectiveNewcomers =
		smuWaiverYears > 0
			? 0
			: rampInYears > 0
				? candidates.length * 0.5
				: candidates.length;
	const proRataPot =
		deal && (deal.proRata ?? conf.tier === "P4") && peerAdding
			? deal.annualPayout + currentPerSchool * candidates.length
			: (deal?.annualPayout ?? afterVal.totalAnnualPayout);
	const effectiveDivisor = Math.max(1, incumbents.length + effectiveNewcomers);
	const nearTermPerSchool = Math.round(proRataPot / effectiveDivisor);

	const beforeRegions = incumbents.map((m) => m.region);
	const afterRegions = combined.map((m) => m.region);

	let totalTravelDelta = 0;
	const votesByTid: Record<number, boolean> = {};
	let yesVotes = 0;
	const evenBonus = combined.length % 2 === 0 ? 0.08 : -0.04;
	const waiverBonus = Math.min(0.35, smuWaiverYears * 0.06);
	const marketLift =
		beforeVal.perSchoolPayout > 0
			? (afterVal.perSchoolPayout - beforeVal.perSchoolPayout) /
				beforeVal.perSchoolPayout
			: 0;
	const nearTermLift =
		currentPerSchool > 0
			? (nearTermPerSchool - currentPerSchool) / currentPerSchool
			: 0;

	const maxSize =
		conf.tier === "FCS" ? FCS_MAX_CONFERENCE_SIZE : FBS_MAX_CONFERENCE_SIZE;
	const overCap = combined.length > maxSize;

	for (const inc of incumbents) {
		const beforeTravel = conferenceTravelExpense(
			inc.region,
			beforeRegions,
			conf.tier,
		);
		const afterTravel = conferenceTravelExpense(
			inc.region,
			afterRegions,
			conf.tier,
		);
		const travelDelta = afterTravel - beforeTravel;
		totalTravelDelta += travelDelta;
		const travelPenalty =
			currentPerSchool > 0 ? travelDelta / currentPerSchool : 0;

		const avgCandPrestige =
			candidates.reduce((sum, c) => sum + c.prestige, 0) /
			Math.max(1, candidates.length);
		const prestigeFit = (avgCandPrestige - (beforeVal.avgPrestige - 6)) / 100;

		const score =
			0.55 * marketLift +
			0.45 * nearTermLift +
			prestigeFit * 0.35 +
			waiverBonus +
			evenBonus -
			travelPenalty;
		const yes = !overCap && score >= -0.02;
		votesByTid[inc.tid] = yes;
		if (yes) {
			yesVotes += 1;
		}
	}

	const requiredVotes = Math.max(1, Math.ceil(incumbents.length * (2 / 3)));
	return {
		approved: !overCap && yesVotes >= requiredVotes,
		yesVotes,
		noVotes: incumbents.length - yesVotes,
		requiredVotes,
		votesByTid,
		projectedPerSchoolBefore: currentPerSchool,
		projectedPerSchoolAfter: Math.max(
			nearTermPerSchool,
			afterVal.perSchoolPayout,
		),
		avgTravelDelta:
			incumbents.length > 0
				? Math.round(totalTravelDelta / incumbents.length)
				: 0,
	};
};

export type PolicyVoteResult = {
	approved: boolean;
	yesVotes: number;
	noVotes: number;
	requiredVotes: number;
	votesByTid: Record<number, boolean>;
};

export const evaluatePolicyVote = ({
	members,
	currentPolicy,
	proposedPolicy,
	userTid,
}: {
	members: readonly RealignmentSchoolState[];
	currentPolicy: CollegiateConferencePolicy;
	proposedPolicy: CollegiateConferencePolicy;
	userTid?: number;
}): PolicyVoteResult => {
	const avgPrestige =
		members.reduce((sum, m) => sum + m.prestige, 0) /
		Math.max(1, members.length);
	const structural =
		proposedPolicy.revenueSplit !== currentPolicy.revenueSplit ||
		proposedPolicy.playChampionshipGame !== currentPolicy.playChampionshipGame;
	const requiredVotes = structural
		? Math.max(1, Math.ceil(members.length * (2 / 3)))
		: Math.floor(members.length / 2) + 1;

	const votesByTid: Record<number, boolean> = {};
	let yesVotes = 0;

	for (const member of members) {
		if (userTid !== undefined && member.tid === userTid) {
			votesByTid[member.tid] = true;
			yesVotes += 1;
			continue;
		}
		const isTopHalf = member.prestige >= avgPrestige;
		let score = 0;

		if (proposedPolicy.revenueSplit !== currentPolicy.revenueSplit) {
			if (proposedPolicy.revenueSplit === "equal") {
				score += isTopHalf ? -0.4 : 0.6;
			} else {
				score += isTopHalf ? 0.55 : -0.65;
			}
		}

		if (proposedPolicy.conferenceGames !== currentPolicy.conferenceGames) {
			if (proposedPolicy.conferenceGames === 9) {
				score += isTopHalf ? 0.35 : -0.2;
			} else {
				score += isTopHalf ? -0.15 : 0.35;
			}
		}

		if (
			proposedPolicy.playChampionshipGame !== currentPolicy.playChampionshipGame
		) {
			score += proposedPolicy.playChampionshipGame
				? isTopHalf
					? 0.4
					: -0.1
				: isTopHalf
					? -0.25
					: 0.25;
		}

		if (proposedPolicy.minimumPowerGames !== currentPolicy.minimumPowerGames) {
			const delta =
				proposedPolicy.minimumPowerGames - currentPolicy.minimumPowerGames;
			score += delta > 0 ? (isTopHalf ? 0.3 : -0.25) : isTopHalf ? -0.2 : 0.25;
		}

		if (proposedPolicy.useDivisions !== currentPolicy.useDivisions) {
			score += members.length >= 12 ? 0.15 : -0.35;
		}

		const yes = score >= 0;
		votesByTid[member.tid] = yes;
		if (yes) {
			yesVotes += 1;
		}
	}

	return {
		approved: yesVotes >= requiredVotes,
		yesVotes,
		noVotes: members.length - yesVotes,
		requiredVotes,
		votesByTid,
	};
};

export const evaluateFcsPromotion = (school: RealignmentSchoolState) => {
	const eligible =
		school.tier === "FCS" &&
		school.rollingPrestige >= 42 &&
		school.stadiumCapacity >= 15_000 &&
		school.alumniWealth >= 35;
	return {
		eligible,
		transitionFee: FBS_TRANSITION_FEE,
		reasons: [
			...(school.rollingPrestige < 42 ? ["Needs 42+ multi-year prestige"] : []),
			...(school.stadiumCapacity < 15_000
				? ["Needs 15,000+ stadium capacity"]
				: []),
			...(school.alumniWealth < 35 ? ["Needs 35+ alumni wealth"] : []),
		],
	};
};

export const evaluateFbsStepDown = (school: RealignmentSchoolState) => {
	const recommended =
		school.tier === "G6" &&
		school.rollingPrestige <= 36 &&
		(school.profit < -2_000 || school.cash < 0);
	return {
		eligible: school.tier === "G6" || school.tier === "P4",
		recommended,
	};
};

const areTravelPartnersOrRivals = (
	a: RealignmentSchoolState,
	b: RealignmentSchoolState,
): boolean => {
	const rivals = COLLEGIATE_PROGRAM_CLASS_MAP[a.region]?.rivals;
	if (rivals?.some((r) => r.region === b.region)) {
		return true;
	}
	const geoA = COLLEGIATE_GEO_MAP[a.region];
	const geoB = COLLEGIATE_GEO_MAP[b.region];
	if (!geoA || !geoB) {
		return false;
	}
	return haversineMiles(geoA, geoB) <= 420;
};

export const evaluateCharterConference = ({
	founder,
	invitees,
	deals,
	memberCounts,
	season,
	tier,
}: {
	founder: RealignmentSchoolState;
	invitees: readonly RealignmentSchoolState[];
	deals: readonly MediaDeal[];
	memberCounts: ReadonlyMap<number, number>;
	season: number;
	tier: CollegiateTier;
}) => {
	const cohort = [founder, ...invitees];
	const valuation = estimateConferenceMarketValue(
		cohort.map(toMarketMember),
		tier,
	);
	const acceptedTids: number[] = [founder.tid];
	const declinedTids: number[] = [];

	for (const school of invitees) {
		const currentMembers = memberCounts.get(school.cid) ?? 1;
		const currentDeal = deals.find((d) => d.id === `conf:${school.cid}`);
		const currentMedia = mediaForSchool(
			deals,
			school.cid,
			school.region,
			currentMembers,
		);
		const buyout = computeExitBuyout(currentDeal, currentMembers, season + 1);
		const annualizedBuyout = buyout / 5;
		const netGain =
			valuation.perSchoolPayout - (currentMedia + annualizedBuyout);
		if (netGain >= -1_500 || currentMembers < FBS_MIN_CONFERENCE_SIZE) {
			acceptedTids.push(school.tid);
		} else {
			declinedTids.push(school.tid);
		}
	}

	const viable = acceptedTids.length >= FBS_MIN_CONFERENCE_SIZE;
	return {
		viable,
		valuation,
		acceptedTids,
		declinedTids,
	};
};

export type RealignmentWaveResult = {
	pendingMoves: CollegiateRealignmentPendingMove[];
	userOffers: CollegiateRealignmentUserOffer[];
	tierChanges: {
		cid: number;
		fromTier: CollegiateTier;
		toTier: CollegiateTier;
	}[];
	collapsedCids: number[];
	triggers: string[];
};

export const runOffseasonRealignmentWave = ({
	season,
	pace,
	confs,
	schools,
	deals,
	cfpDealEndSeason,
	existingPending,
	userTid,
}: {
	season: number;
	pace: CollegiateRealignmentPace;
	confs: readonly RealignmentConfState[];
	schools: readonly RealignmentSchoolState[];
	deals: readonly MediaDeal[];
	cfpDealEndSeason?: number;
	existingPending: readonly CollegiateRealignmentPendingMove[];
	userTid?: number;
}): RealignmentWaveResult => {
	if (pace === "off") {
		return {
			pendingMoves: [],
			userOffers: [],
			tierChanges: [],
			collapsedCids: [],
			triggers: [],
		};
	}

	const pendingMoves: CollegiateRealignmentPendingMove[] = [];
	const userOffers: CollegiateRealignmentUserOffer[] = [];
	const tierChanges: {
		cid: number;
		fromTier: CollegiateTier;
		toTier: CollegiateTier;
	}[] = [];
	const collapsedCids: number[] = [];
	const triggers: string[] = [];

	const alreadyMovingTids = new Set(existingPending.map((m) => m.tid));
	const confByCid = new Map(confs.map((c) => [c.cid, c]));
	const workingCidByTid = new Map(schools.map((s) => [s.tid, s.cid]));
	const schoolByTid = new Map(schools.map((s) => [s.tid, s]));

	const membersOf = (cid: number) =>
		schools.filter((s) => workingCidByTid.get(s.tid) === cid);

	const cfpInWindow =
		cfpDealEndSeason !== undefined && cfpDealEndSeason - season <= 2;
	if (cfpInWindow) {
		triggers.push("CFP media contract is in its renewal window");
	}

	const userSchool =
		userTid !== undefined ? schoolByTid.get(userTid) : undefined;
	if (userSchool) {
		const userDeal = deals.find((d) => d.id === `conf:${userSchool.cid}`);
		if (userDeal && userDeal.endSeason - season <= 2) {
			triggers.push(
				`${confByCid.get(userSchool.cid)?.name ?? "Your conference"} TV deal expires after ${userDeal.endSeason}`,
			);
		}
	}

	const maxMovesThisSeason = pace === "active" ? 8 : 4;
	const minNetGainRatio = pace === "active" ? 1.12 : 1.22;

	// Run up to 2 domino rounds: Round 1 = upward poaching / tandem invites,
	// Round 2 = raided conferences backfill or collapse.
	for (let round = 0; round < 2; round++) {
		if (pendingMoves.length >= maxMovesThisSeason) {
			break;
		}
		const fbsConfs = confs
			.filter((c) => c.tier !== "FCS" && c.name !== "FBS Independents")
			.sort((a, b) => {
				if (a.tier !== b.tier) {
					return a.tier === "P4" ? -1 : 1;
				}
				return a.cid - b.cid;
			});

		for (const targetConf of fbsConfs) {
			if (pendingMoves.length >= maxMovesThisSeason) {
				break;
			}
			const incumbents = membersOf(targetConf.cid);
			const maxSize = FBS_MAX_CONFERENCE_SIZE;
			if (incumbents.length === 0 || incumbents.length >= maxSize) {
				continue;
			}
			const targetDeal = deals.find((d) => d.id === `conf:${targetConf.cid}`);
			const targetReport = evaluateConferenceStability(
				targetConf,
				incumbents,
				targetDeal,
				season,
			);
			const needsBackfill = incumbents.length < FBS_MIN_CONFERENCE_SIZE + 2;
			if (
				!needsBackfill &&
				!targetReport.inRenewalWindow &&
				!cfpInWindow &&
				pace !== "active"
			) {
				continue;
			}

			// Find movable candidates from weaker or overpaid conferences.
			const candidates = schools
				.filter((s) => {
					if (alreadyMovingTids.has(s.tid)) {
						return false;
					}
					const currentCid = workingCidByTid.get(s.tid)!;
					if (currentCid === targetConf.cid) {
						return false;
					}
					const currentConf = confByCid.get(currentCid);
					if (
						!currentConf ||
						isProtectedFromInvoluntaryRealignment(s.region, currentConf.name)
					) {
						return false;
					}
					if (s.tier === "FCS") {
						return targetConf.tier === "G6" && evaluateFcsPromotion(s).eligible;
					}
					const drift = evaluateSchoolDrift(s);
					const currentDeal = deals.find((d) => d.id === `conf:${currentCid}`);
					const currentMembers = membersOf(currentCid);
					const currentReport = evaluateConferenceStability(
						currentConf,
						currentMembers,
						currentDeal,
						season,
					);
					const leavingHaircut =
						currentReport.marketToContractRatio < 0.85 &&
						currentReport.inRenewalWindow;
					const movingUpTier =
						targetConf.tier === "P4" &&
						currentConf.tier === "G6" &&
						drift.risingUp;
					const horizontalUpgrade =
						targetConf.tier === currentConf.tier &&
						targetReport.marketValuation.perSchoolPayout >
							currentReport.contractPerSchool * minNetGainRatio &&
						(leavingHaircut ||
							currentReport.belowFloor ||
							drift.sustainedGap >= 6);
					return (
						movingUpTier ||
						horizontalUpgrade ||
						(needsBackfill && s.tier === targetConf.tier)
					);
				})
				.sort((a, b) => b.prestige - a.prestige);

			if (candidates.length === 0) {
				continue;
			}

			// Prefer a 2-team travel-partner/rival package when conference has room for 2
			// and adding 2 keeps/reaches an even count.
			const primary = candidates[0]!;
			const room = maxSize - incumbents.length;
			let selectedPackage: RealignmentSchoolState[] = [primary];
			if (room >= 2 && (incumbents.length + 2) % 2 === 0) {
				const partner = candidates.find(
					(c) => c.tid !== primary.tid && areTravelPartnersOrRivals(primary, c),
				);
				if (partner) {
					selectedPackage = [primary, partner];
				}
			}

			const rampInYears = selectedPackage.some(
				(c) => c.tier !== targetConf.tier,
			)
				? 3
				: 0;
			const vote = evaluateExpansionVote({
				conf: targetConf,
				incumbents,
				candidates: selectedPackage,
				deals,
				season,
				rampInYears,
			});
			if (!vote.approved) {
				continue;
			}

			// Check if each candidate rationally accepts (projected TV jump beats buyout).
			const accepting: RealignmentSchoolState[] = [];
			for (const cand of selectedPackage) {
				const fromCid = workingCidByTid.get(cand.tid)!;
				const fromDeal = deals.find((d) => d.id === `conf:${fromCid}`);
				const fromMembers = membersOf(fromCid).length;
				const currentPay = mediaForSchool(
					deals,
					fromCid,
					cand.region,
					fromMembers,
				);
				const effectiveSeason =
					fromDeal && fromDeal.endSeason === season + 1
						? season + 2
						: season + 1;
				const buyout = computeExitBuyout(
					fromDeal,
					fromMembers,
					effectiveSeason,
				);
				const netAnnualGain =
					vote.projectedPerSchoolAfter - (currentPay + buyout / 5);

				if (cand.tid === userTid) {
					userOffers.push({
						id: `invite-${season}-${targetConf.cid}-${cand.tid}`,
						kind: "invite",
						season,
						targetCid: targetConf.cid,
						targetConfName: targetConf.name,
						candidateTids: selectedPackage.map((s) => s.tid),
						effectiveSeason,
						projectedTvShare: vote.projectedPerSchoolAfter,
						buyout,
						rampInYears,
						travelDelta: vote.avgTravelDelta,
						summary: `${targetConf.name} invited ${cand.region} to join in ${effectiveSeason} (projected $${Math.round(vote.projectedPerSchoolAfter / 1000)}M/yr TV share, $${Math.round(buyout / 1000)}M buyout).`,
					});
					triggers.push(`${targetConf.name} invited your program to join`);
					alreadyMovingTids.add(cand.tid);
				} else if (netAnnualGain > 0 || fromMembers < FBS_MIN_CONFERENCE_SIZE) {
					accepting.push(cand);
				}
			}

			for (const mover of accepting) {
				if (pendingMoves.length >= maxMovesThisSeason) {
					break;
				}
				const fromCid = workingCidByTid.get(mover.tid)!;
				const fromDeal = deals.find((d) => d.id === `conf:${fromCid}`);
				const fromMembers = membersOf(fromCid).length;
				const effectiveSeason =
					fromDeal && fromDeal.endSeason === season + 1
						? season + 2
						: season + 1;
				const buyout = computeExitBuyout(
					fromDeal,
					fromMembers,
					effectiveSeason,
				);
				pendingMoves.push({
					id: `move-${season}-${mover.tid}-${targetConf.cid}`,
					tid: mover.tid,
					fromCid,
					toCid: targetConf.cid,
					announcedSeason: season,
					effectiveSeason,
					reason:
						mover.tier === "FCS"
							? `Promoted from FCS to ${targetConf.name}`
							: `Invited to ${targetConf.name} (${selectedPackage.length === 2 ? "tandem expansion" : "expansion"})`,
					buyout,
					rampInYears: rampInYears > 0 ? rampInYears : undefined,
					subdivisionChange: mover.tier === "FCS" ? "fcsToFbs" : undefined,
				});
				alreadyMovingTids.add(mover.tid);
				workingCidByTid.set(mover.tid, targetConf.cid);
			}
		}
	}

	// Check conference tier mobility and collapse after domino rounds.
	const independents = confs.find((c) => c.name === "FBS Independents");
	for (const conf of confs) {
		if (conf.name === "FBS Independents" || conf.tier === "FCS") {
			continue;
		}
		const remaining = membersOf(conf.cid);
		const deal = deals.find((d) => d.id === `conf:${conf.cid}`);
		const report = evaluateConferenceStability(conf, remaining, deal, season);
		if (report.suggestedTier !== conf.tier) {
			tierChanges.push({
				cid: conf.cid,
				fromTier: conf.tier,
				toTier: report.suggestedTier,
			});
		}
		if (report.belowFloor && independents && remaining.length > 0) {
			collapsedCids.push(conf.cid);
			for (const stranded of remaining) {
				if (alreadyMovingTids.has(stranded.tid)) {
					continue;
				}
				pendingMoves.push({
					id: `collapse-${season}-${stranded.tid}`,
					tid: stranded.tid,
					fromCid: conf.cid,
					toCid: independents.cid,
					announcedSeason: season,
					effectiveSeason: season + 1,
					reason: `${conf.name} fell below minimum membership and dissolved`,
					buyout: 0,
				});
				alreadyMovingTids.add(stranded.tid);
				if (stranded.tid === userTid) {
					triggers.push(`${conf.name} collapsed below minimum membership`);
				}
			}
		}
	}

	return {
		pendingMoves,
		userOffers,
		tierChanges,
		collapsedCids,
		triggers,
	};
};
