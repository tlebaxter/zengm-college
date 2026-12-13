import { assert, describe, test } from "vitest";
import { PHASE } from "./constants.ts";
import {
	buildWeeklyPolls,
	cfpRankingsAreAvailable,
	type WeeklyPollTeam,
} from "./collegiatePolls.ts";
import type {
	ResumeGame,
	ResumeResult,
	ResumeTier,
} from "./collegiateResume.ts";

const game = (
	opponentTid: number,
	opponentTier: ResumeTier,
	opponentWinPct: number,
	result: ResumeResult,
): ResumeGame => ({
	opponentTid,
	opponentTier,
	opponentWinPct,
	result,
	margin: 0,
});

const slate = (
	count: number,
	result: ResumeResult,
	tier: ResumeTier,
	winPct: number,
	opponentTidStart: number,
): ResumeGame[] =>
	Array.from({ length: count }, (_, index) =>
		game(opponentTidStart + index, tier, winPct, result),
	);

const team = (
	overrides: Partial<WeeklyPollTeam> &
		Pick<WeeklyPollTeam, "tid" | "conference" | "tier">,
): WeeklyPollTeam => ({
	cid: overrides.tid,
	games: [],
	ovr: 70,
	gamesPlayed: 12,
	scheduledGames: 12,
	lastTenMargin: 0,
	p4Leader: false,
	...overrides,
});

describe("weekly polls", () => {
	const teams = [
		team({
			tid: 1,
			conference: "SEC",
			tier: "P4",
			p4Leader: true,
			games: slate(10, "win", "P4", 0.6, 1000),
		}),
		team({
			tid: 2,
			conference: "Big Ten",
			tier: "P4",
			p4Leader: true,
			games: slate(9, "win", "P4", 0.55, 1100),
		}),
		team({
			tid: 3,
			conference: "ACC",
			tier: "P4",
			p4Leader: true,
			games: [
				...slate(2, "win", "P4", 0.4, 1200),
				...slate(8, "loss", "FCS", 0.2, 1300),
			],
		}),
		team({
			tid: 4,
			conference: "Big 12",
			tier: "P4",
			p4Leader: true,
			games: slate(8, "win", "P4", 0.5, 1400),
		}),
		team({
			tid: 5,
			conference: "SEC",
			tier: "P4",
			games: slate(10, "win", "P4", 0.65, 1500),
		}),
		team({
			tid: 6,
			conference: "MAC",
			tier: "G6",
			games: [
				...slate(11, "win", "G6", 0.6, 1600),
				game(1700, "P4", 0.7, "win"),
			],
		}),
		team({
			tid: 7,
			conference: "Sun Belt",
			tier: "G6",
			games: [
				...slate(6, "win", "G6", 0.4, 1800),
				...slate(4, "loss", "G6", 0.5, 1900),
			],
		}),
		team({
			tid: 8,
			conference: "Ivy League",
			tier: "FCS",
			games: slate(10, "win", "FCS", 0.8, 2000),
		}),
	];

	test("gives Power leaders an autobid and leaves out an FCS leader with no FBS win", () => {
		const polls = buildWeeklyPolls(teams, []);
		const fieldTids = new Set(polls.field.map((row) => row.tid));
		for (const tid of [1, 2, 3, 4]) {
			assert.strictEqual(
				polls.field.find((row) => row.tid === tid)?.autoBid,
				"p4",
			);
		}
		assert.strictEqual(polls.field.find((row) => row.tid === 6)?.autoBid, "g6");
		assert.notStrictEqual(
			polls.field.find((row) => row.tid === 7)?.autoBid,
			"g6",
		);
		assert.strictEqual(fieldTids.has(8), false);
		assert.strictEqual(
			polls.cfp.some((row) => row.tid === 8),
			false,
		);
		assert.strictEqual(
			polls.ap.some((row) => row.tid === 8),
			false,
		);
	});
});

describe("CFP rankings week", () => {
	const current = {
		currentSeason: 2026,
		phase: PHASE.REGULAR_SEASON,
		season: 2026,
	};

	test("stays off before week 10", () => {
		assert.strictEqual(
			cfpRankingsAreAvailable({ ...current, nextWeek: 9 }),
			false,
		);
	});

	test("turns on at week 10", () => {
		assert.strictEqual(
			cfpRankingsAreAvailable({ ...current, nextWeek: 10 }),
			true,
		);
	});

	test("is on for a completed season, the playoffs, and the end of the regular season", () => {
		assert.strictEqual(
			cfpRankingsAreAvailable({
				...current,
				nextWeek: 1,
				season: 2025,
			}),
			true,
		);
		assert.strictEqual(
			cfpRankingsAreAvailable({
				...current,
				nextWeek: 1,
				phase: PHASE.PLAYOFFS,
			}),
			true,
		);
		assert.strictEqual(
			cfpRankingsAreAvailable({
				...current,
				nextWeek: undefined,
			}),
			true,
		);
	});

	test("stays off in the preseason", () => {
		assert.strictEqual(
			cfpRankingsAreAvailable({
				...current,
				nextWeek: undefined,
				phase: PHASE.PRESEASON,
			}),
			false,
		);
	});
});
