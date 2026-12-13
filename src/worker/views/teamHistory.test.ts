import { assert, test } from "vitest";
import { getCollegiateAwardName } from "../../common/awardDisplayNames.ts";
import { DEFAULT_LEVEL } from "../../common/budgetLevels.ts";
import { isSport } from "../../common/sportFunctions.ts";
import type { Player, PlayerAward, TeamSeason } from "../../common/types.ts";
import { resetG } from "../../test/helpers.ts";
import { player } from "../core/index.ts";
import { g } from "../util/index.ts";
import {
	cfpBerthsForTeam,
	cfpBowlWinsForTeam,
	conferenceChampionshipsForTeam,
	getHistoryPlayerProcessor,
	getHistoryTeam,
	nationalTrophiesForPlayer,
	type CfpPlayoffSeries,
} from "./teamHistory.ts";

test("includes a player whose only season with the team has no games", () => {
	resetG();
	const season = g.get("season");
	const tid = 1;
	const generated = player.generate(tid, 20, season - 1, false, DEFAULT_LEVEL);
	const p: Player = {
		pid: 4,
		...generated,
		tid,
		stats: [],
		statsTids: [],
	};
	player.addStatsRow(p, season, false);

	const processPlayer = getHistoryPlayerProcessor(
		[{ abbrev: "ZZZ", season, tid } as TeamSeason],
		[],
		false,
	);
	const row = processPlayer(p);

	assert.ok(row);
	assert.strictEqual(row.pid, 4);
	assert.strictEqual(row.lastYr, String(season));
});

test("keeps bowl name and result on each history row", () => {
	resetG();
	const season = g.get("season");
	const playoffsByConf = new Map() as Parameters<typeof getHistoryTeam>[1];
	const { history } = getHistoryTeam(
		[
			{
				abbrev: "TOL",
				bowlName: "Valero Alamo Bowl",
				bowlWon: false,
				lost: 6,
				otl: 0,
				playoffRoundsWon: -1,
				season: season - 1,
				tid: 0,
				tied: 0,
				won: 6,
			} as TeamSeason,
			{
				abbrev: "TOL",
				bowlName: "CURE Auto Insurance Boca Raton Bowl",
				bowlWon: true,
				lost: 4,
				otl: 0,
				playoffRoundsWon: -1,
				season,
				tid: 0,
				tied: 0,
				won: 9,
			} as TeamSeason,
		],
		playoffsByConf,
	);

	assert.strictEqual(history[0]?.season, season);
	assert.strictEqual(
		history[0]?.bowlName,
		"CURE Auto Insurance Boca Raton Bowl",
	);
	assert.strictEqual(history[0]?.bowlWon, true);
	assert.strictEqual(history[1]?.bowlName, "Valero Alamo Bowl");
	assert.strictEqual(history[1]?.bowlWon, false);
});

test("keeps conference championships and skips independents", () => {
	const mac = {
		cid: 8,
		imgURL: "/img/cfb-conferences/mid-american-conference.png",
		name: "MAC",
	};
	const independents = { cid: 23, name: "FBS Independents" };
	const sec = { cid: 0, name: "SEC" };
	const confs = [mac, independents, sec];
	const titles = conferenceChampionshipsForTeam(
		4,
		[
			{ cid: 8, season: 2026 },
			{ cid: 23, season: 2025 },
			{ cid: 0, season: 2027 },
			{ cid: 8, season: 2024 },
		],
		new Map([
			[2024, { 8: 9 }],
			[2025, { 23: 4 }],
			[2026, { 8: 4 }],
			[2027, { 0: 4 }],
		]),
		() => confs,
	);

	assert.deepStrictEqual(titles, [
		{ conference: "SEC", season: 2027 },
		{
			conference: "MAC",
			imgURL: "/img/cfb-conferences/mid-american-conference.png",
			season: 2026,
		},
	]);
});

test("keeps national individual trophies won while on the team", () => {
	resetG();
	const season = 2027;
	const heisman = (rank: number, awardSeason = season): PlayerAward => ({
		season: awardSeason,
		name: "Heisman Trophy",
		shortName: "MVP",
		index: 0,
		rank,
	});
	const awards: PlayerAward[] = [
		heisman(1),
		heisman(2),
		{
			season,
			name: "All-American",
			shortName: "ALL",
			index: 8,
			rank: 1,
			numTeams: 2,
		},
		{
			season,
			name: "Offensive Player of the Year",
			shortName: "OPOY",
			index: 2,
			rank: 1,
			group: { type: "conf", cid: 3 },
		},
		{
			season: season - 1,
			name: "Doak Walker Award",
			shortName: "WALKER",
			index: 4,
			rank: 1,
		},
	];

	const trophies = nationalTrophiesForPlayer(
		{
			awards,
			firstName: "Johnny",
			lastName: "Booker",
			pid: 9,
		},
		[{ season }],
	);

	assert.deepStrictEqual(
		trophies.map(({ award, name, pid, season: trophySeason }) => ({
			award,
			name,
			pid,
			season: trophySeason,
		})),
		[
			{
				award: "Heisman Trophy",
				name: "Johnny Booker",
				pid: 9,
				season,
			},
		],
	);
});

test("shows the college name for a stored pro award", () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	const season = 2026;
	const trophies = nationalTrophiesForPlayer(
		{
			awards: [
				{
					season,
					name: "Most Valuable Player",
					shortName: "MVP",
					index: 0,
					rank: 1,
				},
			],
			firstName: "Kenric",
			lastName: "Gooch",
			pid: 6365,
		},
		[{ season }],
	);

	assert.deepStrictEqual(
		trophies.map((trophy) => trophy.award),
		[getCollegiateAwardName("Most Valuable Player")],
	);
	if (isSport("football")) {
		assert.strictEqual(trophies[0]?.award, "Heisman Trophy");
	}
});

const cfpSide = (tid: number, seed: number, won: number) => ({
	seed,
	tid,
	won,
});

test("keeps a CFP selection seed and skips an FCS appearance", () => {
	const rows: CfpPlayoffSeries[] = [
		{
			season: 2026,
			selection: {
				seeds: [
					{ seed: 9, tid: 4 },
					{ seed: 1, tid: 1 },
				],
			},
			series: [],
		},
		{
			season: 2027,
			selection: { seeds: [{ seed: 4, tid: 2 }] },
			series: [
				[
					{
						away: cfpSide(9, 12, 0),
						home: cfpSide(4, 5, 1),
						name: "FCS first round",
					},
				],
			],
		},
		{
			season: 2028,
			selection: { seeds: [{ seed: 2, tid: 4 }] },
			series: [],
		},
	];

	assert.deepStrictEqual(cfpBerthsForTeam(4, rows), [
		{ season: 2028, seed: 2 },
		{ season: 2026, seed: 9 },
	]);
});

test("reads the seed from a CFP game when selection was not stored", () => {
	const rows: CfpPlayoffSeries[] = [
		{
			season: 2024,
			series: [
				[
					{
						away: cfpSide(2, 6, 1),
						home: cfpSide(4, 11, 0),
						name: "CFP first round",
					},
				],
			],
		},
		{
			season: 2025,
			series: [
				[
					{
						away: cfpSide(8, 15, 0),
						home: cfpSide(4, 2, 1),
						name: "FCS second round",
					},
				],
			],
		},
	];

	assert.deepStrictEqual(cfpBerthsForTeam(4, rows), [
		{ season: 2024, seed: 11 },
	]);
});

test("keeps the named CFP bowls a team won", () => {
	const rows: CfpPlayoffSeries[] = [
		{
			season: 2027,
			series: [
				[
					{
						away: cfpSide(8, 12, 0),
						home: cfpSide(4, 5, 1),
						name: "CFP first round",
					},
				],
				[
					{
						away: cfpSide(3, 4, 0),
						bowlId: "sugar",
						home: cfpSide(4, 5, 1),
						name: "Allstate Sugar Bowl",
					},
					{
						away: cfpSide(4, 5, 0),
						bowlId: "rose",
						home: cfpSide(1, 1, 1),
						name: "Rose Bowl Game presented by Prudential",
					},
				],
				[
					{
						away: cfpSide(2, 2, 0),
						bowlId: "orange",
						home: cfpSide(4, 5, 0),
						name: "Capital One Orange Bowl",
					},
				],
				[
					{
						away: cfpSide(7, 6, 0),
						bowlId: "peach",
						home: cfpSide(4, 5, 1),
						name: "Chick-fil-A Peach Bowl",
					},
				],
			],
		},
		{
			season: 2028,
			series: [
				[
					{
						away: cfpSide(4, 2, 1),
						bowlId: "cotton",
						home: cfpSide(6, 3, 0),
						name: "Goodyear Cotton Bowl Classic",
					},
				],
			],
		},
	];

	assert.deepStrictEqual(cfpBowlWinsForTeam(4, rows), [
		{
			bowlId: "cotton",
			bowlName: "Goodyear Cotton Bowl Classic",
			season: 2028,
		},
		{
			bowlId: "sugar",
			bowlName: "Allstate Sugar Bowl",
			season: 2027,
		},
		{
			bowlId: "peach",
			bowlName: "Chick-fil-A Peach Bowl",
			season: 2027,
		},
	]);
});
