import { assert, describe, test } from "vitest";
import {
	getCollegiatePlayoffLastRoundIndex,
	isCollegiatePostseasonComplete,
} from "./collegiatePostseason.ts";
import type { PlayoffSeries } from "./types.ts";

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
