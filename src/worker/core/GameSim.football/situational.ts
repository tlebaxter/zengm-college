import {
	isNcaaOtSeriesState,
	isNcaaOtState,
	isNcaaOtTwoPointState,
} from "../../../common/collegiateFootballRules.ts";

export type Rng = () => number;

export type Tempo = "milk" | "hurryUp" | "scoreDrive" | "normal";

export type SnapDepth = "short" | "normal";

export type FourthDownReason =
	| "fourthAndShort"
	| "badKick"
	| "puntWorthLittle"
	| "needScore"
	| "spike"
	| "hailMary";

/**
 * "mix" means the sim should use the normal pass/run tendency.
 * getPlayType resolves it to "pass" or "run" before the snap.
 */
export type SnapPlay =
	| "pass"
	| "run"
	| "mix"
	| "punt"
	| "fieldGoal"
	| "fieldGoalLate"
	| "spike"
	| "hailMary"
	| "kneel"
	| "kickoff"
	| "onsideKick"
	| "extraPoint"
	| "twoPointConversion";

export type SnapCall = {
	play: SnapPlay;
	tempo: Tempo;
	depth: SnapDepth;
	seekSideline: boolean;
	twoDownTerritory: boolean;
	reason?: FourthDownReason;
};

export type SituationalInput = {
	/** Defense score minus offense score. Positive means the offense is trailing. */
	ptsDown: number;
	/** Game clock in minutes. */
	clock: number;
	quarter: number;
	numPeriods: number;
	down: number;
	toGo: number;
	/** Yards from the offense's own goal line. */
	scrimmage: number;
	offTimeouts: number;
	defTimeouts: number;
	isClockRunning: boolean;
	/** The half or the game ends when this period expires. */
	halfEnding: boolean;
	college: boolean;
	overtimeState: string | undefined;
	overtimeType: string;
	fgProb: number;
	/** Punter kicking-power composite, about 0 to 1. */
	punterPower: number;
	/** 0 to 1. Higher means the offense would rather pass. */
	passTendency: number;
	/** Team setting, -2 through 2. Ignored when fourthDownFactor is 0 or less. */
	aggressiveness: number;
	fourthDownFactor: number;
	/** Leading team can kneel the trailing team out after a punt. */
	opponentCanKneelOut: boolean;
	/** A conversion from here lets the offense kneel the game out. */
	firstDownLetsOffenseKneel: boolean;
};

export type TimeoutSide = "offense" | "defense";

export type PostPlayTimeoutState = {
	isClockRunning: boolean;
	clock: number;
	offTimeouts: number;
	defTimeouts: number;
	/** Defense score minus offense score, after the play that just ended. */
	ptsDown: number;
	halfEnding: boolean;
	/** Remaining downs run the clock to 0:00 if the defense spends no timeouts. */
	offenseCanRunOutClock: boolean;
};

const clamp = (value: number, min: number, max: number) =>
	Math.max(min, Math.min(max, value));

export const optionalGoesEnabled = (fourthDownFactor: number) =>
	fourthDownFactor > 0;

/**
 * League factor moves every team one chart step per 0.5 away from 1.
 * Zero or below turns optional goes off. The team slider cannot turn them back on.
 */
export const chartShift = (
	fourthDownFactor: number,
	aggressiveness: number,
): number | undefined => {
	if (!optionalGoesEnabled(fourthDownFactor)) {
		return undefined;
	}

	const factorShift = Math.round((fourthDownFactor - 1) / 0.5);
	return clamp(factorShift + aggressiveness, -2, 2);
};

type GoBand = {
	maxToGo: number;
	minScrimmage: number;
	maxScrimmage: number;
};

const GO_BANDS: Record<number, GoBand[]> = {
	[-2]: [{ maxToGo: 1, minScrimmage: 50, maxScrimmage: 100 }],
	[-1]: [
		{ maxToGo: 1, minScrimmage: 40, maxScrimmage: 100 },
		{ maxToGo: 2, minScrimmage: 50, maxScrimmage: 100 },
	],
	0: [
		{ maxToGo: 1, minScrimmage: 16, maxScrimmage: 100 },
		{ maxToGo: 2, minScrimmage: 35, maxScrimmage: 66 },
		{ maxToGo: 3, minScrimmage: 45, maxScrimmage: 60 },
		{ maxToGo: 5, minScrimmage: 55, maxScrimmage: 62 },
	],
	1: [
		{ maxToGo: 1, minScrimmage: 10, maxScrimmage: 100 },
		{ maxToGo: 2, minScrimmage: 25, maxScrimmage: 100 },
		{ maxToGo: 3, minScrimmage: 40, maxScrimmage: 100 },
		{ maxToGo: 5, minScrimmage: 50, maxScrimmage: 70 },
	],
	2: [
		{ maxToGo: 1, minScrimmage: 1, maxScrimmage: 100 },
		{ maxToGo: 2, minScrimmage: 15, maxScrimmage: 100 },
		{ maxToGo: 3, minScrimmage: 30, maxScrimmage: 100 },
		{ maxToGo: 5, minScrimmage: 50, maxScrimmage: 100 },
	],
};

const bandsForShift = (shift: number): GoBand[] =>
	GO_BANDS[shift] ?? GO_BANDS[0]!;

const inGoBand = (
	scrimmage: number,
	toGo: number,
	bands: GoBand[],
	minScrimmageBump: number,
): boolean =>
	bands.some(
		(band) =>
			toGo <= band.maxToGo &&
			scrimmage >= band.minScrimmage + minScrimmageBump &&
			scrimmage <= band.maxScrimmage,
	);

/** Yards a punt is actually worth after touchbacks and the time left in the half. */
export const expectedPuntNet = (input: SituationalInput): number => {
	const averageNet = 40 + (input.punterPower - 0.7) * 20;
	const distanceToGoal = 100 - input.scrimmage;
	const touchbackCap = Math.max(0, distanceToGoal - 20);
	let net = Math.min(averageNet, touchbackCap);

	if (input.halfEnding && input.clock <= 2) {
		net *= input.clock / 2;
	}

	return Math.max(0, net);
};

const scoresApart = (points: number) => Math.ceil(Math.abs(points) / 8);

export const tempoOf = (input: SituationalInput): Tempo => {
	if (isNcaaOtState(input.overtimeState)) {
		return "normal";
	}

	const leading = input.ptsDown < 0;
	const trailing = input.ptsDown > 0;
	const tied = input.ptsDown === 0;
	const finalPeriod = input.quarter === input.numPeriods;
	const endOfHalf = input.halfEnding && input.quarter < input.numPeriods;

	if (
		leading &&
		((finalPeriod && (input.clock <= 5 || input.clock <= 2)) ||
			(endOfHalf && -input.ptsDown > 3 && input.clock <= 2))
	) {
		return "milk";
	}

	if (
		(trailing || tied) &&
		input.halfEnding &&
		(input.clock <= 2 ||
			(trailing && input.clock <= 2.5 && input.offTimeouts <= 1))
	) {
		return "scoreDrive";
	}

	if (
		finalPeriod &&
		trailing &&
		scoresApart(input.ptsDown) >= 2 &&
		input.clock > 2 &&
		input.clock <= 5
	) {
		return "hurryUp";
	}

	return "normal";
};

const needScore = (input: SituationalInput): boolean => {
	if (input.ptsDown <= 0) {
		return false;
	}

	if (input.quarter > input.numPeriods) {
		return true;
	}

	if (input.quarter !== input.numPeriods) {
		return false;
	}

	return input.opponentCanKneelOut || input.clock <= 2;
};

const needTouchdown = (input: SituationalInput): boolean =>
	input.quarter >= input.numPeriods &&
	input.ptsDown > 3 &&
	(input.clock <= 2 ||
		input.overtimeState === "secondPossession" ||
		input.overtimeState === "ncaaSecondSeries");

const lateFieldGoalWindow = (input: SituationalInput): boolean =>
	input.down === 4 &&
	input.quarter === input.numPeriods &&
	input.clock <= 6 &&
	input.fgProb >= 0.5 &&
	((input.ptsDown >= 0 && input.ptsDown <= 2) ||
		(input.ptsDown <= -4 && input.ptsDown >= -8));

const walkOffFieldGoal = (input: SituationalInput): boolean =>
	input.quarter > input.numPeriods &&
	!isNcaaOtState(input.overtimeState) &&
	(input.overtimeType === "suddenDeath" ||
		input.overtimeState === "secondPossession" ||
		input.overtimeState === "bothTeamsPossessed") &&
	input.overtimeState !== "firstPossession" &&
	input.ptsDown < 3 &&
	input.fgProb >= 0.9;

type FourthChoice = {
	choice: "go" | "kick" | "punt";
	reason?: FourthDownReason;
};

const chartWouldGo = (input: SituationalInput, toGo: number): boolean => {
	const shift = chartShift(input.fourthDownFactor, input.aggressiveness);
	if (shift === undefined) {
		return false;
	}

	let bump = 0;
	const oneScoreLate =
		input.quarter === input.numPeriods &&
		input.clock < 6 &&
		Math.abs(input.ptsDown) <= 8 &&
		Math.abs(input.ptsDown) > 0;
	if (oneScoreLate && input.ptsDown < 0 && !input.firstDownLetsOffenseKneel) {
		bump = 20;
	}

	if (
		input.quarter > input.numPeriods &&
		isNcaaOtSeriesState(input.overtimeState)
	) {
		bump = 0;
	}

	return inGoBand(input.scrimmage, toGo, bandsForShift(shift), bump);
};

const fourthDownChoice = (input: SituationalInput): FourthChoice => {
	const allowGo = optionalGoesEnabled(input.fourthDownFactor);
	const mustScore = needScore(input);
	const net = expectedPuntNet(input);
	const ncaaOt = isNcaaOtState(input.overtimeState);
	const puntIllegal =
		mustScore ||
		ncaaOt ||
		(input.quarter > input.numPeriods && input.ptsDown > 0);

	if (
		isNcaaOtSeriesState(input.overtimeState) &&
		input.overtimeState === "ncaaSecondSeries" &&
		input.ptsDown > 3 &&
		input.ptsDown <= 8
	) {
		return { choice: "go", reason: "needScore" };
	}

	if (puntIllegal) {
		const fgSuppliesPoints =
			input.ptsDown > 0 && input.ptsDown <= 3 && input.fgProb >= 0.5;
		if (fgSuppliesPoints && input.ptsDown <= 3) {
			return { choice: "kick", reason: "needScore" };
		}
		return { choice: "go", reason: "needScore" };
	}

	if (lateFieldGoalWindow(input)) {
		return { choice: "kick" };
	}

	// 4th-and-2 inside the opponent's 33 is field-goal territory unless the kick is poor.
	if (input.toGo <= 2 && input.scrimmage >= 67 && allowGo) {
		if (input.fgProb >= 0.7) {
			return { choice: "kick" };
		}
		return {
			choice: "go",
			reason: input.fgProb < 0.55 ? "badKick" : "fourthAndShort",
		};
	}

	const shift = chartShift(input.fourthDownFactor, input.aggressiveness) ?? 0;
	let bump = 0;
	if (
		input.quarter === input.numPeriods &&
		input.clock < 6 &&
		input.ptsDown < 0 &&
		-input.ptsDown <= 8 &&
		!input.firstDownLetsOffenseKneel
	) {
		bump = 20;
	}

	const chartGo =
		allowGo &&
		inGoBand(input.scrimmage, input.toGo, bandsForShift(shift), bump);

	if (chartGo) {
		return {
			choice: "go",
			reason: input.toGo <= 2 ? "fourthAndShort" : undefined,
		};
	}

	const chartKick = input.fgProb >= 0.7;

	if (chartKick) {
		const puntIsWorthLittle = input.scrimmage >= 60 && input.toGo >= 4;
		return {
			choice: "kick",
			reason: puntIsWorthLittle ? "puntWorthLittle" : undefined,
		};
	}

	const lowPunt =
		net <= 12 ||
		(input.scrimmage >= 60 && input.scrimmage <= 70) ||
		(input.halfEnding && input.clock <= 2 && input.scrimmage >= 50);

	if (lowPunt) {
		if (input.fgProb >= 0.4) {
			return { choice: "kick", reason: "puntWorthLittle" };
		}
		if (allowGo && input.toGo <= 4) {
			return { choice: "go", reason: "puntWorthLittle" };
		}
		if (allowGo && net <= 12 && input.toGo <= 7) {
			return { choice: "go", reason: "puntWorthLittle" };
		}
		return { choice: "punt", reason: "puntWorthLittle" };
	}

	if (input.fgProb >= 0.45 && input.scrimmage >= 60) {
		return { choice: "kick" };
	}

	return { choice: "punt" };
};

const runRate = (toGo: number, passTendency: number) => {
	const base = toGo <= 1 ? 0.8 : 0.58;
	return clamp(base + (0.5 - passTendency) * 0.2, 0.45, 0.9);
};

const scoreDriveShape = (
	input: SituationalInput,
	play: SnapPlay,
): Pick<SnapCall, "depth" | "seekSideline"> => {
	if (
		tempoOf(input) !== "scoreDrive" ||
		play === "spike" ||
		play === "hailMary"
	) {
		return { depth: "normal", seekSideline: false };
	}

	return {
		depth: "short",
		seekSideline: input.offTimeouts <= 1,
	};
};

const snap = (
	input: SituationalInput,
	play: SnapPlay,
	reason?: FourthDownReason,
): SnapCall => {
	const shape = scoreDriveShape(input, play);
	const twoDownTerritory =
		input.down === 3 &&
		input.toGo >= 4 &&
		chartWouldGo(input, 3) &&
		!isNcaaOtState(input.overtimeState);

	return {
		play,
		tempo: tempoOf(input),
		depth: play === "pass" || play === "mix" ? shape.depth : "normal",
		seekSideline:
			shape.seekSideline &&
			(play === "pass" || play === "run" || play === "mix"),
		twoDownTerritory,
		reason,
	};
};

/**
 * Scrimmage decision for one snap. Kickoffs, extra points, and kneels are chosen
 * by GameSim before this runs.
 */
export const chooseSnap = (
	input: SituationalInput,
	rng: Rng = Math.random,
): SnapCall => {
	if (isNcaaOtTwoPointState(input.overtimeState)) {
		return snap(input, "twoPointConversion");
	}

	const ncaaOt = isNcaaOtState(input.overtimeState);

	if (
		!ncaaOt &&
		input.clock <= 10 / 60 &&
		input.halfEnding &&
		!needTouchdown(input) &&
		input.fgProb >= 0.02
	) {
		return snap(input, "fieldGoalLate");
	}

	if (walkOffFieldGoal(input)) {
		return snap(input, "fieldGoal");
	}

	const tempo = tempoOf(input);

	if (tempo === "scoreDrive" && !ncaaOt) {
		if (input.clock <= 6 / 60 && input.ptsDown > 3 && input.halfEnding) {
			return snap(input, "hailMary", "hailMary");
		}

		if (
			input.offTimeouts === 0 &&
			input.down < 4 &&
			input.isClockRunning &&
			input.clock > 3 / 60 &&
			input.clock <= 25 / 60
		) {
			return snap(input, "spike", "spike");
		}
	}

	if (input.down === 4) {
		const decision = fourthDownChoice(input);
		if (decision.choice === "kick") {
			return snap(input, "fieldGoal", decision.reason);
		}
		if (decision.choice === "punt") {
			return snap(input, "punt", decision.reason);
		}

		const lastPlay =
			tempo === "scoreDrive" &&
			(input.offTimeouts === 0 || input.clock <= 15 / 60);
		if (!lastPlay && input.toGo <= 2) {
			const run = rng() < runRate(input.toGo, input.passTendency);
			return snap(
				input,
				run ? "run" : "pass",
				decision.reason ?? "fourthAndShort",
			);
		}

		return snap(input, "pass", decision.reason);
	}

	if (tempo === "scoreDrive") {
		return snap(input, "pass");
	}

	return snap(input, "mix");
};

const clockKillingPlay = (play: SnapPlay) =>
	play === "run" || play === "kneel" || play === "mix";

const specialTeamsSnap = (play: SnapPlay) =>
	play === "punt" ||
	play === "fieldGoal" ||
	play === "fieldGoalLate" ||
	play === "kneel" ||
	play === "kickoff" ||
	play === "onsideKick" ||
	play === "extraPoint" ||
	play === "twoPointConversion";

const minimumHuddleMinutes = (next: SnapCall) => {
	if (next.play === "spike") {
		return 4 / 60;
	}
	if (next.tempo === "scoreDrive" || next.tempo === "hurryUp") {
		return 5 / 60;
	}
	return 37 / 60;
};

/** Unrecoverable when the defense needs more than about two scores per minute they can save. */
export const defenseShouldGiveUp = (state: PostPlayTimeoutState): boolean => {
	if (state.ptsDown >= 0) {
		return false;
	}

	const deficit = -state.ptsDown;
	const scores = Math.ceil(deficit / 8);
	const timeTheyCanSave = state.clock + state.defTimeouts * 0.4;
	return scores > 2 * Math.max(timeTheyCanSave, 0.05);
};

export const choosePostPlayTimeout = (
	state: PostPlayTimeoutState,
	next: SnapCall,
): TimeoutSide | undefined => {
	if (!state.isClockRunning || state.clock <= 0) {
		return undefined;
	}

	const winningOrTyingFieldGoal =
		(next.play === "fieldGoal" || next.play === "fieldGoalLate") &&
		state.ptsDown > 0 &&
		state.ptsDown <= 3 &&
		state.clock <= minimumHuddleMinutes(next);

	if (state.offTimeouts > 0 && winningOrTyingFieldGoal) {
		return "offense";
	}

	if (
		next.tempo === "milk" &&
		state.halfEnding &&
		state.defTimeouts > 0 &&
		!defenseShouldGiveUp(state)
	) {
		const runoffEndsTheHalf = state.clock <= minimumHuddleMinutes(next);
		const seriesEndsTheHalf =
			clockKillingPlay(next.play) && state.offenseCanRunOutClock;
		if (
			seriesEndsTheHalf ||
			(runoffEndsTheHalf &&
				(clockKillingPlay(next.play) || next.play === "punt"))
		) {
			return "defense";
		}
	}

	if (specialTeamsSnap(next.play) || next.play === "spike") {
		return undefined;
	}

	if (next.tempo !== "scoreDrive" || state.offTimeouts <= 0) {
		return undefined;
	}

	if (state.offTimeouts >= 2 && state.clock <= 0.75) {
		return "offense";
	}

	if (state.offTimeouts === 1 && state.clock < 0.5) {
		return "offense";
	}

	return undefined;
};

/** Shorten the pass rate while protecting a lead, and a little in two-down territory. */
export const adjustPassProb = (passProb: number, call: SnapCall): number => {
	let adjusted = passProb;
	if (call.tempo === "milk") {
		adjusted *= 0.35;
	} else if (call.twoDownTerritory) {
		adjusted *= 0.85;
	}

	return clamp(adjusted, 0, 0.98);
};

export const neutralSnap = (play: SnapPlay): SnapCall => ({
	play,
	tempo: "normal",
	depth: "normal",
	seekSideline: false,
	twoDownTerritory: false,
});
