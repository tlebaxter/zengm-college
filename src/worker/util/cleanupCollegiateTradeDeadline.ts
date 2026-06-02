import { PHASE } from "../../common/constants.ts";
import type { ScheduleGame } from "../../common/types.ts";
import { league } from "../core/index.ts";
import { idb } from "../db/index.ts";
import g from "./g.ts";

const isTradeDeadline = (game: ScheduleGame) =>
	game.homeTid === -3 && game.awayTid === -3;

const countRemovedDaysBefore = (day: number, removedDays: number[]) =>
	removedDays.filter((removedDay) => removedDay < day).length;

const cleanupCollegiateTradeDeadline = async () => {
	if (!g.get("collegiateMode")) {
		return;
	}

	const gameAttributesToUpdate: {
		phase?: typeof PHASE.REGULAR_SEASON;
		tradeDeadline?: 1;
	} = {};

	if (g.get("phase") === PHASE.AFTER_TRADE_DEADLINE) {
		gameAttributesToUpdate.phase = PHASE.REGULAR_SEASON;
	}

	if (g.get("tradeDeadline") < 1) {
		gameAttributesToUpdate.tradeDeadline = 1;
	}

	if (
		gameAttributesToUpdate.phase !== undefined ||
		gameAttributesToUpdate.tradeDeadline !== undefined
	) {
		await league.setGameAttributes(gameAttributesToUpdate);
	}

	const schedule = await idb.cache.schedule.getAll();
	const tradeDeadlines = schedule.filter(isTradeDeadline);
	if (tradeDeadlines.length === 0) {
		return;
	}

	const removedDays = tradeDeadlines
		.map((game) => game.day)
		.sort((a, b) => a - b);

	for (const game of tradeDeadlines) {
		await idb.cache.schedule.delete(game.gid);
	}

	for (const game of schedule) {
		if (isTradeDeadline(game)) {
			continue;
		}

		const day = game.day - countRemovedDaysBefore(game.day, removedDays);
		if (day !== game.day) {
			await idb.cache.schedule.put({
				...game,
				day,
			});
		}
	}
};

export default cleanupCollegiateTradeDeadline;
