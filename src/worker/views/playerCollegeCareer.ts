import type { UpdateEvents, ViewInput } from "../../common/types.ts";
import { idb } from "../db/index.ts";
import { g, helpers } from "../util/index.ts";
import runOnLeague from "../util/runOnLeague.ts";
import { getPlayerPage } from "./player.ts";

const getGameLogSeason = (p: {
	stats: { season: number }[];
	ratings: { season: number }[];
}) => {
	if (p.stats.length > 0) {
		return p.stats.at(-1)!.season;
	}
	if (p.ratings.length > 0) {
		return p.ratings.at(-1)!.season;
	}
	return g.get("season");
};

const updatePlayerCollegeCareer = async (
	inputs: ViewInput<"playerCollegeCareer">,
	updateEvents: UpdateEvents,
	state: { pid?: number },
) => {
	if (
		updateEvents.includes("firstRun") ||
		updateEvents.includes("playerMovement") ||
		state.pid !== inputs.pid
	) {
		if (inputs.pid === undefined) {
			return {
				errorMessage: "Player not found.",
			};
		}

		if (g.get("collegiateMode")) {
			return {
				redirectUrl: helpers.leagueUrl(["player", inputs.pid]),
			};
		}

		const proRaw = await idb.getCopy.players(
			{
				pid: inputs.pid,
			},
			"noCopyCache",
		);
		if (!proRaw) {
			return {
				errorMessage: "Player not found.",
			};
		}

		const collegePid = proRaw.feederCareer?.pid;
		const collegeLid = proRaw.feederCareer?.lid;
		if (collegePid === undefined || collegeLid === undefined) {
			return {
				redirectUrl: helpers.leagueUrl(["player", inputs.pid]),
			};
		}

		const gameLogSeason = getGameLogSeason(proRaw);

		let page;
		try {
			page = await runOnLeague(collegeLid, async () => {
				return getPlayerPage(collegePid);
			});
		} catch {
			return {
				errorMessage: "College career not found.",
			};
		}

		if (page.type === "error") {
			return {
				errorMessage: page.errorMessage,
			};
		}

		return {
			...page,
			customMenu: undefined,
			collegeLid,
			gameLogSeason,
			proPid: inputs.pid,
		};
	}
};

export default updatePlayerCollegeCareer;
