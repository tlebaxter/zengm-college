import { PHASE } from "../../common/constants.ts";
import {
	PENDING_BOWL_SCOREBOX_GID,
	revealedUserBowl,
} from "../../common/revealedUserBowl.ts";
import { isSport } from "../../common/sportFunctions.ts";
import type { LocalStateUI, Player } from "../../common/types.ts";
import { last } from "../../common/utils.ts";
import { idb } from "../db/index.ts";
import { getActualPlayThroughInjuries } from "../core/game/loadTeams.ts";
import fuzzOvrs from "../core/player/fuzzOvrs.ts";
import fuzzRating from "../core/player/fuzzRating.ts";
import teamOvr from "../core/team/ovr.ts";
import g from "./g.ts";

const playedBowl = (
	bowl: { home: { tid: number }; away: { tid: number } },
	games: LocalStateUI["games"],
) =>
	games.some((game) => {
		if (game.teams[0].pts === undefined) {
			return false;
		}
		// A regular-season meeting is not this bowl. Bowl results carry playoff info.
		if (
			game.teams[0].playoffs === undefined &&
			game.teams[1].playoffs === undefined
		) {
			return false;
		}
		const tids = new Set(game.teams.map((team) => team.tid));
		return tids.has(bowl.home.tid) && tids.has(bowl.away.tid);
	});

const ovrPlayer = (player: Player) => {
	const ratings = last(player.ratings);
	return {
		injury: player.injury,
		value: player.value,
		ratings: {
			ovr: fuzzRating(ratings.ovr, ratings.fuzz),
			pos: ratings.pos,
			ovrs: fuzzOvrs(ratings.ovrs, ratings.fuzz),
		},
	};
};

const teamRating = async (tid: number) => {
	const [players, team] = await Promise.all([
		idb.cache.players.indexGetAll("playersByTid", tid),
		idb.cache.teams.get(tid),
	]);
	return teamOvr(players.map(ovrPlayer), {
		accountForInjuredPlayers: {
			numDaysInFuture: 0,
			playThroughInjuries: getActualPlayThroughInjuries(
				team
					? { tid: team.tid, playThroughInjuries: team.playThroughInjuries }
					: "default",
			),
		},
		playoffs: true,
	});
};

// Upcoming scorebar game for a bowl bid that has been announced but not scheduled.
export const userBowlScoreboxGame = async (
	completedGames: LocalStateUI["games"],
): Promise<LocalStateUI["games"][number] | undefined> => {
	if (
		!g.get("collegiateMode") ||
		!isSport("football") ||
		g.get("phase") !== PHASE.PLAYOFFS
	) {
		return undefined;
	}

	const playoffSeries = await idb.cache.playoffSeries.get(g.get("season"));
	if (!playoffSeries) {
		return undefined;
	}
	const bowl = revealedUserBowl(playoffSeries, g.get("userTid"));
	if (!bowl || playedBowl(bowl, completedGames)) {
		return undefined;
	}

	const [homeOvr, awayOvr] = await Promise.all([
		teamRating(bowl.home.tid),
		teamRating(bowl.away.tid),
	]);
	return {
		gid: PENDING_BOWL_SCOREBOX_GID,
		teams: [
			{ ovr: homeOvr, tid: bowl.home.tid },
			{ ovr: awayOvr, tid: bowl.away.tid },
		],
	};
};
