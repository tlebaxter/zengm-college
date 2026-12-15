import { assert, describe, test } from "vitest";
import {
	getBracketChampionTid,
	getCollegiateBracketChampionTids,
	getCollegiateGameSides,
	getCollegiatePlayoffLastRoundIndex,
	isCollegiatePostseasonComplete,
	isPlayoffMatchup,
	playoffRoundForStatRange,
} from "./collegiatePostseason.ts";
import { collegiatePlayoffBrackets } from "./collegiateSubdivision.ts";
import type { PlayoffSeries } from "./types.ts";

const makeGameSide = (id: number, pts: number, sPts?: number) => ({
	id,
	stat: sPts === undefined ? { pts } : { pts, sPts },
});

describe("getCollegiateGameSides", () => {
	test("returns home as winner when home outscores away", () => {
		const home = makeGameSide(10, 31);
		const away = makeGameSide(20, 24);
		const { winner, loser } = getCollegiateGameSides(home, away);

		assert.strictEqual(winner.id, 10);
		assert.strictEqual(winner.stat.pts, 31);
		assert.strictEqual(loser.id, 20);
		assert.strictEqual(loser.stat.pts, 24);
	});

	test("returns away as winner when away outscores home", () => {
		const home = makeGameSide(10, 17);
		const away = makeGameSide(20, 21);
		const { winner, loser } = getCollegiateGameSides(home, away);

		assert.strictEqual(winner.id, 20);
		assert.strictEqual(winner.stat.pts, 21);
		assert.strictEqual(loser.id, 10);
		assert.strictEqual(loser.stat.pts, 17);
	});

	test("does not throw on a tie and still returns both sides", () => {
		const home = makeGameSide(10, 24);
		const away = makeGameSide(20, 24);
		const { winner, loser } = getCollegiateGameSides(home, away);

		assert.strictEqual(winner.id, 10);
		assert.strictEqual(winner.stat.pts, 24);
		assert.strictEqual(loser.id, 20);
		assert.strictEqual(loser.stat.pts, 24);
	});
});

const makeTeam = (tid: number, won: number) => ({
	tid,
	cid: 0,
	seed: tid,
	won,
});

const makeBracket = (finalHomeWon: number, finalAwayWon: number) => {
	return [
		[
			{
				home: makeTeam(0, finalHomeWon),
				away: makeTeam(1, finalAwayWon),
			},
		],
	];
};

describe("isCollegiatePostseasonComplete", () => {
	test("returns false when main final is undecided", () => {
		const playoffSeries: PlayoffSeries = {
			byConf: false,
			currentRound: 0,
			season: 2025,
			series: makeBracket(0, 0),
		};

		assert.strictEqual(
			isCollegiatePostseasonComplete(playoffSeries, [1]),
			false,
		);
	});

	test("returns false when a bowl is not done", () => {
		const playoffSeries: PlayoffSeries = {
			byConf: false,
			currentRound: 0,
			season: 2025,
			series: makeBracket(1, 0),
			bowls: [
				{
					name: "Rose Bowl",
					home: makeTeam(2, 0),
					away: makeTeam(3, 0),
					done: false,
				},
			],
		};

		assert.strictEqual(
			isCollegiatePostseasonComplete(playoffSeries, [1]),
			false,
		);
	});

	test("uses the actual CFP bracket depth when the league setting is still four rounds", () => {
		assert.strictEqual(
			getCollegiatePlayoffLastRoundIndex(
				{
					series: [[], [], [], [], []],
				},
				[1, 1, 1, 1],
			),
			4,
		);
	});

	test("returns false when the CFP championship slot is still empty", () => {
		const playoffSeries: PlayoffSeries = {
			byConf: false,
			currentRound: 3,
			season: 2025,
			series: [
				[],
				[],
				[],
				[
					{ home: makeTeam(0, 1), away: makeTeam(1, 0) },
					{ home: makeTeam(2, 1), away: makeTeam(3, 0) },
				],
				[],
			],
		};

		assert.strictEqual(
			isCollegiatePostseasonComplete(playoffSeries, [1, 1, 1, 1]),
			false,
		);
	});

	test("returns false when extraSeries still has multiple series in its last filled round", () => {
		const playoffSeries: PlayoffSeries = {
			byConf: false,
			currentRound: 0,
			season: 2025,
			series: makeBracket(1, 0),
			extraSeries: [
				[],
				[],
				[
					{ home: makeTeam(4, 1), away: makeTeam(5, 0) },
					{ home: makeTeam(6, 1), away: makeTeam(7, 0) },
				],
				[],
				[],
			],
		};

		assert.strictEqual(
			isCollegiatePostseasonComplete(playoffSeries, [1, 1, 1, 1, 1]),
			false,
		);
	});

	test("returns false when extraSeries final is undecided", () => {
		const playoffSeries: PlayoffSeries = {
			byConf: false,
			currentRound: 0,
			season: 2025,
			series: makeBracket(1, 0),
			extraSeries: makeBracket(0, 0),
		};

		assert.strictEqual(
			isCollegiatePostseasonComplete(playoffSeries, [1]),
			false,
		);
	});

	test("returns true when a bowl has a winner but done is unset", () => {
		const playoffSeries: PlayoffSeries = {
			byConf: false,
			currentRound: 0,
			season: 2025,
			series: makeBracket(1, 0),
			bowls: [
				{
					name: "Rose Bowl",
					home: makeTeam(2, 1),
					away: makeTeam(3, 0),
				},
			],
		};

		assert.strictEqual(
			isCollegiatePostseasonComplete(playoffSeries, [1]),
			true,
		);
	});

	test("names the winner of each finished bracket final", () => {
		const fbs = makeBracket(1, 0);
		const fcs = [
			[
				{
					home: makeTeam(10, 0),
					away: makeTeam(11, 1),
				},
			],
		];

		assert.strictEqual(getBracketChampionTid(fbs, [1]), 0);
		assert.strictEqual(getBracketChampionTid(fcs, [1]), 11);
		assert.deepStrictEqual(
			getCollegiateBracketChampionTids(
				{
					series: fbs,
					extraSeries: fcs,
				},
				[1],
			),
			[0, 11],
		);
		assert.strictEqual(
			getBracketChampionTid(makeBracket(0, 0), [1]),
			undefined,
		);
	});

	test("returns true when main, bowls, and extraSeries are complete", () => {
		const playoffSeries: PlayoffSeries = {
			byConf: false,
			currentRound: 0,
			season: 2025,
			series: makeBracket(1, 0),
			bowls: [
				{
					name: "Rose Bowl",
					home: makeTeam(2, 1),
					away: makeTeam(3, 0),
					done: true,
				},
			],
			extraSeries: makeBracket(1, 0),
		};

		assert.strictEqual(
			isCollegiatePostseasonComplete(playoffSeries, [1]),
			true,
		);
	});
});

const final = (homeTid: number, awayTid: number, homeWon = 1, awayWon = 0) => ({
	home: makeTeam(homeTid, homeWon),
	away: makeTeam(awayTid, awayWon),
});

describe("FBS championship when the user plays an FCS team", () => {
	test("a one-game CFP final past the four-round setting still has a champion", () => {
		const bracket = [
			[final(1, 2)],
			[final(1, 3)],
			[final(1, 4)],
			[final(1, 5)],
			[final(1, 6)],
		];

		assert.strictEqual(getBracketChampionTid(bracket, [1, 1, 1, 1]), 1);
		assert.strictEqual(getBracketChampionTid(bracket, [1, 1, 1, 1, 1]), 1);
	});

	test("the CFP final is the FBS championship when it is stored on extraSeries", () => {
		const fcsFinal = final(20, 21);
		const cfpFinal = final(10, 11);
		const series = [[final(20, 22)], [], [], [], [fcsFinal]];
		const extraSeries = [[final(10, 12)], [], [], [], [cfpFinal], []];
		const playoffSeries: PlayoffSeries = {
			byConf: false,
			currentRound: 4,
			season: 2026,
			series,
			extraSeries,
		};

		assert.deepStrictEqual(
			getCollegiateBracketChampionTids(playoffSeries, [1, 1, 1, 1]).sort(
				(a, b) => a - b,
			),
			[10, 20],
		);

		const brackets = collegiatePlayoffBrackets({
			series,
			extraSeries,
			cfpSeedTids: new Set([10, 11, 12]),
			subdivisionOfTid: (tid: number) => (tid >= 20 ? "fcs" : "fbs"),
		});
		assert.deepStrictEqual(playoffRoundForStatRange(brackets.fbs, -1), [
			cfpFinal,
		]);
		assert.deepStrictEqual(playoffRoundForStatRange(brackets.fcs, -1), [
			fcsFinal,
		]);
		assert.strictEqual(getBracketChampionTid(brackets.fbs, [1, 1, 1, 1]), 10);
		assert.strictEqual(getBracketChampionTid(brackets.fcs, [1, 1, 1, 1]), 20);
	});

	test("a tied final has no champion", () => {
		assert.strictEqual(
			getBracketChampionTid([[final(1, 2, 0, 0)]], [1]),
			undefined,
		);
	});
});

describe("playoffRoundForStatRange", () => {
	test("a negative range uses the last round that has a game", () => {
		const championship = [final(1, 2)];
		const bracket = [[final(1, 3)], championship, []];

		assert.deepStrictEqual(playoffRoundForStatRange(bracket, -1), championship);
		assert.strictEqual(playoffRoundForStatRange(bracket, 0)[0]?.home.tid, 1);
		assert.deepStrictEqual(playoffRoundForStatRange(undefined, -1), []);
	});
});

describe("isPlayoffMatchup", () => {
	test("matches a playoff game between the two finalists in either order", () => {
		const playoff = {
			playoffs: true,
			teams: [{ tid: 11 }, { tid: 10 }],
		};
		assert.strictEqual(isPlayoffMatchup(playoff, 10, 11), true);

		assert.strictEqual(
			isPlayoffMatchup(
				{ playoffs: false, teams: [{ tid: 10 }, { tid: 11 }] },
				10,
				11,
			),
			false,
		);
		assert.strictEqual(
			isPlayoffMatchup(
				{ playoffs: true, teams: [{ tid: 10 }, { tid: 12 }] },
				10,
				11,
			),
			false,
		);
	});
});
