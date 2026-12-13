import type { CollegiateSubdivision } from "./collegiateSubdivision.ts";
import type { Conf } from "./types.ts";

export type StandingsType = "conf" | "div" | "league";

// Longer national lists are a Top 25. Shorter lists stay a full sidebar.
export const NATIONAL_STANDINGS_TOP = 25;
export const NATIONAL_STANDINGS_FULL_MAX = 40;
export const NATIONAL_STANDINGS_COLUMN_SIZE = 13;

export const STANDINGS_TIERS = [
	"P4",
	"G6",
	"independent",
	"FCS",
	"other",
] as const;

export type StandingsTier = (typeof STANDINGS_TIERS)[number];

const STANDINGS_TIER_LABELS: Record<StandingsTier, string> = {
	P4: "Power 4",
	G6: "Group of 6",
	independent: "FBS Independents",
	FCS: "FCS",
	other: "Other",
};

export const standingsTierLabel = (tier: StandingsTier) =>
	STANDINGS_TIER_LABELS[tier];

export const nationalStandingsAreCapped = (teamCount: number) =>
	teamCount > NATIONAL_STANDINGS_FULL_MAX;

// Same cutoff as takeDashboardStandings: keep the top of the list, and always
// keep the selected team by dropping the row at the cutoff.
const takeRankedRows = <
	T extends {
		rank: number;
		tid: number;
	},
>(
	rankedTeams: readonly T[],
	userTid: number,
	limit: number,
): T[] => {
	let seenUser = false;
	return rankedTeams.filter((team) => {
		if (team.tid === userTid) {
			seenUser = true;
			return true;
		}

		if (seenUser) {
			return team.rank <= limit;
		}

		return team.rank < limit;
	});
};

export const takeNationalStandings = <T extends { tid: number }>(
	teams: readonly T[],
	userTid: number,
	rankOf: (team: T) => number,
): T[] => {
	const ranked = teams.map((team) => ({
		team,
		tid: team.tid,
		rank: rankOf(team),
	}));
	// The cutoff drops the last included row to make room for the selected team.
	// When that team is not in this list, keep the full top instead.
	const userInList = ranked.some((row) => row.tid === userTid);
	const taken = userInList
		? takeRankedRows(ranked, userTid, NATIONAL_STANDINGS_TOP)
		: ranked.filter((row) => row.rank <= NATIONAL_STANDINGS_TOP);
	return taken.map((row) => row.team);
};

// A poll is the ranked 25. An unranked team does not take the last spot.
export const takePollStandings = <T extends { tid: number }>(
	teams: readonly T[],
	rankOf: (team: T) => number | undefined,
): T[] =>
	teams.filter((team) => {
		const rank = rankOf(team);
		return rank !== undefined && rank <= NATIONAL_STANDINGS_TOP;
	});

export const splitNationalColumns = <T>(teams: readonly T[]) => ({
	leading: teams.slice(0, NATIONAL_STANDINGS_COLUMN_SIZE),
	trailing: teams.slice(NATIONAL_STANDINGS_COLUMN_SIZE),
});

export const everyConferenceHasOneDivision = (
	confs: readonly { cid: number }[],
	divs: readonly { cid: number }[],
) => {
	if (confs.length === 0) {
		return false;
	}

	return confs.every(
		(conf) => divs.filter((div) => div.cid === conf.cid).length === 1,
	);
};

// College leagues whose conferences are also their divisions open on conference
// standings. A division URL for that league is the same table, and it is what
// mounts the national sidebar, so it resolves to conference too. A league with
// no playoff series still defaults to league. Pro leagues are unchanged.
export const resolveStandingsType = ({
	collegiateMode,
	singleDivisionConferences,
	requestedType,
	sportDefault,
}: {
	collegiateMode: boolean;
	singleDivisionConferences: boolean;
	requestedType: StandingsType | undefined;
	sportDefault: StandingsType;
}): StandingsType => {
	if (collegiateMode && singleDivisionConferences) {
		if (requestedType === "div") {
			return "conf";
		}
		if (requestedType === undefined && sportDefault === "div") {
			return "conf";
		}
	}

	return requestedType ?? sportDefault;
};

type ConferenceForTier = Pick<Conf, "cid" | "name" | "collegiateTier">;

export const conferenceStandingsTier = (
	conf: Pick<Conf, "name" | "collegiateTier">,
): StandingsTier => {
	if (conf.name.toLowerCase().includes("independent")) {
		return "independent";
	}
	if (
		conf.collegiateTier === "P4" ||
		conf.collegiateTier === "G6" ||
		conf.collegiateTier === "FCS"
	) {
		return conf.collegiateTier;
	}
	return "other";
};

export const groupConferencesByTier = <T extends ConferenceForTier>(
	confs: readonly T[],
	userCid: number | undefined,
): { tier: StandingsTier; label: string; confs: T[] }[] => {
	const grouped = new Map<StandingsTier, T[]>();
	for (const conf of confs) {
		const tier = conferenceStandingsTier(conf);
		const section = grouped.get(tier);
		if (section) {
			section.push(conf);
		} else {
			grouped.set(tier, [conf]);
		}
	}

	return STANDINGS_TIERS.flatMap((tier) => {
		const section = grouped.get(tier);
		if (!section || section.length === 0) {
			return [];
		}

		const ordered = [...section];
		if (userCid !== undefined) {
			const userIndex = ordered.findIndex((conf) => conf.cid === userCid);
			if (userIndex > 0) {
				const userConf = ordered[userIndex];
				if (userConf) {
					ordered.splice(userIndex, 1);
					ordered.unshift(userConf);
				}
			}
		}

		return [
			{
				tier,
				label: standingsTierLabel(tier),
				confs: ordered,
			},
		];
	});
};

// "o" is out of contention. Conference tables show it. The CFP and AP polls do not.
export const clinchMarkForStandingsTable = (
	mark: "w" | "x" | "y" | "z" | "o" | undefined,
	table: "conference" | "poll",
) => (table === "poll" && mark === "o" ? undefined : mark);

// Matches helpers.gb: games behind the first team in this ordered group.
export const gamesBehind = (
	leader: { won: number; lost: number },
	team: { won: number; lost: number },
) => (leader.won - leader.lost - (team.won - team.lost)) / 2;

export const assignSubdivisionStandings = <
	T extends {
		tid: number;
		seasonAttrs: { won: number; lost: number };
		gb: { subdivision: number };
		rank: { subdivision: number };
		subdivision?: CollegiateSubdivision;
	},
>(
	leagueOrdered: readonly T[],
	subdivisionByTid: ReadonlyMap<number, CollegiateSubdivision> | undefined,
	usePts: boolean,
) => {
	if (!subdivisionByTid) {
		return;
	}

	const nextRank: Record<CollegiateSubdivision, number> = { fbs: 1, fcs: 1 };
	const leaders: Partial<Record<CollegiateSubdivision, T>> = {};

	for (const team of leagueOrdered) {
		const subdivision = subdivisionByTid.get(team.tid) ?? "fbs";
		team.subdivision = subdivision;
		const rank = nextRank[subdivision];
		nextRank[subdivision] = rank + 1;
		team.rank.subdivision = rank;

		const leader = leaders[subdivision];
		if (!leader || usePts) {
			if (!leader) {
				leaders[subdivision] = team;
			}
			team.gb.subdivision = 0;
		} else {
			team.gb.subdivision = gamesBehind(leader.seasonAttrs, team.seasonAttrs);
		}
	}
};
