import { PHASE } from "../../common/constants.ts";
import type { Conditions, PlayoffSeries } from "../../common/types.ts";
import { season, game, phase, freeAgents } from "../core/index.ts";
import { idb } from "../db/index.ts";
import {
	g,
	updateStatus,
	local,
	helpers,
	updatePlayMenu,
	sim,
} from "../util/index.ts";
import { runDraft } from "./actions.ts";
import { bySport } from "../../common/sportFunctions.ts";
import { cleanupAutoPlay } from "../core/league/autoPlay.ts";
import { returnToCollegeResign } from "../core/feeder/runFeederProOffseason.ts";
import { assertFeederViewOnlyAllowsApi } from "../core/feeder/feederViewOnly.ts";
import { collegiateSeniorBowlDaysRemaining } from "../core/season/scheduleCollegiateSeniorBowl.ts";

const getNumDaysThisRound = (playoffSeries: PlayoffSeries) => {
	let numDaysThisRound = 0;

	if (playoffSeries.currentRound === -1) {
		return 1;
	}

	if (playoffSeries.series.length > 0) {
		const roundSeries = playoffSeries.series[playoffSeries.currentRound];
		if (roundSeries) {
			for (const series of roundSeries) {
				const num = series.away
					? g.get("numGamesPlayoffSeries", "current")[
							playoffSeries.currentRound
						]! -
						series.home.won -
						series.away.won
					: 0;

				if (num > numDaysThisRound) {
					numDaysThisRound = num;
				}
			}
		}
	}

	return numDaysThisRound;
};

const getNumDaysPlayIn = async () => {
	const playoffSeries = await idb.cache.playoffSeries.get(g.get("season"));
	if (!playoffSeries) {
		throw new Error("playoffSeries not found");
	}

	if (playoffSeries.currentRound > -1 || !playoffSeries.playIns) {
		return 0;
	}

	let numDays = 0;
	if (
		playoffSeries.playIns.some((playIn) => playIn[0].home.pts === undefined)
	) {
		numDays = 2;
	} else if (
		playoffSeries.playIns.some(
			(playIn) => playIn.length > 2 && playIn[2]?.home.pts === undefined,
		)
	) {
		numDays = 1;
	}

	return numDays;
};

const getNumDaysPlayoffs = async () => {
	const playoffSeries = await idb.cache.playoffSeries.get(g.get("season"));
	if (!playoffSeries) {
		throw new Error("playoffSeries not found");
	}

	// Max 7 days per round that hasn't started yet
	let numDaysFutureRounds = 0;

	for (
		let i = playoffSeries.currentRound + 1;
		i < g.get("numGamesPlayoffSeries", "current").length;
		i++
	) {
		numDaysFutureRounds += g.get("numGamesPlayoffSeries", "current")[i]!;
	}

	const numDaysPlayIn = await getNumDaysPlayIn();

	let numDaysAllStar = 0;
	if (!g.get("collegiateMode") && g.get("allStarGame") === -1) {
		// All-Star Game will happen right before finals. Would be nice to precisely figure out if it's happened yet or not, but whatever, just add 1
		numDaysAllStar += 1;
	} else {
		// Count the Senior Bowl before it is on the schedule. Otherwise
		// "Through playoffs" ends the day the bowl is added and never plays it.
		numDaysAllStar += await collegiateSeniorBowlDaysRemaining();
	}

	return (
		numDaysAllStar +
		numDaysPlayIn +
		numDaysFutureRounds +
		getNumDaysThisRound(playoffSeries)
	);
};

const playAmount = async (
	amount: "day" | "week" | "month" | "untilPreseason",
	conditions: Conditions,
) => {
	if (sim.isActive()) {
		return;
	}

	let numDays;

	if (amount === "day") {
		numDays = 1;
	} else if (amount === "week") {
		numDays =
			__SPORT !== "football" || g.get("phase") === PHASE.FREE_AGENCY ? 7 : 1;
	} else if (amount === "month") {
		numDays = bySport({
			football: 4,
			default: 30,
		});
	} else if (amount === "untilPreseason") {
		numDays = g.get("daysLeft");
	} else {
		throw new Error(`Invalid amount: ${amount}`);
	}

	if (g.get("phase") <= PHASE.PLAYOFFS) {
		const numDaysRemaining =
			g.get("phase") === PHASE.PLAYOFFS
				? await getNumDaysPlayoffs()
				: await season.getDaysLeftSchedule();

		if (numDaysRemaining < numDays) {
			numDays = numDaysRemaining;
		}

		await game.play(numDays, conditions);
	} else if (g.get("phase") === PHASE.FREE_AGENCY) {
		if (numDays > g.get("daysLeft")) {
			numDays = g.get("daysLeft");
		}

		await freeAgents.play(numDays, conditions);
	} else if (g.get("phase") === PHASE.DRAFT_LOTTERY) {
		if (
			g.get("repeatSeason")?.type === "playersAndRosters" ||
			g.get("forceHistoricalRosters")
		) {
			await phase.newPhase(PHASE.PRESEASON, conditions);
		}
	}
};

// The sim loop stops after its current day, and then it updates the status and play menu itself. Until then, the play menu needs to stop offering anything.
const playStop = async () => {
	// If no sim is running, there's nothing to update. This matters because a persistent notification (like the changelog shown at startup) can request a stop before any league is loaded, when g isn't set and updating the play menu would throw.
	const stopRequested = sim.requestStop();
	if (stopRequested) {
		await updatePlayMenu();
	}
};

const playMenuFns = {
	stop: async () => {
		await playStop();
	},
	day: async (param: unknown, conditions: Conditions) => {
		await playAmount("day", conditions);
	},
	week: async (param: unknown, conditions: Conditions) => {
		await playAmount("week", conditions);
	},
	month: async (param: unknown, conditions: Conditions) => {
		await playAmount("month", conditions);
	},
	untilAllStarGame: async (param: unknown, conditions: Conditions) => {
		if (g.get("phase") < PHASE.PLAYOFFS) {
			const numDays = await season.getDaysLeftSchedule("allStarGame");
			game.play(numDays, conditions);
		}
	},
	untilTradeDeadline: async (param: unknown, conditions: Conditions) => {
		if (!g.get("collegiateMode") && g.get("phase") < PHASE.PLAYOFFS) {
			const numDays = await season.getDaysLeftSchedule("tradeDeadline");
			game.play(numDays, conditions);
		}
	},
	untilPlayoffs: async (param: unknown, conditions: Conditions) => {
		if (g.get("phase") < PHASE.PLAYOFFS) {
			const numDays = await season.getDaysLeftSchedule();
			game.play(numDays, conditions);
		}
	},
	untilEndOfRound: async (param: unknown, conditions: Conditions) => {
		if (g.get("phase") === PHASE.PLAYOFFS) {
			const playoffSeries = await idb.cache.playoffSeries.get(g.get("season"));
			if (!playoffSeries) {
				throw new Error("playoffSeries not found");
			}
			local.playingUntilEndOfRound = true;
			game.play(getNumDaysThisRound(playoffSeries), conditions);
		}
	},
	untilEndOfPlayIn: async (param: unknown, conditions: Conditions) => {
		if (g.get("phase") === PHASE.PLAYOFFS) {
			const numDays = await getNumDaysPlayIn();

			// local.playingUntilEndOfPlayIn is not needed because we always know how many games to play
			game.play(numDays, conditions);
		}
	},
	throughPlayoffs: async (param: unknown, conditions: Conditions) => {
		if (g.get("phase") !== PHASE.PLAYOFFS) {
			return;
		}

		// Bowls can spill past the counted days, and the Senior Bowl is added
		// on the day the bracket ends. Keep playing until that phase is over.
		for (
			let attempt = 0;
			attempt < 6 && g.get("phase") === PHASE.PLAYOFFS;
			attempt++
		) {
			const numDays = Math.max(await getNumDaysPlayoffs(), 1);
			await game.play(numDays, conditions);
		}
	},
	untilDraft: async (param: unknown, conditions: Conditions) => {
		if (g.get("phase") === PHASE.DRAFT_LOTTERY) {
			await phase.newPhase(PHASE.DRAFT, conditions);
		}
	},
	onePick: async (param: unknown, conditions: Conditions) => {
		await runDraft({ type: "onePick" }, conditions);
	},
	untilYourNextPick: async (param: unknown, conditions: Conditions) => {
		await runDraft({ type: "untilYourNextPick" }, conditions);
	},
	untilEnd: async (param: unknown, conditions: Conditions) => {
		await runDraft({ type: "untilEnd" }, conditions);
	},
	untilResignPlayers: async (param: unknown, conditions: Conditions) => {
		if (
			g.get("draftType") === "freeAgents" &&
			g.get("phase") === PHASE.DRAFT_LOTTERY
		) {
			await phase.newPhase(PHASE.DRAFT, conditions);
			await phase.newPhase(PHASE.AFTER_DRAFT, conditions);
		}
		if (
			g.get("phase") === PHASE.AFTER_DRAFT ||
			(g.get("phase") === PHASE.DRAFT_LOTTERY &&
				(g.get("collegiateMode") || g.get("repeatSeason")?.type === "players"))
		) {
			await phase.newPhase(PHASE.RESIGN_PLAYERS, conditions);
		}
	},
	returnToCollegeResign: async (param: unknown, conditions: Conditions) => {
		await returnToCollegeResign(conditions);
	},
	// The UI confirms with getUntilFreeAgencyWarning before calling this
	untilFreeAgency: async (param: unknown, conditions: Conditions) => {
		if (g.get("phase") !== PHASE.RESIGN_PLAYERS) {
			return;
		}

		await phase.newPhase(PHASE.FREE_AGENCY, conditions);

		// newPhase returns without throwing when a phase change is already in progress, leaving the league in re-signing. daysLeft is only guaranteed once free agency has started.
		if (g.get("phase") !== PHASE.FREE_AGENCY || !Object.hasOwn(g, "daysLeft")) {
			return;
		}

		await updateStatus(helpers.daysLeft(true));
	},
	untilPreseason: async (param: unknown, conditions: Conditions) => {
		await playAmount("untilPreseason", conditions);
	},
	untilRegularSeason: async (param: unknown, conditions: Conditions) => {
		if (g.get("phase") === PHASE.PRESEASON) {
			await phase.newPhase(PHASE.REGULAR_SEASON, conditions);
		}
	},
	stopAuto: async () => {
		cleanupAutoPlay();
		updatePlayMenu();
		await playStop();
	},
};

type PlayMenuName = keyof typeof playMenuFns;

const playMenu = {} as typeof playMenuFns;
const playMenuWrapped = playMenu as Record<
	PlayMenuName,
	(param: unknown, conditions: Conditions) => Promise<unknown>
>;
for (const name of Object.keys(playMenuFns) as PlayMenuName[]) {
	const fn = playMenuFns[name] as (
		param: unknown,
		conditions: Conditions,
	) => Promise<unknown>;
	playMenuWrapped[name] = async (param, conditions) => {
		assertFeederViewOnlyAllowsApi("playMenu", name);
		return await fn(param, conditions);
	};
}

// Text for the UI to confirm with before untilFreeAgency, or undefined if there's nothing to warn about
export const getUntilFreeAgencyWarning = async () => {
	if (g.get("phase") !== PHASE.RESIGN_PLAYERS) {
		return;
	}

	const negotiations = await idb.cache.negotiations.getAll();
	const numRemaining = negotiations.length;
	if (numRemaining === 0) {
		return;
	}

	return `Are you sure you want to proceed to free agency while ${numRemaining} of your players remain unsigned? If you do not re-sign them before free agency begins, they will be free to sign with any team${
		g.get("salaryCapType") === "soft"
			? ""
			: ", and you won't be able to go over the salary cap to sign them"
	}.`;
};

export default playMenu;
