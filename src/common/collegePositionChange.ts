import { NOT_REAL_POSITIONS, PHASE, POSITIONS } from "./constants.ts";
import type { Phase } from "./types.ts";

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
