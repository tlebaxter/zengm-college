import { COLLEGIATE_TEAMS } from "../../../common/collegeDefaultData.ts";
import { isSport } from "../../../common/sportFunctions.ts";
import { idb } from "../../db/index.ts";
import setGameAttributes from "../league/setGameAttributes.ts";
import { g, local } from "../../util/index.ts";
import type { Conditions } from "../../../common/types.ts";

export type ScheduleMatchup = [number, number];

const regionByDefaultTid = new Map(
	COLLEGIATE_TEAMS.map((team) => [team.tid, team.region]),
);

export const serviceAcademyRegion = (
	tid: number,
	region: string | undefined,
) => {
	return region ?? regionByDefaultTid.get(tid);
};

const hasMatchup = (games: ScheduleMatchup[], a: number, b: number) => {
	return games.some(
		([home, away]) => (home === a && away === b) || (home === b && away === a),
	);
};

const opponentsOf = (games: ScheduleMatchup[], tid: number) => {
	return games.flatMap(([home, away]) =>
		home === tid ? [away] : away === tid ? [home] : [],
	);
};

const sameConference = (
	a: number,
	b: number,
	cidByTid: ReadonlyMap<number, number>,
) => {
	const left = cidByTid.get(a);
	const right = cidByTid.get(b);
	return left !== undefined && left === right;
};

// Drop a non-conference opponent before a conference one so the swap does not
// change how many league games a team plays.
const opponentsPreferNonConference = (
	games: ScheduleMatchup[],
	tid: number,
	avoid: ReadonlySet<number>,
	cidByTid: ReadonlyMap<number, number>,
	protectedPairs: ReadonlySet<string> = new Set(),
) => {
	return opponentsOf(games, tid)
		.filter(
			(opponent) =>
				!avoid.has(opponent) &&
				!protectedPairs.has(
					tid < opponent ? `${tid}-${opponent}` : `${opponent}-${tid}`,
				),
		)
		.sort(
			(left, right) =>
				Number(sameConference(tid, left, cidByTid)) -
				Number(sameConference(tid, right, cidByTid)),
		);
};

const removeMatchup = (games: ScheduleMatchup[], a: number, b: number) => {
	const index = games.findIndex(
		([home, away]) => (home === a && away === b) || (home === b && away === a),
	);
	if (index >= 0) {
		games.splice(index, 1);
	}
};

// Swap in a required game without changing anyone else's game count.
const forcePair = (
	games: ScheduleMatchup[],
	a: number,
	b: number,
	homeIsA: boolean,
	cidByTid: ReadonlyMap<number, number>,
	protectedPairs: ReadonlySet<string> = new Set(),
) => {
	if (hasMatchup(games, a, b)) {
		return;
	}

	const avoid = new Set([a, b]);
	const aOpponents = opponentsPreferNonConference(
		games,
		a,
		avoid,
		cidByTid,
		protectedPairs,
	);
	const bOpponents = opponentsPreferNonConference(
		games,
		b,
		avoid,
		cidByTid,
		protectedPairs,
	);
	for (const aOpponent of aOpponents) {
		for (const bOpponent of bOpponents) {
			if (
				aOpponent === bOpponent ||
				hasMatchup(games, aOpponent, bOpponent) ||
				sameConference(aOpponent, bOpponent, cidByTid)
			) {
				continue;
			}
			removeMatchup(games, a, aOpponent);
			removeMatchup(games, b, bOpponent);
			games.push(homeIsA ? [a, b] : [b, a], [aOpponent, bOpponent]);
			return;
		}
	}
};

// Army and Navy save one regular-season game for Army-Navy, played after the regular season.
const reserveArmyNavy = (
	games: ScheduleMatchup[],
	army: number,
	navy: number,
	airForce: number | undefined,
	cidByTid: ReadonlyMap<number, number>,
	protectedPairs: ReadonlySet<string> = new Set(),
) => {
	if (hasMatchup(games, army, navy)) {
		removeMatchup(games, army, navy);
		return;
	}

	const avoid = new Set([army, navy]);
	if (airForce !== undefined) {
		avoid.add(airForce);
	}
	const armyOpponents = opponentsPreferNonConference(
		games,
		army,
		avoid,
		cidByTid,
		protectedPairs,
	);
	const navyOpponents = opponentsPreferNonConference(
		games,
		navy,
		avoid,
		cidByTid,
		protectedPairs,
	);
	for (const armyOpponent of armyOpponents) {
		for (const navyOpponent of navyOpponents) {
			if (
				armyOpponent === navyOpponent ||
				hasMatchup(games, armyOpponent, navyOpponent) ||
				sameConference(armyOpponent, navyOpponent, cidByTid)
			) {
				continue;
			}
			removeMatchup(games, army, armyOpponent);
			removeMatchup(games, navy, navyOpponent);
			games.push([armyOpponent, navyOpponent]);
			return;
		}
	}
};

export const applyServiceAcademyRegularSeason = (
	matchups: ScheduleMatchup[],
	tidRegion: Map<number, string>,
	season: number,
	cidByTid: ReadonlyMap<number, number> = new Map(),
	protectedPairs: ReadonlySet<string> = new Set(),
) => {
	const games = matchups.map(
		(matchup) => [matchup[0], matchup[1]] as ScheduleMatchup,
	);
	const tidFor = (region: string) => {
		for (const [tid, teamRegion] of tidRegion) {
			if (teamRegion === region) {
				return tid;
			}
		}
		return undefined;
	};
	const airForce = tidFor("Air Force");
	const army = tidFor("Army");
	const navy = tidFor("Navy");
	if (airForce === undefined && (army === undefined || navy === undefined)) {
		return games;
	}

	const navyHome = season % 2 === 0;
	if (army !== undefined && airForce !== undefined) {
		forcePair(games, army, airForce, !navyHome, cidByTid, protectedPairs);
	}
	if (navy !== undefined && airForce !== undefined) {
		forcePair(games, navy, airForce, navyHome, cidByTid, protectedPairs);
	}
	if (army !== undefined && navy !== undefined) {
		reserveArmyNavy(games, army, navy, airForce, cidByTid, protectedPairs);
	}
	return games;
};

const sameMatchup = (
	homeTid: number,
	awayTid: number,
	armyTid: number,
	navyTid: number,
) => {
	return (
		(homeTid === armyTid && awayTid === navyTid) ||
		(homeTid === navyTid && awayTid === armyTid)
	);
};

export const findActiveServiceAcademies = async () => {
	const teams = await idb.cache.teams.getAll();
	const army = teams.find((team) => team.region === "Army" && !team.disabled);
	const navy = teams.find((team) => team.region === "Navy" && !team.disabled);
	if (!army || !navy) {
		return;
	}
	return { armyTid: army.tid, navyTid: navy.tid };
};

export const armyNavyAlreadyPlayed = async (
	armyTid: number,
	navyTid: number,
	season: number,
) => {
	const games = await idb.cache.games.getAll();
	return games.some(
		(game) =>
			game.season === season &&
			sameMatchup(game.teams[0].tid, game.teams[1].tid, armyTid, navyTid),
	);
};

export const armyNavyAlreadyScheduled = async (
	armyTid: number,
	navyTid: number,
) => {
	const schedule = await idb.cache.schedule.getAll();
	return schedule.some((game) =>
		sameMatchup(game.homeTid, game.awayTid, armyTid, navyTid),
	);
};

const nextGameDay = async (season: number) => {
	const games = await idb.cache.games.getAll();
	let maxDay = 0;
	for (const game of games) {
		if (game.season === season && game.day !== undefined && game.day > maxDay) {
			maxDay = game.day;
		}
	}
	return maxDay + 1;
};

export const addArmyNavyGame = async (
	armyTid: number,
	navyTid: number,
	season: number,
) => {
	const navyHome = season % 2 === 0;
	await idb.cache.schedule.add({
		homeTid: navyHome ? navyTid : armyTid,
		awayTid: navyHome ? armyTid : navyTid,
		day: await nextGameDay(season),
		neutralSite: true,
	});
};

export type ArmyNavyHold = "continue" | "play-now" | "wait";

// After the regular season, Army-Navy is put on the schedule. Football does not play conference championships.
// A user controlling Army or Navy stops so they can play it. Everyone else sims it in this same run.
export const prepareArmyNavyWeek = async (
	conditions: Conditions,
	simulateConferenceChampionships: (conditions: Conditions) => Promise<void>,
): Promise<ArmyNavyHold> => {
	if (!g.get("collegiateMode") || !isSport("football")) {
		return "continue";
	}

	const academies = await findActiveServiceAcademies();
	if (!academies) {
		return "continue";
	}

	const season = g.get("season");
	if (
		await armyNavyAlreadyPlayed(academies.armyTid, academies.navyTid, season)
	) {
		return "continue";
	}

	if (!(await armyNavyAlreadyScheduled(academies.armyTid, academies.navyTid))) {
		const championshipsDone =
			Object.hasOwn(g, "confChampionshipsSeason") &&
			g.get("confChampionshipsSeason") === season;
		if (!championshipsDone) {
			await simulateConferenceChampionships(conditions);
			await setGameAttributes({ confChampionshipsSeason: season });
		}
		await addArmyNavyGame(academies.armyTid, academies.navyTid, season);
	}

	const userTid = g.get("userTid");
	const userPlaysIt =
		!local.autoPlayUntil &&
		(userTid === academies.armyTid ||
			userTid === academies.navyTid ||
			g
				.get("userTids")
				.some((tid) => tid === academies.armyTid || tid === academies.navyTid));
	return userPlaysIt ? "wait" : "play-now";
};
