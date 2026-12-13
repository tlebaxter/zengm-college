import type { Team } from "./types.ts";
import { COLLEGIATE_PROGRAM_CLASS_MAP } from "./collegeProgramClasses.ts";
import type { CollegeProgramClassName } from "./collegeProgramClasses.ts";
import { getTeamNilPoolBase } from "./collegiateNilPool.ts";
import { isSport } from "./sportFunctions.ts";
import { orderBy } from "./utils.ts";
import { uniformSeed } from "./random.ts";

type CollegiateTier = NonNullable<Team["collegiateTier"]>;
type ProgramLevel = "high" | "mid" | "low";
type ProgramGroup = "P4" | "G6" | "FCS";
type NilSport = "football" | "basketball" | "baseball" | "hockey";

export type CollegiateProgramBucket =
	| "highP4"
	| "midP4"
	| "lowP4"
	| "highG6"
	| "midG6"
	| "lowG6"
	| "highFCS"
	| "midFCS"
	| "lowFCS";

export type RosterThresholds = {
	allTimeGreat: number;
	mvpCandidate: number;
	allLeague: number;
	starter: number;
	rolePlayer: number;
};

type TeamLike = Pick<Team, "tid" | "region"> & {
	collegiateTier?: CollegiateTier;
};

export type CollegiateProgramProfile = {
	tid: number;
	sportBudget: number;
	budgetRankWithinTier: number;
	programBucket: CollegiateProgramBucket;
	initialPrestige: number;
	rosterThresholds: RosterThresholds;
	rosterOrderScore: number;
};

export const COLLEGIATE_ROSTER_THRESHOLDS: Record<
	CollegiateProgramBucket,
	RosterThresholds
> = {
	highP4: {
		allTimeGreat: 85,
		mvpCandidate: 75,
		allLeague: 65,
		starter: 55,
		rolePlayer: 45,
	},
	midP4: {
		allTimeGreat: 80,
		mvpCandidate: 70,
		allLeague: 60,
		starter: 50,
		rolePlayer: 40,
	},
	lowP4: {
		allTimeGreat: 75,
		mvpCandidate: 65,
		allLeague: 55,
		starter: 45,
		rolePlayer: 35,
	},
	highG6: {
		allTimeGreat: 73,
		mvpCandidate: 63,
		allLeague: 53,
		starter: 43,
		rolePlayer: 33,
	},
	midG6: {
		allTimeGreat: 68,
		mvpCandidate: 58,
		allLeague: 48,
		starter: 38,
		rolePlayer: 28,
	},
	lowG6: {
		allTimeGreat: 63,
		mvpCandidate: 53,
		allLeague: 43,
		starter: 33,
		rolePlayer: 23,
	},
	highFCS: {
		allTimeGreat: 61,
		mvpCandidate: 51,
		allLeague: 41,
		starter: 31,
		rolePlayer: 21,
	},
	midFCS: {
		allTimeGreat: 55,
		mvpCandidate: 45,
		allLeague: 35,
		starter: 25,
		rolePlayer: 15,
	},
	lowFCS: {
		allTimeGreat: 49,
		mvpCandidate: 39,
		allLeague: 29,
		starter: 19,
		rolePlayer: 9,
	},
};

const PRESTIGE_BANDS: Record<CollegiateProgramBucket, [number, number]> = {
	highP4: [82, 95],
	midP4: [72, 84],
	lowP4: [62, 76],
	highG6: [58, 72],
	midG6: [48, 62],
	lowG6: [38, 52],
	highFCS: [34, 48],
	midFCS: [26, 40],
	lowFCS: [18, 32],
};

const normalizeGroup = (collegiateTier: CollegiateTier): ProgramGroup =>
	collegiateTier;

const getProgramLevel = (rank: number, count: number): ProgramLevel => {
	if (count <= 1) {
		return "mid";
	}

	const percentile = (rank - 1) / (count - 1);
	if (percentile <= 1 / 3) {
		return "high";
	}
	if (percentile >= 2 / 3) {
		return "low";
	}
	return "mid";
};

const PROGRAM_CLASS_LEVEL: Record<
	CollegeProgramClassName,
	Partial<Record<ProgramGroup, ProgramLevel>>
> = {
	BLUE_BLOOD: { P4: "high" },
	NATIONAL_BRAND: { P4: "high" },
	STRONG_POWER: { P4: "mid" },
	SOLID_POWER: { P4: "mid" },
	RISING_POWER: { P4: "mid", G6: "high" },
	MID: { P4: "low", G6: "mid" },
	ESTABLISHED_G5: { G6: "high" },
	DEVELOPING: { G6: "low" },
};

const getProgramClassBucket = (
	group: ProgramGroup,
	region: string,
): CollegiateProgramBucket | undefined => {
	if (group === "FCS") {
		return undefined;
	}
	const programClass = COLLEGIATE_PROGRAM_CLASS_MAP[region]?.programClass;
	if (programClass === undefined) {
		return undefined;
	}
	const level = PROGRAM_CLASS_LEVEL[programClass][group];
	if (level === undefined) {
		return undefined;
	}
	return getBucket(group, level);
};

const getBucket = (
	group: ProgramGroup,
	level: ProgramLevel,
): CollegiateProgramBucket => {
	if (group === "P4") {
		return level === "high" ? "highP4" : level === "mid" ? "midP4" : "lowP4";
	}
	if (group === "G6") {
		return level === "high" ? "highG6" : level === "mid" ? "midG6" : "lowG6";
	}
	return level === "high" ? "highFCS" : level === "mid" ? "midFCS" : "lowFCS";
};

const getPrestige = (
	bucket: CollegiateProgramBucket,
	bucketRank: number,
	bucketCount: number,
) => {
	const [min, max] = PRESTIGE_BANDS[bucket];
	if (bucketCount <= 1) {
		return Math.round((min + max) / 2);
	}

	const percentile = (bucketRank - 1) / (bucketCount - 1);
	return Math.round(max - percentile * (max - min));
};

const IVY_ALUMNI_REGIONS = new Set([
	"Harvard",
	"Yale",
	"Princeton",
	"Dartmouth",
	"Penn",
	"Cornell",
	"Columbia",
	"Brown",
]);

const PROGRAM_CLASS_ALUMNI_BASE: Record<CollegeProgramClassName, number> = {
	BLUE_BLOOD: 84,
	NATIONAL_BRAND: 79,
	STRONG_POWER: 74,
	SOLID_POWER: 69,
	RISING_POWER: 64,
	MID: 58,
	ESTABLISHED_G5: 50,
	DEVELOPING: 40,
};

const TIER_DEFAULT_ALUMNI_WEALTH: Record<CollegiateTier, number> = {
	P4: 72,
	G6: 48,
	FCS: 32,
};

const boundNum = (value: number, min: number, max: number) =>
	Math.max(min, Math.min(max, value));

export const getInitialAlumniWealth = (
	team: Pick<Team, "region" | "collegiateTier">,
	sport?: NilSport,
): number => {
	if (IVY_ALUMNI_REGIONS.has(team.region)) {
		return 78;
	}

	const tier = team.collegiateTier ?? "G6";
	const programClass = COLLEGIATE_PROGRAM_CLASS_MAP[team.region]?.programClass;
	const base =
		programClass !== undefined
			? PROGRAM_CLASS_ALUMNI_BASE[programClass]
			: TIER_DEFAULT_ALUMNI_WEALTH[tier];

	const budgetMillions = getTeamNilPoolBase(team, sport) / 1000;
	const tierMedian = tier === "P4" ? 16 : tier === "G6" ? 4 : 1;
	const ratio = tierMedian > 0 ? budgetMillions / tierMedian : 1;
	const budgetBonus = Math.round(boundNum((ratio - 1) * 8, -8, 12));

	return Math.round(boundNum(base + budgetBonus, 20, 96));
};

export const getCollegiateProgramProfiles = (
	teams: TeamLike[],
	sport?: NilSport,
): Map<number, CollegiateProgramProfile> => {
	const collegiateTeams = teams.filter(
		(t): t is TeamLike & { collegiateTier: CollegiateTier } =>
			t.collegiateTier !== undefined,
	);
	const teamsByGroup = Object.groupBy(collegiateTeams, (t) =>
		normalizeGroup(t.collegiateTier),
	);

	const profiles = new Map<number, CollegiateProgramProfile>();

	for (const group of ["P4", "G6", "FCS"] as const) {
		const groupTeams = teamsByGroup[group];
		if (!groupTeams) {
			continue;
		}

		const rankedTeams = orderBy(
			groupTeams.map((t) => ({
				team: t,
				sportBudget: getTeamNilPoolBase(t, sport) / 1000,
			})),
			[
				(row) => row.sportBudget,
				(row) => row.team.region,
				(row) => row.team.tid,
			],
			["desc", "asc", "asc"],
		);

		const useProgramClass =
			sport === "football" || (sport === undefined && isSport("football"));

		const bucketCounts: Partial<Record<CollegiateProgramBucket, number>> = {};
		for (const [i, row] of rankedTeams.entries()) {
			const budgetRankWithinTier = i + 1;
			const level = getProgramLevel(budgetRankWithinTier, rankedTeams.length);
			const programBucket =
				(useProgramClass
					? getProgramClassBucket(group, row.team.region)
					: undefined) ?? getBucket(group, level);
			bucketCounts[programBucket] = (bucketCounts[programBucket] ?? 0) + 1;

			const profile = {
				tid: row.team.tid,
				sportBudget: row.sportBudget,
				budgetRankWithinTier,
				programBucket,
				initialPrestige: 0,
				rosterThresholds: COLLEGIATE_ROSTER_THRESHOLDS[programBucket],
				rosterOrderScore:
					COLLEGIATE_ROSTER_THRESHOLDS[programBucket].starter * 100 -
					budgetRankWithinTier,
			};
			profiles.set(row.team.tid, profile);
		}

		const bucketRanks: Partial<Record<CollegiateProgramBucket, number>> = {};
		for (const row of rankedTeams) {
			const profile = profiles.get(row.team.tid);
			if (!profile) {
				continue;
			}

			const bucketRank = (bucketRanks[profile.programBucket] ?? 0) + 1;
			bucketRanks[profile.programBucket] = bucketRank;
			profile.initialPrestige = getPrestige(
				profile.programBucket,
				bucketRank,
				bucketCounts[profile.programBucket] ?? 1,
			);
		}
	}

	return profiles;
};

export const getEffectiveCollegiateProgramBucket = (
	team: Pick<Team, "region" | "collegiateTier">,
	currentPrestige: number,
): CollegiateProgramBucket => {
	const tier = team.collegiateTier ?? "G6";
	if (tier === "P4") {
		if (currentPrestige >= 82) {
			return "highP4";
		}
		if (currentPrestige >= 72) {
			return "midP4";
		}
		return "lowP4";
	}
	if (tier === "G6") {
		if (currentPrestige >= 58) {
			return "highG6";
		}
		if (currentPrestige >= 48) {
			return "midG6";
		}
		return "lowG6";
	}
	if (currentPrestige >= 34) {
		return "highFCS";
	}
	if (currentPrestige >= 26) {
		return "midFCS";
	}
	return "lowFCS";
};

// A player is at a program's level when his overall is at or under that bucket's
// all-time great. A top Power 4 program is at every player's level. This prices
// the offer. It does not block a signing.
export const collegiatePlayerFitsProgramBucket = (
	ovr: number,
	bucket: CollegiateProgramBucket | undefined,
) => {
	if (bucket === undefined || bucket === "highP4") {
		return true;
	}
	return ovr <= COLLEGIATE_ROSTER_THRESHOLDS[bucket].allTimeGreat;
};

export const getCollegiateRosterOrder = (
	tids: number[],
	profiles: Map<number, CollegiateProgramProfile>,
	round: number,
) => {
	return orderBy(
		tids,
		[
			(tid) => {
				const profile = profiles.get(tid);
				return profile
					? profile.rosterOrderScore +
							(uniformSeed((round + 1) * 1009 + tid) - 0.5) * 0.01
					: 0;
			},
			(tid) => tid,
		],
		["desc", "asc"],
	);
};
