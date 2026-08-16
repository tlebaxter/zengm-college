import type { BowlMatchup, PlayoffSeries, PlayoffSeriesTeam } from "./types.ts";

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
