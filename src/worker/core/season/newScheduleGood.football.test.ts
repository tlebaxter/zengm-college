import { assert, beforeAll, test } from "vitest";
import {
	COLLEGIATE_CONFS,
	COLLEGIATE_TEAMS,
} from "../../../common/collegeDefaultData.ts";
import {
	applyCollegiateFcsToTeams,
	getFcsCids,
} from "../../../common/collegiateLeagueSetup.ts";
import {
	COLLEGIATE_SEASON_WEEKS,
	conferenceGameTarget,
	conferenceGameTargetsByIndex,
	getCollegiateConferenceScheduleSpec,
	requiredAbbrevPairs,
	rivalryWeekAbbrevPairs,
} from "../../../common/collegiateScheduleConventions.ts";
import {
	campusConferenceHomes,
	fiveConferenceHomeYear,
	HAWAII_ABBREV,
	isNeutralConferencePair,
	notreDameAccSlice,
	NOTRE_DAME_ACC_GAMES,
	STANDING_RIVALRIES,
	type OocContract,
} from "../../../common/oocScheduling.ts";
import { numInArrayEqualTo, resetG } from "../../../test/helpers.ts";
import addDaysToSchedule from "./addDaysToSchedule.ts";
import newScheduleGood from "./newScheduleGood.ts";
import { g, helpers } from "../../util/index.ts";

const collegeScheduleTeams = (includeFcs: boolean) => {
	const source = includeFcs
		? COLLEGIATE_TEAMS
		: applyCollegiateFcsToTeams(COLLEGIATE_TEAMS, false).filter(
				(t) => !t.disabled,
			);
	return source.map((t) => ({
		tid: t.tid,
		abbrev: t.abbrev,
		seasonAttrs: {
			cid: t.cid,
			did: t.did,
			abbrev: t.abbrev,
		},
	}));
};

const setCollegeScheduleSettings = (season: number) => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("confs", COLLEGIATE_CONFS);
	g.setWithoutSavingToDB("season", season);
};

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

	assertCollegeCalendar(
		defaultTeams.map((team) => team.tid),
		tids,
	);
});

test("collegiate football schedule with FCS keeps academy rivalries", () => {
	setCollegeScheduleSettings(2026);

	const teams = collegeScheduleTeams(true);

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
	setCollegeScheduleSettings(2026);

	const activeTeams = collegeScheduleTeams(false);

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

const SUN_BELT_EAST = new Set([
	"APP",
	"CCU",
	"GASO",
	"GSU",
	"JMU",
	"HERD",
	"ODU",
]);
const SUN_BELT_WEST = new Set([
	"ARST",
	"LA",
	"ULM",
	"LT",
	"USA",
	"USM",
	"TROY",
]);
const POWER_CONFERENCES = new Set(["SEC", "Big Ten", "ACC", "Big 12"]);

const assertConferenceConventions = (season: number, includeFcs: boolean) => {
	setCollegeScheduleSettings(season);
	const teams = collegeScheduleTeams(includeFcs);
	const { tids, warning, flexKeys } = newScheduleGood(teams);
	assert.strictEqual(warning, undefined);
	const flex = new Set(flexKeys);

	const teamByTid = new Map(teams.map((t) => [t.tid, t]));
	const confName = (cid: number) =>
		COLLEGIATE_CONFS.find((conf) => conf.cid === cid)!.name;
	const games = new Map<number, number>();
	const confGames = new Map<number, number>();
	const opponents = new Map<number, number[]>();
	const pairCounts = new Map<string, number>();
	for (const t of teams) {
		games.set(t.tid, 0);
		confGames.set(t.tid, 0);
		opponents.set(t.tid, []);
	}

	for (const [homeTid, awayTid] of tids) {
		const key =
			homeTid < awayTid ? `${homeTid}-${awayTid}` : `${awayTid}-${homeTid}`;
		pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1);
		for (const [tid, oppTid] of [
			[homeTid, awayTid],
			[awayTid, homeTid],
		] as const) {
			games.set(tid, (games.get(tid) ?? 0) + 1);
			opponents.get(tid)!.push(oppTid);
			if (
				teamByTid.get(tid)!.seasonAttrs.cid ===
				teamByTid.get(oppTid)!.seasonAttrs.cid
			) {
				confGames.set(tid, (confGames.get(tid) ?? 0) + 1);
			}
		}
	}

	for (const [key, count] of pairCounts) {
		assert.strictEqual(count, flex.has(key) ? 2 : 1);
	}
	for (const key of flex) {
		const [leftText, rightText] = key.split("-");
		const left = Number(leftText);
		const right = Number(rightText);
		confGames.set(left, (confGames.get(left) ?? 0) - 1);
		confGames.set(right, (confGames.get(right) ?? 0) - 1);
	}
	for (const [tid, count] of games) {
		const region = COLLEGIATE_TEAMS.find((team) => team.tid === tid)?.region;
		const expected = region === "Army" || region === "Navy" ? 11 : 12;
		assert.strictEqual(count, expected, `tid ${tid} (${region ?? "unknown"})`);
	}

	const teamsByConf = Map.groupBy(teams, (t) => confName(t.seasonAttrs.cid));
	for (const [name, confTeams] of teamsByConf) {
		const spec = getCollegiateConferenceScheduleSpec(name);
		const ordered = [...confTeams].sort((a, b) => a.tid - b.tid);
		const target = conferenceGameTarget(spec, ordered.length);
		const expected = conferenceGameTargetsByIndex(
			target,
			ordered.length,
			season,
		);
		for (const [i, t] of ordered.entries()) {
			assert.strictEqual(
				confGames.get(t.tid),
				expected[i],
				`${name} ${t.abbrev} conference games in ${season}`,
			);
		}

		const tidByAbbrev = new Map(confTeams.map((t) => [t.abbrev, t.tid]));
		for (const [left, right] of requiredAbbrevPairs(spec)) {
			const leftTid = tidByAbbrev.get(left);
			const rightTid = tidByAbbrev.get(right);
			if (leftTid === undefined || rightTid === undefined) {
				continue;
			}
			assert.ok(
				opponents.get(leftTid)!.includes(rightTid),
				`${name} is missing ${left} vs ${right}`,
			);
		}
	}

	for (const t of teamsByConf.get("Sun Belt") ?? []) {
		const pod = SUN_BELT_EAST.has(t.abbrev) ? SUN_BELT_EAST : SUN_BELT_WEST;
		const other = pod === SUN_BELT_EAST ? SUN_BELT_WEST : SUN_BELT_EAST;
		let divisional = 0;
		let cross = 0;
		for (const oppTid of opponents.get(t.tid)!) {
			const abbrev = teamByTid.get(oppTid)!.abbrev;
			if (pod.has(abbrev)) {
				divisional += 1;
			}
			if (other.has(abbrev)) {
				cross += 1;
			}
		}
		assert.strictEqual(
			divisional,
			pod.size - 1,
			`${t.abbrev} divisional games`,
		);
		assert.strictEqual(cross, 2, `${t.abbrev} cross-division games`);
	}

	const powerOpponents = (tid: number) =>
		opponents.get(tid)!.filter((oppTid) => {
			const opp = teamByTid.get(oppTid)!;
			return (
				opp.abbrev === "ND" ||
				POWER_CONFERENCES.has(confName(opp.seasonAttrs.cid))
			);
		}).length;

	for (const t of teamsByConf.get("SEC") ?? []) {
		const outside = opponents.get(t.tid)!.filter((oppTid) => {
			const opp = teamByTid.get(oppTid)!;
			const name = confName(opp.seasonAttrs.cid);
			return (
				name === "ACC" ||
				name === "Big Ten" ||
				name === "Big 12" ||
				opp.abbrev === "ND"
			);
		}).length;
		assert.ok(
			outside >= 1,
			`${t.abbrev} has no Power Four non-conference game`,
		);
		assert.ok(powerOpponents(t.tid) >= 10, `${t.abbrev} power games`);
	}
	for (const t of teamsByConf.get("ACC") ?? []) {
		assert.ok(powerOpponents(t.tid) >= 10, `${t.abbrev} power games`);
	}
	for (const t of teamsByConf.get("Big 12") ?? []) {
		assert.ok(powerOpponents(t.tid) >= 10, `${t.abbrev} power games`);
	}

	const notreDame = teams.find((team) => team.abbrev === "ND");
	if (notreDame) {
		const accOpponents = opponents.get(notreDame.tid)!.filter((oppTid) => {
			return confName(teamByTid.get(oppTid)!.seasonAttrs.cid) === "ACC";
		});
		assert.ok(
			accOpponents.length >= NOTRE_DAME_ACC_GAMES,
			"Notre Dame ACC games",
		);
	}

	for (const [left, right] of [
		["UF", "FSU"],
		["UGA", "GT"],
		["CLEM", "SCAR"],
		["UK", "LOU"],
		["IOWA", "ISU"],
		["ND", "NAVY"],
	] as const) {
		const leftTeam = teams.find((team) => team.abbrev === left);
		const rightTeam = teams.find((team) => team.abbrev === right);
		if (!leftTeam || !rightTeam) {
			continue;
		}
		assert.ok(
			opponents.get(leftTeam.tid)!.includes(rightTeam.tid),
			`${left} vs ${right}`,
		);
	}

	for (const [name, confTeams] of teamsByConf) {
		const spec = getCollegiateConferenceScheduleSpec(name);
		if (spec.games !== 9) {
			continue;
		}
		const misses: number[] = [];
		for (const team of confTeams) {
			let homes = 0;
			for (const [homeTid, awayTid] of tids) {
				if (homeTid !== team.tid) {
					continue;
				}
				const other = teamByTid.get(awayTid)!;
				if (other.seasonAttrs.cid !== team.seasonAttrs.cid) {
					continue;
				}
				if (isNeutralConferencePair(team.abbrev, other.abbrev)) {
					continue;
				}
				homes += 1;
			}
			const expected = campusConferenceHomes(
				team.abbrev,
				season,
				confGames.get(team.tid) ?? 0,
				isNeutralConferencePair(team.abbrev, "UGA") ||
					isNeutralConferencePair(team.abbrev, "UF") ||
					isNeutralConferencePair(team.abbrev, "OU") ||
					isNeutralConferencePair(team.abbrev, "UT"),
			);
			const neutral =
				(team.abbrev === "UF" ||
					team.abbrev === "UGA" ||
					team.abbrev === "OU" ||
					team.abbrev === "UT") &&
				name === "SEC";
			const target = campusConferenceHomes(
				team.abbrev,
				season,
				confGames.get(team.tid) ?? 0,
				neutral,
			);
			void expected;
			if (homes !== target) {
				misses.push(homes - target);
			}
		}
		assert.ok(
			misses.every((miss) => Math.abs(miss) <= 2),
			`${name} campus homes drifted by ${misses.join(",")}`,
		);
		const five: number[] = [];
		const four: number[] = [];
		for (const team of confTeams) {
			let homes = 0;
			for (const [homeTid, awayTid] of tids) {
				if (homeTid !== team.tid) {
					continue;
				}
				const other = teamByTid.get(awayTid)!;
				if (
					other.seasonAttrs.cid === team.seasonAttrs.cid &&
					!isNeutralConferencePair(team.abbrev, other.abbrev)
				) {
					homes += 1;
				}
			}
			if (fiveConferenceHomeYear(team.abbrev, season, 9)) {
				five.push(homes);
			} else {
				four.push(homes);
			}
		}
		const mean = (values: number[]) =>
			values.reduce((sum, value) => sum + value, 0) / values.length;
		if (five.length > 0 && four.length > 0) {
			assert.ok(
				mean(five) > mean(four),
				`${name} five-home year is not ahead of the four-home year`,
			);
		}
	}

	const independents = teamsByConf.get("FBS Independents") ?? [];
	if (independents.length === 2) {
		assert.ok(
			!opponents.get(independents[0]!.tid)!.includes(independents[1]!.tid),
		);
	}

	for (const team of teams) {
		let campusHomes = 0;
		let neutralGames = 0;
		for (const [homeTid, awayTid] of tids) {
			if (homeTid !== team.tid && awayTid !== team.tid) {
				continue;
			}
			const otherTid = homeTid === team.tid ? awayTid : homeTid;
			const other = teamByTid.get(otherTid)!;
			const isNeutral =
				other.seasonAttrs.cid === team.seasonAttrs.cid &&
				isNeutralConferencePair(team.abbrev, other.abbrev);
			if (isNeutral) {
				neutralGames += 1;
			} else if (homeTid === team.tid) {
				campusHomes += 1;
			}
		}
		const minCampusHomes = neutralGames > 0 ? 5 : 6;
		assert.isAtLeast(
			campusHomes,
			minCampusHomes,
			`${team.abbrev} has ${campusHomes} campus homes (${neutralGames} neutral), expected at least ${minCampusHomes}`,
		);
	}

	assertCollegeCalendar(
		teams.map((team) => team.tid),
		tids,
	);

	const schedule = addDaysToSchedule(
		tids.map(([homeTid, awayTid]) => ({ homeTid, awayTid })),
	);
	const dayByPair = new Map<string, number>();
	const week1Opponent = new Map<number, number>();
	for (const game of schedule) {
		const key =
			game.homeTid < game.awayTid
				? `${game.homeTid}-${game.awayTid}`
				: `${game.awayTid}-${game.homeTid}`;
		dayByPair.set(key, game.day);
		if (game.day === 1) {
			week1Opponent.set(game.homeTid, game.awayTid);
			week1Opponent.set(game.awayTid, game.homeTid);
		}
	}

	for (const [name, confTeams] of teamsByConf) {
		const spec = getCollegiateConferenceScheduleSpec(name);
		const tidByAbbrev = new Map(confTeams.map((t) => [t.abbrev, t.tid]));
		for (const [left, right] of rivalryWeekAbbrevPairs(spec)) {
			const leftTid = tidByAbbrev.get(left);
			const rightTid = tidByAbbrev.get(right);
			if (leftTid === undefined || rightTid === undefined) {
				continue;
			}
			const key =
				leftTid < rightTid
					? `${leftTid}-${rightTid}`
					: `${rightTid}-${leftTid}`;
			assert.strictEqual(
				dayByPair.get(key),
				COLLEGIATE_SEASON_WEEKS,
				`${name} rivalry week game ${left} vs ${right}`,
			);
		}
	}

	if (includeFcs) {
		const fcsCids = getFcsCids(COLLEGIATE_CONFS);
		const fbs = teams.filter((team) => !fcsCids.has(team.seasonAttrs.cid));
		const fbsOpeners = fbs.filter((team) => {
			const opponent = week1Opponent.get(team.tid);
			return (
				opponent !== undefined &&
				fcsCids.has(teamByTid.get(opponent)!.seasonAttrs.cid)
			);
		});
		// A few FBS teams have no FCS opponent, and finishing the opener can move
		// a handful more. Most FBS teams still start against FCS.
		assert.ok(
			fbsOpeners.length / fbs.length >= 0.7,
			`${fbsOpeners.length} of ${fbs.length} FBS teams open against FCS`,
		);
	}
};

const assertCollegeCalendar = (
	teamTids: number[],
	tids: [number, number][],
) => {
	const schedule = addDaysToSchedule(
		tids.map(([homeTid, awayTid]) => ({
			homeTid,
			awayTid,
		})),
	);
	const maxDay = Math.max(...schedule.map((game) => game.day));
	assert.strictEqual(maxDay, COLLEGIATE_SEASON_WEEKS);

	const playedDays = new Map<number, Set<number>>();
	for (const tid of teamTids) {
		playedDays.set(tid, new Set());
	}
	for (const game of schedule) {
		playedDays.get(game.homeTid)!.add(game.day);
		playedDays.get(game.awayTid)!.add(game.day);
	}

	const byeCounts = Array<number>(COLLEGIATE_SEASON_WEEKS + 1).fill(0);
	for (const tid of teamTids) {
		const missing: number[] = [];
		for (let day = 1; day <= COLLEGIATE_SEASON_WEEKS; day++) {
			if (!playedDays.get(tid)!.has(day)) {
				missing.push(day);
			}
		}
		const gamesPlayed = tids.filter(
			([homeTid, awayTid]) => homeTid === tid || awayTid === tid,
		).length;
		assert.strictEqual(
			missing.length,
			COLLEGIATE_SEASON_WEEKS - gamesPlayed,
			`tid ${tid} bye weeks`,
		);
		assert.strictEqual(
			playedDays.get(tid)!.size,
			gamesPlayed,
			`tid ${tid} plays twice in one week`,
		);
		for (const byeWeek of missing) {
			byeCounts[byeWeek] = (byeCounts[byeWeek] ?? 0) + 1;
		}
		for (let i = 1; i < missing.length; i++) {
			assert.isAbove(
				missing[i]! - missing[i - 1]!,
				1,
				`tid ${tid} has adjacent bye weeks ${missing[i - 1]} and ${missing[i]}`,
			);
		}
	}

	const bookendByes = teamTids.length % 2;
	assert.strictEqual(byeCounts[1], bookendByes);
	assert.strictEqual(byeCounts[COLLEGIATE_SEASON_WEEKS], bookendByes);
	for (let day = 2; day < COLLEGIATE_SEASON_WEEKS; day++) {
		const onDay = schedule.filter((game) => game.day === day);
		const seen = new Set<number>();
		for (const game of onDay) {
			assert.ok(
				!seen.has(game.homeTid),
				`tid ${game.homeTid} plays twice on day ${day}`,
			);
			assert.ok(
				!seen.has(game.awayTid),
				`tid ${game.awayTid} plays twice on day ${day}`,
			);
			seen.add(game.homeTid);
			seen.add(game.awayTid);
		}
		assert.ok(byeCounts[day]! >= 1, `week ${day} has no bye`);
		assert.strictEqual(
			byeCounts[day]! % 2,
			teamTids.length % 2,
			`week ${day} byes ${byeCounts[day]} of ${teamTids.length}`,
		);
	}
};

test("collegiate football schedule follows each conference's conventions", () => {
	assertConferenceConventions(2026, true);
	assertConferenceConventions(2026, false);

	setCollegeScheduleSettings(2026);
	const teams = collegeScheduleTeams(true);
	const acc = teams
		.filter((t) => t.seasonAttrs.cid === 2)
		.sort((a, b) => a.tid - b.tid);
	const short2026 = acc[Math.abs(2026) % acc.length]!.tid;
	const short2027 = acc[Math.abs(2027) % acc.length]!.tid;
	assert.notStrictEqual(short2026, short2027);
	assertConferenceConventions(2027, true);
	assertConferenceConventions(2028, true);
	assertConferenceConventions(2028, false);
	assertConferenceConventions(2031, true);
});

const lockedContract = (
	season: number,
	homeTid: number,
	awayTid: number,
	week?: number,
): OocContract => ({
	seriesId: `locked-${season}-${homeTid}-${awayTid}-${week ?? "open"}`,
	season,
	homeTid,
	awayTid,
	site: "campus",
	designatedHomeTid: homeTid,
	guarantee: 0,
	buyoutWithinTwoYears: 0,
	buyoutWithinOneYear: 0,
	rivalry: week === 13,
	...(week === undefined ? {} : { week }),
});

const preseasonLockedContracts = (
	season: number,
	teams: ReturnType<typeof collegeScheduleTeams>,
) => {
	const byAbbrev = new Map(teams.map((team) => [team.abbrev, team]));
	const locked: OocContract[] = [];
	for (const [left, right] of STANDING_RIVALRIES) {
		const home = byAbbrev.get(left);
		const away = byAbbrev.get(right);
		if (home && away) {
			locked.push(lockedContract(season, home.tid, away.tid, 13));
		}
	}
	const acc = teams.flatMap((team) =>
		COLLEGIATE_CONFS.find((conf) => conf.cid === team.seasonAttrs.cid)?.name ===
		"ACC"
			? [team.abbrev]
			: [],
	);
	const notreDame = byAbbrev.get("ND");
	if (notreDame) {
		for (const abbrev of notreDameAccSlice(acc, season)) {
			const opponent = byAbbrev.get(abbrev);
			if (opponent) {
				locked.push(lockedContract(season, notreDame.tid, opponent.tid));
			}
		}
	}
	const hawaii = byAbbrev.get(HAWAII_ABBREV);
	const visitor = teams.find(
		(team) => team.abbrev !== HAWAII_ABBREV && team.seasonAttrs.cid === 0,
	);
	if (hawaii && visitor) {
		locked.push(lockedContract(season, hawaii.tid, visitor.tid, 0));
	}
	const used = new Map<number, number>();
	const seen = new Set(
		locked.map((contract) =>
			contract.homeTid < contract.awayTid
				? `${contract.homeTid}-${contract.awayTid}`
				: `${contract.awayTid}-${contract.homeTid}`,
		),
	);
	for (const team of teams) {
		if ((used.get(team.tid) ?? 0) >= 2) {
			continue;
		}
		const opponent = teams.find((other) => {
			if (
				other.tid === team.tid ||
				other.seasonAttrs.cid === team.seasonAttrs.cid
			) {
				return false;
			}
			if ((used.get(other.tid) ?? 0) >= 2) {
				return false;
			}
			const key =
				team.tid < other.tid
					? `${team.tid}-${other.tid}`
					: `${other.tid}-${team.tid}`;
			return !seen.has(key);
		});
		if (!opponent) {
			continue;
		}
		const key =
			team.tid < opponent.tid
				? `${team.tid}-${opponent.tid}`
				: `${opponent.tid}-${team.tid}`;
		seen.add(key);
		used.set(team.tid, (used.get(team.tid) ?? 0) + 1);
		used.set(opponent.tid, (used.get(opponent.tid) ?? 0) + 1);
		locked.push(lockedContract(season, team.tid, opponent.tid));
	}
	return locked;
};

const roundRobinTeams = (count: number) =>
	COLLEGIATE_TEAMS.slice(0, count).map((team) => ({
		tid: team.tid,
		abbrev: team.abbrev,
		region: "Round Robin",
		seasonAttrs: {
			cid: 5,
			did: 5,
			abbrev: team.abbrev,
		},
	}));

const assertEverySaturday = (
	teamTids: number[],
	tids: [number, number][],
	gamesPerTeam: number,
) => {
	const schedule = addDaysToSchedule(
		tids.map(([homeTid, awayTid]) => ({ homeTid, awayTid })),
	);
	const maxDay = Math.max(...schedule.map((game) => game.day));
	assert.strictEqual(maxDay, COLLEGIATE_SEASON_WEEKS);
	const days = new Set(schedule.map((game) => game.day));
	for (let day = 1; day <= COLLEGIATE_SEASON_WEEKS; day++) {
		assert.ok(days.has(day), `missing day ${day}`);
	}
	const playedOn = new Map<number, Set<number>>();
	for (const tid of teamTids) {
		playedOn.set(tid, new Set());
	}
	const pairs = new Set<string>();
	for (const game of schedule) {
		for (const tid of [game.homeTid, game.awayTid]) {
			const daysPlayed = playedOn.get(tid);
			assert.ok(daysPlayed);
			assert.ok(
				!daysPlayed.has(game.day),
				`tid ${tid} plays twice on day ${game.day}`,
			);
			daysPlayed.add(game.day);
		}
		const key =
			game.homeTid < game.awayTid
				? `${game.homeTid}-${game.awayTid}`
				: `${game.awayTid}-${game.homeTid}`;
		assert.ok(!pairs.has(key));
		pairs.add(key);
	}
	for (const tid of teamTids) {
		assert.strictEqual(playedOn.get(tid)?.size, gamesPerTeam);
	}
};

test("preseason locked contracts still lay out on the college calendar", () => {
	setCollegeScheduleSettings(2026);
	const teams = collegeScheduleTeams(true);
	const { tids } = newScheduleGood(
		teams,
		undefined,
		preseasonLockedContracts(2026, teams),
	);
	assertCollegeCalendar(
		teams.map((team) => team.tid),
		tids,
	);
});

test("a short round robin lays out across all 13 Saturdays", () => {
	for (const count of [8, 9]) {
		setCollegeScheduleSettings(2026);
		const teams = roundRobinTeams(count);
		const { tids } = newScheduleGood(teams);
		assertEverySaturday(
			teams.map((team) => team.tid),
			tids,
			count - 1,
		);
	}
});

test("a round robin that fits the 13-week calendar keeps non-adjacent byes", () => {
	for (const count of [12, 13]) {
		setCollegeScheduleSettings(2026);
		const teams = roundRobinTeams(count);
		const { tids } = newScheduleGood(teams);
		assertCollegeCalendar(
			teams.map((team) => team.tid),
			tids,
		);
		assertEverySaturday(
			teams.map((team) => team.tid),
			tids,
			count - 1,
		);
	}
});

test("a round robin that no longer fits plays 8 conference games", () => {
	setCollegeScheduleSettings(2026);
	const teams = roundRobinTeams(16);
	const { tids, warning } = newScheduleGood(teams);
	assert.strictEqual(warning, undefined);
	assertEverySaturday(
		teams.map((team) => team.tid),
		tids,
		8,
	);
	for (const team of teams) {
		const conferenceGames = tids.filter(
			([home, away]) => home === team.tid || away === team.tid,
		).length;
		assert.strictEqual(conferenceGames, 8);
	}
});

const pairOf = (left: number, right: number) =>
	left < right ? `${left}-${right}` : `${right}-${left}`;

const macTeams = (count: number) =>
	Array.from({ length: count }, (_, tid) => ({
		tid,
		abbrev: `M${tid}`,
		region: "Rotation",
		seasonAttrs: {
			cid: 8,
			did: 8,
			abbrev: `M${tid}`,
		},
	}));

test("an 8-game league plays the opponent it missed last year", () => {
	const season = 2030;
	setCollegeScheduleSettings(season);
	const teams = macTeams(10);
	const missed = [
		[0, 1],
		[2, 3],
		[4, 5],
		[6, 7],
		[8, 9],
	] as const;
	const missedKeys = new Set(
		missed.map(([left, right]) => pairOf(left, right)),
	);
	const meetings = new Map<string, number>();
	for (let left = 0; left < teams.length; left++) {
		for (let right = left + 1; right < teams.length; right++) {
			const key = pairOf(left, right);
			if (!missedKeys.has(key)) {
				meetings.set(key, season - 1);
			}
		}
	}
	const { tids } = newScheduleGood(teams, undefined, [], meetings);
	const played = new Set(tids.map(([home, away]) => pairOf(home, away)));
	for (const key of missedKeys) {
		assert.ok(played.has(key), key);
	}
});

test("a pod rivalry is scheduled even when those schools played last year", () => {
	const season = 2030;
	setCollegeScheduleSettings(season);
	const abbrevs = [
		"APP",
		"CCU",
		"GASO",
		"GSU",
		"JMU",
		"HERD",
		"ODU",
		"ARST",
		"LA",
		"ULM",
	];
	const teams = abbrevs.map((abbrev, tid) => ({
		tid,
		abbrev,
		region: "Sun Belt",
		seasonAttrs: { cid: 9, did: 9, abbrev },
	}));
	const meetings = new Map<string, number>();
	for (let left = 0; left < teams.length; left++) {
		for (let right = left + 1; right < teams.length; right++) {
			meetings.set(pairOf(left, right), season - 1);
		}
	}
	const { tids } = newScheduleGood(teams, undefined, [], meetings);
	const played = new Set(tids.map(([home, away]) => pairOf(home, away)));
	assert.ok(played.has(pairOf(0, 1)), "APP vs CCU");
});

test("an opponent missed for two years is scheduled ahead of last year's opponent", () => {
	const season = 2030;
	setCollegeScheduleSettings(season);
	const teams = macTeams(20);
	const meetings = new Map<string, number>();
	for (let left = 0; left < teams.length; left++) {
		for (let right = left + 1; right < teams.length; right++) {
			const missedTwoYears = left === 0 && right <= 8;
			meetings.set(
				pairOf(left, right),
				missedTwoYears ? season - 2 : season - 1,
			);
		}
	}
	const { tids } = newScheduleGood(teams, undefined, [], meetings);
	const opponents = tids
		.filter(([home, away]) => home === 0 || away === 0)
		.map(([home, away]) => (home === 0 ? away : home))
		.sort((left, right) => left - right);
	assert.deepStrictEqual(opponents, [1, 2, 3, 4, 5, 6, 7, 8]);
});

test("the eight-team Pac-12 keeps a flex rematch on the last Saturday", () => {
	setCollegeScheduleSettings(2026);
	const teams = collegeScheduleTeams(true);
	const { tids, flexKeys } = newScheduleGood(teams);
	assert.strictEqual(flexKeys.length, 4);
	const tidByAbbrev = new Map(
		teams
			.filter((team) => team.seasonAttrs.cid === 5)
			.map((team) => [team.abbrev, team.tid]),
	);
	const homeOf = (abbrev: string) => {
		const tid = tidByAbbrev.get(abbrev);
		assert.ok(tid !== undefined);
		return tid;
	};
	const schedule = addDaysToSchedule(
		tids.map(([homeTid, awayTid]) => ({ homeTid, awayTid })),
	);
	const flex = new Set(flexKeys);
	const lastSaturday = schedule.filter((game) => {
		const key = pairOf(game.homeTid, game.awayTid);
		return game.day === COLLEGIATE_SEASON_WEEKS && flex.has(key);
	});
	const byHome = (left: readonly number[], right: readonly number[]) =>
		(left[0] ?? 0) - (right[0] ?? 0);
	assert.deepStrictEqual(
		lastSaturday.map((game) => [game.homeTid, game.awayTid]).sort(byHome),
		[
			[homeOf("USU"), homeOf("BOISE")],
			[homeOf("CSU"), homeOf("TXST")],
			[homeOf("FRES"), homeOf("SDSU")],
			[homeOf("WSU"), homeOf("ORST")],
		].sort(byHome),
	);
	for (const key of flexKeys) {
		const count = tids.filter(
			([home, away]) => pairOf(home, away) === key,
		).length;
		assert.strictEqual(count, 2, key);
	}
});
