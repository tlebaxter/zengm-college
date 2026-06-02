import { isCollegiatePostseasonComplete } from "../../../common/collegiatePostseason.ts";
import { idb } from "../../db/index.ts";
import { g } from "../../util/index.ts";
import { getSchedule } from "./getSchedule.ts";

const scheduleCollegiateSeniorBowlIfNeeded = async (): Promise<boolean> => {
	if (!g.get("collegiateMode")) {
		return false;
	}

	const allStars = await idb.getCopy.allStars({ season: g.get("season") });
	if (allStars?.score) {
		return false;
	}

	const schedule = await getSchedule();
	if (schedule.some((game) => game.homeTid === -1 && game.awayTid === -2)) {
		return false;
	}

	const playoffSeries = await idb.cache.playoffSeries.get(g.get("season"));
	if (
		!playoffSeries ||
		!isCollegiatePostseasonComplete(
			playoffSeries,
			g.get("numGamesPlayoffSeries", "current"),
		)
	) {
		return false;
	}

	await idb.cache.schedule.add({
		homeTid: -1,
		awayTid: -2,
		day: 0,
		season: g.get("season"),
	});

	return true;
};

export default scheduleCollegiateSeniorBowlIfNeeded;
