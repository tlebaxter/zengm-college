import { PHASE } from "../../common/constants.ts";
import { PENDING_BOWL_SCOREBOX_GID } from "../../common/revealedUserBowl.ts";
import { isSport } from "../../common/sportFunctions.ts";
import type { LocalStateUI } from "../../common/types.ts";
import { getUpcoming } from "../views/schedule.ts";
import { syncCollegiateByeMarkers } from "./collegiateByeWeeks.ts";
import g from "./g.ts";
import { toUI } from "./toUI.ts";

export const getOneUpcomingGame = async (): Promise<
	LocalStateUI["games"][number] | undefined
> => {
	const game = (
		await getUpcoming({
			tid: g.get("userTid"),
			onlyOneGame: true,
		})
	)[0];
	if (game) {
		return {
			day: game.day,
			finals: game.finals,
			gid: game.gid,
			teams: [
				{
					ovr: game.teams[0].ovr,
					tid: game.teams[0].tid,
					playoffs: game.teams[0].playoffs,
				},
				{
					ovr: game.teams[1].ovr,
					tid: game.teams[1].tid,
					playoffs: game.teams[1].playoffs,
				},
			],
		};
	}
};

export const recomputeLocalUITeamOvrs = async () => {
	// Only need to recompute ovrs for the user's upcoming game, no other ones are shown in UI
	const upcomingGame = await getOneUpcomingGame();
	if (upcomingGame) {
		// Drop the revealed-bowl placeholder so it cannot sit in front of the real game and hide its score.
		if (
			g.get("collegiateMode") &&
			isSport("football") &&
			g.get("phase") === PHASE.PLAYOFFS
		) {
			await toUI("deleteGames", [[PENDING_BOWL_SCOREBOX_GID]]);
		}
		await toUI("mergeGames", [[upcomingGame]]);
	}
	await syncCollegiateByeMarkers();
};
