import { POSITIONS } from "../../../common/constants.football.ts";
import { getCollegiateEligibilityInfo } from "../../../common/collegiateEligibility.ts";
import {
	getCollegiateMarketAsk,
	isCollegiateNilChartBaseSubstantial,
} from "../../../common/collegiateNilAsk.ts";
import {
	getCollegiateSchoolPaidSlotCount,
	isOutsideCollegiateTwoDeep,
	type CollegiatePaidDepthTier,
} from "../../../common/collegiateNilPaidDepth.ts";
import { getCollegiateProgramProfiles } from "../../../common/collegiateProgramProfile.ts";
import type { Player } from "../../../common/types.ts";
import type { Position } from "../../../common/types.football.ts";
import { last } from "../../../common/utils.ts";
import { idb } from "../../db/index.ts";
import { g } from "../../util/index.ts";
import { getContractStartSeason } from "../../util/getContractStartSeason.ts";
import { comparePlayersForFootballDepth } from "../team/genDepth.football.ts";
import { getNilSigningCap } from "../team/nilPoolHardCap.ts";

type DepthRatings = {
	ovr: number;
	pos: string;
	ovrs?: Record<string, number>;
};

type DepthPlayer = {
	pid: number;
	ratings: {
		pos: string;
		ovrs: Record<Position, number>;
	};
};

const depthRatings = (ratings: DepthRatings): DepthPlayer["ratings"] => {
	const ovrs = {} as Record<Position, number>;
	for (const position of POSITIONS) {
		ovrs[position] = ratings.ovrs?.[position] ?? ratings.ovr;
	}
	return {
		pos: ratings.pos,
		ovrs,
	};
};

const toDepthPlayer = (p: Player): DepthPlayer => {
	return {
		pid: p.pid,
		ratings: depthRatings(last(p.ratings)),
	};
};

// 1-based rank on the depth chart at his own position. A free agent is slotted
// in with the players already on the roster.
export const getCollegiatePositionDepthRank = (
	p: Player,
	roster: readonly Player[],
) => {
	const pos = last(p.ratings).pos;
	const players = roster.some((teammate) => teammate.pid === p.pid)
		? roster.map(toDepthPlayer)
		: [...roster.map(toDepthPlayer), toDepthPlayer(p)];
	const position = pos as Position;
	players.sort((a, b) => comparePlayersForFootballDepth(a, b, position));
	const index = players.findIndex((teammate) => teammate.pid === p.pid);
	return index === -1 ? players.length + 1 : index + 1;
};

export type CollegiateWalkOnDecision = {
	chartAsk: number;
	depthRank: number;
	oneYearWalkOn: boolean;
	outsideTwoDeep: boolean;
	paidSlots: number;
};

export const getCollegiateWalkOnDecision = async (
	p: Player,
	tid: number,
): Promise<CollegiateWalkOnDecision> => {
	const ratings = last(p.ratings);
	const chartAsk = getCollegiateMarketAsk({
		ovr: ratings.ovr,
		pos: ratings.pos,
		eligibilityRemaining: getCollegiateEligibilityInfo(
			p,
			g.get("season"),
			g.get("phase"),
		).eligibilityRemaining,
		maxContract: g.get("maxContract"),
	});
	const roster = await idb.cache.players.indexGetAll("playersByTid", tid);
	const depthRank = getCollegiatePositionDepthRank(p, roster);
	const outsideTwoDeep = isOutsideCollegiateTwoDeep(ratings.pos, depthRank);

	const team = await idb.cache.teams.get(tid);
	if (!team) {
		return {
			chartAsk,
			depthRank,
			oneYearWalkOn: true,
			outsideTwoDeep,
			paidSlots: 0,
		};
	}

	const nilPoolLimit = await getNilSigningCap(tid, getContractStartSeason());
	const profiles = getCollegiateProgramProfiles(await idb.cache.teams.getAll());
	const highGroupOfSix = profiles.get(tid)?.programBucket === "highG6";
	const paidSlots = getCollegiateSchoolPaidSlotCount(
		ratings.pos,
		nilPoolLimit,
		team.collegiateTier as CollegiatePaidDepthTier | undefined,
		highGroupOfSix,
	);
	const oneYearWalkOn =
		depthRank > paidSlots || !isCollegiateNilChartBaseSubstantial(ratings.ovr);

	return {
		chartAsk,
		depthRank,
		oneYearWalkOn,
		outsideTwoDeep,
		paidSlots,
	};
};

// A buried player only enters the portal for Fame. Playing time and a low
// willingness still move everyone the school is actually paying.
export const collegiateShouldEnterPortal = (input: {
	buried: boolean;
	fame: boolean;
	gradTransfer: boolean;
	lowPlayingTime: boolean;
	probWilling: number;
}) => {
	if (input.buried) {
		return input.fame;
	}
	return input.probWilling < 0.3 || input.lowPlayingTime || input.gradTransfer;
};

// Fame leaves a buried spot, including a walk-on deal. Other traits stay.
export const collegiateFameLeavesForPlayingTime = async (p: Player) => {
	if (!g.get("collegiateMode") || __SPORT !== "football" || p.tid < 0) {
		return false;
	}
	if (!g.get("playerMoodTraits") || !p.moodTraits.includes("F")) {
		return false;
	}
	const decision = await getCollegiateWalkOnDecision(p, p.tid);
	return decision.oneYearWalkOn || decision.outsideTwoDeep;
};
