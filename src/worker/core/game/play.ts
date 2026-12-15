import { ALL_STAR_GAME_ONLY, PHASE } from "../../../common/constants.ts";
import { PENDING_BOWL_SCOREBOX_GID } from "../../../common/revealedUserBowl.ts";
import { isSport } from "../../../common/sportFunctions.ts";
import {
	allStar,
	freeAgents,
	phase,
	player,
	season,
	team,
	trade,
} from "../index.ts";
import loadTeams from "./loadTeams.ts";
import { getGameResult, type GameSimTeamInput } from "./getGameResult.ts";
import { GameSimPoolUnavailable, simulateGamesInPool } from "./gameSimPool.ts";
import {
	assembleDayResults,
	selectParallelIndexes,
	type ParallelGameInput,
} from "./simDayGames.ts";
import updatePlayoffSeries from "./updatePlayoffSeries.ts";
import writeGameStats from "./writeGameStats.ts";
import writePlayerStats, {
	P_FATIGUE_DAILY_REDUCTION,
} from "./writePlayerStats.ts";
import writeTeamStats from "./writeTeamStats.ts";
import { collegeGameHomeCourtFactor } from "../stadium/homeCourt.ts";
import { idb } from "../../db/index.ts";
import {
	g,
	helpers,
	sim,
	logEvent,
	toUI,
	toUIWithoutWaiting,
	updatePlayMenu,
	updateStatus,
	local,
} from "../../util/index.ts";
import type { SimRun } from "../../util/sim.ts";
import { hasLinkedProAttributes } from "../feeder/hasLinkedProLeague.ts";
import { syncCollegiateByeMarkers } from "../../util/collegiateByeWeeks.ts";
import { reselectPac12FlexIfReady } from "../season/reselectPac12Flex.ts";

const copyScheduleLabels = (
	result: object,
	game: { bowlId?: string; eventName?: string; flex?: boolean } | undefined,
) => {
	if (!game) {
		return;
	}
	const labeled = result as {
		bowlId?: string;
		eventName?: string;
		flex?: boolean;
	};
	if (game.bowlId) {
		labeled.bowlId = game.bowlId;
	}
	if (game.eventName) {
		labeled.eventName = game.eventName;
	}
	if (game.flex) {
		labeled.flex = true;
	}
};
import { prepareArmyNavyWeek } from "../season/serviceAcademySchedule.ts";
import { markCollegiateSeniorBowlComplete } from "../season/scheduleCollegiateSeniorBowl.ts";
import { enforceNilPoolHardCap } from "../team/nilPoolHardCap.ts";
import { updateCollegiateHype } from "../finances/updateCollegiateHype.ts";
import { updateApPoll } from "../season/loadCollegiatePolls.ts";
import { simulateConferenceChampionships } from "../phase/newPhasePlayoffs.ts";
import type {
	Conditions,
	GameResults,
	LocalStateUI,
	ScheduleGame,
	UpdateEvents,
} from "../../../common/types.ts";
import allowForceTie from "../../../common/allowForceTie.ts";
import getWinner from "../../../common/getWinner.ts";
import { setLiveSimRatingsStatsPopoverPlayers } from "./setLiveSimRatingsStatsPopoverPlayers.ts";
import {
	getOneUpcomingGame,
	recomputeLocalUITeamOvrs,
} from "../../util/recomputeLocalUITeamOvrs.ts";
import { last } from "../../../common/utils.ts";
import { advStats } from "../../util/advStats.ts";
import {
	isAllStarGame,
	isTradeDeadline,
} from "../../../common/specialGames.ts";
import { reconcileCollegeJerseyNumbers } from "../player/collegeJerseyNumbers.ts";

// Plays one day, then calls itself for the next day, until run is finished
const playDays = async (
	run: SimRun,
	numDays: number,
	conditions: Conditions,
	gidOneGame?: number,
	playByPlay?: boolean,
) => {
	// This is called when there are no more games to play, either due to the user's request (e.g. 1 week) elapsing or at the end of the regular season
	const cbNoGames = async (playoffsOver: boolean = false) => {
		if (!playoffsOver && g.get("phase") < PHASE.PLAYOFFS) {
			const scheduleNow = await season.getSchedule();
			if (scheduleNow.length === 0) {
				const hold = await prepareArmyNavyWeek(
					conditions,
					simulateConferenceChampionships,
				);
				if (hold === "play-now") {
					await playDays(run, 1, conditions);
					return;
				}
			}
		}

		await run.finish();

		// Check to see if the season is over
		const schedule = await season.getSchedule();
		let newPhaseCalled = false;
		if (g.get("phase") < PHASE.PLAYOFFS) {
			if (schedule.length === 0) {
				await phase.newPhase(
					PHASE.PLAYOFFS,
					conditions,
					gidOneGame !== undefined,
				);
				newPhaseCalled = true;
			}
		} else if (playoffsOver) {
			await phase.newPhase(
				PHASE.DRAFT_LOTTERY,
				conditions,
				gidOneGame !== undefined,
			);
			newPhaseCalled = true;
		}

		if (!local.autoPlayUntil && !newPhaseCalled && idb.cache.dirty) {
			await updateStatus("Saving...");
			await idb.cache.flush();
		}
		await updateStatus();

		if (schedule.length > 0 && !playoffsOver && !g.get("collegiateMode")) {
			const allStarNext = await allStar.nextGameIsAllStar(schedule);

			if (allStarNext && gidOneGame === undefined) {
				toUIWithoutWaiting(
					"realtimeUpdate",
					[
						[],
						helpers.leagueUrl(
							ALL_STAR_GAME_ONLY ? ["all_star", "teams"] : ["all_star"],
						),
					],
					conditions,
				);
			}
		}

		await updatePlayMenu();
	};

	// Saves a vector of results objects for a day, as is output from cbSimGames
	const cbSaveResults = async (results: GameResults[], dayOver: boolean) => {
		// Before writeGameStats, so LeagueTopBar can not update with game result
		if (gidOneGame !== undefined && playByPlay) {
			await toUI("updateLocal", [{ liveGameInProgress: true }]);

			// Run this before writing player stats
			await setLiveSimRatingsStatsPopoverPlayers(results);
		} else {
			// In case a live sim is still open in another tab
			local.liveSimRatingsStatsPopoverPlayers = undefined;
		}

		// Before writeGameStats, so injury is set correctly
		const { injuryTexts, pidsInjuredOneGameOrLess, stopPlay } =
			await writePlayerStats(results, conditions);

		let gameToUi: LocalStateUI["games"][number] | undefined;

		for (const result of results) {
			const att = await writeTeamStats(result);

			const maybeGameToUi = await writeGameStats(result, att, conditions);
			if (maybeGameToUi) {
				gameToUi = maybeGameToUi;
			}
		}

		// Delete finished games from schedule
		for (const { gid } of results) {
			await idb.cache.schedule.delete(gid);
		}
		await reselectPac12FlexIfReady();

		// Invalidate leaders cache, if it exists
		local.seasonLeaders = undefined;

		if (g.get("phase") === PHASE.PLAYOFFS) {
			// Update playoff series W/L
			await updatePlayoffSeries(results, conditions);
		} else {
			// Update clinchedPlayoffs, only if there are games left in the schedule. Otherwise, this would be inaccurate (not correctly accounting for tiebreakers) and redundant (going to be called again on phase change)
			const schedule = await season.getSchedule();
			if (schedule.length > 0) {
				await team.updateClinchedPlayoffs(false, conditions);
			}
		}

		if (injuryTexts.length > 0) {
			logEvent(
				{
					type: "injuredList",
					text: injuryTexts.join("<br>"),
					showNotification: true,
					persistent: stopPlay,
					saveToDb: false,
				},
				conditions,
			);
		}

		const updateEvents: UpdateEvents = ["gameSim"];

		if (dayOver) {
			local.minFractionDiffs = undefined;

			const healedTexts: string[] = [];

			// Injury countdown - This must be after games are saved, of there is a race condition involving new injury assignment in writeStats. Free agents are handled in decreaseDemands.
			const players = await idb.cache.players.indexGetAll("playersByTid", [
				0,
				Infinity,
			]);

			const playersToSave = [];
			for (const p of players) {
				let changed = false;

				if (p.injury.gamesRemaining > 0) {
					p.injury.gamesRemaining -= 1;
					changed = true;
				}

				if (
					__SPORT === "baseball" &&
					p.pFatigue !== undefined &&
					p.pFatigue > 0
				) {
					p.pFatigue = helpers.bound(
						p.pFatigue - P_FATIGUE_DAILY_REDUCTION,
						0,
						80,
					);
					changed = true;
				}

				// Is it already over?
				if (p.injury.type !== "Healthy" && p.injury.gamesRemaining <= 0) {
					const score = p.injury.score;
					p.injury = {
						type: "Healthy",
						gamesRemaining: 0,
					};
					changed = true;
					const healedText = `${
						last(p.ratings).pos
					} <a href="${helpers.leagueUrl(["player", p.pid])}">${p.firstName} ${
						p.lastName
					}</a>`;

					if (
						p.tid === g.get("userTid") &&
						!pidsInjuredOneGameOrLess.has(p.pid)
					) {
						healedTexts.push(healedText);
					}

					logEvent(
						{
							type: "healed",
							text: `${healedText} has recovered from ${helpers.pronoun(
								g.get("gender"),
								"his",
							)} injury.`,
							showNotification: false,
							pids: [p.pid],
							tids: [p.tid],
							score,
						},
						conditions,
					);
				}

				// Also check for gamesUntilTradable
				if (p.gamesUntilTradable === undefined) {
					p.gamesUntilTradable = 0; // Initialize for old leagues

					changed = true;
				} else if (p.gamesUntilTradable > 0) {
					p.gamesUntilTradable -= 1;
					changed = true;
				}

				if (changed) {
					playersToSave.push(p);
				}
			}
			await idb.cache.players.putAll(playersToSave);

			if (healedTexts.length > 0) {
				logEvent(
					{
						type: "healedList",
						text: healedTexts.join("<br>"),
						showNotification: true,
						saveToDb: false,
					},
					conditions,
				);
			}

			// Tragic deaths only happen during the regular season!
			if (
				g.get("phase") !== PHASE.PLAYOFFS &&
				Math.random() < g.get("tragicDeathRate") &&
				!g.get("repeatSeason") &&
				!g.get("forceHistoricalRosters")
			) {
				await player.killOne(conditions);

				if (g.get("stopOnInjury")) {
					sim.requestStop();
				}

				updateEvents.push("playerMovement");
			}

			// Do this stuff after injuries, so autoSign knows the injury status of players for the next game
			const phase = g.get("phase");
			if (
				g.get("collegiateMode") &&
				(phase === PHASE.REGULAR_SEASON || phase === PHASE.AFTER_TRADE_DEADLINE)
			) {
				await enforceNilPoolHardCap(g.get("season"));
				if (phase === PHASE.REGULAR_SEASON) {
					await updateCollegiateHype();
					await updateApPoll();
				}
			}
			if (
				phase === PHASE.REGULAR_SEASON ||
				phase === PHASE.AFTER_TRADE_DEADLINE ||
				(g.get("collegiateMode") && phase === PHASE.PLAYOFFS)
			) {
				await freeAgents.decreaseDemands();
			}
			if (
				phase === PHASE.REGULAR_SEASON ||
				phase === PHASE.AFTER_TRADE_DEADLINE
			) {
				await freeAgents.autoSign();
			}
			if (phase === PHASE.REGULAR_SEASON) {
				await trade.betweenAiTeams();
			}
		}

		// More stuff for LeagueTopBar - update ovrs based on injuries, and (if user just played a game) update the score of the user's last game and add their next game
		// This is safe to do down here because injuries have been processed (if necessary) and games have been deleted from the schedule
		if (gameToUi) {
			const gamesToUi = [gameToUi];

			// Also show next game
			const upcomingGame = await getOneUpcomingGame();
			if (upcomingGame) {
				gamesToUi.push(upcomingGame);
			}

			// A revealed bowl uses a placeholder id until it is scheduled. Remove it before the real result, or the bar stops on the unscored placeholder.
			if (g.get("collegiateMode") && isSport("football")) {
				await toUI("deleteGames", [[PENDING_BOWL_SCOREBOX_GID]]);
			}
			await toUI("mergeGames", [gamesToUi]);
		} else {
			// This loads next game and calls mergeGames internally
			await recomputeLocalUITeamOvrs();
		}
		await syncCollegiateByeMarkers();

		await advStats();

		const playoffsOver =
			g.get("phase") === PHASE.PLAYOFFS &&
			(await season.newSchedulePlayoffsDay());

		let raw;
		let url;

		// If there was a play by play done for one of these games, get it
		if (gidOneGame !== undefined && playByPlay) {
			for (const result of results) {
				if (result.playByPlay !== undefined) {
					raw = {
						gidOneGame,
						playByPlay: result.playByPlay,
					};
					url = helpers.leagueUrl(["live_game"]);
				}
			}

			// This is not ideal... it means no event will be sent to other open tabs. But I don't have a way of saying "send this update to all tabs except X" currently
			await toUI("realtimeUpdate", [updateEvents, url, raw], conditions);
		} else {
			url = undefined;
			await toUI("realtimeUpdate", [updateEvents]);
		}

		if (numDays - 1 <= 0 || playoffsOver) {
			await cbNoGames(playoffsOver);
		} else {
			await playDays(run, numDays - 1, conditions);
		}
	};

	const teamInputs = (
		game: ScheduleGame,
		roster: Record<number, unknown>,
	): [GameSimTeamInput, GameSimTeamInput] => {
		return [roster[game.homeTid], roster[game.awayTid]] as [
			GameSimTeamInput,
			GameSimTeamInput,
		];
	};

	const neutralSiteFor = (game: ScheduleGame) => {
		// Only do neutralSite when not forcing a win, since forcing a win uses homeCourtFactor and I don't want to worry about how that interacts with neutralSite
		return (
			game.neutralSite === true ||
			(g.get("phase") === PHASE.PLAYOFFS &&
				(g.get("neutralSite") === "playoffs" ||
					(g.get("neutralSite") === "finals" && game.finals === true)))
		);
	};

	const isForceWinGame = (game: ScheduleGame) => {
		const forceTie = game.forceWin === "tie";
		const invalidForceTie =
			forceTie &&
			!allowForceTie({
				homeTid: game.homeTid,
				awayTid: game.awayTid,
				ties: season.hasTies("current"),
				phase: g.get("phase"),
				elam: g.get("elam"),
				elamASG: g.get("elamASG"),
			});
		return Boolean(
			g.get("godMode") && game.forceWin !== undefined && !invalidForceTie,
		);
	};

	const simulateForcedGame = (
		game: ScheduleGame,
		teamsInput: [GameSimTeamInput, GameSimTeamInput],
	) => {
		const forced = game.forceWin;
		if (forced === undefined) {
			return undefined;
		}
		const doPlayByPlay = gidOneGame === game.gid && playByPlay === true;
		const forceTie = forced === "tie";
		const NUM_TRIES = 2000;
		const START_CHANGING_HOME_COURT_ADVANTAGE = NUM_TRIES / 4;

		const forceWinHome = forced === game.homeTid;
		let homeCourtFactor = 1;

		let homeWonLastGame = false;
		let homeWonCounter = 0;
		for (let i = 0; i < NUM_TRIES; i++) {
			if (i >= START_CHANGING_HOME_COURT_ADVANTAGE) {
				if (!forceTie) {
					// Scale from 1x to 3x linearly, after staying at 1x for some time
					homeCourtFactor =
						1 +
						(2 * (i - START_CHANGING_HOME_COURT_ADVANTAGE)) /
							(NUM_TRIES - START_CHANGING_HOME_COURT_ADVANTAGE);

					if (!forceWinHome) {
						homeCourtFactor = 1 / homeCourtFactor;
					}
				} else {
					// Keep track of homeWonCounter only after START_CHANGING_HOME_COURT_ADVANTAGE
					if (homeWonLastGame) {
						homeWonCounter += 1;
					} else {
						homeWonCounter -= 1;
					}

					// Scale from 1 to 3, where 3 happens when homeWonCounter is 1000
					homeCourtFactor =
						1 + Math.min(2, (Math.abs(homeWonCounter) * 2) / 1000);

					if (homeWonCounter > 0) {
						homeCourtFactor = 1 / homeCourtFactor;
					}
				}
			}

			const result = getGameResult({
				gid: game.gid,
				day: game.day,
				teams: helpers.deepCopy(teamsInput), // So stats start at 0 each time
				doPlayByPlay,
				homeCourtFactor,
			});

			const winner = getWinner([result.team[0].stat, result.team[1].stat]);
			let wonTid: number | undefined;
			if (winner === 0) {
				wonTid = result.team[0].id;
				homeWonLastGame = true;
			} else if (winner === 1) {
				wonTid = result.team[1].id;
				homeWonLastGame = false;
			}

			if (
				(forceTie && wonTid === undefined) ||
				(!forceTie && wonTid === forced)
			) {
				(result as { forceWin?: number; bowlId?: string }).forceWin = i + 1;
				copyScheduleLabels(result, game);
				return result;
			}
		}

		const teamInfoCache = g.get("teamInfoCache");

		let suffix: string;
		if (forced === "tie") {
			const t = teamInfoCache[game.homeTid]!;
			const t2 = teamInfoCache[game.awayTid]!;

			suffix = `the ${t.region} ${t.name} tied the ${t2.region} ${t2.name}`;
		} else {
			const otherTid = forceWinHome ? game.awayTid : game.homeTid;
			const t = teamInfoCache[forced]!;
			const t2 = teamInfoCache[otherTid]!;

			suffix = `the ${t.region} ${t.name} beat the ${t2.region} ${t2.name}`;
		}

		logEvent(
			{
				type: "error",
				text: `Could not find a simulation in ${helpers.numberWithCommas(
					NUM_TRIES,
				)} tries where ${suffix}.`,
				showNotification: true,
				persistent: true,
				saveToDb: false,
			},
			conditions,
		);
		sim.requestStop();
		return undefined;
	};

	const homeCourtFor = async (game: ScheduleGame) => {
		if (neutralSiteFor(game)) {
			return 1;
		}
		return await collegeGameHomeCourtFactor(game.homeTid, game.awayTid);
	};

	const simulateNormalGame = async (
		game: ScheduleGame,
		teamsInput: [GameSimTeamInput, GameSimTeamInput],
	) => {
		const result = getGameResult({
			gid: game.gid,
			day: game.day,
			teams: teamsInput,
			doPlayByPlay: gidOneGame === game.gid && playByPlay === true,
			neutralSite: neutralSiteFor(game),
			homeCourtFactor: await homeCourtFor(game),
		});
		copyScheduleLabels(result, game);
		return result;
	};

	// Simulates a day of games (whatever is in schedule) and passes the results to cbSaveResults
	const cbSimGames = async (
		schedule: ScheduleGame[],
		teams: Record<number, unknown>,
		dayOver: boolean,
	) => {
		const simulateScheduleSerially = async () => {
			const serialResults = [];
			for (const game of schedule) {
				const teamsInput = teamInputs(game, teams);
				if (isForceWinGame(game)) {
					const result = simulateForcedGame(game, teamsInput);
					if (result) {
						serialResults.push(result);
					}
				} else {
					serialResults.push(await simulateNormalGame(game, teamsInput));
				}
			}
			return serialResults;
		};

		const parallelIndexes = new Set(
			selectParallelIndexes({
				games: schedule.map((game, index) => ({
					index,
					homeTid: game.homeTid,
					awayTid: game.awayTid,
					forceWin: isForceWinGame(game),
				})),
				playByPlay: playByPlay === true,
				singleGame: gidOneGame !== undefined,
			}),
		);

		if (parallelIndexes.size >= 2) {
			// Copy force-win rosters before parallel games mutate any shared team object.
			const forceCopies = new Map<
				number,
				[GameSimTeamInput, GameSimTeamInput]
			>();
			for (const [index, game] of schedule.entries()) {
				if (!parallelIndexes.has(index)) {
					forceCopies.set(index, helpers.deepCopy(teamInputs(game, teams)));
				}
			}

			try {
				const parallelGames: ParallelGameInput[] = [];
				for (const [index, game] of schedule.entries()) {
					if (!parallelIndexes.has(index)) {
						continue;
					}
					parallelGames.push({
						index,
						gid: game.gid,
						day: game.day,
						homeTid: game.homeTid,
						awayTid: game.awayTid,
						neutralSite: neutralSiteFor(game),
						doPlayByPlay: false,
						homeCourtFactor: await homeCourtFor(game),
					});
				}

				const parallelResults = await simulateGamesInPool(parallelGames, teams);
				const resultsByIndex = new Map<number, GameResults>();
				for (const [i, game] of parallelGames.entries()) {
					const result = parallelResults[i] as GameResults;
					copyScheduleLabels(result, schedule[game.index]);
					resultsByIndex.set(game.index, result);
				}
				for (const [index, game] of schedule.entries()) {
					if (resultsByIndex.has(index)) {
						continue;
					}
					const copied = forceCopies.get(index);
					if (!copied || !isForceWinGame(game)) {
						throw new Error(`Missing parallel result for game ${game.gid}`);
					}
					const result = simulateForcedGame(game, copied);
					if (result) {
						resultsByIndex.set(index, result);
					}
				}
				await cbSaveResults(
					assembleDayResults(schedule.length, resultsByIndex),
					dayOver,
				);
				return;
			} catch (error) {
				if (!(error instanceof GameSimPoolUnavailable)) {
					throw error;
				}
			}
		}

		await cbSaveResults(await simulateScheduleSerially(), dayOver);
	};

	// Simulates a day of games. If there are no games left, it calls cbNoGames.
	// Promise is resolved after games are run
	const cbPlayGames = async () => {
		await updateStatus(`Playing (${helpers.daysLeft(false, numDays)})`);

		let schedule = await season.getSchedule(true);

		// If live game sim, only do that one game, not the whole day
		let dayOver = true;
		if (gidOneGame !== undefined) {
			const lengthBefore = schedule.length;
			schedule = schedule.filter((game) => game.gid === gidOneGame);
			const lengthAfter = schedule.length;

			if (lengthBefore - lengthAfter > 0) {
				dayOver = false;
			}
		}

		const firstGame = schedule[0];
		if (firstGame && isTradeDeadline(firstGame.homeTid, firstGame.awayTid)) {
			await season.deleteScheduledTradeDeadline(firstGame.gid);
			if (!g.get("collegiateMode")) {
				await phase.newPhase(PHASE.AFTER_TRADE_DEADLINE, conditions);
			}
			await playDays(run, numDays - 1, conditions);
		} else {
			// This should also call cbNoGames after the playoffs end, because g.get("phase") will have been incremented by season.newSchedulePlayoffsDay after the previous day's games
			if (schedule.length === 0 && g.get("phase") !== PHASE.PLAYOFFS) {
				return cbNoGames();
			}

			const tids = new Set<number>();

			// Will loop through schedule and simulate all games
			if (schedule.length === 0 && g.get("phase") === PHASE.PLAYOFFS) {
				// Sometimes the playoff schedule isn't made the day before, so make it now
				// This works because there should always be games in the playoffs phase. The next phase will start before reaching this point when the playoffs are over.
				await season.newSchedulePlayoffsDay();
				schedule = await season.getSchedule(true);
			}

			for (const matchup of schedule) {
				tids.add(matchup.homeTid);
				tids.add(matchup.awayTid);
			}

			// Cuts already ran in checkRosterSizes. College numbers are settled once,
			// on the first real game, and then left alone for the rest of the season.
			if (g.get("phase") === PHASE.REGULAR_SEASON) {
				const playingRealGames = schedule.some(
					(game) =>
						!isAllStarGame(game.homeTid, game.awayTid) &&
						!isTradeDeadline(game.homeTid, game.awayTid),
				);
				if (playingRealGames) {
					await reconcileCollegeJerseyNumbers();
				}
			}

			const seniorBowlDay =
				g.get("collegiateMode") &&
				schedule.length > 0 &&
				schedule.every((game) => isAllStarGame(game.homeTid, game.awayTid));

			try {
				const teams = await loadTeams(Array.from(tids), conditions); // Play games

				await cbSimGames(schedule, teams, dayOver);
			} catch (error) {
				// A Senior Bowl that cannot be simulated used to stay on the
				// schedule and get added again every day, so the pro draft never
				// started. Record it as played and leave the playoffs.
				if (!seniorBowlDay) {
					throw error;
				}

				console.error(error);
				logEvent(
					{
						type: "error",
						text: "The Senior Bowl could not be played, so the postseason is moving on.",
						saveToDb: false,
						persistent: true,
					},
					conditions,
				);
				await markCollegiateSeniorBowlComplete();
				for (const game of schedule) {
					await idb.cache.schedule.delete(game.gid);
				}
				const playoffsOver = await season.newSchedulePlayoffsDay();
				await cbNoGames(playoffsOver);
			}
		}
	};

	// This simulates a day, including game simulation and any other bookkeeping that needs to be done
	const cbRunDay = async () => {
		const userTeamSizeError = await team.checkRosterSizes("user");

		if (!userTeamSizeError) {
			await updatePlayMenu();

			if (numDays > 0) {
				// Keep playing, unless a stop was requested
				if (run.shouldContinue()) {
					if (g.get("phase") !== PHASE.PLAYOFFS) {
						await team.checkRosterSizes("other");
					}

					await cbPlayGames();
				} else {
					// Update UI if stopped
					await cbNoGames();
				}
			} else {
				// Not sure why we get here sometimes, but we do
				const playoffsOver =
					g.get("phase") === PHASE.PLAYOFFS &&
					(await season.newSchedulePlayoffsDay());
				await cbNoGames(playoffsOver);
			}
		} else {
			await run.finish();
			await updatePlayMenu();
			await updateStatus();
			logEvent(
				{
					type: "error",
					text: userTeamSizeError,
					saveToDb: false,
				},
				conditions,
			);
		}
	};

	await cbRunDay();
};

/**
 * Play one or more days of games, if no other sim is running.
 *
 * This also handles the case where there are no more games to be played by switching the phase to either the playoffs or before the draft, as appropriate.
 *
 * @memberOf core.game
 * @param {number} numDays An integer representing the number of days to be simulated. If numDays is larger than the number of days remaining, then all games will be simulated up until either the end of the regular season or the end of the playoffs, whichever happens first.
 * @param {number?} gidOneGame Game ID number if we just want to sim one game rather than the whole day. Must be defined if playByPlay is true.
 * @param {boolean?} playByPlay When true, an array of strings representing the play-by-play game simulation are included in the api.realtimeUpdate raw call.
 */
const play = async (
	numDays: number,
	conditions: Conditions,
	gidOneGame?: number,
	playByPlay?: boolean,
) => {
	await sim.run((run) =>
		playDays(run, numDays, conditions, gidOneGame, playByPlay),
	);

	// Live games stay on the college broadcast. Batch sims also advance the
	// linked pro league so both seasons produce results together.
	if (
		!playByPlay &&
		numDays > 0 &&
		g.get("collegiateMode") &&
		hasLinkedProAttributes()
	) {
		const { syncLinkedProWithCollege } =
			await import("../feeder/syncLinkedProWithCollege.ts");
		await syncLinkedProWithCollege(numDays, conditions);
	}
};

export default play;
