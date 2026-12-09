import { assert, beforeAll, beforeEach, describe, test } from "vitest";
import { PHASE } from "../../../common/constants.ts";
import { CFP_FIELD_PAYOUT } from "../../../common/collegiateBowls2026.ts";
import type { PlayoffSeries } from "../../../common/types.ts";
import { mockIDBLeague, resetCache, resetG } from "../../../test/helpers.ts";
import { idb } from "../../db/index.ts";
import { g, helpers } from "../../util/index.ts";
import { advanceBowlSelection } from "./bowlSelection.ts";
import newSchedulePlayoffsDay from "./newSchedulePlayoffsDay.ts";

const season = 2027;
const bowlPayout = 6500;

const team = (tid: number) => ({
	cid: 0,
	seed: tid + 1,
	tid,
	won: 0,
});

const revenues = () => ({
	luxuryTaxShare: 0,
	merch: 0,
	sponsor: 0,
	ticket: 0,
	nationalTv: 0,
	localTv: 0,
});

const putPostseason = async () => {
	const firstRound = Array.from({ length: 8 }, (_, index) => ({
		home: team(index),
		away: team(index + 16),
		name: "CFP first round",
		dateLabel: "Dec 13",
		postseasonOrder: 1213,
		neutralSite: false,
	}));
	const series: PlayoffSeries = {
		season,
		currentRound: 0,
		byConf: false,
		series: [firstRound, [], [], [], []],
		bowls: [
			{
				name: "ReliaQuest Bowl",
				city: "Tampa",
				dateLabel: "Dec 15",
				postseasonOrder: 1215,
				payout: bowlPayout,
				tieIn: "SEC vs Big Ten",
				neutralSite: true,
				home: { ...team(24), won: 6 },
				away: { ...team(25), won: 6 },
			},
		],
		selection: {
			cursor: 0,
			loggedThrough: 0,
			done: false,
			payoutsApplied: false,
			paidQuarterfinal: false,
			paidSemifinal: false,
			paidChampionship: false,
			quarterfinalBySeed: ["", "", "", ""],
			semifinalForSeed1: "",
			semifinalOther: "",
			seeds: Array.from({ length: 24 }, (_, index) => ({
				seed: index + 1,
				tid: index,
				cid: 0,
				autoBid: "atLarge" as const,
			})),
			leftOutTids: [],
		},
	};
	await idb.cache.playoffSeries.put(series);
	for (const source of helpers.getTeamsDefault().slice(0, 32)) {
		await idb.cache.teamSeasons.add({
			tid: source.tid,
			cid: source.cid,
			did: source.did,
			region: source.region,
			name: source.name,
			abbrev: source.abbrev,
			imgURL: source.imgURL,
			colors: source.colors,
			season,
			gpHome: 0,
			att: 0,
			cash: 0,
			won: source.tid >= 24 ? 6 : 10,
			lost: 2,
			tied: 0,
			otl: 0,
			wonHome: 0,
			lostHome: 0,
			tiedHome: 0,
			otlHome: 0,
			wonAway: 0,
			lostAway: 0,
			tiedAway: 0,
			otlAway: 0,
			wonDiv: 0,
			lostDiv: 0,
			tiedDiv: 0,
			otlDiv: 0,
			wonConf: 0,
			lostConf: 0,
			tiedConf: 0,
			otlConf: 0,
			lastTen: [],
			streak: 0,
			playoffRoundsWon: source.tid >= 24 ? -1 : 0,
			hype: 0.5,
			pop: 1,
			stadiumCapacity: 50000,
			revenues: revenues(),
			expenses: {
				salary: 0,
				luxuryTax: 0,
				minTax: 0,
				scouting: 0,
				coaching: 0,
				health: 0,
				facilities: 0,
			},
			expenseLevels: {
				scouting: 0,
				coaching: 0,
				health: 0,
				facilities: 0,
			},
			payrollEndOfSeason: -1,
			numPlayersTradedAway: 0,
		});
	}
};

const cashOf = async (tid: number) => {
	const teamSeason = await idb.cache.teamSeasons.indexGet(
		"teamSeasonsBySeasonTid",
		[season, tid],
	);
	return {
		cash: teamSeason?.cash,
		nationalTv: teamSeason?.revenues.nationalTv,
		hype: teamSeason?.hype,
		bowlName: teamSeason?.bowlName,
	};
};

beforeAll(() => {
	idb.league = mockIDBLeague();
});

beforeEach(async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("season", season);
	g.setWithoutSavingToDB("phase", PHASE.PLAYOFFS);
	g.setWithoutSavingToDB("userTid", 0);
	g.setWithoutSavingToDB("userTids", []);
	g.setWithoutSavingToDB("numGamesPlayoffSeries", [1, 1, 1, 1, 1]);
	await resetCache({
		teams: helpers.getTeamsDefault().slice(0, 32),
	});
	await putPostseason();
});

describe("2027 CFP schedule and selection payouts", () => {
	test("one selection card does not schedule a game or pay anyone", async () => {
		const finished = await advanceBowlSelection({});
		assert.strictEqual(finished, false);
		const scheduled = await idb.cache.schedule.getAll();
		assert.strictEqual(scheduled.length, 0);
		const stored = await idb.cache.playoffSeries.get(season);
		assert.strictEqual(stored?.selection?.done, false);
		assert.strictEqual(stored?.selection?.payoutsApplied, false);
		assert.deepStrictEqual(await cashOf(0), {
			cash: 0,
			nationalTv: 0,
			hype: 0.5,
			bowlName: undefined,
		});
	});

	test("finishing the show pays each bid once and plays the first round before December 15", async () => {
		const over = await newSchedulePlayoffsDay();
		assert.strictEqual(over, false);
		const stored = await idb.cache.playoffSeries.get(season);
		assert.strictEqual(stored?.selection?.done, true);
		assert.strictEqual(stored?.selection?.payoutsApplied, true);
		assert.strictEqual(stored?.selection?.quarterfinalBySeed[0] !== "", true);

		const scheduled = await idb.cache.schedule.getAll();
		const tids = scheduled.flatMap((game) => [game.homeTid, game.awayTid]);
		assert.strictEqual(scheduled.length, 8);
		assert.strictEqual(tids.includes(24), false);
		assert.strictEqual(tids.includes(25), false);
		assert.strictEqual(
			scheduled.every((game) => game.neutralSite !== true),
			true,
		);

		assert.deepStrictEqual(await cashOf(0), {
			cash: CFP_FIELD_PAYOUT,
			nationalTv: CFP_FIELD_PAYOUT,
			hype: 0.5,
			bowlName: undefined,
		});
		assert.deepStrictEqual(await cashOf(24), {
			cash: bowlPayout,
			nationalTv: bowlPayout,
			hype: 0.52,
			bowlName: "ReliaQuest Bowl",
		});

		await newSchedulePlayoffsDay();
		assert.deepStrictEqual(await cashOf(0), {
			cash: CFP_FIELD_PAYOUT,
			nationalTv: CFP_FIELD_PAYOUT,
			hype: 0.5,
			bowlName: undefined,
		});
		assert.deepStrictEqual(await cashOf(24), {
			cash: bowlPayout,
			nationalTv: bowlPayout,
			hype: 0.52,
			bowlName: "ReliaQuest Bowl",
		});
	});
});
