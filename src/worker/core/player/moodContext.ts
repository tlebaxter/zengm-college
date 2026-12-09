import type { Team, TeamSeason } from "../../../common/types.ts";
import { idb } from "../../db/index.ts";
import { g, helpers } from "../../util/index.ts";

type RankedTeam = Team & { popRank: number };

const EMPTY_PIDS = new Set<number>();

export type MoodContext = {
	teamsByTid: Map<number, RankedTeam>;
	teamCount: number;
	teamSeasons: (tid: number) => Promise<TeamSeason[]>;
	rosterPids: (tid: number) => Promise<Set<number>>;
	negotiationPids: (tid: number) => Promise<ReadonlySet<number>>;
	hasNegotiation: (tid: number, pid: number) => Promise<boolean>;
};

// One copy of the team list, and one lookup per team, for a page that computes mood for many players.
export const createMoodContext = async (): Promise<MoodContext> => {
	const teams = helpers.addPopRank(await idb.cache.teams.getAll());
	const teamsByTid = new Map(teams.map((t) => [t.tid, t]));

	const teamSeasonsCache = new Map<number, Promise<TeamSeason[]>>();
	const rosterPidsCache = new Map<number, Promise<Set<number>>>();
	const negotiationPidsByTid = new Map<number, Set<number>>();
	let negotiationsLoaded = false;

	const ensureNegotiations = async () => {
		if (negotiationsLoaded) {
			return;
		}
		negotiationsLoaded = true;

		const negotiations = await idb.cache.negotiations.getAll();
		for (const negotiation of negotiations) {
			let pids = negotiationPidsByTid.get(negotiation.tid);
			if (!pids) {
				pids = new Set();
				negotiationPidsByTid.set(negotiation.tid, pids);
			}
			pids.add(negotiation.pid);
		}
	};

	return {
		teamsByTid,
		teamCount: teams.length,
		teamSeasons(tid) {
			let pending = teamSeasonsCache.get(tid);
			if (!pending) {
				const season = g.get("season");
				pending = idb.cache.teamSeasons.indexGetAll("teamSeasonsByTidSeason", [
					[tid, season - 2],
					[tid, season],
				]);
				teamSeasonsCache.set(tid, pending);
			}
			return pending;
		},
		rosterPids(tid) {
			let pending = rosterPidsCache.get(tid);
			if (!pending) {
				pending = idb.cache.players
					.indexGetAll("playersByTid", tid)
					.then((players) => new Set(players.map((p) => p.pid)));
				rosterPidsCache.set(tid, pending);
			}
			return pending;
		},
		async negotiationPids(tid) {
			await ensureNegotiations();
			return negotiationPidsByTid.get(tid) ?? EMPTY_PIDS;
		},
		async hasNegotiation(tid, pid) {
			await ensureNegotiations();
			return negotiationPidsByTid.get(tid)?.has(pid) ?? false;
		},
	};
};
