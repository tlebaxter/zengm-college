import getLevelLastThree from "../finances/getLevelLastThree.ts";
import type { CollegiateMarketSchool } from "../../../common/collegiatePortalMarket.ts";
import { buildCollegiatePortalSnapshot } from "../freeAgents/collegiateOffer.ts";
import { idb } from "../../db/index.ts";
import { g, helpers } from "../../util/index.ts";
import type { Team, TeamSeason } from "../../../common/types.ts";

type RankedTeam = Team & { popRank: number };

type MoodContext = {
	teams?: RankedTeam[];
	teamSeasons: Map<number, TeamSeason[]>;
	facilities: Map<number, number>;
	rosterPids: Map<number, Set<number>>;
	negotiations?: Awaited<ReturnType<typeof idb.cache.negotiations.getAll>>;
	portalSchools?: CollegiateMarketSchool[];
};

// Set for the duration of one mood list, so every player shares the school
// ranking and the team reads. A single mood check leaves this unset.
let activeContext: MoodContext | undefined;

export const withMoodContext = async <T>(fn: () => Promise<T>): Promise<T> => {
	if (activeContext) {
		return fn();
	}

	activeContext = {
		teamSeasons: new Map(),
		facilities: new Map(),
		rosterPids: new Map(),
	};
	try {
		return await fn();
	} finally {
		activeContext = undefined;
	}
};

export const getMoodPortalSchools = async () => {
	const teams = await getMoodTeams();
	const context = activeContext;
	if (!context) {
		return buildCollegiatePortalSnapshot(teams);
	}
	if (!context.portalSchools) {
		context.portalSchools = await buildCollegiatePortalSnapshot(teams);
	}
	return context.portalSchools;
};

export const getMoodTeam = async (tid: number) => {
	if (!activeContext) {
		return idb.cache.teams.get(tid);
	}

	const teams = await getMoodTeams();
	return teams.find((team) => team.tid === tid);
};

export const getMoodTeams = async () => {
	const load = async () => helpers.addPopRank(await idb.cache.teams.getAll());
	const context = activeContext;
	if (!context) {
		return load();
	}
	if (!context.teams) {
		context.teams = await load();
	}
	return context.teams;
};

export const getMoodTeamSeasons = async (tid: number) => {
	const season = g.get("season");
	const load = () =>
		idb.cache.teamSeasons.indexGetAll("teamSeasonsByTidSeason", [
			[tid, season - 2],
			[tid, season],
		]);

	const context = activeContext;
	if (!context) {
		return load();
	}

	const cached = context.teamSeasons.get(tid);
	if (cached) {
		return cached;
	}

	const teamSeasons = await load();
	context.teamSeasons.set(tid, teamSeasons);
	return teamSeasons;
};

export const getMoodFacilitiesLevel = async (
	tid: number,
	t: RankedTeam,
	teamSeasons: TeamSeason[],
) => {
	const load = () =>
		getLevelLastThree("facilities", {
			t,
			teamSeasons,
		});

	const context = activeContext;
	if (!context) {
		return load();
	}

	const cached = context.facilities.get(tid);
	if (cached !== undefined) {
		return cached;
	}

	const level = await load();
	context.facilities.set(tid, level);
	return level;
};

export const getMoodRosterPids = async (tid: number) => {
	const load = async () =>
		new Set(
			(await idb.cache.players.indexGetAll("playersByTid", tid)).map(
				(p) => p.pid,
			),
		);

	const context = activeContext;
	if (!context) {
		return load();
	}

	const cached = context.rosterPids.get(tid);
	if (cached) {
		return cached;
	}

	const pids = await load();
	context.rosterPids.set(tid, pids);
	return pids;
};

export const getMoodNegotiations = async () => {
	const load = () => idb.cache.negotiations.getAll();
	const context = activeContext;
	if (!context) {
		return load();
	}
	if (!context.negotiations) {
		context.negotiations = await load();
	}
	return context.negotiations;
};
