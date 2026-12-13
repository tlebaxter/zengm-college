import { buildSelectionCards } from "./collegiateCfp.ts";
import { isCollegiateBowlFinished } from "./collegiatePostseason.ts";
import type { BowlMatchup } from "./types.ts";

// Not a real game id. The scorebar uses it until bowl week puts the game on the schedule.
export const PENDING_BOWL_SCOREBOX_GID = -2;

type BowlRevealSource = {
	bowls?: readonly BowlMatchup[];
	selection?: {
		cursor: number;
		done: boolean;
		seeds: readonly { seed: number }[];
		leftOutTids: readonly number[];
	};
};

// The bowl your team is in, once that bid has been announced and the game has not been played.
export const revealedUserBowl = (
	playoffSeries: BowlRevealSource,
	userTid: number,
): BowlMatchup | undefined => {
	const bowls = playoffSeries.bowls;
	const selection = playoffSeries.selection;
	if (!bowls || bowls.length === 0 || !selection) {
		return undefined;
	}

	const cards = buildSelectionCards({
		seedCount: selection.seeds.length,
		bowlCount: bowls.length,
		hasLeftOut: selection.leftOutTids.length > 0,
	});
	const revealedCount = selection.done ? cards.length : selection.cursor;
	for (const card of cards.slice(0, revealedCount)) {
		if (card.kind !== "bowl") {
			continue;
		}
		const bowl = bowls[card.bowlIndex];
		if (!bowl) {
			continue;
		}
		if (bowl.home.tid !== userTid && bowl.away.tid !== userTid) {
			continue;
		}
		if (isCollegiateBowlFinished(bowl)) {
			return undefined;
		}
		return bowl;
	}
	return undefined;
};
