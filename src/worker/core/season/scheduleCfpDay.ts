import {
	buildChampionship,
	buildFcsChampionship,
	buildFcsQuarterfinals,
	buildFcsSecondRound,
	buildFcsSemifinals,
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
	FcsSelectionState,
	PlayoffSeries,
	PlayoffSeriesTeam,
} from "../../../common/types.ts";
import { idb } from "../../db/index.ts";
import { g, helpers } from "../../util/index.ts";
import {
	alreadySettled,
	markSettled,
	settleParticipation,
} from "./postseasonMoney.ts";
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
	...(game.city ? { city: game.city } : {}),
	dateLabel: game.dateLabel,
	postseasonOrder: game.postseasonOrder,
	neutralSite: game.neutralSite,
	...(game.bowlId ? { bowlId: game.bowlId } : {}),
});

const seriesTids = (series: PlayoffSeries["series"] | undefined) => {
	const tids = new Set<number>();
	for (const round of series ?? []) {
		for (const game of round) {
			tids.add(game.home.tid);
			if (game.away) {
				tids.add(game.away.tid);
			}
		}
	}
	return tids;
};

const splitBrackets = (playoffSeries: PlayoffSeries) => {
	const fbsTids = new Set(
		playoffSeries.selection?.seeds.map((seed) => seed.tid) ?? [],
	);
	const mainIsFbs = [...seriesTids(playoffSeries.series)].some((tid) =>
		fbsTids.has(tid),
	);
	const fbs = mainIsFbs
		? playoffSeries.series
		: (playoffSeries.extraSeries ?? playoffSeries.series);
	const fcs = mainIsFbs ? playoffSeries.extraSeries : playoffSeries.series;
	return { fbs, fcs: fcs === fbs ? undefined : fcs };
};

const fcsFieldOf = (selection: FcsSelectionState): CfpSeed[] =>
	selection.seeds.map((seed) => ({
		tid: seed.tid,
		cid: seed.cid,
		region: "",
		conference: "",
		won: 0,
		lost: 0,
		tied: 0,
		seed: seed.seed,
		autoBid: "atLarge",
		lat: 0,
		lon: 0,
	}));

const roundWinners = (
	round: PlayoffSeries["series"][number] | undefined,
): BracketTeam[] | undefined => {
	if (!round || round.length === 0) {
		return undefined;
	}
	const winners: BracketTeam[] = [];
	for (const game of round) {
		const winner = seriesWinner(game.home, game.away);
		if (!winner) {
			return undefined;
		}
		winners.push(toBracket(winner));
	}
	return winners;
};

const nextFcsRound = (
	series: PlayoffSeries["series"],
	selection: FcsSelectionState,
	completedRound: number,
): BracketGame[] => {
	const winners = roundWinners(series[completedRound]);
	if (!winners) {
		return [];
	}
	if (completedRound === 0) {
		return buildFcsSecondRound(fcsFieldOf(selection), winners);
	}
	if (completedRound === 1) {
		return buildFcsQuarterfinals(winners);
	}
	if (completedRound === 2) {
		return buildFcsSemifinals(winners);
	}
	if (completedRound === 3) {
		return buildFcsChampionship(winners);
	}
	return [];
};

const payAdvancement = async (
	playoffSeries: PlayoffSeries,
	round: number,
	games: BracketGame[],
	firstRoundTids: ReadonlySet<number>,
) => {
	const selection = playoffSeries.selection;
	if (!selection) {
		return;
	}
	const event =
		round === 2
			? ("quarterfinal" as const)
			: round === 3
				? ("semifinal" as const)
				: round === 4
					? ("championship" as const)
					: undefined;
	if (!event) {
		return;
	}
	const tids = games.flatMap((game) => [game.home.tid, game.away.tid]);
	for (const tid of tids) {
		if (
			event === "quarterfinal" &&
			!firstRoundTids.has(tid) &&
			!alreadySettled(selection, tid, "first")
		) {
			await settleParticipation(tid, "first");
			markSettled(selection, tid, "first");
		}
		if (alreadySettled(selection, tid, event)) {
			continue;
		}
		await settleParticipation(tid, event);
		markSettled(selection, tid, event);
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
	fbs: PlayoffSeries["series"],
	selection: NonNullable<PlayoffSeries["selection"]>,
	completedRound: number,
): BracketGame[] => {
	const winners = (fbs[completedRound] ?? []).map((game) => {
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
	const { fbs, fcs } = splitBrackets(playoffSeries);
	const currentRound = playoffSeries.currentRound;
	const current = fbs[currentRound] ?? [];
	const complete = roundComplete(current);
	const lastRound = currentRound >= fbs.length - 1;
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
		const games = nextRoundGames(fbs, selection, currentRound);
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
		const firstRoundTids = new Set(
			(fbs[0] ?? []).flatMap((game) => [game.home.tid, game.away?.tid]),
		);
		await payAdvancement(
			playoffSeries,
			currentRound + 1,
			games,
			new Set(
				[...firstRoundTids].filter((tid): tid is number => tid !== undefined),
			),
		);
		fbs[currentRound + 1] = games.map(toStored);
		if (fcs && playoffSeries.fcsSelection) {
			const fcsRound = fcs[currentRound];
			if (fcsRound) {
				await creditSeriesWinners(fcsRound, currentRound + 1);
			}
			const fcsGames = nextFcsRound(
				fcs,
				playoffSeries.fcsSelection,
				currentRound,
			);
			if (fcsGames.length > 0) {
				fcs[currentRound + 1] = fcsGames.map(toStored);
			}
		}
		playoffSeries.currentRound = currentRound + 1;
		roundToPlay = currentRound + 1;
		await idb.cache.playoffSeries.put(playoffSeries);
	}

	const gamesToday: {
		homeTid: number;
		awayTid: number;
		neutralSite?: boolean;
		bowlId?: string;
	}[] = [];
	const round = fbs[roundToPlay] ?? [];
	// A round is one game week. Once its earliest date is up, every unfinished
	// game in that round is played together, even when sites list later dates.
	const roundIsThisWeek = round.some(
		(game) =>
			game.away !== undefined &&
			seriesWinner(game.home, game.away) === undefined &&
			game.postseasonOrder === choice.order,
	);
	if (roundIsThisWeek) {
		for (const game of round) {
			if (game.away && seriesWinner(game.home, game.away) === undefined) {
				gamesToday.push({
					homeTid: game.home.tid,
					awayTid: game.away.tid,
					neutralSite: game.neutralSite === true,
					...(game.bowlId ? { bowlId: game.bowlId } : {}),
				});
			}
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
				...(bowl.bowlId ? { bowlId: bowl.bowlId } : {}),
			});
		}
	}

	if (roundIsThisWeek && fcs?.[roundToPlay]) {
		for (const game of fcs[roundToPlay]!) {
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
