import { assert, test } from "vitest";
import { getCollegiateAwardName } from "../../common/awardDisplayNames.ts";
import { DEFAULT_LEVEL } from "../../common/budgetLevels.ts";
import { isSport } from "../../common/sportFunctions.ts";
import type { Player, PlayerAward, TeamSeason } from "../../common/types.ts";
import { resetG } from "../../test/helpers.ts";
import { player } from "../core/index.ts";
import { g } from "../util/index.ts";
import {
	conferenceChampionshipsForTeam,
	getHistoryPlayerProcessor,
	getHistoryTeam,
	nationalTrophiesForPlayer,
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
