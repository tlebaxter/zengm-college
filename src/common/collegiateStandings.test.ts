import { assert, test } from "vitest";
import type { CollegiateSubdivision } from "./collegiateSubdivision.ts";
import {
	assignSubdivisionStandings,
	everyConferenceHasOneDivision,
	groupConferencesByTier,
	nationalStandingsAreCapped,
	NATIONAL_STANDINGS_FULL_MAX,
	clinchMarkForStandingsTable,
	takePollStandings,
	resolveStandingsType,
	takeNationalStandings,
} from "./collegiateStandings.ts";

type SubdivisionStandingsTeam = {
	tid: number;
	seasonAttrs: { won: number; lost: number };
	gb: { subdivision: number };
	rank: { subdivision: number };
	subdivision?: CollegiateSubdivision;
};

const conf = (
	cid: number,
	name: string,
	collegiateTier?: "P4" | "G6" | "FCS",
) => ({ cid, name, collegiateTier });

test("a single-division college league defaults to conference, and a division URL becomes conference", () => {
	assert.strictEqual(
		resolveStandingsType({
			collegiateMode: true,
			singleDivisionConferences: true,
			requestedType: undefined,
			sportDefault: "div",
		}),
		"conf",
	);
	assert.strictEqual(
		resolveStandingsType({
			collegiateMode: true,
			singleDivisionConferences: true,
			requestedType: "div",
			sportDefault: "div",
		}),
		"conf",
	);
	assert.strictEqual(
		resolveStandingsType({
			collegiateMode: true,
			singleDivisionConferences: true,
			requestedType: "league",
			sportDefault: "div",
		}),
		"league",
	);
});

test("a college league with no playoff series still defaults to league", () => {
	assert.strictEqual(
		resolveStandingsType({
			collegiateMode: true,
			singleDivisionConferences: true,
			requestedType: undefined,
			sportDefault: "league",
		}),
		"league",
	);
});

test("a college league with a multi-division conference still defaults to division", () => {
	assert.strictEqual(
		resolveStandingsType({
			collegiateMode: true,
			singleDivisionConferences: false,
			requestedType: undefined,
			sportDefault: "div",
		}),
		"div",
	);
	assert.strictEqual(
		resolveStandingsType({
			collegiateMode: true,
			singleDivisionConferences: false,
			requestedType: "div",
			sportDefault: "div",
		}),
		"div",
	);
});

test("a pro league standings type is unchanged", () => {
	assert.strictEqual(
		resolveStandingsType({
			collegiateMode: false,
			singleDivisionConferences: true,
			requestedType: undefined,
			sportDefault: "div",
		}),
		"div",
	);
	assert.strictEqual(
		resolveStandingsType({
			collegiateMode: false,
			singleDivisionConferences: true,
			requestedType: "div",
			sportDefault: "div",
		}),
		"div",
	);
	assert.strictEqual(
		resolveStandingsType({
			collegiateMode: false,
			singleDivisionConferences: false,
			requestedType: "conf",
			sportDefault: "div",
		}),
		"conf",
	);
});

test("every conference has one division only when each conference has exactly one", () => {
	const confs = [{ cid: 0 }, { cid: 1 }];
	assert.strictEqual(
		everyConferenceHasOneDivision(confs, [{ cid: 0 }, { cid: 1 }]),
		true,
	);
	assert.strictEqual(
		everyConferenceHasOneDivision(confs, [{ cid: 0 }, { cid: 0 }, { cid: 1 }]),
		false,
	);
	assert.strictEqual(everyConferenceHasOneDivision(confs, [{ cid: 0 }]), false);
	assert.strictEqual(everyConferenceHasOneDivision([], []), false);
});

test("conferences group by tier, with independents split out and the user's conference first", () => {
	const sections = groupConferencesByTier(
		[
			conf(1, "Big Ten", "P4"),
			conf(0, "SEC", "P4"),
			conf(4, "MAC", "G6"),
			conf(23, "FBS Independents", "G6"),
			conf(13, "Ivy League", "FCS"),
			conf(30, "Custom"),
		],
		0,
	);

	assert.deepStrictEqual(
		sections.map((section) => ({
			tier: section.tier,
			label: section.label,
			names: section.confs.map((conference) => conference.name),
		})),
		[
			{ tier: "P4", label: "Power 4", names: ["SEC", "Big Ten"] },
			{ tier: "G6", label: "Group of 6", names: ["MAC"] },
			{
				tier: "independent",
				label: "FBS Independents",
				names: ["FBS Independents"],
			},
			{ tier: "FCS", label: "FCS", names: ["Ivy League"] },
			{ tier: "other", label: "Other", names: ["Custom"] },
		],
	);
});

test("the national list stays full at the sidebar limit and caps above it", () => {
	assert.strictEqual(
		nationalStandingsAreCapped(NATIONAL_STANDINGS_FULL_MAX),
		false,
	);
	assert.strictEqual(
		nationalStandingsAreCapped(NATIONAL_STANDINGS_FULL_MAX + 1),
		true,
	);
});

test("Top 25 keeps the user's team when they are ranked lower", () => {
	const teams = Array.from({ length: 40 }, (_, index) => ({
		tid: index + 1,
		rank: index + 1,
	}));
	const userTid = 40;

	const taken = takeNationalStandings(teams, userTid, (team) => team.rank);

	assert.strictEqual(taken.length, 25);
	assert.deepStrictEqual(
		taken.map((team) => team.rank),
		[...Array.from({ length: 24 }, (_, index) => index + 1), 40],
	);
	assert.strictEqual(taken.at(-1)?.tid, userTid);
});

test("Top 25 keeps 25 teams when the selected team is not in the list", () => {
	const teams = Array.from({ length: 40 }, (_, index) => ({
		tid: index + 1,
		rank: index + 1,
	}));

	const taken = takeNationalStandings(teams, 999, (team) => team.rank);

	assert.deepStrictEqual(
		taken.map((team) => team.rank),
		Array.from({ length: 25 }, (_, index) => index + 1),
	);
});

test("a poll keeps ranks 1 through 25 and leaves an unranked team out", () => {
	const teams = Array.from({ length: 30 }, (_, index) => ({
		tid: index + 1,
		rank: index + 1,
	}));
	const unranked = { tid: 99, rank: undefined };
	const taken = takePollStandings([...teams, unranked], (team) => team.rank);

	assert.strictEqual(taken.length, 25);
	assert.deepStrictEqual(
		taken.map((team) => team.rank),
		Array.from({ length: 25 }, (_, index) => index + 1),
	);
	assert.strictEqual(
		taken.some((team) => team.tid === unranked.tid),
		false,
	);
});

test("subdivision rank and games back are computed inside FBS and inside FCS", () => {
	const teams: SubdivisionStandingsTeam[] = [
		{
			tid: 1,
			seasonAttrs: { won: 10, lost: 0 },
			gb: { subdivision: -1 },
			rank: { subdivision: -1 },
		},
		{
			tid: 2,
			seasonAttrs: { won: 9, lost: 0 },
			gb: { subdivision: -1 },
			rank: { subdivision: -1 },
		},
		{
			tid: 3,
			seasonAttrs: { won: 8, lost: 1 },
			gb: { subdivision: -1 },
			rank: { subdivision: -1 },
		},
		{
			tid: 4,
			seasonAttrs: { won: 0, lost: 9 },
			gb: { subdivision: -1 },
			rank: { subdivision: -1 },
		},
	];
	const subdivisionByTid = new Map([
		[1, "fbs" as const],
		[2, "fcs" as const],
		[3, "fbs" as const],
		[4, "fcs" as const],
	]);

	assignSubdivisionStandings(teams, subdivisionByTid, false);

	assert.deepStrictEqual(
		teams.map((team) => ({
			tid: team.tid,
			subdivision: team.subdivision,
			rank: team.rank.subdivision,
			gb: team.gb.subdivision,
		})),
		[
			{ tid: 1, subdivision: "fbs", rank: 1, gb: 0 },
			{ tid: 2, subdivision: "fcs", rank: 1, gb: 0 },
			{ tid: 3, subdivision: "fbs", rank: 2, gb: 1.5 },
			{ tid: 4, subdivision: "fcs", rank: 2, gb: 9 },
		],
	);
});

test("points standings leave subdivision games back at zero", () => {
	const teams: SubdivisionStandingsTeam[] = [
		{
			tid: 1,
			seasonAttrs: { won: 10, lost: 0 },
			gb: { subdivision: -1 },
			rank: { subdivision: -1 },
		},
		{
			tid: 2,
			seasonAttrs: { won: 8, lost: 1 },
			gb: { subdivision: -1 },
			rank: { subdivision: -1 },
		},
	];

	assignSubdivisionStandings(
		teams,
		new Map([
			[1, "fbs" as const],
			[2, "fbs" as const],
		]),
		true,
	);

	assert.deepStrictEqual(
		teams.map((team) => team.gb.subdivision),
		[0, 0],
	);
	assert.deepStrictEqual(
		teams.map((team) => team.rank.subdivision),
		[1, 2],
	);
});

test("out of contention shows on a conference table and not on the CFP poll", () => {
	assert.equal(clinchMarkForStandingsTable("o", "conference"), "o");
	assert.equal(clinchMarkForStandingsTable("o", "poll"), undefined);
	assert.equal(clinchMarkForStandingsTable("x", "poll"), "x");
	assert.equal(clinchMarkForStandingsTable("x", "conference"), "x");
	assert.equal(clinchMarkForStandingsTable(undefined, "poll"), undefined);
});
