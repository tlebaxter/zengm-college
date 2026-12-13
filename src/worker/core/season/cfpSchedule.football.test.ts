import { assert, beforeAll, beforeEach, describe, test } from "vitest";
import { PHASE } from "../../../common/constants.ts";
import {
	BOWL_WEEK_ORDER,
	postseasonOrder,
} from "../../../common/collegiateBowls2026.ts";
import {
	PENDING_BOWL_SCOREBOX_GID,
	revealedUserBowl,
} from "../../../common/revealedUserBowl.ts";
import type { BowlMatchup, PlayoffSeries } from "../../../common/types.ts";
import { userBowlScoreboxGame } from "../../util/userBowlScoreboxGame.ts";
import { mockIDBLeague, resetCache, resetG } from "../../../test/helpers.ts";
import { idb } from "../../db/index.ts";
import { g, helpers } from "../../util/index.ts";
import {
	advanceBowlSelection,
	getSelectionShow,
	skipBowlSelection,
} from "./bowlSelection.ts";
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
				bowlId: "reliaquest",
				name: "ReliaQuest Bowl",
				city: "Tampa",
				dateLabel: "Dec 15",
				postseasonOrder: BOWL_WEEK_ORDER,
				payout: bowlPayout,
				tieIn: "SEC vs Big Ten",
				neutralSite: true,
				home: team(24),
				away: team(25),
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
		bowl: teamSeason?.revenues.bowl,
		cfp: teamSeason?.revenues.cfp,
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
			bowl: undefined,
			cfp: undefined,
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
			cash: 0,
			nationalTv: 0,
			bowl: undefined,
			cfp: undefined,
			hype: 0.5,
			bowlName: undefined,
		});
		const bowlTeam = await cashOf(24);
		assert.equal(bowlTeam.bowlName, "ReliaQuest Bowl");
		assert.equal(bowlTeam.hype, 0.52);
		assert.equal(bowlTeam.nationalTv, 0);
		assert.equal(bowlTeam.bowl, undefined);
		assert.ok(
			bowlTeam.cash !== undefined &&
				bowlTeam.cfp === bowlTeam.cash &&
				bowlTeam.cash > 0 &&
				bowlTeam.cash < bowlPayout,
		);

		await newSchedulePlayoffsDay();
		assert.deepStrictEqual(await cashOf(0), {
			cash: 0,
			nationalTv: 0,
			bowl: undefined,
			cfp: undefined,
			hype: 0.5,
			bowlName: undefined,
		});
		assert.deepStrictEqual(await cashOf(24), bowlTeam);
	});

	test("skipping the FCS reveal leaves the FBS reveal unfinished", async () => {
		const stored = await idb.cache.playoffSeries.get(season);
		if (!stored) {
			throw new Error("missing playoff series");
		}
		stored.fcsSelection = {
			cursor: 0,
			loggedThrough: 0,
			done: false,
			seeds: [{ seed: 1, tid: 30, cid: 1 }],
		};
		await idb.cache.playoffSeries.put(stored);
		await skipBowlSelection({}, "fcs");
		const after = await idb.cache.playoffSeries.get(season);
		assert.strictEqual(after?.fcsSelection?.done, true);
		assert.strictEqual(after?.selection?.done, false);
		assert.strictEqual((await idb.cache.schedule.getAll()).length, 0);
	});

	test("bowl slots stay empty until the bowl is revealed", async () => {
		const stored = await idb.cache.playoffSeries.get(season);
		if (!stored?.selection || !stored.bowls?.[0]) {
			throw new Error("missing selection");
		}
		stored.bowls[0].done = true;
		stored.bowls[0].homeScore = 41;
		stored.bowls[0].awayScore = 38;
		const hidden = await getSelectionShow(stored);
		assert.strictEqual(hidden?.bowlSlots.length, 1);
		assert.strictEqual(hidden?.bowlSlots[0]?.name, "ReliaQuest Bowl");
		assert.strictEqual(hidden?.bowlSlots[0]?.city, "Tampa");
		assert.strictEqual(hidden?.bowlSlots[0]?.home, undefined);
		assert.strictEqual(hidden?.bowlSlots[0]?.away, undefined);
		assert.strictEqual(hidden?.bowlSlots[0]?.done, undefined);
		assert.strictEqual(hidden?.bowlSlots[0]?.homeScore, undefined);

		stored.selection.cursor = 100;
		const shown = await getSelectionShow(stored);
		assert.strictEqual(shown?.bowlSlots[0]?.done, true);
		assert.strictEqual(shown?.bowlSlots[0]?.homeScore, 41);
		assert.strictEqual(shown?.bowlSlots[0]?.awayScore, 38);
		assert.strictEqual(shown?.bowlSlots[0]?.home?.tid, 24);
		assert.strictEqual(shown?.bowlSlots[0]?.away?.tid, 25);
		assert.ok(shown?.bowlSlots[0]?.home?.region);
		assert.ok(shown?.bowlSlots[0]?.away?.region);
	});

	test("a finished bracket still exposes every seed and the champion", async () => {
		const stored = await idb.cache.playoffSeries.get(season);
		if (!stored?.selection) {
			throw new Error("missing selection");
		}
		stored.selection.cursor = 100;
		stored.selection.done = true;
		stored.series[4] = [
			{
				home: { tid: 0, cid: 0, seed: 1, won: 1 },
				away: { tid: 1, cid: 0, seed: 2, won: 0 },
			},
		];
		const show = await getSelectionShow(stored);
		assert.strictEqual(show?.done, true);
		assert.strictEqual(show?.kicker, "FBS PLAYOFFS");
		assert.strictEqual(
			show?.steps.filter((step) => step.kind === "seed").length,
			24,
		);
		assert.strictEqual(show?.championSeed, 1);
		assert.ok(show?.eliminatedSeeds.includes(2));
	});

	test("plays the bowl week at a neutral site after the second round", async () => {
		await newSchedulePlayoffsDay();
		const first = await idb.cache.playoffSeries.get(season);
		if (!first) {
			throw new Error("missing playoff series");
		}
		for (const game of first.series[0] ?? []) {
			game.home.won = 1;
		}
		await idb.cache.playoffSeries.put(first);
		await newSchedulePlayoffsDay();
		const second = await idb.cache.playoffSeries.get(season);
		assert.ok((second?.series[1]?.length ?? 0) > 0);
		assert.strictEqual(
			(await idb.cache.schedule.getAll()).some((game) => game.homeTid === 24),
			false,
		);
		for (const game of second?.series[1] ?? []) {
			game.home.won = 1;
		}
		if (!second) {
			throw new Error("missing playoff series");
		}
		await idb.cache.playoffSeries.put(second);
		await newSchedulePlayoffsDay();
		const scheduled = await idb.cache.schedule.getAll();
		assert.strictEqual(scheduled.length, 1);
		assert.strictEqual(scheduled[0]?.homeTid, 24);
		assert.strictEqual(scheduled[0]?.awayTid, 25);
		assert.strictEqual(scheduled[0]?.neutralSite, true);
		assert.strictEqual(scheduled[0]?.bowlId, "reliaquest");
	});

	test("plays every game in a split-date round during that one week", async () => {
		await newSchedulePlayoffsDay();
		const stored = await idb.cache.playoffSeries.get(season);
		if (!stored) {
			throw new Error("missing playoff series");
		}
		for (const [index, game] of (stored.series[0] ?? []).entries()) {
			if (index >= 4) {
				game.postseasonOrder = postseasonOrder(12, 14);
			}
		}
		await idb.cache.playoffSeries.put(stored);
		await newSchedulePlayoffsDay();
		const scheduled = await idb.cache.schedule.getAll();
		assert.strictEqual(scheduled.length, 8);
		assert.ok(scheduled.some((game) => game.homeTid === 0));
		assert.ok(scheduled.some((game) => game.homeTid === 7));
		assert.ok(scheduled.every((game) => game.homeTid !== 24));
	});

	test("plays every quarterfinal in one week after the bowl week", async () => {
		await newSchedulePlayoffsDay();
		const first = await idb.cache.playoffSeries.get(season);
		if (!first) {
			throw new Error("missing playoff series");
		}
		for (const game of first.series[0] ?? []) {
			game.home.won = 1;
		}
		await idb.cache.playoffSeries.put(first);
		await newSchedulePlayoffsDay();
		const second = await idb.cache.playoffSeries.get(season);
		if (!second) {
			throw new Error("missing playoff series");
		}
		for (const game of second.series[1] ?? []) {
			game.home.won = 1;
		}
		for (const bowl of second.bowls ?? []) {
			bowl.done = true;
		}
		await idb.cache.playoffSeries.put(second);
		await newSchedulePlayoffsDay();
		const scheduled = await idb.cache.schedule.getAll();
		const stored = await idb.cache.playoffSeries.get(season);
		const quarterfinals = stored?.series[2] ?? [];
		assert.strictEqual(quarterfinals.length, 4);
		assert.strictEqual(scheduled.length, 4);
		assert.strictEqual(
			new Set(quarterfinals.map((game) => game.postseasonOrder)).size,
			1,
		);
		assert.ok(
			new Set(quarterfinals.map((game) => game.dateLabel)).size > 1,
			quarterfinals.map((game) => game.dateLabel).join(", "),
		);
		assert.ok(scheduled.every((game) => game.neutralSite === true));
	});
});

const bowlTeam = (tid: number) => ({
	cid: 0,
	seed: tid,
	tid,
	won: 0,
});

const revealBowl = (
	overrides: {
		cursor?: number;
		done?: boolean;
		userTid?: number;
		finished?: boolean;
		bowlCount?: number;
	} = {},
) => {
	const bowlCount = overrides.bowlCount ?? 1;
	const bowls: BowlMatchup[] = Array.from(
		{ length: bowlCount },
		(_, index) => ({
			name: `Bowl ${index + 1}`,
			home: bowlTeam(24 + index * 2),
			away: bowlTeam(25 + index * 2),
			...(overrides.finished && index === 0 ? { done: true } : {}),
		}),
	);
	return revealedUserBowl(
		{
			bowls,
			selection: {
				cursor: overrides.cursor ?? 0,
				done: overrides.done ?? false,
				seeds: [{ seed: 1 }],
				leftOutTids: [],
			},
		},
		overrides.userTid ?? 24,
	);
};

describe("revealed user bowl for the scorebar", () => {
	test("your bowl stays hidden until its card is revealed", () => {
		// One seed, one path, then the bowl. Cursor 2 is still on the bowl card.
		assert.strictEqual(revealBowl({ cursor: 2 }), undefined);
		const revealed = revealBowl({ cursor: 3 });
		assert.strictEqual(revealed?.home.tid, 24);
		assert.strictEqual(revealed?.away.tid, 25);
	});

	test("skipping or finishing the show reveals your bowl", () => {
		const revealed = revealBowl({ cursor: 0, done: true });
		assert.strictEqual(revealed?.name, "Bowl 1");
	});

	test("a team without a bid and a finished bowl return nothing", () => {
		assert.strictEqual(revealBowl({ cursor: 3, userTid: 0 }), undefined);
		assert.strictEqual(revealBowl({ done: true, finished: true }), undefined);
	});

	test("a later bowl stays hidden while an earlier bid is announced", () => {
		assert.strictEqual(
			revealBowl({ cursor: 3, bowlCount: 2, userTid: 26 }),
			undefined,
		);
		const revealed = revealBowl({ cursor: 4, bowlCount: 2, userTid: 26 });
		assert.strictEqual(revealed?.home.tid, 26);
		assert.strictEqual(revealed?.away.tid, 27);
	});

	test("a revealed bid is the upcoming scorebar game, with ratings", async () => {
		g.setWithoutSavingToDB("userTid", 24);
		const hidden = await userBowlScoreboxGame([]);
		assert.strictEqual(hidden, undefined);

		const stored = await idb.cache.playoffSeries.get(season);
		if (!stored?.selection) {
			throw new Error("missing selection");
		}
		stored.selection.done = true;
		await idb.cache.playoffSeries.put(stored);

		const game = await userBowlScoreboxGame([]);
		assert.strictEqual(game?.gid, PENDING_BOWL_SCOREBOX_GID);
		assert.deepStrictEqual(
			game?.teams.map((team) => team.tid),
			[24, 25],
		);
		assert.strictEqual(typeof game?.teams[0].ovr, "number");
		assert.strictEqual(typeof game?.teams[1].ovr, "number");
		assert.strictEqual(game?.teams[0].pts, undefined);
	});
});
