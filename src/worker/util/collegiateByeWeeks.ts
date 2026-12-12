import { PHASE } from "../../common/constants.ts";
import { collegiateByeDays } from "../../common/collegiateByeWeeks.ts";
import { isAllStarGame } from "../../common/specialGames.ts";
import { isSport } from "../../common/sportFunctions.ts";
import type { LocalStateUI } from "../../common/types.ts";
import { idb } from "../db/index.ts";
import getSchedule from "../core/season/getSchedule.ts";
import g from "./g.ts";
import { toUI } from "./toUI.ts";

const byeMarker = (
	day: number,
	userTid: number,
	played: boolean,
): LocalStateUI["games"][number] => ({
	gid: -1000 - day,
	bye: true,
	byePlayed: played,
	day,
	teams: [{ tid: userTid }, { tid: userTid }],
});

export const collegiateByeMarkers = async (): Promise<
	LocalStateUI["games"]
> => {
	if (!g.get("collegiateMode") || !isSport("football")) {
		return [];
	}
	if (g.get("phase") !== PHASE.REGULAR_SEASON) {
		return [];
	}
	const userTid = g.get("userTid");
	const playedDays: number[] = [];
	const userDays: number[] = [];
	for (const game of await idb.cache.games.getAll()) {
		if (game.playoffs || game.day === undefined) {
			continue;
		}
		if (isAllStarGame(game.teams[0].tid, game.teams[1].tid)) {
			continue;
		}
		playedDays.push(game.day);
		if (game.teams[0].tid === userTid || game.teams[1].tid === userTid) {
			userDays.push(game.day);
		}
	}
	const schedule = await getSchedule(true);
	const currentDay = schedule[0]?.day;
	if (
		currentDay !== undefined &&
		schedule.some(
			(game) => game.homeTid === userTid || game.awayTid === userTid,
		)
	) {
		userDays.push(currentDay);
	}
	return collegiateByeDays({ playedDays, currentDay, userDays }).map((bye) =>
		byeMarker(bye.day, userTid, bye.played),
	);
};

export const syncCollegiateByeMarkers = async () => {
	const markers = await collegiateByeMarkers();
	if (markers.length === 0) {
		return;
	}
	await toUI("mergeGames", [markers]);
};
