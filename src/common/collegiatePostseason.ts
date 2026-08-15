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

const isBracketFinalRoundComplete = (
	bracket: PlayoffSeries["series"],
	numGamesPlayoffSeries: number[],
) => {
	if (bracket.length === 0) {
		return true;
	}

	const lastFilledRound = bracket.findLastIndex((round) => round.length > 0);
	if (lastFilledRound < 0) {
		return true;
	}

	const lastRound = bracket[lastFilledRound]!;
	const numGamesToWin = numGamesPlayoffSeries[lastFilledRound] ?? 1;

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
