import { assert, describe, test } from "vitest";
import {
	getText,
	LiveGamePlaybackFootball,
	penaltySegments,
} from "./LiveGamePlayback.football.tsx";

test("a college two-minute stop is logged as a timeout", () => {
	assert.strictEqual(
		getText({ type: "twoMinuteWarning", clock: 2 }, 4),
		"Two minute warning",
	);
	assert.strictEqual(
		getText({ type: "twoMinuteWarning", clock: 2, college: true }, 4),
		"Two-minute timeout",
	);
});

describe("penaltySegments", () => {
	test("no penalty: the whole bar is the play", () => {
		assert.deepStrictEqual(penaltySegments(10, 0), { play: 10, penalty: 0 });
		assert.deepStrictEqual(penaltySegments(-4, 0), { play: 4, penalty: 0 });
	});

	test("a foul added on after the play: the play, then the penalty", () => {
		// 12-yard run + 15-yard face mask from the end of the play
		assert.deepStrictEqual(penaltySegments(27, 15), { play: 12, penalty: 15 });
	});

	test("a foul that wipes out the play, or comes before the snap: all penalty", () => {
		assert.deepStrictEqual(penaltySegments(-10, -10), { play: 0, penalty: 10 });
		assert.deepStrictEqual(penaltySegments(15, 15), { play: 0, penalty: 15 });
	});

	test("mixed signs: all penalty when it decides the net, otherwise just the play", () => {
		// 12-yard gain, 15-yard personal foul on the offense from the end: net -3
		assert.deepStrictEqual(penaltySegments(-3, -15), { play: 0, penalty: 3 });
		// 20-yard gain, 5 taken back: net +15 is still the play's
		assert.deepStrictEqual(penaltySegments(15, -5), { play: 15, penalty: 0 });
		// Gain and penalty cancel out: nothing to draw
		assert.deepStrictEqual(penaltySegments(0, -5), { play: 0, penalty: 0 });
	});
});

describe("LiveGamePlaybackFootball penalty yards", () => {
	const team = (abbrev: string) => ({
		abbrev,
		players: [],
		pts: 0,
		ptsQtrs: [],
		timeouts: 3,
	});

	// Feed every event through, the way the live game view does
	const run = (events: any[]) => {
		const boxScore = {
			quarter: "",
			quarterShort: "",
			numPeriods: 4,
			possession: undefined,
			teams: [team("AAA"), team("BBB")] as any,
			time: "",
			scoringSummary: [],
		};
		const playback = new LiveGamePlaybackFootball(boxScore, events);
		while (!playback.done) {
			playback.next();
		}
		return playback.sportState;
	};

	const clock = (scrimmage: number) => ({
		type: "clock",
		awaitingKickoff: undefined,
		awaitingAfterTouchdown: false,
		clock: 10,
		down: 1,
		scrimmage,
		t: 0,
		toGo: 10,
	});
	const penalty = (fields: Record<string, unknown>) => ({
		type: "penalty",
		clock: 10,
		automaticFirstDown: false,
		halfDistanceToGoal: false,
		names: [],
		offsetStatus: undefined,
		placeOnOne: false,
		possessionAfter: 0,
		spotFoul: false,
		tackOn: false,
		...fields,
	});
	const handoffAndRun = (yds: number) => [
		{ type: "handoff", clock: 10, t: 0, names: ["QB", "RB"] },
		{
			type: "run",
			clock: 10,
			t: 0,
			names: ["RB"],
			yds,
			td: false,
			safety: false,
		},
	];

	test("a face mask added on after a 12-yard run", () => {
		const state = run([
			clock(30),
			...handoffAndRun(12),
			{ type: "flag", clock: 10 },
			penalty({
				decision: "accept",
				tackOn: true,
				scrimmageAfter: 57,
				penaltyName: "Face mask",
				t: 1,
				yds: 15,
			}),
			// Next snap: the play's yards are finalized from the new spot
			clock(57),
		]);
		const play = state.plays.at(-2)!;
		assert.strictEqual(play.yards, 27);
		assert.strictEqual(play.penaltyYards, 15);
	});

	test("holding wipes out a 20-yard completion", () => {
		const state = run([
			clock(30),
			{ type: "dropback", clock: 10, t: 0, names: ["QB"] },
			{
				type: "passComplete",
				clock: 10,
				t: 0,
				names: ["QB", "WR"],
				yds: 20,
				td: false,
				safety: false,
			},
			{ type: "flag", clock: 10 },
			penalty({
				decision: "accept",
				scrimmageAfter: 20,
				penaltyName: "Holding",
				t: 0,
				yds: 10,
			}),
		]);
		const play = state.plays.at(-1)!;
		assert.strictEqual(play.yards, -10);
		assert.strictEqual(play.penaltyYards, -10);
	});

	test("a declined flag leaves the play alone", () => {
		const state = run([
			clock(30),
			...handoffAndRun(12),
			{ type: "flag", clock: 10 },
			penalty({
				decision: "decline",
				scrimmageAfter: 35,
				penaltyName: "Offside",
				t: 1,
				yds: 5,
			}),
		]);
		const play = state.plays.at(-1)!;
		assert.strictEqual(play.yards, 12);
		assert.strictEqual(play.penaltyYards, 0);
	});

	test("a false start before the snap", () => {
		const state = run([
			clock(30),
			{ type: "flag", clock: 10 },
			penalty({
				decision: "accept",
				scrimmageAfter: 25,
				penaltyName: "False start",
				t: 0,
				yds: 5,
			}),
		]);
		const play = state.plays.at(-1)!;
		assert.strictEqual(play.yards, -5);
		assert.strictEqual(play.penaltyYards, -5);
	});
});

describe("situational play log", () => {
	const team = (abbrev: string) => ({
		abbrev,
		players: [],
		pts: 0,
		ptsQtrs: [],
		timeouts: 3,
	});

	const run = (events: any[]) => {
		const boxScore = {
			quarter: "",
			quarterShort: "",
			numPeriods: 4,
			possession: undefined,
			teams: [team("AAA"), team("BBB")] as any,
			time: "",
			scoringSummary: [],
		};
		const playback = new LiveGamePlaybackFootball(boxScore, events);
		while (!playback.done) {
			playback.next();
		}
		return playback.sportState;
	};

	const clock = {
		type: "clock",
		awaitingKickoff: undefined,
		awaitingAfterTouchdown: false,
		clock: 1,
		down: 2,
		scrimmage: 40,
		t: 0,
		toGo: 10,
	};

	test("a spike counts as a play and says the quarterback stopped the clock", () => {
		const state = run([
			clock,
			{ type: "spike", clock: 1, t: 0, names: ["Alex Quarterback"] },
		]);
		const play = state.plays.at(-1)!;
		assert.strictEqual(play.countsTowardsNumPlays, true);
		assert.strictEqual(
			play.texts[0],
			"Alex Quarterback spiked the ball to stop the clock",
		);
	});

	test("a hail mary, a sideline step, and a fourth-down reason are readable", () => {
		const state = run([
			clock,
			{
				type: "dropback",
				clock: 1,
				t: 0,
				names: ["Alex Quarterback"],
				hailMary: true,
			},
			{
				type: "passIncomplete",
				clock: 1,
				t: 0,
				names: ["Alex Quarterback", "Riley Receiver"],
				yds: 60,
				hailMary: true,
			},
		]);
		const heave = state.plays.at(-1)!;
		assert.strictEqual(
			heave.texts[0],
			"Alex Quarterback drops back to throw a Hail Mary",
		);
		assert.strictEqual(
			heave.texts[1],
			"Hail Mary incomplete to Riley Receiver",
		);

		const bounded = run([
			clock,
			{
				type: "handoff",
				clock: 1,
				t: 0,
				names: ["Alex Quarterback", "Riley Runner"],
			},
			{
				type: "run",
				clock: 1,
				t: 0,
				names: ["Riley Runner"],
				yds: 8,
				td: false,
				safety: false,
				outOfBounds: true,
			},
		]);
		assert.strictEqual(
			bounded.plays.at(-1)!.texts.at(-1),
			"Riley Runner rushed for 8 yards and stepped out of bounds",
		);

		const legacy = run([
			clock,
			{ type: "dropback", clock: 1, t: 0, names: ["Alex Quarterback"] },
			{ type: "goingForItOn4th", clock: 1, t: 0 },
		]);
		assert.strictEqual(
			legacy.plays.at(-1)!.texts[1],
			"The offense stays on the field, they're going for it on 4th down!",
		);

		const reason = run([
			clock,
			{
				type: "goingForItOn4th",
				clock: 1,
				t: 0,
				reason: "fourthAndShort",
			},
		]);
		assert.strictEqual(
			reason.plays.at(-1)!.texts[0],
			"Fourth and short. They stay on the field and run it.",
		);
	});
});
