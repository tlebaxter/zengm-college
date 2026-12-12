import { PHASE } from "../../../common/constants.ts";
import { isAllStarGame } from "../../../common/specialGames.ts";
import type { Team } from "../../../common/types.ts";
import g from "../../util/g.ts";
import GameSim from "../GameSim.ts";
import getDepthPlayers from "../team/getDepthPlayers.ts";

export type GameSimTeamInput = {
	id: number;
	cid?: number;
	depth?: Record<string, unknown>;
	player: { pid: number }[];
};

// Simulates one game, with the same settings as a real game in the league.
// Depth charts are resolved here so player objects in `depth` stay the same objects as `player`.
export const getGameResult = ({
	gid,
	day,
	teams,
	doPlayByPlay = false,
	homeCourtFactor = 1,
	neutralSite = false,
}: {
	gid: number;
	day: number | undefined;
	teams: [GameSimTeamInput, GameSimTeamInput];
	doPlayByPlay?: boolean;
	homeCourtFactor?: number;
	neutralSite?: boolean;
}) => {
	let dh: boolean | undefined;
	if (__SPORT === "baseball") {
		const dhSetting = g.get("dh");
		const cidHome = teams[0].cid;
		dh =
			dhSetting === "all" ||
			(cidHome !== undefined &&
				Array.isArray(dhSetting) &&
				dhSetting.includes(cidHome));
	}

	for (const t of teams) {
		if (t.depth !== undefined) {
			t.depth = getDepthPlayers(t.depth as Team["depth"], t.player, dh);
		}
	}

	let baseInjuryRate;
	const allStarGame = isAllStarGame(teams[0].id, teams[1].id);
	if (allStarGame) {
		// Fewer injuries in All-Star Game, and no injuries in playoffs All-Star Game
		if (g.get("phase") === PHASE.PLAYOFFS) {
			baseInjuryRate = 0;
		} else {
			baseInjuryRate = g.get("injuryRate") / 4;
		}
	} else {
		baseInjuryRate = g.get("injuryRate");
	}

	return new GameSim({
		gid,
		day,
		// LoadTeams already built the sport-specific roster. The constructor union
		// across sports cannot see that from this shared function.
		teams: teams as never,
		doPlayByPlay,
		homeCourtFactor,
		neutralSite: neutralSite || allStarGame,
		allStarGame,
		baseInjuryRate,

		// @ts-expect-error baseball dh is not on every sport's constructor
		dh,
	}).run();
};
