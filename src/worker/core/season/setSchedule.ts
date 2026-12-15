import { idb } from "../../db/index.ts";
import { g } from "../../util/index.ts";
import type {
	ScheduleGame,
	ScheduleGameWithoutKey,
} from "../../../common/types.ts";
import addDaysToSchedule from "./addDaysToSchedule.ts";
import { PHASE } from "../../../common/constants.ts";
import { isFinals } from "./isFinals.ts";
import { recomputeLocalUITeamOvrs } from "../../util/recomputeLocalUITeamOvrs.ts";

const makePlayoffsKey = (game: ScheduleGameWithoutKey) =>
	JSON.stringify([game.homeTid, game.awayTid]);

/**
 * Save the schedule to the database, overwriting what's currently there.
 *
 * @param {Array} tids A list of lists, each containing the team IDs of the home and
        away teams, respectively, for every game in the season, respectively.
 * @return {Promise}
 */
const setSchedule = async (
	tids: (
		| [number, number]
		| {
				homeTid: number;
				awayTid: number;
				neutralSite?: boolean;
				bowlId?: string;
				eventName?: string;
				flex?: boolean;
				day?: number;
		  }
	)[],
) => {
	const games: {
		homeTid: number;
		awayTid: number;
		neutralSite: boolean;
		bowlId?: string;
		eventName?: string;
		flex?: boolean;
		day?: number;
	}[] = tids.map((row) =>
		Array.isArray(row)
			? { homeTid: row[0], awayTid: row[1], neutralSite: false }
			: {
					homeTid: row.homeTid,
					awayTid: row.awayTid,
					neutralSite: row.neutralSite === true,
					...(row.bowlId ? { bowlId: row.bowlId } : {}),
					...(row.eventName ? { eventName: row.eventName } : {}),
					...(row.flex ? { flex: true } : {}),
					...(row.day !== undefined ? { day: row.day } : {}),
				},
	);
	const playoffs = g.get("phase") === PHASE.PLAYOFFS;

	const oldPlayoffGames: Record<string, ScheduleGame> = {};
	if (playoffs) {
		// If live simming an individual playoff game, setSchedule gets called afterwards with the remaining games that day. But that means it forgets forceWin! So we need to keep track of old forceWin values. Same with gid, which messes with LeagueTopBar if it changes.
		const oldSchedule = await idb.cache.schedule.getAll();

		for (const game of oldSchedule) {
			const key = makePlayoffsKey(game);
			oldPlayoffGames[key] = game;
		}
	}

	await idb.cache.schedule.clear();

	const finals = playoffs && (await isFinals());

	const playedGames = await idb.cache.games.getAll();
	const preset = games.some((game) => game.day !== undefined);
	const withMeta = (
		source: (typeof games)[number],
		day: number,
	): ScheduleGameWithoutKey => ({
		homeTid: source.homeTid,
		awayTid: source.awayTid,
		day,
		...(source.neutralSite ? { neutralSite: true } : {}),
		...(source.bowlId ? { bowlId: source.bowlId } : {}),
		...(source.eventName ? { eventName: source.eventName } : {}),
		...(source.flex ? { flex: true } : {}),
	});
	let schedule: ScheduleGameWithoutKey[];
	if (preset) {
		const early = games
			.filter((game) => game.day !== undefined)
			.map((game) => withMeta(game, game.day!));
		const assigned = addDaysToSchedule(
			games
				.filter((game) => game.day === undefined)
				.map((game) => ({
					homeTid: game.homeTid,
					awayTid: game.awayTid,
				})),
			playedGames,
		);
		const flexible = games.filter((game) => game.day === undefined);
		const shifted = assigned.map((game, index) =>
			withMeta(flexible[index]!, game.day),
		);
		schedule = [...early, ...shifted].sort(
			(left, right) => left.day - right.day,
		);
	} else {
		schedule = addDaysToSchedule(
			games.map(({ homeTid, awayTid }) => ({
				homeTid,
				awayTid,
			})),
			playedGames,
		);
	}
	for (const [index, game] of schedule.entries()) {
		const source = preset ? undefined : games[index];
		if (!preset && source?.neutralSite) {
			game.neutralSite = true;
		}
		if (!preset && source?.bowlId) {
			game.bowlId = source.bowlId;
		}
		if (!preset && source?.eventName) {
			game.eventName = source.eventName;
		}
		if (!preset && source?.flex) {
			game.flex = true;
		}
		if (playoffs) {
			const key = makePlayoffsKey(game);
			if (oldPlayoffGames[key]) {
				game.day = oldPlayoffGames[key].day;
				game.gid = oldPlayoffGames[key].gid;
				game.forceWin = oldPlayoffGames[key].forceWin;
			}

			// Track if game is a finals game or not, used along with neutralSite
			if (finals) {
				game.finals = true;
			}
		}
	}

	await idb.cache.schedule.addAll(schedule);

	await recomputeLocalUITeamOvrs();
};

export default setSchedule;
