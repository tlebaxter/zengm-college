import { officialBowlName } from "./collegiateBowls2026.ts";
import getWinner from "./getWinner.ts";
import type { BowlMatchup, PlayoffSeries, PlayoffSeriesTeam } from "./types.ts";

type CollegiateGameSide = {
	id: number;
	stat: {
		pts: number;
		sPts?: number;
	};
};

export const getCollegiateGameSides = <T extends CollegiateGameSide>(
	home: T,
	away: T,
): { winner: T; loser: T } => {
	const winnerIdx = getWinner([home.stat, away.stat]);
	if (winnerIdx === 1) {
		return { winner: away, loser: home };
	}
	return { winner: home, loser: away };
};

const seriesHasWinner = (
	home: PlayoffSeriesTeam,
	away: PlayoffSeriesTeam | undefined,
	numGamesToWin: number,
) => {
	if (!away) {
		return true;
	}

	return home.won >= numGamesToWin || away.won >= numGamesToWin;
};

const winsNeeded = (
	numGamesPlayoffSeries: readonly number[],
	round: number,
) => {
	const numGames = numGamesPlayoffSeries[round];
	// The CFP is five rounds. The league setting is still four. That last
	// game is one game, the same as every configured college round.
	if (numGames === undefined || Number.isNaN(numGames)) {
		return 1;
	}
	return Math.ceil(numGames / 2);
};

// A negative stat range counts from the last round that actually has a game.
// Empty slots reserved for a later round are not the championship.
export const playoffRoundForStatRange = <T>(
	bracket: readonly (readonly T[])[] | undefined,
	statRange: number,
): readonly T[] => {
	if (!bracket) {
		return [];
	}
	if (statRange >= 0) {
		return bracket[statRange] ?? [];
	}
	const filled = bracket.filter((round) => round.length > 0);
	return filled.at(statRange) ?? [];
};

export const isPlayoffMatchup = (
	game: { playoffs?: boolean; teams: readonly { tid: number }[] },
	homeTid: number,
	awayTid: number,
) =>
	game.playoffs === true &&
	game.teams.length >= 2 &&
	((game.teams[0]!.tid === homeTid && game.teams[1]!.tid === awayTid) ||
		(game.teams[0]!.tid === awayTid && game.teams[1]!.tid === homeTid));

export const getBracketChampionTid = (
	bracket: PlayoffSeries["series"] | undefined,
	numGamesPlayoffSeries: readonly number[],
) => {
	if (!bracket || bracket.length === 0) {
		return undefined;
	}

	const filledIndex = bracket.findLastIndex((round) => round.length > 0);
	if (filledIndex < 0) {
		return undefined;
	}
	const lastRound = bracket[filledIndex];
	const final = lastRound?.length === 1 ? lastRound[0] : undefined;
	if (!final) {
		return undefined;
	}

	const numGamesToWin = winsNeeded(numGamesPlayoffSeries, filledIndex);
	if (!seriesHasWinner(final.home, final.away, numGamesToWin)) {
		return undefined;
	}
	if (!final.away || final.home.won >= numGamesToWin) {
		return final.home.tid;
	}
	return final.away.tid;
};

export const getCollegiateBracketChampionTids = (
	playoffSeries: Pick<PlayoffSeries, "series" | "extraSeries"> | undefined,
	numGamesPlayoffSeries: readonly number[],
) => {
	if (!playoffSeries) {
		return [];
	}

	const tids = [
		getBracketChampionTid(playoffSeries.series, numGamesPlayoffSeries),
		getBracketChampionTid(playoffSeries.extraSeries, numGamesPlayoffSeries),
	];
	return tids.filter((tid) => tid !== undefined);
};

export const getCollegiatePlayoffLastRoundIndex = (
	playoffSeries: Pick<PlayoffSeries, "series" | "extraSeries">,
	numGamesPlayoffSeries: number[],
) =>
	Math.max(
		numGamesPlayoffSeries.length - 1,
		playoffSeries.series.length - 1,
		playoffSeries.extraSeries && playoffSeries.extraSeries.length > 0
			? playoffSeries.extraSeries.length - 1
			: -1,
	);

export const getCollegiateChampionshipRounds = (
	playoffSeries: Pick<PlayoffSeries, "series" | "extraSeries"> | undefined,
	numGamesPlayoffSeries: number[],
) =>
	getCollegiatePlayoffLastRoundIndex(
		playoffSeries ?? { series: [] },
		numGamesPlayoffSeries,
	) + 1;

const isBracketFinalRoundComplete = (
	bracket: PlayoffSeries["series"],
	numGamesPlayoffSeries: number[],
) => {
	if (bracket.length === 0) {
		return true;
	}

	const lastRoundIndex = bracket.length - 1;
	const lastRound = bracket[lastRoundIndex]!;
	if (lastRound.length === 0) {
		return false;
	}

	const numGamesToWin = numGamesPlayoffSeries[lastRoundIndex] ?? 1;

	for (const { home, away } of lastRound) {
		if (!seriesHasWinner(home, away, numGamesToWin)) {
			return false;
		}
	}

	return lastRound.length === 1;
};

export const isCollegiateBowlFinished = (bowl: BowlMatchup) =>
	!!bowl.done || seriesHasWinner(bowl.home, bowl.away, 1);

export const isCollegiatePostseasonComplete = (
	playoffSeries: PlayoffSeries,
	numGamesPlayoffSeries: number[],
) => {
	if (
		!isBracketFinalRoundComplete(playoffSeries.series, numGamesPlayoffSeries)
	) {
		return false;
	}

	if (playoffSeries.bowls?.some((bowl) => !isCollegiateBowlFinished(bowl))) {
		return false;
	}

	if (
		playoffSeries.extraSeries &&
		!isBracketFinalRoundComplete(
			playoffSeries.extraSeries,
			numGamesPlayoffSeries,
		)
	) {
		return false;
	}

	return true;
};

const sameMatchup = (
	home: { tid: number },
	away: { tid: number } | undefined,
	tid0: number,
	tid1: number,
) =>
	away !== undefined &&
	((home.tid === tid0 && away.tid === tid1) ||
		(home.tid === tid1 && away.tid === tid0));

export const findPostseasonGameName = (
	playoffSeries: PlayoffSeries | undefined,
	tid0: number,
	tid1: number,
) => {
	if (!playoffSeries) {
		return undefined;
	}
	for (const bowl of playoffSeries.bowls ?? []) {
		if (sameMatchup(bowl.home, bowl.away, tid0, tid1)) {
			return officialBowlName(bowl.bowlId, bowl.name);
		}
	}
	for (const round of [
		...playoffSeries.series,
		...(playoffSeries.extraSeries ?? []),
	]) {
		for (const game of round) {
			if (game.name && sameMatchup(game.home, game.away, tid0, tid1)) {
				return officialBowlName(game.bowlId, game.name);
			}
		}
	}
	return undefined;
};
