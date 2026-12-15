// 2026 college football scheduling conventions.
//
// Game counts, round robins, Sun Belt divisions, and permanent rivals are fixed.
// The rotating part of a conference slate prefers the opponents a team has gone
// longest without. Two years covers the league when the open dates are enough;
// otherwise the cycle is three years. Signed out-of-conference contracts are
// applied by the scheduler before the remaining dates are filled.

export const COLLEGIATE_REGULAR_SEASON_GAMES = 12;

// Eight conference games is the Group of Six / FCS standard. Conferences small
// enough to play everyone once do that instead.
const DEFAULT_CONFERENCE_GAMES = 8;

export type CollegiateConferenceGames = number | "roundRobin" | "default";

export type CollegiateConferenceScheduleSpec = {
	games: CollegiateConferenceGames;
	// Annual opponents, by school abbreviation. Both schools must be in this conference.
	protectedPairs?: readonly (readonly [string, string])[];
	// Scheduling pods. Members play everyone in their pod, then fill up to `games`.
	pods?: readonly (readonly string[])[];
	// Games against a Power Four conference or Notre Dame, counting this
	// conference's own games when the conference itself is Power Four.
	minimumPowerGames?: number;
	// Season-ending rivalry week games. The pairs in one conference are disjoint,
	// so they can all be played on the final Saturday.
	rivalryWeekPairs?: readonly (readonly [string, string])[];
};

// 12 games, one bye, opener through rivalry week. Not the 18-week / 17-game pro calendar.
export const COLLEGIATE_SEASON_WEEKS = 13;

const SUN_BELT_EAST = [
	"APP",
	"CCU",
	"GASO",
	"GSU",
	"JMU",
	"HERD",
	"ODU",
] as const;

const SUN_BELT_WEST = [
	"ARST",
	"LA",
	"ULM",
	"LT",
	"USA",
	"USM",
	"TROY",
] as const;

// Three annual opponents per school for the 2026-29 SEC format.
const SEC_PROTECTED_PAIRS: readonly (readonly [string, string])[] = [
	["BAMA", "AUB"],
	["BAMA", "MSST"],
	["BAMA", "TENN"],
	["ARK", "LSU"],
	["ARK", "MIZZ"],
	["ARK", "UT"],
	["AUB", "VANDY"],
	["AUB", "UGA"],
	["UF", "SCAR"],
	["UF", "UGA"],
	["UF", "UK"],
	["UGA", "SCAR"],
	["UK", "SCAR"],
	["UK", "TENN"],
	["LSU", "TAMU"],
	["LSU", "MISS"],
	["MISS", "MSST"],
	["MISS", "OU"],
	["MSST", "VANDY"],
	["MIZZ", "TAMU"],
	["MIZZ", "OU"],
	["OU", "UT"],
	["TENN", "VANDY"],
	["UT", "TAMU"],
];

// Big Ten Flex Protect XVIII annual games.
const BIG_TEN_PROTECTED_PAIRS: readonly (readonly [string, string])[] = [
	["ILL", "NW"],
	["ILL", "PUR"],
	["IND", "PUR"],
	["IOWA", "MINN"],
	["IOWA", "NEB"],
	["IOWA", "WISC"],
	["UMD", "RUTG"],
	["MICH", "MSU"],
	["MICH", "OSU"],
	["MINN", "WISC"],
	["ORE", "WASH"],
	["UCLA", "USC"],
];

const CONFERENCE_SCHEDULE_CONVENTIONS: Record<
	string,
	CollegiateConferenceScheduleSpec
> = {
	SEC: {
		games: 9,
		protectedPairs: SEC_PROTECTED_PAIRS,
		minimumPowerGames: 10,
		rivalryWeekPairs: [
			["BAMA", "AUB"],
			["MISS", "MSST"],
			["TENN", "VANDY"],
			["UF", "UGA"],
			["UK", "SCAR"],
			["ARK", "LSU"],
			["UT", "TAMU"],
			["OU", "MIZZ"],
		],
	},
	"Big Ten": {
		games: 9,
		protectedPairs: BIG_TEN_PROTECTED_PAIRS,
		rivalryWeekPairs: [
			["MICH", "OSU"],
			["ORE", "WASH"],
			["UCLA", "USC"],
			["IOWA", "NEB"],
			["MINN", "WISC"],
			["ILL", "NW"],
			["IND", "PUR"],
			["UMD", "RUTG"],
		],
	},
	// 17 teams cannot all play 9. One school plays 8; that school rotates by season.
	ACC: {
		games: 9,
		minimumPowerGames: 10,
	},
	"Big 12": { games: 9, minimumPowerGames: 10 },
	"Mountain West": { games: 8 },
	"Pac-12": { games: "roundRobin" },
	American: { games: 8 },
	"C-USA": { games: 8 },
	MAC: { games: 8 },
	"Sun Belt": {
		games: 8,
		pods: [SUN_BELT_EAST, SUN_BELT_WEST],
	},
	"Missouri Valley": { games: "roundRobin" },
	"Big Sky": { games: 8 },
	CAA: { games: 8 },
	"Ivy League": { games: "roundRobin" },
	SoCon: { games: 8 },
	Southland: { games: "roundRobin" },
	SWAC: { games: 8 },
	"Patriot League": { games: "roundRobin" },
	"Pioneer League": { games: 8 },
	Northeast: { games: "roundRobin" },
	"Big South-OVC": { games: "roundRobin" },
	UAC: { games: "roundRobin" },
	MEAC: { games: "roundRobin" },
	// Not a conference. Notre Dame and UConn do not play a league schedule.
	"FBS Independents": { games: 0 },
};

const DEFAULT_SPEC: CollegiateConferenceScheduleSpec = { games: "default" };

export type ConferenceSchedulePolicyOverride = {
	conferenceGames?: number | "roundRobin";
	minimumPowerGames?: number;
	useDivisions?: boolean;
};

export const getCollegiateConferenceScheduleSpec = (
	confName: string | undefined,
	policyOverride?: ConferenceSchedulePolicyOverride,
): CollegiateConferenceScheduleSpec => {
	const base =
		confName === undefined
			? DEFAULT_SPEC
			: (CONFERENCE_SCHEDULE_CONVENTIONS[confName] ?? DEFAULT_SPEC);
	if (!policyOverride) {
		return base;
	}
	return {
		...base,
		games: policyOverride.conferenceGames ?? base.games,
		minimumPowerGames:
			policyOverride.minimumPowerGames ?? base.minimumPowerGames,
		pods: policyOverride.useDivisions === false ? undefined : base.pods,
	};
};

export const conferenceGameTarget = (
	spec: CollegiateConferenceScheduleSpec,
	teamCount: number,
): number => {
	if (teamCount <= 1) {
		return 0;
	}
	if (spec.games === "roundRobin") {
		const everyone = teamCount - 1;
		// The season is 12 games. Conference games are at most 9, which is the
		// Power Four slate, so at least 3 dates stay non-conference. A league
		// plays everyone once only while that is 9 games or fewer. Past that,
		// a power conference stays at 9 and everyone else uses 8.
		if (everyone <= 9) {
			return everyone;
		}
		const capped =
			spec.minimumPowerGames !== undefined && spec.minimumPowerGames > 0
				? 9
				: DEFAULT_CONFERENCE_GAMES;
		return Math.min(capped, everyone);
	}
	if (spec.games === "default") {
		return Math.min(DEFAULT_CONFERENCE_GAMES, teamCount - 1);
	}
	return Math.min(spec.games, 9, teamCount - 1);
};

// A conference can give every team the same number of games only when
// target * teamCount is even. Otherwise one team plays one fewer. The short
// slate rotates with the season so it is not always the same school.
export const conferenceGameTargetsByIndex = (
	target: number,
	teamCount: number,
	season: number,
): number[] => {
	const targets = Array<number>(teamCount).fill(target);
	if (teamCount > 0 && target > 0 && (target * teamCount) % 2 !== 0) {
		const shortIndex = Math.abs(season) % teamCount;
		targets[shortIndex] = target - 1;
	}
	return targets;
};

export const rivalryWeekAbbrevPairs = (
	spec: CollegiateConferenceScheduleSpec,
): [string, string][] =>
	(spec.rivalryWeekPairs ?? []).map((pair) => [pair[0], pair[1]]);

export const requiredAbbrevPairs = (
	spec: CollegiateConferenceScheduleSpec,
): [string, string][] => {
	const pairs: [string, string][] = [];
	for (const pair of spec.protectedPairs ?? []) {
		pairs.push([pair[0], pair[1]]);
	}
	for (const pod of spec.pods ?? []) {
		for (let i = 0; i < pod.length; i++) {
			for (let j = i + 1; j < pod.length; j++) {
				const left = pod[i];
				const right = pod[j];
				if (left !== undefined && right !== undefined) {
					pairs.push([left, right]);
				}
			}
		}
	}
	return pairs;
};
