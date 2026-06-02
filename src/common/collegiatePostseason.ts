import type { PlayoffSeries, PlayoffSeriesTeam } from "./types.ts";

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

const isBracketFinalRoundComplete = (
	bracket: PlayoffSeries["series"],
	numGamesPlayoffSeries: number[],
) => {
	if (bracket.length === 0) {
		return true;
	}

	const rnd = bracket.length - 1;
	const numGamesToWin = numGamesPlayoffSeries[rnd] ?? 1;

	for (const { home, away } of bracket[rnd]!) {
		if (!seriesHasWinner(home, away, numGamesToWin)) {
			return false;
		}
	}

	return true;
};

export const isCollegiatePostseasonComplete = (
	playoffSeries: PlayoffSeries,
	numGamesPlayoffSeries: number[],
) => {
	if (
		!isBracketFinalRoundComplete(playoffSeries.series, numGamesPlayoffSeries)
	) {
		return false;
	}

	if (playoffSeries.bowls?.some((bowl) => !bowl.done)) {
		return false;
	}

	if (playoffSeries.extraSeries) {
		for (const bracket of playoffSeries.extraSeries) {
			if (!isBracketFinalRoundComplete(bracket, numGamesPlayoffSeries)) {
				return false;
			}
		}
	}

	return true;
};
