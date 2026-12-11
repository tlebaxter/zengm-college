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
	const putQuarterfinals = async () => {
		// Bracket order is 1 vs 8, 4 vs 5, 2 vs 7, 3 vs 6. Seeds 1, 5, 7, and 3 won.
		// makeTeam's seed is tid + 1, so those winners are tids 0, 4, 6, and 2.
		await idb.cache.playoffSeries.put({
			season,
			currentRound: 0,
			byConf: false,
			series: [
				[
					{ home: makeTeam(0, 1), away: makeTeam(7, 0) },
					{ home: makeTeam(3, 0), away: makeTeam(4, 1) },
					{ home: makeTeam(1, 0), away: makeTeam(6, 1) },
					{ home: makeTeam(5, 0), away: makeTeam(2, 1) },
				],
				[],
				[],
				[],
				[],
			],
		});
	};

	const addWinnerSeasons = async () => {
		for (const tid of [2, 4, 6]) {
			await idb.cache.teamSeasons.add({
				tid,
				season,
				playoffRoundsWon: 0,
				hype: 0.5,
			} as never);
		}
	};

	test("keeps the original bracket when a college round ends", async () => {
		g.setWithoutSavingToDB("playoffsReseed", true);
		g.setWithoutSavingToDB("playoffsByConf", false);
		// The next games include tid 0. Leave the user on another team so scheduling does not need a roster.
		g.setWithoutSavingToDB("userTid", 99);
		await addWinnerSeasons();
		await putQuarterfinals();

		assert.strictEqual(await newSchedulePlayoffsDay(), false);

		const playoffSeries = await idb.cache.playoffSeries.get(season);
		const nextRound = playoffSeries?.series[1];
		// Fixed bracket: 1 plays 5, and 3 plays 7. Reseeding would be 1 vs 7 and 3 vs 5.
		assert.deepEqual(
			nextRound?.map(({ home, away }) => [home.tid, away?.tid]),
			[
				[0, 4],
				[2, 6],
			],
		);
	});

	test("reseeds a pro round when that setting is on", async () => {
		g.setWithoutSavingToDB("collegiateMode", false);
		g.setWithoutSavingToDB("playoffsReseed", true);
		g.setWithoutSavingToDB("playoffsByConf", false);
		g.setWithoutSavingToDB("userTid", 99);
		await addWinnerSeasons();
		await putQuarterfinals();

		assert.strictEqual(await newSchedulePlayoffsDay(), false);

		const playoffSeries = await idb.cache.playoffSeries.get(season);
		const nextRound = playoffSeries?.series[1];
		assert.deepEqual(
			nextRound?.map(({ home, away }) => [home.tid, away?.tid]),
			[
				[0, 6],
				[2, 4],
			],
		);
	});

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
						bowlId: "rose",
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
		assert.strictEqual(schedule[0]?.neutralSite, true);
		assert.strictEqual(schedule[0]?.bowlId, "rose");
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
