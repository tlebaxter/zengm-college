import {
	CFP_CHAMPIONSHIP_PAYOUT,
	CFP_QUARTERFINAL_PAYOUT,
	CFP_SEMIFINAL_PAYOUT,
} from "../../../common/collegiateBowls2026.ts";
import {
	buildChampionship,
	buildQuarterfinals,
	buildSecondRound,
	buildSemifinals,
	choosePostseasonDay,
	earliestOrderForRound,
	type BracketGame,
	type BracketTeam,
	type CfpPathAssignment,
	type CfpSeed,
} from "../../../common/collegiateCfp.ts";
import { isCollegiateBowlFinished } from "../../../common/collegiatePostseason.ts";
import type {
	PlayoffSeries,
	PlayoffSeriesTeam,
} from "../../../common/types.ts";
import { idb } from "../../db/index.ts";
import { g, helpers } from "../../util/index.ts";
import { addPostseasonRevenue } from "./bowlSelection.ts";
import setSchedule from "./setSchedule.ts";

const seriesWinner = (
	home: PlayoffSeriesTeam,
	away: PlayoffSeriesTeam | undefined,
): PlayoffSeriesTeam | undefined => {
	if (!away) {
		return undefined;
	}
	if (home.won >= 1) {
		return home;
	}
	if (away.won >= 1) {
		return away;
	}
	return undefined;
};

const roundComplete = (round: PlayoffSeries["series"][number] | undefined) => {
	if (!round || round.length === 0) {
		return false;
	}
	return round.every(
		(game) => seriesWinner(game.home, game.away) !== undefined,
	);
};

const toBracket = (team: PlayoffSeriesTeam): BracketTeam => ({
	tid: team.tid,
	cid: team.cid,
	seed: team.seed,
});

const pathsOf = (
	selection: NonNullable<PlayoffSeries["selection"]>,
): CfpPathAssignment => ({
	quarterfinalBySeed: selection.quarterfinalBySeed,
	semifinalForSeed1: selection.semifinalForSeed1,
	semifinalOther: selection.semifinalOther,
});

const fieldOf = (
	selection: NonNullable<PlayoffSeries["selection"]>,
): CfpSeed[] =>
	selection.seeds.map((seed) => ({
		tid: seed.tid,
		cid: seed.cid,
		region: "",
		conference: "",
		won: 0,
		lost: 0,
		tied: 0,
		seed: seed.seed,
		autoBid: seed.autoBid,
		lat: 0,
		lon: 0,
	}));

const toStored = (game: BracketGame) => ({
	home: { ...game.home, won: 0 },
	away: { ...game.away, won: 0 },
	name: game.name,
	city: game.city,
	dateLabel: game.dateLabel,
	postseasonOrder: game.postseasonOrder,
	neutralSite: game.neutralSite,
});

const advanceExtraSeries = (series: PlayoffSeries["series"], rnd: number) => {
	const round = series[rnd];
	if (!round || !roundComplete(round) || series[rnd + 1]?.length) {
		return;
	}
	const winners: PlayoffSeriesTeam[] = [];
	for (const game of round) {
		const winner = seriesWinner(game.home, game.away);
		if (!winner) {
			return;
		}
		winners.push(helpers.deepCopy(winner));
	}
	series[rnd + 1] = [];
	for (let i = 0; i < winners.length; i += 2) {
		const team1 = winners[i];
		const team2 = winners[i + 1];
		if (!team1 || !team2) {
			continue;
		}
		const home = team1.seed <= team2.seed ? team1 : team2;
		const away = home === team1 ? team2 : team1;
		home.won = 0;
		away.won = 0;
		home.pts = undefined;
		away.pts = undefined;
		series[rnd + 1]!.push({ home, away });
	}
};

const payAdvancement = async (
	playoffSeries: PlayoffSeries,
	round: number,
	games: BracketGame[],
) => {
	const selection = playoffSeries.selection;
	if (!selection) {
		return;
	}
	const amount =
		round === 2
			? CFP_QUARTERFINAL_PAYOUT
			: round === 3
				? CFP_SEMIFINAL_PAYOUT
				: round === 4
					? CFP_CHAMPIONSHIP_PAYOUT
					: 0;
	const alreadyPaid =
		(round === 2 && selection.paidQuarterfinal) ||
		(round === 3 && selection.paidSemifinal) ||
		(round === 4 && selection.paidChampionship);
	if (amount === 0 || alreadyPaid) {
		return;
	}
	const tids = new Set<number>();
	for (const game of games) {
		tids.add(game.home.tid);
		tids.add(game.away.tid);
	}
	for (const tid of tids) {
		await addPostseasonRevenue(tid, amount);
	}
	if (round === 2) {
		selection.paidQuarterfinal = true;
	} else if (round === 3) {
		selection.paidSemifinal = true;
	} else if (round === 4) {
		selection.paidChampionship = true;
	}
};

const creditSeriesWinners = async (
	round: PlayoffSeries["series"][number],
	roundsWon: number,
) => {
	const saves = [];
	for (const game of round) {
		const winner = seriesWinner(game.home, game.away);
		if (!winner) {
			continue;
		}
		const teamSeason = await idb.cache.teamSeasons.indexGet(
			"teamSeasonsBySeasonTid",
			[g.get("season"), winner.tid],
		);
		if (!teamSeason) {
			continue;
		}
		teamSeason.playoffRoundsWon = roundsWon;
		teamSeason.hype = helpers.bound(teamSeason.hype + 0.05, 0, 1);
		saves.push(teamSeason);
	}
	if (saves.length > 0) {
		await idb.cache.teamSeasons.putAll(saves);
	}
};

const nextRoundGames = (
	playoffSeries: PlayoffSeries,
	completedRound: number,
): BracketGame[] => {
	const selection = playoffSeries.selection;
	if (!selection) {
		return [];
	}
	const winners = (playoffSeries.series[completedRound] ?? []).map((game) => {
		const winner = seriesWinner(game.home, game.away);
		return winner ? toBracket(winner) : undefined;
	});
	if (winners.some((winner) => winner === undefined)) {
		return [];
	}
	const advanced = winners.filter((winner): winner is BracketTeam => !!winner);
	const season = g.get("season");
	const paths = pathsOf(selection);
	if (completedRound === 0) {
		return buildSecondRound(fieldOf(selection), advanced);
	}
	if (completedRound === 1) {
		return buildQuarterfinals(season, paths, advanced);
	}
	if (completedRound === 2) {
		return buildSemifinals(season, paths, advanced);
	}
	if (completedRound === 3) {
		return buildChampionship(season, advanced);
	}
	return [];
};

/**
 * Schedule the next real postseason date. Returns true when games were put on
 * the schedule. Returns false when the playoff and the bowls are finished, so
 * the caller can run the championship bookkeeping and the Senior Bowl.
 */
const scheduleCfpDay = async (playoffSeries: PlayoffSeries) => {
	const selection = playoffSeries.selection;
	if (!selection) {
		return false;
	}
	const season = g.get("season");
	const currentRound = playoffSeries.currentRound;
	const current = playoffSeries.series[currentRound] ?? [];
	const complete = roundComplete(current);
	const lastRound = currentRound >= playoffSeries.series.length - 1;
	const pendingOrders: number[] = [];

	if (!complete) {
		for (const game of current) {
			if (
				seriesWinner(game.home, game.away) === undefined &&
				game.postseasonOrder !== undefined
			) {
				pendingOrders.push(game.postseasonOrder);
			}
		}
	}
	for (const bowl of playoffSeries.bowls ?? []) {
		if (!isCollegiateBowlFinished(bowl) && bowl.postseasonOrder !== undefined) {
			pendingOrders.push(bowl.postseasonOrder);
		}
	}

	const choice = choosePostseasonDay({
		currentRoundComplete: complete,
		isLastRound: lastRound,
		nextRoundOrder: lastRound
			? undefined
			: earliestOrderForRound(currentRound + 1, season, pathsOf(selection)),
		pendingOrders,
	});

	if (choice.action === "done") {
		return false;
	}

	let roundToPlay = currentRound;
	if (choice.action === "advance") {
		const games = nextRoundGames(playoffSeries, currentRound);
		if (games.length === 0) {
			throw new Error(
				`Could not build CFP round ${currentRound + 1} from the completed games`,
			);
		}
		await creditSeriesWinners(current, currentRound + 1);
		const extraRound = playoffSeries.extraSeries?.[currentRound];
		if (extraRound && roundComplete(extraRound)) {
			await creditSeriesWinners(extraRound, currentRound + 1);
		}
		await payAdvancement(playoffSeries, currentRound + 1, games);
		playoffSeries.series[currentRound + 1] = games.map(toStored);
		if (playoffSeries.extraSeries) {
			advanceExtraSeries(playoffSeries.extraSeries, currentRound);
		}
		playoffSeries.currentRound = currentRound + 1;
		roundToPlay = currentRound + 1;
		await idb.cache.playoffSeries.put(playoffSeries);
	}

	const gamesToday: {
		homeTid: number;
		awayTid: number;
		neutralSite?: boolean;
	}[] = [];
	const round = playoffSeries.series[roundToPlay] ?? [];
	for (const game of round) {
		if (
			game.away &&
			seriesWinner(game.home, game.away) === undefined &&
			game.postseasonOrder === choice.order
		) {
			gamesToday.push({
				homeTid: game.home.tid,
				awayTid: game.away.tid,
				neutralSite: game.neutralSite === true,
			});
		}
	}
	for (const bowl of playoffSeries.bowls ?? []) {
		if (
			!isCollegiateBowlFinished(bowl) &&
			bowl.postseasonOrder === choice.order
		) {
			gamesToday.push({
				homeTid: bowl.home.tid,
				awayTid: bowl.away.tid,
				neutralSite: true,
			});
		}
	}

	const playingPlayoffRound = (playoffSeries.series[roundToPlay] ?? []).some(
		(game) =>
			game.away !== undefined &&
			seriesWinner(game.home, game.away) === undefined &&
			game.postseasonOrder === choice.order,
	);
	if (playingPlayoffRound && playoffSeries.extraSeries?.[roundToPlay]) {
		for (const game of playoffSeries.extraSeries[roundToPlay]!) {
			if (game.away && seriesWinner(game.home, game.away) === undefined) {
				gamesToday.push({
					homeTid: game.home.tid,
					awayTid: game.away.tid,
					neutralSite: game.neutralSite === true,
				});
			}
		}
	}

	if (gamesToday.length === 0) {
		return false;
	}
	await setSchedule(gamesToday);
	return true;
};

export default scheduleCfpDay;
