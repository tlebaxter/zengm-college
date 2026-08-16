import { getCollegiatePlayoffLastRoundIndex } from "../../../common/collegiatePostseason.ts";
import { idb } from "../../db/index.ts";
import { g } from "../../util/index.ts";

export const isFinals = async () => {
	const numGamesPlayoffSeries = g.get("numGamesPlayoffSeries", "current");
	const playoffSeries = await idb.cache.playoffSeries.get(g.get("season"));
	if (!playoffSeries) {
		return false;
	}

	const lastRoundIndex = g.get("collegiateMode")
		? getCollegiatePlayoffLastRoundIndex(playoffSeries, numGamesPlayoffSeries)
		: numGamesPlayoffSeries.length - 1;

	return playoffSeries.currentRound === lastRoundIndex;
};
