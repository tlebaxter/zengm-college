import { assert, beforeAll, test } from "vitest";
import {
	COLLEGIATE_CONFS,
	COLLEGIATE_TEAMS,
} from "../../../common/collegeDefaultData.ts";
import { applyCollegiateFcsToTeams } from "../../../common/collegiateLeagueSetup.ts";
import { numInArrayEqualTo, resetG } from "../../../test/helpers.ts";
import addDaysToSchedule from "./addDaysToSchedule.ts";
import newScheduleGood from "./newScheduleGood.ts";
import { g, helpers } from "../../util/index.ts";

let defaultTeams: {
	seasonAttrs: {
		cid: number;
		did: number;
	};
	tid: number;
}[];

beforeAll(() => {
	defaultTeams = helpers.getTeamsDefault().map((t) => ({
		// Don't need tid to start at 0, could be disabled teams!
		tid: t.tid + 2,
		seasonAttrs: {
			cid: t.cid,
			did: t.did,
		},
	}));

	resetG();
});

test("schedule 272 games (17 each for 32 teams)", () => {
	const { tids, warning } = newScheduleGood(defaultTeams);
	assert.strictEqual(warning, undefined);
	assert.strictEqual(tids.length, 272);
});

test("schedule 8 home games and 8 away games for each team", () => {
	const { tids, warning } = newScheduleGood(defaultTeams);
	assert.strictEqual(warning, undefined);

	const home: Record<number, number> = {}; // Number of home games for each team
	const away: Record<number, number> = {}; // Number of away games for each team
	for (const matchup of tids) {
		home[matchup[0]] ??= 0;
		home[matchup[0]]! += 1;
		away[matchup[1]] ??= 0;
		away[matchup[1]]! += 1;
	}

	assert.strictEqual(Object.keys(home).length, defaultTeams.length);

	for (const numGames of [...Object.values(home), ...Object.values(away)]) {
		if (numGames !== 8 && numGames !== 9) {
			throw new Error(`Got ${numGames} home/away games`);
		}
	}
});

test("schedule each team two home games against every team in the same division", () => {
	const { tids, warning } = newScheduleGood(defaultTeams);
	assert.strictEqual(warning, undefined);

	// Each element in this object is an object representing the number of home games against each other team (only the ones in the same division will be populated)
	const home: Record<number, Record<number, number>> = {};

	for (const matchup of tids) {
		const t0 = defaultTeams.find((t) => t.tid === matchup[0]);
		const t1 = defaultTeams.find((t) => t.tid === matchup[1]);
		if (!t0 || !t1) {
			console.log(matchup);
			throw new Error("Team not found");
		}
		if (t0.seasonAttrs.did === t1.seasonAttrs.did) {
			home[matchup[1]] ??= {};
			home[matchup[1]]![matchup[0]] ??= 0;
			home[matchup[1]]![matchup[0]]! += 1;
		}
	}

	assert.strictEqual(Object.keys(home).length, defaultTeams.length);

	for (const { tid } of defaultTeams) {
		assert.strictEqual(Object.values(home[tid]!).length, 3);
		assert.strictEqual(numInArrayEqualTo(Object.values(home[tid]!), 1), 3);
	}
});

const assertAcademySchedule = (
	tids: [number, number][],
	teamTids: number[],
) => {
	const gamesByTid: Record<number, number> = {};
	for (const matchup of tids) {
		gamesByTid[matchup[0]] = (gamesByTid[matchup[0]] ?? 0) + 1;
		gamesByTid[matchup[1]] = (gamesByTid[matchup[1]] ?? 0) + 1;
	}
	for (const tid of teamTids) {
		const region = COLLEGIATE_TEAMS.find((team) => team.tid === tid)?.region;
		const expected = region === "Army" || region === "Navy" ? 11 : 12;
		assert.strictEqual(
			gamesByTid[tid],
			expected,
			`tid ${tid} (${region ?? "unknown"})`,
		);
	}

	const tidFor = (region: string) =>
		COLLEGIATE_TEAMS.find((team) => team.region === region)?.tid;
	const army = tidFor("Army");
	const navy = tidFor("Navy");
	const airForce = tidFor("Air Force");
	if (
		army === undefined ||
		navy === undefined ||
		airForce === undefined ||
		!teamTids.includes(army) ||
		!teamTids.includes(navy) ||
		!teamTids.includes(airForce)
	) {
		return;
	}
	const plays = (a: number, b: number) =>
		tids.filter(
			([home, away]) =>
				(home === a && away === b) || (home === b && away === a),
		).length;
	assert.strictEqual(plays(army, airForce), 1);
	assert.strictEqual(plays(navy, airForce), 1);
	assert.strictEqual(plays(army, navy), 0);
};

test("collegiate football schedule is packed into weeks", () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);

	const { tids, warning } = newScheduleGood(defaultTeams);
	assert.strictEqual(warning, undefined);

	const gamesByTid: Record<number, number> = {};
	for (const matchup of tids) {
		gamesByTid[matchup[0]] ??= 0;
		gamesByTid[matchup[0]]! += 1;
		gamesByTid[matchup[1]] ??= 0;
		gamesByTid[matchup[1]]! += 1;
	}

	assert.strictEqual(Object.keys(gamesByTid).length, defaultTeams.length);
	for (const numGames of Object.values(gamesByTid)) {
		assert.strictEqual(numGames, 12);
	}

	const schedule = addDaysToSchedule(
		tids.map(([homeTid, awayTid]) => ({
			homeTid,
			awayTid,
		})),
	);
	const maxDay = Math.max(...schedule.map((game) => game.day));

	assert(maxDay <= 20, `Expected schedule to fit in <=20 weeks, got ${maxDay}`);
	assert(maxDay < tids.length / 4);
});

test("collegiate football schedule with FCS keeps academy rivalries", () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("confs", COLLEGIATE_CONFS);

	const teams = COLLEGIATE_TEAMS.map((t) => ({
		tid: t.tid,
		seasonAttrs: {
			cid: t.cid,
			did: t.did,
		},
	}));

	const { tids, warning } = newScheduleGood(teams);
	assert.strictEqual(warning, undefined);

	const gamesByTid: Record<number, number> = {};
	for (const matchup of tids) {
		gamesByTid[matchup[0]] ??= 0;
		gamesByTid[matchup[0]]! += 1;
		gamesByTid[matchup[1]] ??= 0;
		gamesByTid[matchup[1]]! += 1;
	}

	assert.strictEqual(Object.keys(gamesByTid).length, teams.length);
	assertAcademySchedule(
		tids,
		teams.map((team) => team.tid),
	);
});

test("collegiate football schedule without FCS keeps academy rivalries", () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);

	const activeTeams = applyCollegiateFcsToTeams(COLLEGIATE_TEAMS, false)
		.filter((t) => !t.disabled)
		.map((t) => ({
			tid: t.tid,
			seasonAttrs: {
				cid: t.cid,
				did: t.did,
			},
		}));

	const { tids, warning } = newScheduleGood(activeTeams);
	assert.strictEqual(warning, undefined);

	const gamesByTid: Record<number, number> = {};
	for (const matchup of tids) {
		gamesByTid[matchup[0]] ??= 0;
		gamesByTid[matchup[0]]! += 1;
		gamesByTid[matchup[1]] ??= 0;
		gamesByTid[matchup[1]]! += 1;
	}

	assert.strictEqual(Object.keys(gamesByTid).length, activeTeams.length);
	assertAcademySchedule(
		tids,
		activeTeams.map((team) => team.tid),
	);

	const activeTids = new Set(activeTeams.map((t) => t.tid));
	for (const [homeTid, awayTid] of tids) {
		assert.ok(activeTids.has(homeTid));
		assert.ok(activeTids.has(awayTid));
	}
});
