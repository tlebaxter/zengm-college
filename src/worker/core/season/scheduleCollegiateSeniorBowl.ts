import { isCollegiatePostseasonComplete } from "../../../common/collegiatePostseason.ts";
import { getExhibitionTeamNamesDefault } from "../../../common/exhibitionGame.ts";
import type { AllStars } from "../../../common/types.ts";
import { idb } from "../../db/index.ts";
import { g } from "../../util/index.ts";
import getSchedule from "./getSchedule.ts";

const isSeniorBowlGame = (game: { homeTid: number; awayTid: number }) =>
	game.homeTid === -1 && game.awayTid === -2;

export const isCollegiateSeniorBowlPending = async (): Promise<boolean> => {
	if (!g.get("collegiateMode")) {
		return false;
	}

	const allStars = await idb.merged.allStars.get(g.get("season"));
	if (allStars?.score) {
		return false;
	}

	const schedule = await getSchedule();
	if (schedule.some(isSeniorBowlGame)) {
		return true;
	}

	const playoffSeries = await idb.cache.playoffSeries.get(g.get("season"));
	return !!(
		playoffSeries &&
		isCollegiatePostseasonComplete(
			playoffSeries,
			g.get("numGamesPlayoffSeries", "current"),
		)
	);
};

// "Through playoffs" is counted before this game exists. Include it anyway so
// that click plays the Senior Bowl instead of stopping the day it gets scheduled.
export const collegiateSeniorBowlDaysRemaining = async (): Promise<number> => {
	if (!g.get("collegiateMode")) {
		return 0;
	}

	const allStars = await idb.merged.allStars.get(g.get("season"));
	return allStars?.score ? 0 : 1;
};

// A played Senior Bowl with no roster row, or one that cannot be simulated,
// still has to record a score. Otherwise the playoffs reschedule it forever
// and the pro draft never starts.
export const markCollegiateSeniorBowlComplete = async (
	score: [number, number] = [0, 0],
) => {
	const season = g.get("season");
	const existing = await idb.cache.allStars.get(season);
	if (existing?.score) {
		return;
	}

	const allStars: AllStars = existing ?? {
		season,
		teamNames: getExhibitionTeamNamesDefault(true),
		teams: [[], []],
		remaining: [],
		finalized: true,
		type: "top",
	};
	allStars.score = score;
	allStars.finalized = true;
	await idb.cache.allStars.put(allStars);
};

const scheduleCollegiateSeniorBowlIfNeeded = async (): Promise<boolean> => {
	if (!(await isCollegiateSeniorBowlPending())) {
		return false;
	}

	const schedule = await getSchedule();
	if (schedule.some(isSeniorBowlGame)) {
		return true;
	}

	await idb.cache.schedule.add({
		homeTid: -1,
		awayTid: -2,
		day: 0,
	});

	return true;
};

export default scheduleCollegiateSeniorBowlIfNeeded;
