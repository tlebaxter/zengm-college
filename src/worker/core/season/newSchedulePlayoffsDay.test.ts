import {
	afterAll,
	assert,
	beforeAll,
	beforeEach,
	describe,
	test,
} from "vitest";
import { PHASE } from "../../../common/constants.ts";
import type { AllStars, PlayoffSeries } from "../../../common/types.ts";
import { mockIDBLeague, resetCache, resetG } from "../../../test/helpers.ts";
import { idb } from "../../db/index.ts";
import { g } from "../../util/index.ts";
import newSchedulePlayoffsDay from "./newSchedulePlayoffsDay.ts";

const season = 2016;

const makeTeam = (tid: number, won: number) => ({
	cid: 0,
	seed: tid + 1,
	tid,
	won,
});

const makeLastRoundSeries = (
	finalHomeWon: number,
	finalAwayWon: number,
): PlayoffSeries["series"] => [
	[],
	[],
	[],
	[],
	[
		{
			home: makeTeam(0, finalHomeWon),
			away: makeTeam(1, finalAwayWon),
		},
	],
];

const makePlayoffSeries = (
	overrides: Partial<PlayoffSeries> = {},
): PlayoffSeries => ({
	season,
	currentRound: 4,
	series: makeLastRoundSeries(1, 0),
	...overrides,
});

const makeAllStars = (overrides: Partial<AllStars> = {}): AllStars => ({
	season,
	teamNames: ["American", "National"],
	teams: [[], []],
	remaining: [],
	finalized: true,
	type: "top",
	...overrides,
});

beforeAll(() => {
	idb.league = mockIDBLeague();
});

afterAll(() => {
	// @ts-expect-error
	idb.league = undefined;
});

beforeEach(async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("season", season);
	g.setWithoutSavingToDB("phase", PHASE.PLAYOFFS);
	g.setWithoutSavingToDB("numGamesPlayoffSeries", [1, 1, 1, 1, 1]);
	await resetCache({});
	await idb.cache.teamSeasons.add({
		tid: 0,
		season,
		playoffRoundsWon: 0,
		hype: 0.5,
	} as never);
});

describe("newSchedulePlayoffsDay collegiate postseason", () => {
	test("plays the CFP championship before the draft when the league setting is still four rounds", async () => {
		g.setWithoutSavingToDB("numGamesPlayoffSeries", [1, 1, 1, 1]);
		for (const tid of [4, 5]) {
			await idb.cache.teamSeasons.add({
				tid,
				season,
				playoffRoundsWon: 0,
				hype: 0.5,
			} as never);
		}
		await idb.cache.playoffSeries.put({
			season,
			currentRound: 3,
			series: [
				[{ home: makeTeam(4, 1), away: makeTeam(10, 0) }],
				[{ home: makeTeam(4, 1), away: makeTeam(11, 0) }],
				[
					{ home: makeTeam(4, 1), away: makeTeam(12, 0) },
					{ home: makeTeam(5, 1), away: makeTeam(13, 0) },
				],
				[
					{
						home: makeTeam(4, 1),
						away: makeTeam(1, 0),
					},
					{
						home: makeTeam(5, 1),
						away: makeTeam(3, 0),
					},
				],
				[],
			],
		});

		assert.strictEqual(await newSchedulePlayoffsDay(), false);

		const playoffSeries = await idb.cache.playoffSeries.get(season);
		assert.strictEqual(playoffSeries?.currentRound, 4);
		assert.ok(playoffSeries?.series[4]?.[0]);
		const schedule = await idb.cache.schedule.getAll();
		assert.ok(schedule.length > 0);
		const championshipTids = new Set(
			[schedule[0]?.homeTid, schedule[0]?.awayTid].filter(
				(tid): tid is number => tid !== undefined,
			),
		);
		assert.ok(championshipTids.has(4));
		assert.ok(championshipTids.has(5));
	});

	test("schedules an unfinished bowl after the CFP final and returns false", async () => {
		await idb.cache.playoffSeries.put(
			makePlayoffSeries({
				bowls: [
					{
						name: "Rose Bowl",
						home: makeTeam(2, 0),
						away: makeTeam(3, 0),
					},
				],
			}),
		);

		assert.strictEqual(await newSchedulePlayoffsDay(), false);

		const schedule = await idb.cache.schedule.getAll();
		assert.strictEqual(schedule.length, 1);
		assert.strictEqual(schedule[0]?.homeTid, 2);
		assert.strictEqual(schedule[0]?.awayTid, 3);
	});

	test("schedules leftover extraSeries games after the CFP final and returns false", async () => {
		await idb.cache.playoffSeries.put(
			makePlayoffSeries({
				extraSeries: [
					[],
					[],
					[
						{
							home: makeTeam(4, 0),
							away: makeTeam(5, 0),
						},
					],
					[],
					[],
				],
			}),
		);

		assert.strictEqual(await newSchedulePlayoffsDay(), false);

		const schedule = await idb.cache.schedule.getAll();
		assert.strictEqual(schedule.length, 1);
		assert.strictEqual(schedule[0]?.homeTid, 4);
		assert.strictEqual(schedule[0]?.awayTid, 5);
	});

	test("schedules the Senior Bowl when the postseason is complete and returns false", async () => {
		await idb.cache.playoffSeries.put(makePlayoffSeries());

		assert.strictEqual(await newSchedulePlayoffsDay(), false);

		const schedule = await idb.cache.schedule.getAll();
		assert.strictEqual(schedule.length, 1);
		assert.strictEqual(schedule[0]?.homeTid, -1);
		assert.strictEqual(schedule[0]?.awayTid, -2);
	});

	test("returns true after the Senior Bowl has a score", async () => {
		await idb.cache.playoffSeries.put(makePlayoffSeries());
		await idb.cache.allStars.put(
			makeAllStars({
				score: [24, 17],
			}),
		);

		assert.strictEqual(await newSchedulePlayoffsDay(), true);
		assert.strictEqual((await idb.cache.schedule.getAll()).length, 0);
	});
});
