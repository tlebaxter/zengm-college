import g from "./g.ts";
import { getProcessedGames } from "./getProcessedGames.ts";
import { toUI } from "./toUI.ts";
import type { LocalStateUI } from "../../common/types.ts";
import { getOneUpcomingGame } from "./recomputeLocalUITeamOvrs.ts";
import { collegiateByeMarkers } from "./collegiateByeWeeks.ts";
import { userBowlScoreboxGame } from "./userBowlScoreboxGame.ts";

export const initUILocalGames = async () => {
	const userTid = g.get("userTid");

	// Start with completed games
	const games: LocalStateUI["games"] = (
		await getProcessedGames({
			tid: userTid,
			season: g.get("season"),
			includeAllStarGame: true,
		})
	).map((game) => ({
		day: game.day,
		forceWin: game.forceWin,
		gid: game.gid,
		overtimes: game.overtimes,
		numPeriods: game.numPeriods,
		teams: [
			{
				ovr: game.teams[0].ovr,
				pts: game.teams[0].pts,
				sPts: game.teams[0].sPts,
				tid: game.teams[0].tid,
				playoffs: game.teams[0].playoffs,
			},
			{
				ovr: game.teams[1].ovr,
				pts: game.teams[1].pts,
				sPts: game.teams[1].sPts,
				tid: game.teams[1].tid,
				playoffs: game.teams[1].playoffs,
			},
		],
	}));
	games.reverse();

	// Add one upcoming game - that's all that's ever shown in the UI.
	// A revealed bowl bid stands in until that game is actually scheduled.
	const upcomingGame = await getOneUpcomingGame();
	if (upcomingGame) {
		games.push(upcomingGame);
	} else {
		const bowlGame = await userBowlScoreboxGame(games);
		if (bowlGame) {
			games.push(bowlGame);
		}
	}
	games.push(...(await collegiateByeMarkers()));
	games.sort(
		(left, right) =>
			(left.day ?? Number.MAX_SAFE_INTEGER) -
			(right.day ?? Number.MAX_SAFE_INTEGER),
	);

	await toUI("updateLocal", [
		{
			games,
		},
	]);
};
