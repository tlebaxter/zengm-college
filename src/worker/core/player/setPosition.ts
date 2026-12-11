import {
	NOT_REAL_POSITIONS,
	PHASE,
	POSITIONS,
} from "../../../common/constants.ts";
import type {
	MinimalPlayerRatings,
	Phase,
	PlayerWithoutKey,
} from "../../../common/types.ts";
import { isSport } from "../../../common/sportFunctions.ts";
import { last } from "../../../common/utils.ts";
import { helpers } from "../../util/index.ts";
import genJerseyNumber, {
	getFootballJerseyNumberSide,
	getRetiredJerseyNumbers,
	getTeammateJerseyNumbers,
	isJerseyNumberAllowedForPos,
	usesSplitJerseyPools,
} from "./genJerseyNumber.ts";
import ovr from "./ovr.ts";
import setJerseyNumber from "./setJerseyNumber.ts";

export type CollegePositionChangeContext = {
	collegiateMode: boolean;
	phase: Phase;
	playerTid: number;
	spectator: boolean;
	userTid: number;
};

// Returns a reason the change is blocked, or undefined when the user may change the position.
export const getCollegePositionChangeError = ({
	collegiateMode,
	phase,
	playerTid,
	spectator,
	userTid,
}: CollegePositionChangeContext): string | undefined => {
	if (!collegiateMode) {
		return "Position changes are available in college leagues.";
	}
	if (phase !== PHASE.PRESEASON) {
		return "Position changes are available during the preseason.";
	}
	if (spectator) {
		return "The AI controls the roster in spectator mode.";
	}
	if (playerTid !== userTid) {
		return "Position changes are for players on your team.";
	}
	return undefined;
};

export const isListedPosition = (pos: string) => {
	return POSITIONS.includes(pos) && !NOT_REAL_POSITIONS.has(pos);
};

type ListedPositionPlayer = {
	pos?: string;
	ratings: readonly MinimalPlayerRatings[];
};

// Sets this season's listed position. Does not set p.pos, so the next preseason can assign a position again.
export const setListedPosition = (p: ListedPositionPlayer, pos: string) => {
	if (!isListedPosition(pos)) {
		throw new Error(`Invalid position "${pos}".`);
	}

	const ratings = p.ratings.at(-1);
	if (ratings === undefined) {
		throw new Error("Player has no ratings.");
	}

	ratings.pos = pos;

	if (!isSport("basketball")) {
		ratings.ovr = ratings.ovrs?.[pos] ?? ovr(ratings, pos);

		// College football potential is a development rating, not a rating at this position.
		if (!isSport("football")) {
			const positionPot = ratings.pots?.[pos];
			if (positionPot !== undefined) {
				ratings.pot = positionPot;
			}
		}
	}

	delete p.pos;
};

// College football uses separate offense and defense number pools. A number that was legal at the old position may now be illegal or already worn on the new side.
export const reassignJerseyForPosition = async (p: PlayerWithoutKey) => {
	if (!usesSplitJerseyPools() || p.tid < 0) {
		return;
	}

	const jerseyNumber = helpers.getJerseyNumber(p);
	if (jerseyNumber === undefined) {
		return;
	}

	const pos = last(p.ratings).pos;
	const allowed = isJerseyNumberAllowedForPos(jerseyNumber, pos);
	const teammateNumbers = await getTeammateJerseyNumbers(
		p.tid,
		p.pid !== undefined ? [p.pid] : [],
		getFootballJerseyNumberSide(pos),
	);
	const conflicts = teammateNumbers.includes(jerseyNumber);
	if (allowed && !conflicts) {
		return;
	}

	// genJerseyNumber keeps the current number when nobody else has it, including when that number is not allowed at the new position. Include it in the taken set so a new number is chosen.
	const taken = allowed ? teammateNumbers : [...teammateNumbers, jerseyNumber];
	const retired = await getRetiredJerseyNumbers(
		p.tid,
		p.pid !== undefined ? [p.pid] : [],
	);
	const next = await genJerseyNumber(p, taken, retired);
	setJerseyNumber(p, next, { phase: PHASE.PRESEASON });
};
