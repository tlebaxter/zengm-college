import { assert, describe, test } from "vitest";
import {
	choosePostPlayTimeout,
	chooseSnap,
	defenseShouldGiveUp,
	neutralSnap,
	type SituationalInput,
} from "./situational.ts";

const situation = (
	overrides: Partial<SituationalInput> = {},
): SituationalInput => ({
	ptsDown: 0,
	clock: 10,
	quarter: 2,
	numPeriods: 4,
	down: 1,
	toGo: 10,
	scrimmage: 50,
	offTimeouts: 3,
	defTimeouts: 3,
	isClockRunning: false,
	halfEnding: false,
	college: false,
	overtimeState: undefined,
	overtimeType: "bothPossess",
	fgProb: 0.8,
	punterPower: 0.7,
	passTendency: 0.5,
	aggressiveness: 0,
	fourthDownFactor: 1,
	opponentCanKneelOut: false,
	firstDownLetsOffenseKneel: false,
	...overrides,
});

describe("fourth-down chart", () => {
	test("standard 4th-and-1 at the offense's 34 is a run more often than a pass", () => {
		const input = situation({
			down: 4,
			toGo: 1,
			scrimmage: 34,
		});

		assert.strictEqual(chooseSnap(input, () => 0.1).play, "run");
		assert.strictEqual(chooseSnap(input, () => 0.95).play, "pass");
		assert.strictEqual(chooseSnap(input, () => 0.1).reason, "fourthAndShort");
	});

	test("very conservative punts 4th-and-1 at the offense's 34", () => {
		const call = chooseSnap(
			situation({
				down: 4,
				toGo: 1,
				scrimmage: 34,
				aggressiveness: -2,
				fgProb: 0.05,
			}),
			() => 0,
		);

		assert.strictEqual(call.play, "punt");
	});

	test("a punt from the opponent's 30 is a field goal when the kicker can make it", () => {
		const call = chooseSnap(
			situation({
				ptsDown: -3,
				clock: 2,
				quarter: 4,
				halfEnding: true,
				down: 4,
				toGo: 10,
				scrimmage: 70,
				fgProb: 0.75,
			}),
		);

		assert.strictEqual(call.play, "fieldGoal");
		assert.strictEqual(call.reason, "puntWorthLittle");
	});

	test("4th-and-2 at the opponent's 30 becomes a go when the kick is unlikely", () => {
		const call = chooseSnap(
			situation({
				ptsDown: -3,
				clock: 2,
				quarter: 4,
				halfEnding: true,
				down: 4,
				toGo: 2,
				scrimmage: 70,
				fgProb: 0.5,
			}),
			() => 0,
		);

		assert.strictEqual(call.play, "run");
		assert.strictEqual(call.reason, "badKick");
	});

	test("4th-and-10 at the opponent's 35 with a poor kicker still resolves", () => {
		const call = chooseSnap(
			situation({
				down: 4,
				toGo: 10,
				scrimmage: 65,
				fgProb: 0.3,
				quarter: 2,
				clock: 8,
			}),
		);

		assert.strictEqual(call.play, "punt");
	});

	test("fourthDownFactor 0 keeps kick versus punt and removes optional goes", () => {
		const spot = {
			ptsDown: -3,
			clock: 2,
			quarter: 4,
			halfEnding: true,
			down: 4,
			scrimmage: 70,
			fourthDownFactor: 0,
			aggressiveness: 2,
		} as const;

		const decent = chooseSnap(situation({ ...spot, toGo: 10, fgProb: 0.75 }));
		assert.strictEqual(decent.play, "fieldGoal");
		assert.strictEqual(decent.reason, "puntWorthLittle");

		const poor = chooseSnap(
			situation({ ...spot, toGo: 2, fgProb: 0.3 }),
			() => 0,
		);
		assert.strictEqual(poor.play, "punt");

		const mustScore = chooseSnap(
			situation({
				ptsDown: 7,
				clock: 1.5,
				quarter: 4,
				halfEnding: true,
				down: 4,
				toGo: 10,
				scrimmage: 20,
				fgProb: 0,
				fourthDownFactor: 0,
			}),
		);
		assert.strictEqual(mustScore.play, "pass");
		assert.strictEqual(mustScore.reason, "needScore");
	});
});

describe("tempo and the clock script", () => {
	test("a lead at midfield with 1:30 left milks the clock", () => {
		const call = chooseSnap(
			situation({
				ptsDown: -7,
				clock: 1.5,
				quarter: 4,
				halfEnding: true,
				scrimmage: 50,
				down: 1,
				toGo: 10,
			}),
		);

		assert.strictEqual(call.tempo, "milk");
		assert.strictEqual(call.play, "mix");
	});

	test("trailing by two scores with four minutes left hurries without a hail mary", () => {
		const call = chooseSnap(
			situation({
				ptsDown: 14,
				clock: 4,
				quarter: 4,
				halfEnding: true,
				down: 1,
				toGo: 10,
				scrimmage: 25,
			}),
		);

		assert.strictEqual(call.tempo, "hurryUp");
		assert.strictEqual(call.play, "mix");
	});

	test("a two-minute drill uses a short pass until the last snap", () => {
		const drive = chooseSnap(
			situation({
				ptsDown: 7,
				clock: 1.5,
				quarter: 4,
				halfEnding: true,
				down: 1,
				toGo: 10,
				scrimmage: 25,
				offTimeouts: 2,
				isClockRunning: true,
			}),
		);

		assert.strictEqual(drive.play, "pass");
		assert.strictEqual(drive.depth, "short");
		assert.notStrictEqual(drive.play, "hailMary");

		const heave = chooseSnap(
			situation({
				ptsDown: 7,
				clock: 5 / 60,
				quarter: 4,
				halfEnding: true,
				down: 1,
				toGo: 10,
				scrimmage: 40,
				offTimeouts: 0,
				isClockRunning: true,
			}),
		);
		assert.strictEqual(heave.play, "hailMary");
	});

	test("spikes only when the clock is running, a down remains, and no timeout is left", () => {
		const spike = chooseSnap(
			situation({
				ptsDown: 7,
				clock: 10 / 60,
				quarter: 4,
				halfEnding: true,
				down: 2,
				toGo: 10,
				scrimmage: 45,
				offTimeouts: 0,
				isClockRunning: true,
			}),
		);
		assert.strictEqual(spike.play, "spike");

		assert.notStrictEqual(
			chooseSnap(
				situation({
					ptsDown: 7,
					clock: 10 / 60,
					quarter: 4,
					halfEnding: true,
					down: 2,
					offTimeouts: 1,
					isClockRunning: true,
				}),
			).play,
			"spike",
		);
		assert.notStrictEqual(
			chooseSnap(
				situation({
					ptsDown: 7,
					clock: 10 / 60,
					quarter: 4,
					halfEnding: true,
					down: 4,
					toGo: 8,
					scrimmage: 45,
					offTimeouts: 0,
					isClockRunning: true,
					fgProb: 0,
				}),
			).play,
			"spike",
		);
		assert.notStrictEqual(
			chooseSnap(
				situation({
					ptsDown: 7,
					clock: 2 / 60,
					quarter: 4,
					halfEnding: true,
					down: 2,
					offTimeouts: 0,
					isClockRunning: true,
				}),
			).play,
			"spike",
		);
	});
});

describe("timeouts after the play", () => {
	test("a stopped clock, including after a kickoff, does not draw a timeout", () => {
		assert.strictEqual(
			choosePostPlayTimeout(
				{
					isClockRunning: false,
					clock: 1,
					offTimeouts: 3,
					defTimeouts: 3,
					ptsDown: 7,
					halfEnding: true,
					offenseCanRunOutClock: false,
				},
				neutralSnap("pass"),
			),
			undefined,
		);
	});

	test("the offense does not timeout in front of its own punt", () => {
		const next = chooseSnap(
			situation({
				ptsDown: 7,
				clock: 3,
				quarter: 4,
				halfEnding: true,
				down: 4,
				toGo: 12,
				scrimmage: 20,
				fgProb: 0,
			}),
		);
		assert.strictEqual(next.play, "punt");
		assert.strictEqual(
			choosePostPlayTimeout(
				{
					isClockRunning: true,
					clock: 3,
					offTimeouts: 3,
					defTimeouts: 3,
					ptsDown: 7,
					halfEnding: true,
					offenseCanRunOutClock: false,
				},
				next,
			),
			undefined,
		);
	});

	test("a big deficit inside a minute is not worth a defensive timeout", () => {
		const state = {
			isClockRunning: true,
			clock: 40 / 60,
			offTimeouts: 1,
			defTimeouts: 1,
			ptsDown: -21,
			halfEnding: true,
			offenseCanRunOutClock: true,
		};
		assert.strictEqual(defenseShouldGiveUp(state), true);
		assert.strictEqual(
			choosePostPlayTimeout(state, {
				...neutralSnap("kneel"),
				tempo: "milk",
			}),
			undefined,
		);
	});

	test("one timeout left inside 30 seconds is spent when the clock is still running", () => {
		assert.strictEqual(
			choosePostPlayTimeout(
				{
					isClockRunning: true,
					clock: 0.4,
					offTimeouts: 1,
					defTimeouts: 2,
					ptsDown: 7,
					halfEnding: true,
					offenseCanRunOutClock: false,
				},
				{
					...neutralSnap("pass"),
					tempo: "scoreDrive",
					seekSideline: true,
					depth: "short",
				},
			),
			"offense",
		);
	});

	test("a milk run at 4:30 does not draw a defensive timeout", () => {
		assert.strictEqual(
			choosePostPlayTimeout(
				{
					isClockRunning: true,
					clock: 4.5,
					offTimeouts: 3,
					defTimeouts: 3,
					ptsDown: -7,
					halfEnding: true,
					offenseCanRunOutClock: false,
				},
				{
					...neutralSnap("mix"),
					tempo: "milk",
				},
			),
			undefined,
		);
	});

	test("a milk run draws a defensive timeout when this series can end the half", () => {
		assert.strictEqual(
			choosePostPlayTimeout(
				{
					isClockRunning: true,
					clock: 1.5,
					offTimeouts: 3,
					defTimeouts: 3,
					ptsDown: -7,
					halfEnding: true,
					offenseCanRunOutClock: true,
				},
				{
					...neutralSnap("mix"),
					tempo: "milk",
				},
			),
			"defense",
		);
	});

	test("a milk punt at 4:30 does not draw a defensive timeout", () => {
		assert.strictEqual(
			choosePostPlayTimeout(
				{
					isClockRunning: true,
					clock: 4.5,
					offTimeouts: 3,
					defTimeouts: 3,
					ptsDown: -7,
					halfEnding: true,
					offenseCanRunOutClock: false,
				},
				{
					...neutralSnap("punt"),
					tempo: "milk",
				},
			),
			undefined,
		);
	});

	test("a milk punt draws a defensive timeout when the huddle would end the half", () => {
		assert.strictEqual(
			choosePostPlayTimeout(
				{
					isClockRunning: true,
					clock: 30 / 60,
					offTimeouts: 3,
					defTimeouts: 3,
					ptsDown: -7,
					halfEnding: true,
					offenseCanRunOutClock: false,
				},
				{
					...neutralSnap("punt"),
					tempo: "milk",
				},
			),
			"defense",
		);
	});
});

describe("overtime", () => {
	test("NFL overtime kicks a likely walk-off field goal only after both teams have had the ball", () => {
		const shared = {
			quarter: 5,
			clock: 10,
			scrimmage: 90,
			fgProb: 0.99,
			ptsDown: 0,
			overtimeType: "bothPossess",
			down: 1,
		} as const;

		assert.notStrictEqual(
			chooseSnap(situation({ ...shared, overtimeState: "firstPossession" }))
				.play,
			"fieldGoal",
		);
		assert.strictEqual(
			chooseSnap(situation({ ...shared, overtimeState: "bothTeamsPossessed" }))
				.play,
			"fieldGoal",
		);
	});

	test("NCAA overtime goes for a touchdown when the second team is down by 7 and kicks when a field goal ties it", () => {
		const downSeven = chooseSnap(
			situation({
				quarter: 5,
				overtimeState: "ncaaSecondSeries",
				ptsDown: 7,
				down: 4,
				toGo: 2,
				scrimmage: 75,
				fgProb: 0.95,
				clock: 15,
			}),
			() => 0,
		);
		assert.strictEqual(downSeven.play, "run");
		assert.strictEqual(downSeven.reason, "needScore");

		const downThree = chooseSnap(
			situation({
				quarter: 5,
				overtimeState: "ncaaSecondSeries",
				ptsDown: 3,
				down: 4,
				toGo: 6,
				scrimmage: 75,
				fgProb: 0.9,
				clock: 15,
			}),
		);
		assert.strictEqual(downThree.play, "fieldGoal");
	});
});
