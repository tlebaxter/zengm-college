import { PHASE } from "../../../common/constants.ts";
import { last, maxBy } from "../../../common/utils.ts";
import type { Player } from "../../../common/types.ts";
import { idb } from "../../db/index.ts";
import { g } from "../../util/index.ts";
import genJerseyNumber, {
	chooseCollegeJerseyNumber,
	getFootballJerseyNumberSide,
	isCollegeJerseyNumberAllowed,
	sameJerseyNumberPool,
	usesSplitJerseyPools,
} from "./genJerseyNumber.ts";
import setJerseyNumber from "./setJerseyNumber.ts";

const classYear = (p: Player) => p.highSchoolClassYear ?? p.draft.year;

const seasonsOnTeam = (p: Player) => {
	let seasons = 0;
	for (const row of p.stats) {
		if (row.tid === p.tid && !row.playoffs) {
			seasons += 1;
		}
	}
	return seasons;
};

const peakOvr = (p: Player) => {
	let peak = 0;
	for (const row of p.ratings) {
		if (row.ovr > peak) {
			peak = row.ovr;
		}
	}
	return peak;
};

// Earlier class year first, then more seasons already spent on this team, then
// the old peak-overall tiebreaker. pid keeps the order stable.
const compareSeniority = (a: Player, b: Player) => {
	const year = classYear(a) - classYear(b);
	if (year !== 0) {
		return year;
	}
	const seasons = seasonsOnTeam(b) - seasonsOnTeam(a);
	if (seasons !== 0) {
		return seasons;
	}
	const ovr = peakOvr(b) - peakOvr(a);
	if (ovr !== 0) {
		return ovr;
	}
	return a.pid - b.pid;
};

const retiredNumbersBlock = (
	retired: readonly { number: string; pid?: number }[],
	pid: number,
	jerseyNumber: string,
) => {
	return retired.some((row) => row.number === jerseyNumber && row.pid !== pid);
};

// College camp rosters are larger than the numbers that can legally dress.
// Conflicts and illegal numbers wait until cuts have happened.
export const resolvePreseasonJerseyNumbers = async (
	players: Player[],
	retiredNumbersForTid: (tid: number) => readonly string[],
) => {
	const playersByTeam = Map.groupBy(
		players.filter((p) => p.tid >= 0),
		(p) => p.tid,
	);
	const deferReassignment = usesSplitJerseyPools();

	for (const roster of playersByTeam.values()) {
		if (!roster[0]) {
			continue;
		}

		if (!deferReassignment) {
			const retiredJerseyNumbers = new Set(retiredNumbersForTid(roster[0].tid));

			for (const p of roster) {
				const jerseyNumber = p.jerseyNumber;
				if (jerseyNumber === undefined) {
					continue;
				}

				if (retiredJerseyNumbers.has(jerseyNumber)) {
					setJerseyNumber(p, await genJerseyNumber(p), {
						phase: PHASE.PRESEASON,
					});
				} else {
					const conflicts = roster.filter(
						(p2) =>
							p2.jerseyNumber === jerseyNumber &&
							sameJerseyNumberPool(last(p.ratings).pos, last(p2.ratings).pos),
					);
					if (conflicts.length > 1) {
						// Conflict! Who gets to keep the number? The one with the highest career peak ovr!
						const playerWhoKeepsIt = maxBy(
							conflicts,
							(conflict) => maxBy(conflict.ratings, "ovr")!.ovr,
						);

						for (const conflict of conflicts) {
							if (conflict !== playerWhoKeepsIt) {
								setJerseyNumber(conflict, await genJerseyNumber(conflict), {
									phase: PHASE.PRESEASON,
								});
							}
						}
					}
				}
			}
		}

		// Players with no number yet still need one. That is a first assignment, not a change.
		for (const p of roster) {
			if (p.jerseyNumber === undefined) {
				setJerseyNumber(p, await genJerseyNumber(p), {
					phase: PHASE.PRESEASON,
				});
			}
		}
	}
};

const unavailableNumbers = (
	taken: Set<string>,
	retired: readonly { number: string; pid?: number }[],
	pid: number,
) => {
	const unavailable = new Set(taken);
	for (const row of retired) {
		if (row.pid !== pid) {
			unavailable.add(row.number);
		}
	}
	return unavailable;
};

// After roster cuts, before the first game: every dressed player wears a legal
// college number. Seniors keep a legal number they already have. Anyone else
// who must change (119, the wrong position range, a retired number, or a
// same-side duplicate) gets a free legal number, most senior first.
export const reconcileCollegeJerseyNumbers = async () => {
	if (!usesSplitJerseyPools() || g.get("phase") !== PHASE.REGULAR_SEASON) {
		return;
	}

	const games = await idb.cache.games.getAll();
	if (games.length > 0) {
		return;
	}

	const players = await idb.cache.players.getAll();
	const changed: Player[] = [];
	const byTeam = Map.groupBy(
		players.filter((p) => p.tid >= 0),
		(p) => p.tid,
	);

	for (const [tid, roster] of byTeam) {
		const team = await idb.cache.teams.get(tid);
		const retired = team?.retiredJerseyNumbers ?? [];

		for (const side of ["offense", "defense"] as const) {
			const sidePlayers = roster
				.filter(
					(p) => getFootballJerseyNumberSide(last(p.ratings).pos) === side,
				)
				.sort(compareSeniority);
			const taken = new Set<string>();
			const movers: Player[] = [];

			for (const p of sidePlayers) {
				const jerseyNumber = p.jerseyNumber;
				const pos = last(p.ratings).pos;
				if (
					jerseyNumber !== undefined &&
					isCollegeJerseyNumberAllowed(pos, jerseyNumber) &&
					!taken.has(jerseyNumber) &&
					!retiredNumbersBlock(retired, p.pid, jerseyNumber)
				) {
					taken.add(jerseyNumber);
				} else {
					movers.push(p);
				}
			}

			for (const p of movers) {
				const pos = last(p.ratings).pos;
				const next = chooseCollegeJerseyNumber(
					pos,
					unavailableNumbers(taken, retired, p.pid),
				);
				if (next !== p.jerseyNumber) {
					setJerseyNumber(p, next, { phase: PHASE.REGULAR_SEASON });
					changed.push(p);
				}
				taken.add(next);
			}
		}
	}

	if (changed.length > 0) {
		await idb.cache.players.putAll(changed);
	}
};
