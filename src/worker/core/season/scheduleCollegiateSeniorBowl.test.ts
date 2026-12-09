import {
	afterAll,
	assert,
	beforeAll,
	beforeEach,
	describe,
	test,
} from "vitest";
import { mockIDBLeague, resetCache, resetG } from "../../../test/helpers.ts";
import type { AllStars, PlayoffSeries } from "../../../common/types.ts";
import { idb } from "../../db/index.ts";
import { g } from "../../util/index.ts";
import scheduleCollegiateSeniorBowlIfNeeded, {
	collegiateSeniorBowlDaysRemaining,
	isCollegiateSeniorBowlPending,
	markCollegiateSeniorBowlComplete,
} from "./scheduleCollegiateSeniorBowl.ts";

const season = 2016;

const makeTeam = (tid: number, won: number) => ({
	cid: 0,
	seed: tid + 1,
	tid,
	won,
});

const makePlayoffSeries = (
	overrides: Partial<PlayoffSeries> = {},
): PlayoffSeries => ({
	season,
	currentRound: 0,
	series: [
		[
			{
				home: makeTeam(0, 1),
				away: makeTeam(1, 0),
			},
		],
	],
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
	await resetCache({});
});

describe("scheduleCollegiateSeniorBowlIfNeeded", () => {
	test("returns false when not collegiate", async () => {
		g.setWithoutSavingToDB("collegiateMode", false);
		await idb.cache.playoffSeries.put(makePlayoffSeries());

		assert.strictEqual(await scheduleCollegiateSeniorBowlIfNeeded(), false);
		assert.strictEqual((await idb.cache.schedule.getAll()).length, 0);
	});

	test("returns false when the postseason is incomplete", async () => {
		await idb.cache.playoffSeries.put(
			makePlayoffSeries({
				series: [
					[
						{
							home: makeTeam(0, 0),
							away: makeTeam(1, 0),
						},
					],
				],
			}),
		);

		assert.strictEqual(await scheduleCollegiateSeniorBowlIfNeeded(), false);
		assert.strictEqual((await idb.cache.schedule.getAll()).length, 0);
	});

	test("returns false when unfinished bowls remain", async () => {
		await idb.cache.playoffSeries.put(
			makePlayoffSeries({
				bowls: [
					{
						name: "Rose Bowl",
						home: makeTeam(2, 0),
						away: makeTeam(3, 0),
						done: false,
					},
				],
			}),
		);

		assert.strictEqual(await scheduleCollegiateSeniorBowlIfNeeded(), false);
		assert.strictEqual((await idb.cache.schedule.getAll()).length, 0);
	});

	test("returns false when the Senior Bowl already has a score", async () => {
		await idb.cache.playoffSeries.put(makePlayoffSeries());
		await idb.cache.allStars.put(
			makeAllStars({
				score: [21, 14],
			}),
		);

		assert.strictEqual(await scheduleCollegiateSeniorBowlIfNeeded(), false);
		assert.strictEqual((await idb.cache.schedule.getAll()).length, 0);
	});

	test("schedules the Senior Bowl when the postseason is complete", async () => {
		await idb.cache.playoffSeries.put(makePlayoffSeries());

		assert.strictEqual(await scheduleCollegiateSeniorBowlIfNeeded(), true);

		const schedule = await idb.cache.schedule.getAll();
		assert.strictEqual(schedule.length, 1);
		assert.strictEqual(schedule[0]?.homeTid, -1);
		assert.strictEqual(schedule[0]?.awayTid, -2);
	});

	test("returns true if the Senior Bowl is already scheduled and unplayed", async () => {
		await idb.cache.playoffSeries.put(makePlayoffSeries());
		await idb.cache.schedule.add({
			homeTid: -1,
			awayTid: -2,
			day: 0,
		});

		assert.strictEqual(await scheduleCollegiateSeniorBowlIfNeeded(), true);
		assert.strictEqual((await idb.cache.schedule.getAll()).length, 1);
	});
});

describe("collegiateSeniorBowlDaysRemaining", () => {
	test("counts the Senior Bowl before it is scheduled", async () => {
		assert.strictEqual(await collegiateSeniorBowlDaysRemaining(), 1);
	});

	test("does not count the Senior Bowl after it has a score", async () => {
		await idb.cache.allStars.put(
			makeAllStars({
				score: [24, 21],
			}),
		);

		assert.strictEqual(await collegiateSeniorBowlDaysRemaining(), 0);
	});

	test("is zero outside collegiate mode", async () => {
		g.setWithoutSavingToDB("collegiateMode", false);
		assert.strictEqual(await collegiateSeniorBowlDaysRemaining(), 0);
	});
});

describe("markCollegiateSeniorBowlComplete", () => {
	test("records a score so the playoffs can end", async () => {
		await markCollegiateSeniorBowlComplete([14, 10]);

		const allStars = await idb.cache.allStars.get(season);
		assert.deepStrictEqual(allStars?.score, [14, 10]);
		assert.strictEqual(await isCollegiateSeniorBowlPending(), false);
		assert.strictEqual(await collegiateSeniorBowlDaysRemaining(), 0);
	});
});

describe("isCollegiateSeniorBowlPending", () => {
	test("is true after the postseason ends and before the bowl is played", async () => {
		await idb.cache.playoffSeries.put(makePlayoffSeries());
		assert.strictEqual(await isCollegiateSeniorBowlPending(), true);
	});

	test("is false after the bowl has a score", async () => {
		await idb.cache.playoffSeries.put(makePlayoffSeries());
		await idb.cache.allStars.put(
			makeAllStars({
				score: [17, 10],
			}),
		);
		assert.strictEqual(await isCollegiateSeniorBowlPending(), false);
	});
});
