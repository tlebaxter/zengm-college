import { idb } from "../../db/index.ts";
import { g, helpers } from "../../util/index.ts";
import { last, range } from "../../../common/utils.ts";
import type { NonEmptyArray } from "../../../common/types.ts";
import {
	getEnabledJerseyNumbers,
	getJerseyNumberWeightsForPos,
	isJerseyNumberEnabled,
} from "../../../common/jerseyNumbers.ts";
import { choice } from "../../../common/random.ts";
import { defaultJerseyNumbers } from "./defaultJerseyNumbers.ts";
import { isSport } from "../../../common/sportFunctions.ts";

export type FootballJerseySide = "offense" | "defense";

const DEFENSE_JERSEY_POSITIONS = new Set(["DL", "LB", "CB", "S"]);

// NCAA Rule 1-4-2: numerals are 0 through 99. "00" and zero-padded numbers are illegal.
// Rule 7-1-4: at least five offensive linemen wear 50-79. Other offensive players wear
// 0-49 or 80-99 so they stay eligible receivers. Defense has no number restriction.
const numberRange = (start: number, end: number) => {
	const numbers = new Set<string>();
	for (const value of range(start, end + 1)) {
		numbers.add(String(value));
	}
	return numbers;
};

const COLLEGE_LINEMAN_NUMBERS = numberRange(50, 79);
const COLLEGE_ELIGIBLE_NUMBERS = new Set<string>([
	...numberRange(0, 49),
	...numberRange(80, 99),
]);
const COLLEGE_ALL_NUMBERS = numberRange(0, 99);

export const collegeJerseyNumbersForPosition = (pos: string) => {
	if (pos === "OL") {
		return COLLEGE_LINEMAN_NUMBERS;
	}
	if (getFootballJerseyNumberSide(pos) === "defense") {
		return COLLEGE_ALL_NUMBERS;
	}
	return COLLEGE_ELIGIBLE_NUMBERS;
};

export const isCollegeJerseyNumberAllowed = (
	pos: string,
	jerseyNumber: string,
) => {
	return collegeJerseyNumbersForPosition(pos).has(jerseyNumber);
};

export const getFootballJerseyNumberSide = (
	pos: string,
): FootballJerseySide => {
	return DEFENSE_JERSEY_POSITIONS.has(pos) ? "defense" : "offense";
};

export const usesSplitJerseyPools = () => {
	return isSport("football") && g.get("collegiateMode");
};

export const sameJerseyNumberPool = (posA: string, posB: string) => {
	if (!usesSplitJerseyPools()) {
		return true;
	}

	return (
		getFootballJerseyNumberSide(posA) === getFootballJerseyNumberSide(posB)
	);
};

const getJerseyNumbers = () => {
	return g.get("jerseyNumbers") ?? defaultJerseyNumbers;
};

const isExplicitlyDisabled = (
	weights: Record<string, number>,
	jerseyNumber: string,
) => {
	return Object.hasOwn(weights, jerseyNumber) && weights[jerseyNumber] === 0;
};

// College football never wears 100+. Position weights pick the common numbers first.
// When those are gone, any other legal number for the position is used. A duplicate
// of a legal number is the last resort, and only when 0-99 are all taken on that side.
export const chooseCollegeJerseyNumber = (pos: string, taken: Set<string>) => {
	const allowed = collegeJerseyNumbersForPosition(pos);
	const weights = getJerseyNumberWeightsForPos(getJerseyNumbers(), pos);
	const free = (jerseyNumber: string) => !taken.has(jerseyNumber);

	const weighted = getEnabledJerseyNumbers(weights).filter(
		(jerseyNumber) => allowed.has(jerseyNumber) && free(jerseyNumber),
	);
	if (weighted.length > 0) {
		return choice(weighted, (jerseyNumber) => weights[jerseyNumber]!);
	}

	const preferred = [...allowed].filter(
		(jerseyNumber) =>
			free(jerseyNumber) && !isExplicitlyDisabled(weights, jerseyNumber),
	);
	if (preferred.length > 0) {
		return choice(preferred);
	}

	const anyAllowed = [...allowed].filter(free);
	if (anyAllowed.length > 0) {
		return choice(anyAllowed);
	}

	const anyNumeral = [...COLLEGE_ALL_NUMBERS].filter(free);
	if (anyNumeral.length > 0) {
		return choice(anyNumeral);
	}

	return choice([...allowed]);
};

export const isJerseyNumberAllowedForPos = (
	jerseyNumber: string,
	pos: string,
) => {
	return isJerseyNumberEnabled(
		getJerseyNumberWeightsForPos(getJerseyNumbers(), pos),
		jerseyNumber,
	);
};

export const getTeammateJerseyNumbers = async (
	tid: number,
	pidsIgnore: number[],
	side?: FootballJerseySide,
) => {
	const pidsIgnoreSet = new Set(pidsIgnore);
	const jerseyNumbers = [];

	if (tid >= 0) {
		const teammates = (
			await idb.cache.players.indexGetAll("playersByTid", tid)
		).filter((p) => !pidsIgnoreSet.has(p.pid));
		for (const p of teammates) {
			if (side && usesSplitJerseyPools()) {
				const teammatePos = p.ratings.at(-1)?.pos;
				if (teammatePos && getFootballJerseyNumberSide(teammatePos) !== side) {
					continue;
				}
			}
			const teamJerseyNumber = p.jerseyNumber;
			if (teamJerseyNumber) {
				jerseyNumbers.push(teamJerseyNumber);
			}
		}
	}

	return jerseyNumbers;
};

// Retired numbers belonging to pidsAllowed are not included, so they can still be worn
const getRetiredJerseyNumbers = async (
	tid: number,
	pidsAllowed: number[] = [],
) => {
	if (tid < 0) {
		return [];
	}

	const t = await idb.cache.teams.get(tid);
	return (t?.retiredJerseyNumbers ?? [])
		.filter((row) => row.pid === undefined || !pidsAllowed.includes(row.pid))
		.map((row) => row.number);
};

// Numbers worn by teammates (other than pidsIgnore) or retired by the team (except for pidsRetiredAllowed)
export const getUnavailableJerseyNumbers = async (
	tid: number,
	pidsIgnore: number[],
	pidsRetiredAllowed: number[] = [],
) => {
	return new Set([
		...(await getTeammateJerseyNumbers(tid, pidsIgnore)),
		...(await getRetiredJerseyNumbers(tid, pidsRetiredAllowed)),
	]);
};

// When every number in the settings is taken, pick from 100-199, then 200-299, etc.
const genOverflowJerseyNumber = (taken: Set<string>) => {
	for (let prefix = 1; ; prefix++) {
		const candidates = range(prefix * 100, (prefix + 1) * 100)
			.map(String)
			.filter((jerseyNumber) => !taken.has(jerseyNumber));
		if (candidates.length > 0) {
			return choice(candidates);
		}
	}
};

const genJerseyNumber = async (
	p: {
		pid?: number;
		tid: number;
		jerseyNumber?: string;
		ratings: NonEmptyArray<{
			pos: string;
		}>;
		stats: {
			jerseyNumber?: string;
		}[];
	},

	// When this is undefined, it'll read from the database to find what it should be. But that won't work during league creation. Also sometimes "teamJerseyNumbersInput" needs to be overwritten, like when processing trades
	teamJerseyNumbersInput?: string[],
	retiredJerseyNumbersInput?: string[],
): Promise<string> => {
	const prevJerseyNumber = helpers.getJerseyNumber(p);
	if (p.tid < 0 && prevJerseyNumber !== undefined) {
		return prevJerseyNumber;
	}

	const taken = new Set([
		...(teamJerseyNumbersInput ??
			(await getTeammateJerseyNumbers(
				p.tid,
				p.pid !== undefined ? [p.pid] : [],
				usesSplitJerseyPools()
					? getFootballJerseyNumberSide(last(p.ratings).pos)
					: undefined,
			))),
		...(retiredJerseyNumbersInput ?? (await getRetiredJerseyNumbers(p.tid))),
	]);
	const isAvailable = (jerseyNumber: string) => !taken.has(jerseyNumber);
	const pos = last(p.ratings).pos;

	if (usesSplitJerseyPools()) {
		// Keep a number only when it is free and legal for this position. 119 and an
		// offensive lineman in single digits are not kept; those get fixed here when a
		// number is assigned, or at the first game for the rest of the roster.
		if (
			prevJerseyNumber &&
			isAvailable(prevJerseyNumber) &&
			isCollegeJerseyNumberAllowed(pos, prevJerseyNumber)
		) {
			return prevJerseyNumber;
		}

		return chooseCollegeJerseyNumber(pos, taken);
	}

	if (prevJerseyNumber && isAvailable(prevJerseyNumber)) {
		// Keep old jersey number if it is available, even if it's not in the settings or not allowed for the player's position
		return prevJerseyNumber;
	}

	const source = getJerseyNumbers();

	// Position ranges are strict, and within them some numbers are more common than others
	const positionWeights = getJerseyNumberWeightsForPos(source, pos);
	const positionCandidates =
		getEnabledJerseyNumbers(positionWeights).filter(isAvailable);
	if (positionCandidates.length > 0) {
		return choice(
			positionCandidates,
			(jerseyNumber) => positionWeights[jerseyNumber]!,
		);
	}

	// No position number available, so fall back to any default number, ignoring frequencies since this is already an unusual situation
	const defaultCandidates = getEnabledJerseyNumbers(source.default).filter(
		isAvailable,
	);
	if (defaultCandidates.length > 0) {
		return choice(defaultCandidates);
	}

	return genOverflowJerseyNumber(taken);
};

export default genJerseyNumber;
