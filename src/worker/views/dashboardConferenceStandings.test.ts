import { assert, test } from "vitest";
import {
	dashboardShowsConference,
	LEAGUE_DASHBOARD_STANDINGS_LIMIT,
	takeDashboardStandings,
	teamsInDashboardStandings,
} from "./dashboardConferenceStandings.ts";

const team = (tid: number, cid: number) => ({
	tid,
	seasonAttrs: { cid },
});

test("a multi-conference league shows the user's conference", () => {
	assert.strictEqual(
		dashboardShowsConference({ numConferences: 24, userCid: 8 }),
		true,
	);
	assert.strictEqual(
		dashboardShowsConference({ numConferences: 2, userCid: 0 }),
		true,
	);
});

test("a single-conference league stays a league table", () => {
	assert.strictEqual(
		dashboardShowsConference({ numConferences: 1, userCid: 0 }),
		false,
	);
	assert.strictEqual(
		dashboardShowsConference({ numConferences: 0, userCid: 0 }),
		false,
	);
});

test("a team with no conference falls back to the league table", () => {
	assert.strictEqual(
		dashboardShowsConference({ numConferences: 10, userCid: undefined }),
		false,
	);
});

test("dashboard standings keep only the selected team's conference", () => {
	const mac = 8;
	const teams = [
		team(1, 1),
		team(2, 2),
		team(3, 3),
		team(7, 0),
		team(11, 4),
		team(15, 5),
		team(113, mac),
		team(109, mac),
		team(110, mac),
		team(141, 6),
	];

	const conference = teamsInDashboardStandings(teams, true, mac);

	assert.deepStrictEqual(
		conference.map((t) => t.tid),
		[113, 109, 110],
	);
	assert.ok(conference.every((t) => t.seasonAttrs.cid === mac));
});

test("league standings keep every team, including a team buried at the bottom", () => {
	const teams = [team(1, 1), team(113, 8), team(200, 9)];

	assert.deepStrictEqual(
		teamsInDashboardStandings(teams, false, 8).map((t) => t.tid),
		[1, 113, 200],
	);
});

test("conference standings include the whole conference, even past the league cap", () => {
	const ranked = Array.from({ length: 18 }, (_, index) => ({
		tid: index + 1,
		rank: index + 1,
	}));
	const userTid = 18;

	const shown = takeDashboardStandings(ranked, userTid, undefined);

	assert.strictEqual(shown.length, 18);
	assert.strictEqual(shown.at(-1)?.tid, userTid);
	assert.strictEqual(shown.at(-1)?.rank, 18);
});

test("league standings keep the top of the table and the selected team", () => {
	const ranked = Array.from({ length: 150 }, (_, index) => ({
		tid: index + 1,
		rank: index + 1,
	}));
	const userTid = 141;

	const shown = takeDashboardStandings(
		ranked,
		userTid,
		LEAGUE_DASHBOARD_STANDINGS_LIMIT,
	);

	assert.deepStrictEqual(
		shown.map((t) => t.rank),
		[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 141],
	);
	assert.ok(shown.every((t) => t.rank < 16 || t.tid === userTid));
});

test("a team already inside the league cutoff does not add an extra row", () => {
	const ranked = Array.from({ length: 30 }, (_, index) => ({
		tid: index + 1,
		rank: index + 1,
	}));

	const shown = takeDashboardStandings(
		ranked,
		5,
		LEAGUE_DASHBOARD_STANDINGS_LIMIT,
	);

	assert.deepStrictEqual(
		shown.map((t) => t.rank),
		Array.from({ length: LEAGUE_DASHBOARD_STANDINGS_LIMIT }, (_, i) => i + 1),
	);
});
