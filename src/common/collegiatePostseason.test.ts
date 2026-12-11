import { assert, describe, test } from "vitest";
import {
	getBracketChampionTid,
	getCollegiateBracketChampionTids,
	getCollegiateGameSides,
	getCollegiatePlayoffLastRoundIndex,
	isCollegiatePostseasonComplete,
} from "./collegiatePostseason.ts";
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
