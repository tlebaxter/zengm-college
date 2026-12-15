import type { CollegiateConferenceGames } from "./collegiateScheduleConventions.ts";
import { COMMITTEE_BAND } from "./collegiateResume.ts";

// 2026 Pac-12 flex week. These four schools host. The road teams are seeded
// here and can be rewritten after the round robin, once the resumes are known.
export const PAC12_FLEX_HOMES = ["CSU", "FRES", "USU", "WSU"] as const;

export const PAC12_FLEX_SEED: readonly (readonly [string, string])[] = [
	["USU", "BOISE"],
	["CSU", "TXST"],
	["FRES", "SDSU"],
	["WSU", "ORST"],
];

export const isPac12FlexSlate = (
	name: string | undefined,
	teamCount: number,
	games: CollegiateConferenceGames,
) => name === "Pac-12" && teamCount === 8 && games === "roundRobin";

export const countsTowardConferenceRecord = (
	sameConference: boolean,
	flex: boolean | undefined,
) => sameConference && flex !== true;

export const seedPac12FlexGames = (
	abbrevToTid: ReadonlyMap<string, number>,
): [number, number][] | undefined => {
	const games: [number, number][] = [];
	for (const [homeAbbrev, awayAbbrev] of PAC12_FLEX_SEED) {
		const home = abbrevToTid.get(homeAbbrev);
		const away = abbrevToTid.get(awayAbbrev);
		if (home === undefined || away === undefined) {
			return undefined;
		}
		games.push([home, away]);
	}
	return games;
};

const permutations = (items: readonly number[]): number[][] => {
	if (items.length <= 1) {
		return [[...items]];
	}
	const out: number[][] = [];
	for (let index = 0; index < items.length; index++) {
		const head = items[index];
		if (head === undefined) {
			continue;
		}
		const rest = items.filter((_, itemIndex) => itemIndex !== index);
		for (const tail of permutations(rest)) {
			out.push([head, ...tail]);
		}
	}
	return out;
};

const opponentOf = (
	games: readonly (readonly [number, number])[],
	tid: number,
) => {
	for (const [home, away] of games) {
		if (home === tid) {
			return away;
		}
		if (away === tid) {
			return home;
		}
	}
	return undefined;
};

// Homes stay put. Road teams are a permutation. A second trip to a stadium is
// used only when every assignment needs one. A clear resume leader gets the
// most winnable opponent. Otherwise the team in that race with the weakest
// resume gets the strongest opponent.
export const selectPac12FlexGames = (input: {
	homes: readonly number[];
	roads: readonly number[];
	visitedHome: ReadonlyMap<number, ReadonlySet<number>>;
	resume: ReadonlyMap<number, number>;
}): [number, number][] => {
	const homes = [...input.homes];
	const roads = [...input.roads];
	if (homes.length === 0 || homes.length !== roads.length) {
		return [];
	}
	const resumeOf = (tid: number) => input.resume.get(tid) ?? 0;
	const ranked = [...homes, ...roads].sort(
		(left, right) => resumeOf(right) - resumeOf(left) || left - right,
	);
	const best = ranked[0];
	const second = ranked[1];
	if (best === undefined || second === undefined) {
		return [];
	}
	const clear = resumeOf(best) - resumeOf(second) >= COMMITTEE_BAND;
	const alive = ranked.filter(
		(tid) => resumeOf(best) - resumeOf(tid) < COMMITTEE_BAND,
	);
	const bubble = [...alive].sort(
		(left, right) => resumeOf(left) - resumeOf(right) || left - right,
	)[0];

	const matchings = permutations(roads).map((order) =>
		homes.map(
			(home, index) => [home, order[index] ?? home] as [number, number],
		),
	);
	const repeatCount = (games: readonly (readonly [number, number])[]) =>
		games.filter(([home, away]) => input.visitedHome.get(away)?.has(home))
			.length;
	const fewestRepeats = Math.min(...matchings.map(repeatCount));
	const pool = matchings.filter(
		(games) => repeatCount(games) === fewestRepeats,
	);
	pool.sort((left, right) => {
		if (clear) {
			const leftOpp = opponentOf(left, best);
			const rightOpp = opponentOf(right, best);
			const gap = resumeOf(leftOpp ?? best) - resumeOf(rightOpp ?? best);
			if (gap !== 0) {
				return gap;
			}
		} else if (bubble !== undefined) {
			const leftOpp = opponentOf(left, bubble);
			const rightOpp = opponentOf(right, bubble);
			const gap = resumeOf(rightOpp ?? bubble) - resumeOf(leftOpp ?? bubble);
			if (gap !== 0) {
				return gap;
			}
		}
		return left
			.map((game) => game[1])
			.join(",")
			.localeCompare(right.map((game) => game[1]).join(","));
	});
	return pool[0] ?? [];
};
