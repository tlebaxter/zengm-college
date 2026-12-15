import { g, helpers } from "../../../worker/util/index.ts";
import {
	countBy,
	groupByUnique,
	orderBy,
	range,
} from "../../../common/utils.ts";
import type { Conf, Div, GameAttributesLeague } from "../../../common/types.ts";
import { TOO_MANY_TEAMS_TOO_SLOW } from "./getInitialNumGamesConfDivSettings.ts";
import groupScheduleSeries from "./groupScheduleSeries.ts";
import groupCollegiateFootballWeeks from "./groupCollegiateFootballWeeks.ts";
import groupScheduleCompact from "./groupScheduleCompact.ts";
import { makeSeededRandom, shuffle } from "../../../common/random.ts";
import { COLLEGIATE_CONFS } from "../../../common/collegeDefaultData.ts";
import {
	COLLEGIATE_REGULAR_SEASON_GAMES,
	conferenceGameTarget,
	conferenceGameTargetsByIndex,
	getCollegiateConferenceScheduleSpec,
	requiredAbbrevPairs,
	rivalryWeekAbbrevPairs,
} from "../../../common/collegiateScheduleConventions.ts";
import { getFcsCids } from "../../../common/collegiateLeagueSetup.ts";
import { isSport } from "../../../common/sportFunctions.ts";
import {
	applyServiceAcademyRegularSeason,
	serviceAcademyRegion,
} from "./serviceAcademySchedule.ts";
import {
	assignCollegiateHomes,
	isNeutralConferencePair,
	notreDameAccSlice,
	STANDING_RIVALRIES,
	type OocContract,
} from "../../../common/oocScheduling.ts";
import {
	isPac12FlexSlate,
	seedPac12FlexGames,
} from "../../../common/pac12Flex.ts";

type MyTeam = {
	abbrev?: string;
	region?: string;
	seasonAttrs: {
		abbrev?: string;
		cid: number;
		did: number;
	};
	tid: number;
};

const abbrevOf = (t: MyTeam) => t.abbrev ?? t.seasonAttrs.abbrev;

// College leagues store conference tiers. Older leagues may have the college
// names without tiers. Pro conferences that share a cid (American Conference
// vs the American) keep their own name and the generic scheduler.
const resolveCollegiateConf = (cid: number): Conf | undefined => {
	const liveConfs = g.get("confs");
	const live = liveConfs.find((conf) => conf.cid === cid);
	const named = COLLEGIATE_CONFS.find((conf) => conf.cid === cid);
	if (live?.collegiateTier !== undefined) {
		return live;
	}
	if (named && (live === undefined || live.name === named.name)) {
		return named;
	}
	return live;
};

export type NewScheduleGoodSettings = {
	divs: GameAttributesLeague["divs"];
	numGames: GameAttributesLeague["numGames"];
	numGamesConf: GameAttributesLeague["numGamesConf"];
	numGamesDiv: GameAttributesLeague["numGamesDiv"];
};

const LEVELS = ["div", "conf", "other"] as const;

const getNumGames = (
	settings: NewScheduleGoodSettings,
	ignoreNumGamesDivConf: boolean,
) => {
	return {
		numGames: settings.numGames,
		numGamesDiv: ignoreNumGamesDivConf ? null : settings.numGamesDiv,
		numGamesConf: ignoreNumGamesDivConf ? null : settings.numGamesConf,
	};
};

const isDiv = (t: MyTeam, div: Div) => t.seasonAttrs.did === div.did;
const isConf = (t: MyTeam, div: Div) =>
	t.seasonAttrs.did !== div.did && t.seasonAttrs.cid === div.cid;

const groupTeamsByDid = (
	teams: MyTeam[],
	settings: NewScheduleGoodSettings,
	ignoreNumGamesDivConf: boolean,
) => {
	const divs = settings.divs;
	const { numGamesDiv, numGamesConf } = getNumGames(
		settings,
		ignoreNumGamesDivConf,
	);

	const teamsGroupedByDid: Record<
		number,
		{
			div: MyTeam[];
			conf: MyTeam[];
			other: MyTeam[];
		}
	> = {};

	for (const div of divs) {
		teamsGroupedByDid[div.did] = {
			div: [],
			conf: [],
			other: [],
		};

		const grouped = teamsGroupedByDid[div.did]!;

		for (const t of teams) {
			// Only label same-division teams as div if numGamesDiv is set. Otherwise, put them in conf (if same-conference and if numGamesConf is set) or other.
			if (numGamesDiv !== null && isDiv(t, div)) {
				grouped.div.push(t);
			} else if (
				numGamesConf !== null &&
				(isConf(t, div) || (numGamesDiv === null && isDiv(t, div)))
			) {
				grouped.conf.push(t);
			} else {
				grouped.other.push(t);
			}
		}
	}

	return teamsGroupedByDid;
};

const getNumGamesTargetsByDid = (
	numActiveTeams: number,
	teamsGroupedByDid: ReturnType<typeof groupTeamsByDid>,
	settings: NewScheduleGoodSettings,
	ignoreNumGamesDivConf: boolean,
) => {
	const numGamesInfo = getNumGames(settings, ignoreNumGamesDivConf);
	const numGames = numGamesInfo.numGames;

	// 0 if null, because those teams will get lumped into "other" in groupTeamsByDid
	const numGamesDiv = numGamesInfo.numGamesDiv ?? 0;
	const numGamesConf = numGamesInfo.numGamesConf ?? 0;

	const numGamesOther = numGames - numGamesDiv - numGamesConf;
	if (numGamesOther < 0) {
		return "Can't have more division and conference games than total games.";
	}

	const numGamesTargetsByDid: Record<
		number,
		{
			// Number of games played against every single team in (div: same division; conf: same conference but not same division; other: not in same conference)
			perTeam: {
				div: number;
				conf: number;
				other: number;
			};

			// Number of total games that need to be played in the div/conf/other, but can't be spread evenly across all teams
			excess: {
				div: number;
				conf: number;
				other: number;
			};
		}
	> = {};

	const divs = settings.divs;

	for (const div of divs) {
		const divSize = teamsGroupedByDid[div.did]!.div.length;
		if (divSize === 0 && numGamesInfo.numGamesDiv !== null) {
			continue;
		}

		const confSize = teamsGroupedByDid[div.did]!.conf.length;

		const denominators = {
			div: divSize,
			conf: confSize,
			other: numActiveTeams - confSize - divSize,
		};
		const numerators = {
			div: numGamesDiv,
			conf: numGamesConf,
			other: numGamesOther,
		};

		// -1 for the group containing the current team
		if (numGamesInfo.numGamesDiv === null) {
			if (numGamesInfo.numGamesConf === null) {
				denominators.other -= 1;
			} else {
				denominators.conf -= 1;
			}
		} else {
			denominators.div -= 1;
		}

		for (const level of LEVELS) {
			if (denominators[level] === 0 && numerators[level] > 0) {
				if (level === "div") {
					return `Team needs ${numerators[level]} division games but there are no other teams in the ${div.name} division.`;
				} else if (level === "conf") {
					return `Team needs ${numerators[level]} conference games outside its division, but the ${div.name} division is the only division in its conference.`;
				} else {
					return `Team needs ${numerators[level]} non-conference games, but there is only one conference.`;
				}
			}
		}

		numGamesTargetsByDid[div.did] = {
			perTeam: {
				div:
					denominators.div > 0
						? Math.floor(numerators.div / denominators.div)
						: 0,
				conf:
					denominators.conf > 0
						? Math.floor(numerators.conf / denominators.conf)
						: 0,
				other:
					denominators.other > 0
						? Math.floor(numerators.other / denominators.other)
						: 0,
			},
			excess: {
				div: denominators.div > 0 ? numerators.div % denominators.div : 0,
				conf: denominators.conf > 0 ? numerators.conf % denominators.conf : 0,
				other:
					denominators.other > 0 ? numerators.other % denominators.other : 0,
			},
		};
	}

	return numGamesTargetsByDid;
};

const initScheduleCounts = (teams: MyTeam[]) => {
	// Keep track of the number of home/away/either games assigned to each team, at either the div/conf/other level. "either" means that it's been determined a game between two teams is definitely necessary, but it has not yet been determined if it's a home or away game. Like if two teams only play each other twice, each will have one home and one away game. But if they play three times, there will be one more game that could go either way.
	const scheduleCounts: Record<
		number,
		Record<
			(typeof LEVELS)[number],
			{
				home: number;
				away: number;
				either: number;
			}
		>
	> = {};

	for (const t of teams) {
		scheduleCounts[t.tid] = {
			div: { home: 0, away: 0, either: 0 },
			conf: { home: 0, away: 0, either: 0 },
			other: { home: 0, away: 0, either: 0 },
		};
	}

	return scheduleCounts;
};

class TidsEither {
	matchups = new Map<string, [number, number]>();

	// tid0 is the smaller one, for ease of comparison
	private getSortedTids(tid0: number, tid1: number): [number, number] {
		if (tid0 > tid1) {
			return [tid1, tid0];
		}
		return [tid0, tid1];
	}

	private makeKey(tids: [number, number]) {
		return `${tids[0]}-${tids[1]}`;
	}

	add(tid0: number, tid1: number) {
		const tids = this.getSortedTids(tid0, tid1);
		const key = this.makeKey(tids);
		if (this.matchups.has(key)) {
			throw new Error("Cannot add a duplicate matchup to TidsEither");
		}
		this.matchups.set(key, tids);
	}

	remove(tid0: number, tid1: number) {
		return this.matchups.delete(this.makeKey(this.getSortedTids(tid0, tid1)));
	}

	has(tid0: number, tid1: number) {
		return this.matchups.has(this.makeKey(this.getSortedTids(tid0, tid1)));
	}

	values() {
		return this.matchups.values();
	}

	clone() {
		const clone = new TidsEither();
		clone.matchups = helpers.deepCopy(this.matchups);
		return clone;
	}
}

class SkippedGameCounts {
	private skippedGamesByTid = new Map<number, number>();

	add(tid: number, amount: number = 1) {
		const current = this.skippedGamesByTid.get(tid) ?? 0;
		this.skippedGamesByTid.set(tid, current + amount);
	}

	get(tid: number) {
		return this.skippedGamesByTid.get(tid) ?? 0;
	}

	get size() {
		return this.skippedGamesByTid.size;
	}

	entries() {
		return this.skippedGamesByTid.entries();
	}
}

const finalize = ({
	ignoreNumGamesDivConf,
	numGamesTargetsByDid,
	settings,
	teams,
	teamsGroupedByDid,
	...toCopy
}: {
	ignoreNumGamesDivConf: boolean;
	numGamesTargetsByDid: Exclude<
		ReturnType<typeof getNumGamesTargetsByDid>,
		string
	>;
	settings: NewScheduleGoodSettings;
	teams: MyTeam[];
	teamsGroupedByDid: ReturnType<typeof groupTeamsByDid>;
	scheduleCounts: ReturnType<typeof initScheduleCounts>;
	tidsEither: TidsEither;
}) => {
	const MAX_ITERATIONS_1 = 1000;
	const MAX_ITERATIONS_2 = 1000;
	let iteration1 = 0;
	let iteration2all = 0;

	const teamsByTid = groupByUnique(teams, "tid");
	const { numGames, numGamesDiv, numGamesConf } = getNumGames(
		settings,
		ignoreNumGamesDivConf,
	);

	// 0 if null, because those teams will get lumped into "other" in groupTeamsByDid
	const numGamesConf2 = numGamesConf ?? 0;

	// Used when numGames * numTeams is odd. conf one is tricky, because we need to consider the whole conf not just the conf teams for a given div (think 3 divisions and 15 teams in a conf with 1 game, that's 7.5 needed games).
	const allowOneTeamWithOneGameRemainingBase: {
		div: Record<number, boolean>;
		conf: Record<number, boolean>;
		other: boolean;
	} = {
		div: {},
		conf: {},
		other: (teams.length * numGames) % 2 === 1,
	};

	for (const didString of Object.keys(teamsGroupedByDid)) {
		const did = Number.parseInt(didString);

		// If there are no teams in a div, this check is needed
		if (numGamesTargetsByDid[did]) {
			const numTeams = teamsGroupedByDid[did]!.div.length;
			const numGames = numGamesTargetsByDid[did].excess.div;
			allowOneTeamWithOneGameRemainingBase.div[did] =
				(numTeams * numGames) % 2 === 1;
		}
	}

	const cids = new Set(settings.divs.map((div) => div.cid));
	const numTeamsByCid = countBy(teams, (t) => t.seasonAttrs.cid);
	for (const cid of cids) {
		const numTeams = numTeamsByCid[cid] ?? 0;
		allowOneTeamWithOneGameRemainingBase.conf[cid] =
			(numTeams * numGamesConf2) % 2 === 1;
	}

	const getLevel = (t0: MyTeam, t1: MyTeam): (typeof LEVELS)[number] => {
		if (numGamesDiv !== null && t0.seasonAttrs.did === t1.seasonAttrs.did) {
			return "div";
		} else if (
			numGamesConf !== null &&
			t0.seasonAttrs.cid === t1.seasonAttrs.cid &&
			(numGamesDiv === null || t0.seasonAttrs.did !== t1.seasonAttrs.did)
		) {
			return "conf";
		} else {
			return "other";
		}
	};

	// Track games between teams where there are somehow 2 "either" matchups (like if there are 3 mandatory games, then one excees), the mandatory games were split 1/1/1 for home/away/either, and then the one excess game also is an either, so make that 2 home and 2 away total - those last 2 games will show up in tidsDoneTemp
	let tidsDoneTwoExcess: [number, number][];

	MAIN_LOOP_1: while (iteration1 < MAX_ITERATIONS_1) {
		iteration1 += 1;

		// Copy some variables
		const tidsEither = toCopy.tidsEither.clone();
		const scheduleCounts = helpers.deepCopy(toCopy.scheduleCounts);
		const allowOneTeamWithOneGameRemaining = helpers.deepCopy(
			allowOneTeamWithOneGameRemainingBase,
		);
		tidsDoneTwoExcess = [];

		const skippedGameCounts = new SkippedGameCounts();

		const allowOneGameRemaining = (
			t: MyTeam,
			level: (typeof LEVELS)[number],
		) => {
			if (level === "div") {
				return allowOneTeamWithOneGameRemaining.div[t.seasonAttrs.did];
			}
			if (level === "conf") {
				return allowOneTeamWithOneGameRemaining.conf[t.seasonAttrs.cid];
			}
			return allowOneTeamWithOneGameRemaining.other;
		};

		type Level = (typeof LEVELS)[number];

		const applyOneGameRemaining = (t: MyTeam, level: Level) => {
			if (level === "div") {
				allowOneTeamWithOneGameRemaining.div[t.seasonAttrs.did] = false;
			} else if (level === "conf") {
				allowOneTeamWithOneGameRemaining.conf[t.seasonAttrs.cid] = false;
			} else {
				allowOneTeamWithOneGameRemaining.other = false;
			}
		};

		const logAsEitherIfApplicable = (
			tid0: number,
			tid1: number,
			level: Level,
		) => {
			// console.log('found matchup', tid0, tid1, level);
			if (tidsEither.has(tid0, tid1)) {
				// Already have an "either" game between these two teams, so instead make them a home and away each
				tidsEither.remove(tid0, tid1);
				scheduleCounts[tid0]![level].either -= 1;
				scheduleCounts[tid1]![level].either -= 1;

				// Swapping order for the 2nd one is irrelevant I think, but whatever
				tidsDoneTwoExcess.push([tid0, tid1], [tid1, tid0]);

				scheduleCounts[tid0]![level].home += 1;
				scheduleCounts[tid0]![level].away += 1;
				scheduleCounts[tid1]![level].home += 1;
				scheduleCounts[tid1]![level].away += 1;
			} else {
				// Record as an "either" game
				tidsEither.add(tid0, tid1);

				scheduleCounts[tid0]![level].either += 1;
				scheduleCounts[tid1]![level].either += 1;
			}
		};

		// Make all the excess matchups (for odd number of games between teams, someone randomly gets an extra home game)
		{
			// console.log('numGamesTargetsByDid', helpers.deepCopy(numGamesTargetsByDid));
			// Track number of games left for each team in each category
			const excessGamesRemainingByTid: Record<
				number,
				(typeof numGamesTargetsByDid)[number]["excess"]
			> = {};
			for (const t of teams) {
				excessGamesRemainingByTid[t.tid] = {
					...numGamesTargetsByDid[t.seasonAttrs.did]!.excess,
				};
			}
			// console.log('excessGamesRemainingByTid', helpers.deepCopy(excessGamesRemainingByTid));

			// Shuffle teams, cause particularly with confs you have the same teams available in multiple different groups, since in-division teams are already subtracted, so we don't want to fall into a rut based on team order
			const teamIndexes = range(teams.length);
			shuffle(teamIndexes);

			for (const teamIndex of teamIndexes) {
				const t = teams[teamIndex]!;

				const teamsGrouped = teamsGroupedByDid[t.seasonAttrs.did]!;
				const excessGamesRemaining = excessGamesRemainingByTid[t.tid]!;

				for (const level of LEVELS) {
					const numGames = excessGamesRemaining[level];
					if (numGames === 0) {
						continue;
					}
					// console.log(t.tid, `did${t.seasonAttrs.did}`, level, `needs ${numGames} games`);

					const group = teamsGrouped[level];

					// Randomly find numGames games in group. Max one game per team, because if it was more than one game per team it wouldn't be an "excess" matchup

					let groupIndexes = range(group.length);
					shuffle(groupIndexes);

					// Order by team with most games remaining
					groupIndexes = orderBy(
						groupIndexes,
						(i) => excessGamesRemainingByTid[group[i]!.tid]![level],
						"desc",
					);
					// console.log('team games remaining', groupIndexes.map(i => excessGamesRemainingByTid[group[i].tid][level]));

					for (const groupIndex of groupIndexes) {
						const t2 = group[groupIndex]!;

						if (t.tid === t2.tid) {
							continue;
						}

						// Make sure other team needs a game
						if (excessGamesRemainingByTid[t2.tid]![level] === 0) {
							continue;
						}

						logAsEitherIfApplicable(t.tid, t2.tid, level);

						excessGamesRemaining[level] -= 1;
						excessGamesRemainingByTid[t2.tid]![level] -= 1;

						if (excessGamesRemaining[level] === 0) {
							break;
						}
					}

					if (
						allowOneGameRemaining(t, level) &&
						excessGamesRemaining[level] === 1
					) {
						applyOneGameRemaining(t, level);
						excessGamesRemaining[level] -= 1;
						skippedGameCounts.add(t.tid);

						// Move am
					}

					if (excessGamesRemaining[level] > 0) {
						// console.log("FAILED", level, t.tid, excessGamesRemainingByTid)
						// Failed to make matchups, try again
						continue MAIN_LOOP_1;
					}
				}
			}
		}

		// One more pass to try to schedule games between teams that don't have a full schedule, regardless of constraints. This can happen if divs are unbalanced, in the initial setup of scheduleCounts. Might be better to calculate this up front and have a separate "level" (not div/conf/other) representing "# of games that don't fit, so just schedule anyone" but oh well, this works about the same as that and is easier. This just treats any "missing games" (scheduleCounts doesn't add up to numGames) the same as skipped games.
		{
			for (const [tidString, row] of Object.entries(scheduleCounts)) {
				const tid = Number.parseInt(tidString);
				const numGamesNeeded =
					settings.numGames -
					(row.conf.away +
						row.conf.home +
						row.conf.either +
						row.div.away +
						row.div.home +
						row.div.either +
						row.other.away +
						row.other.home +
						row.other.either +
						skippedGameCounts.get(tid));
				if (numGamesNeeded > 0) {
					skippedGameCounts.add(tid, numGamesNeeded);
				}
			}
		}

		// If two team skipped games (must be due to div/conf constraints, since other constraint can only skip one), make them play each other. Better than uneven game count.
		if (skippedGameCounts.size >= 2) {
			// Put teams skipped multiple times in the front, so we don't get stuck with them at the end and have to skip a game
			const countsInfo = orderBy(
				Array.from(skippedGameCounts.entries()).map(([tid, count]) => ({
					tid,
					count,
				})),
				"count",
				"desc",
			);
			let skippedGameTidsOrdered: number[] = [];
			for (const { tid, count } of countsInfo) {
				for (let i = 0; i < count; i++) {
					skippedGameTidsOrdered.push(tid);
				}
			}

			while (skippedGameTidsOrdered.length >= 2) {
				const tid0 = skippedGameTidsOrdered.pop();

				// Are any teams skipped multiple times? If so, need to be careful they don't play themselves
				let tid1;

				let found = false;
				skippedGameTidsOrdered = skippedGameTidsOrdered.filter((tid) => {
					if (found) {
						return true;
					}

					if (tid !== tid0) {
						tid1 = tid;
						found = true;
						return false;
					}

					return true;
				});

				if (tid0 === undefined || tid1 === undefined || tid0 === tid1) {
					break;
				}

				const t0 = teamsByTid[tid0]!;
				const t1 = teamsByTid[tid1]!;
				const level = getLevel(t0, t1);

				logAsEitherIfApplicable(tid0, tid1, level);
			}
		}

		// Assign all the "either" games to home/away, while balancing home/away within div/conf/other
		let iteration2 = 0;
		MAIN_LOOP_2: while (iteration2 < MAX_ITERATIONS_2) {
			const scheduleCounts2 = helpers.deepCopy(scheduleCounts);

			iteration2 += 1;
			iteration2all += 1;

			// Assign tidsEither to home/away games
			const tidsDone: [number, number][] = []; // tid_home, tid_away

			const shuffledTidsEither = [...tidsEither.values()];
			shuffle(shuffledTidsEither);

			const tidsDoneIndexesByLevel: Record<
				(typeof LEVELS)[number],
				Record<number, number[]>
			> = {
				div: {},
				conf: {},
				other: {},
			};

			// This can differ even for teams in the same division, because if numGamesLevel*numTeams is odd, somebody gets an extra game at some other level
			const maxHomeOrAway = (tid: number, level: (typeof LEVELS)[number]) => {
				// Use scheduleCounts rather than scheduleCounts2 because scheduleCounts2 gets mutated in the tidsEither for loop and is inconsistent when this is called (game removed from either before placed in home/away)
				const numGamesAtLevel =
					scheduleCounts[tid]![level].away +
					scheduleCounts[tid]![level].home +
					scheduleCounts[tid]![level].either;

				// If it's an odd number of games, round up to allow extra home/away game
				return Math.ceil(numGamesAtLevel / 2);
			};

			for (const [tid0, tid1] of shuffledTidsEither) {
				const t0 = teamsByTid[tid0]!;
				const t1 = teamsByTid[tid1]!;

				const level = getLevel(t0, t1);

				scheduleCounts2[tid0]![level].either -= 1;
				scheduleCounts2[tid1]![level].either -= 1;

				const getHomeMinCutoffDiffs = () => {
					const cutoffDiff = (tid: number, homeAway: "home" | "away") =>
						maxHomeOrAway(tid, level) - scheduleCounts2[tid]![level][homeAway];
					const cutoffDiffs = [
						{
							home: cutoffDiff(tid0, "home"),
							away: cutoffDiff(tid0, "away"),
						},
						{
							home: cutoffDiff(tid1, "home"),
							away: cutoffDiff(tid1, "away"),
						},
					] as const;
					// console.log('cutoffDiffs', cutoffDiffs, [tid0, tid1], scheduleCounts2[tid0][level].home, scheduleCounts2[tid0][level].away, scheduleCounts2[tid1][level].home, scheduleCounts2[tid1][level].away)
					/*[0, 1].map(i => {
						if (cutoffDiffs[i].home === 0 && cutoffDiffs[i].away === 0) {
							const tid = i === 0 ? tid0 : tid1;
							console.log([tid0, tid1], "No games left for team", tid, scheduleCounts2[tid])
						}
					});*/

					// Should we first try making tid0 or tid1 home? Whichever has someone closest to the cutoff
					return [
						Math.min(cutoffDiffs[0].home, cutoffDiffs[1].away),
						Math.min(cutoffDiffs[1].home, cutoffDiffs[0].away),
					] as const;
				};

				let homeMinCutoffDiffs = getHomeMinCutoffDiffs();

				if (homeMinCutoffDiffs[0] === 0 && homeMinCutoffDiffs[1] === 0) {
					// console.log(iteration2all, `${tidsDone.length} / ${shuffledTidsEither.length}`, level, homeMinCutoffDiffs);

					// Try swapping a past matchup, if that is valid
					let swapped = false;
					for (const tid of [tid0, tid1]) {
						if (tidsDoneIndexesByLevel[level][tid] && !swapped) {
							for (const tidsDoneIndex of tidsDoneIndexesByLevel[level][tid]) {
								const matchup = tidsDone[tidsDoneIndex]!;

								// Skip if it's the same two teams, cause reversing that won't help
								if (
									(matchup[0] === tid0 && matchup[1] === tid1) ||
									(matchup[1] === tid0 && matchup[0] === tid1)
								) {
									continue;
								}

								// Will both teams still be valid if we swap?
								if (
									maxHomeOrAway(matchup[0], level) >
										scheduleCounts2[matchup[0]]![level].away &&
									maxHomeOrAway(matchup[1], level) >
										scheduleCounts2[matchup[1]]![level].home
								) {
									// console.log('before', scheduleCounts2[matchup[0]][level].home, scheduleCounts2[matchup[0]][level].away, scheduleCounts2[matchup[1]][level].home, scheduleCounts2[matchup[1]][level].away)
									scheduleCounts2[matchup[0]]![level].home -= 1;
									scheduleCounts2[matchup[0]]![level].away += 1;
									scheduleCounts2[matchup[1]]![level].home += 1;
									scheduleCounts2[matchup[1]]![level].away -= 1;
									// console.log('after', scheduleCounts2[matchup[0]][level].home, scheduleCounts2[matchup[0]][level].away, scheduleCounts2[matchup[1]][level].home, scheduleCounts2[matchup[1]][level].away)

									matchup.reverse();

									homeMinCutoffDiffs = getHomeMinCutoffDiffs();

									swapped = true;
									break;
								}
							}
						}
					}

					if (!swapped) {
						// Failed to make matchups, try again
						continue MAIN_LOOP_2;
					}
				}

				if (homeMinCutoffDiffs[0] === 0 && homeMinCutoffDiffs[1] === 0) {
					// console.log('iteration2', iteration2);
					// This should only happen if one of the teams is already at the limit for both home and away games, which should not happen
					throw new Error("Should never happen");
				} else if (homeMinCutoffDiffs[0] > homeMinCutoffDiffs[1]) {
					// tid0 home
					tidsDone.push([tid0, tid1]);
					scheduleCounts2[tid0]![level].home += 1;
					scheduleCounts2[tid1]![level].away += 1;
				} else {
					// tid1 home
					tidsDone.push([tid1, tid0]);
					scheduleCounts2[tid1]![level].home += 1;
					scheduleCounts2[tid0]![level].away += 1;
				}

				// Track in tidsDoneIndexesByLevel
				for (const tid of [tid0, tid1]) {
					if (!tidsDoneIndexesByLevel[level][tid]) {
						tidsDoneIndexesByLevel[level][tid] = [];
					}
					tidsDoneIndexesByLevel[level][tid].push(tidsDone.length - 1);
				}
			}

			// console.log('iteration counts', iteration1, iteration2, iteration2all);
			return [...tidsDoneTwoExcess, ...tidsDone];
		}
	}

	// No valid schedule found
	// console.log('iteration counts', iteration1, iteration2all);
	if (iteration2all === 0) {
		return "Failed to find valid matchups between teams.";
	}

	return "Failed to find valid home/away assignments.";
};

const newScheduleGood = (
	teams: MyTeam[],
	settings: NewScheduleGoodSettings,
	ignoreNumGamesDivConf: boolean = false,
): [number, number][] | string => {
	const teamsGroupedByDid = groupTeamsByDid(
		teams,
		settings,
		ignoreNumGamesDivConf,
	);

	const numGamesTargetsByDid = getNumGamesTargetsByDid(
		teams.length,
		teamsGroupedByDid,
		settings,
		ignoreNumGamesDivConf,
	);
	if (typeof numGamesTargetsByDid === "string") {
		return numGamesTargetsByDid;
	}

	const scheduleCounts = initScheduleCounts(teams);

	const tidsDone: [number, number][] = []; // tid_home, tid_away

	// home/away not yet set, add to tids later
	const tidsEither = new TidsEither();

	// Used to track if we've already seen a matchup between two teams, in which case we schedule an "either" game
	const tidsEitherTemp = new TidsEither();

	// Make all the required matchups (perTeam)
	for (const t of teams) {
		const teamsGrouped = teamsGroupedByDid[t.seasonAttrs.did]!;
		const numGamesTargets = numGamesTargetsByDid[t.seasonAttrs.did]!;

		for (const level of LEVELS) {
			const group = teamsGrouped[level];

			for (const t2 of group) {
				if (t.tid === t2.tid) {
					continue;
				}

				// Record home games, away games will be handled by t2
				const numHome = Math.floor(numGamesTargets.perTeam[level] / 2);
				for (let i = 0; i < numHome; i++) {
					tidsDone.push([t.tid, t2.tid]);
					scheduleCounts[t.tid]![level].home += 1;
					scheduleCounts[t2.tid]![level].away += 1;
				}

				// Record either games only when wanted by both teams (always happens if divs/confs are even, but otherwise probably won't)
				if (numGamesTargets.perTeam[level] % 2) {
					if (tidsEitherTemp.has(t.tid, t2.tid)) {
						tidsEitherTemp.remove(t.tid, t2.tid);
						tidsEither.add(t.tid, t2.tid);
						scheduleCounts[t.tid]![level].either += 1;
						scheduleCounts[t2.tid]![level].either += 1;
					} else {
						tidsEitherTemp.add(t.tid, t2.tid);
					}
				}
			}
		}
	}

	/*console.log("teamsGroupedByDid", teamsGroupedByDid);
	console.log("numGamesTargetsByDid", numGamesTargetsByDid);
	console.log("scheduleCounts", scheduleCounts);
	console.log("tidsDone", tidsDone);
	console.log("tidsEither", tidsEither.values());
	console.table(Object.entries(scheduleCounts).map(([tid, row]) => {
		const did = (teams as any)[tid].seasonAttrs.did;
		const numGamesFixed = row.conf.away + row.conf.home + row.conf.either + row.div.away + row.div.home + row.div.either + row.other.away + row.other.home + row.other.either;
		const numGamesTargets = numGamesTargetsByDid[did]!.excess;
		const numExcessGames = numGamesTargets.div + numGamesTargets.conf + numGamesTargets.other
		return {tid, numGamesFixed, numExcessGames, numGames: numGamesFixed + numExcessGames, row};
	}));*/

	// Everything above is deterministic, but below is where randomness is introduced
	const tidsDone2 = finalize({
		ignoreNumGamesDivConf,
		numGamesTargetsByDid,
		settings,
		teams,
		teamsGroupedByDid,
		scheduleCounts,
		tidsEither,
	});

	if (typeof tidsDone2 === "string") {
		return tidsDone2;
	}

	const tids = [...tidsDone, ...tidsDone2];
	// console.log("tids", tids);
	return tids;
};

const pairKeyOf = (left: number, right: number) =>
	left < right ? `${left}-${right}` : `${right}-${left}`;

// The week layout cannot place a team that already has 13 or more games.
// Drop the extra games, protected games last, so the phase change can finish.
const trimToSeasonLength = (
	matchups: readonly [number, number][],
	capFor: (tid: number) => number,
	keep: ReadonlySet<string>,
): [number, number][] => {
	const games: [number, number][] = [];
	const seen = new Set<string>();
	for (const [home, away] of matchups) {
		if (home === away) {
			continue;
		}
		const key = pairKeyOf(home, away);
		if (seen.has(key)) {
			continue;
		}
		seen.add(key);
		games.push([home, away]);
	}
	const opponents = new Map<number, Set<number>>();
	const link = (left: number, right: number) => {
		const mates = opponents.get(left) ?? new Set<number>();
		mates.add(right);
		opponents.set(left, mates);
	};
	for (const [home, away] of games) {
		link(home, away);
		link(away, home);
	}
	const over = (tid: number) => (opponents.get(tid)?.size ?? 0) > capFor(tid);
	let guard = games.length;
	while (guard > 0) {
		guard -= 1;
		let index = -1;
		let protectedIndex = -1;
		for (let i = games.length - 1; i >= 0; i--) {
			const game = games[i];
			if (game === undefined) {
				continue;
			}
			const [home, away] = game;
			if (!over(home) && !over(away)) {
				continue;
			}
			if (keep.has(pairKeyOf(home, away))) {
				protectedIndex = i;
				continue;
			}
			index = i;
			if (over(home) && over(away)) {
				break;
			}
		}
		const removeAt = index >= 0 ? index : protectedIndex;
		if (removeAt < 0) {
			break;
		}
		const removed = games.splice(removeAt, 1)[0];
		if (removed === undefined) {
			break;
		}
		opponents.get(removed[0])?.delete(removed[1]);
		opponents.get(removed[1])?.delete(removed[0]);
	}
	return games;
};

const generateCollegiateSchedule = (
	teams: MyTeam[],
	fcsCids: Set<number>,
	locked: readonly OocContract[] = [],
	recentMeetings?: ReadonlyMap<string, number>,
): {
	matchups: [number, number][];
	protectedPairs: Set<string>;
	flexMatchups: [number, number][];
} => {
	const fbsTeams = teams.filter((t) => !fcsCids.has(t.seasonAttrs.cid));
	const fcsTeams = teams.filter((t) => fcsCids.has(t.seasonAttrs.cid));

	const matches: [number, number][] = [];

	const allConfs = Array.from(new Set(teams.map((t) => t.seasonAttrs.cid)));

	const adj = new Map<number, Set<number>>();
	for (const t of teams) {
		adj.set(t.tid, new Set<number>());
	}

	const weekZeroKey = (a: number, b: number) =>
		a < b ? `${a}-${b}` : `${b}-${a}`;
	const weekZeroPairs = new Set<string>();
	for (const contract of locked) {
		if (
			contract.season === g.get("season") &&
			contract.week === 0 &&
			contract.cancelled !== true
		) {
			weekZeroPairs.add(weekZeroKey(contract.homeTid, contract.awayTid));
		}
	}
	const playingWeekZero = (a: number, b: number) =>
		weekZeroPairs.has(weekZeroKey(a, b));

	const addMatch = (u: number, v: number) => {
		if (playingWeekZero(u, v)) {
			return;
		}
		adj.get(u)!.add(v);
		adj.get(v)!.add(u);
		matches.push([u, v]);
	};

	const regionOf = (team: MyTeam) =>
		serviceAcademyRegion(team.tid, team.region);
	const isArmyNavy = (a: MyTeam, b: MyTeam) => {
		const left = regionOf(a);
		const right = regionOf(b);
		return (
			(left === "Army" && right === "Navy") ||
			(left === "Navy" && right === "Army")
		);
	};

	const confByCid = new Map<number, Conf | undefined>();
	for (const cid of allConfs) {
		confByCid.set(cid, resolveCollegiateConf(cid));
	}

	const season = g.get("season");
	// Three seasons of results are enough for a 2-year cycle when the open
	// dates cover the league, and a 3-year cycle when they do not. A slate
	// that still cannot cover everyone, such as Sun Belt cross-division,
	// just keeps taking the longest gap.
	const meetingGap = (left: number, right: number) => {
		if (!recentMeetings) {
			return 0;
		}
		const key = left < right ? `${left}-${right}` : `${right}-${left}`;
		const last = recentMeetings.get(key);
		if (last === undefined) {
			return 99;
		}
		return Math.max(0, season - last);
	};

	const flexMatchups: [number, number][] = [];
	const flexTids = new Set<number>();
	const teamsByCid = Map.groupBy(teams, (team) => team.seasonAttrs.cid);
	if (isSport("football")) {
		for (const [cid, confTeams] of teamsByCid) {
			const conf = confByCid.get(cid);
			const policy = Object.hasOwn(g, "collegiateConferencePolicies")
				? g.get("collegiateConferencePolicies")?.[cid]
				: undefined;
			const spec = getCollegiateConferenceScheduleSpec(conf?.name, policy);
			if (!isPac12FlexSlate(conf?.name, confTeams.length, spec.games)) {
				continue;
			}
			const abbrevToTid = new Map<string, number>();
			for (const team of confTeams) {
				const abbrev = abbrevOf(team);
				if (abbrev !== undefined) {
					abbrevToTid.set(abbrev, team.tid);
				}
			}
			const seeded = seedPac12FlexGames(abbrevToTid);
			if (seeded === undefined) {
				continue;
			}
			flexMatchups.push(...seeded);
			for (const tid of seeded.flat()) {
				flexTids.add(tid);
			}
		}
	}
	const gameCap = (tid: number) =>
		COLLEGIATE_REGULAR_SEASON_GAMES - (flexTids.has(tid) ? 1 : 0);

	for (const cid of allConfs) {
		const confTeams = teams.filter((t) => t.seasonAttrs.cid === cid);
		if (confTeams.length <= 1) {
			continue;
		}

		const conf = confByCid.get(cid);
		const policy = g.get("collegiateConferencePolicies")?.[cid];
		const spec = getCollegiateConferenceScheduleSpec(conf?.name, policy);
		const ordered = [...confTeams].sort((a, b) => a.tid - b.tid);
		const baseTarget = conferenceGameTarget(spec, ordered.length);
		const targetsByIndex = conferenceGameTargetsByIndex(
			baseTarget,
			ordered.length,
			season,
		);
		const targets = new Map<number, number>();
		for (const [i, t] of ordered.entries()) {
			targets.set(t.tid, targetsByIndex[i] ?? 0);
		}

		const tidByAbbrev = new Map<string, number>();
		for (const t of confTeams) {
			const abbrev = abbrevOf(t);
			if (abbrev !== undefined) {
				tidByAbbrev.set(abbrev, t.tid);
			}
		}
		for (const [left, right] of requiredAbbrevPairs(spec)) {
			const u = tidByAbbrev.get(left);
			const v = tidByAbbrev.get(right);
			if (u === undefined || v === undefined || u === v) {
				continue;
			}
			if (adj.get(u)!.has(v)) {
				continue;
			}
			addMatch(u, v);
		}
		for (const t of confTeams) {
			const played = adj.get(t.tid)!.size;
			if (played > (targets.get(t.tid) ?? 0)) {
				targets.set(t.tid, played);
			}
		}

		const remaining = (tid: number, tempAdj: Map<number, Set<number>>) =>
			(targets.get(tid) ?? 0) -
			adj.get(tid)!.size -
			(tempAdj.get(tid)?.size ?? 0);

		let success = false;
		for (let attempt = 0; attempt < 2000; attempt++) {
			const tempAdj = new Map<number, Set<number>>();
			for (const t of confTeams) {
				tempAdj.set(t.tid, new Set<number>());
			}

			let failed = false;
			while (true) {
				let bestGap = -1;
				let maxDeg = 0;
				let uT: MyTeam | undefined;
				for (const t of confTeams) {
					const deg = remaining(t.tid, tempAdj);
					if (deg <= 0) {
						continue;
					}
					let gap = 0;
					for (const other of confTeams) {
						if (other.tid === t.tid) {
							continue;
						}
						if (remaining(other.tid, tempAdj) <= 0) {
							continue;
						}
						if (
							adj.get(t.tid)!.has(other.tid) ||
							tempAdj.get(t.tid)!.has(other.tid)
						) {
							continue;
						}
						if (isArmyNavy(t, other)) {
							continue;
						}
						gap = Math.max(gap, meetingGap(t.tid, other.tid));
					}
					if (gap > bestGap || (gap === bestGap && deg > maxDeg)) {
						bestGap = gap;
						maxDeg = deg;
						uT = t;
					}
				}

				if (maxDeg === 0 || uT === undefined) {
					break;
				}

				const u = uT.tid;
				const candidates: MyTeam[] = [];
				for (const t of confTeams) {
					if (t.tid === u) {
						continue;
					}
					if (remaining(t.tid, tempAdj) <= 0) {
						continue;
					}
					if (adj.get(u)!.has(t.tid) || tempAdj.get(u)!.has(t.tid)) {
						continue;
					}
					if (isArmyNavy(uT, t)) {
						continue;
					}
					candidates.push(t);
				}

				if (candidates.length === 0) {
					failed = true;
					break;
				}

				shuffle(candidates);
				candidates.sort((a, b) => {
					const gap = meetingGap(u, b.tid) - meetingGap(u, a.tid);
					if (gap !== 0) {
						return gap;
					}
					return remaining(b.tid, tempAdj) - remaining(a.tid, tempAdj);
				});
				const v = candidates[0]!.tid;
				tempAdj.get(u)!.add(v);
				tempAdj.get(v)!.add(u);
			}

			if (!failed) {
				for (const t of confTeams) {
					for (const v of tempAdj.get(t.tid)!) {
						if (t.tid < v) {
							addMatch(t.tid, v);
						}
					}
				}
				success = true;
				break;
			}
		}

		if (!success) {
			let guard = 0;
			while (guard < confTeams.length * confTeams.length) {
				guard += 1;
				let best: { left: number; right: number; gap: number } | undefined;
				for (const left of confTeams) {
					if (adj.get(left.tid)!.size >= (targets.get(left.tid) ?? 0)) {
						continue;
					}
					for (const right of confTeams) {
						if (right.tid <= left.tid) {
							continue;
						}
						if (adj.get(right.tid)!.size >= (targets.get(right.tid) ?? 0)) {
							continue;
						}
						if (adj.get(left.tid)!.has(right.tid) || isArmyNavy(left, right)) {
							continue;
						}
						const gap = meetingGap(left.tid, right.tid);
						if (best === undefined || gap > best.gap) {
							best = { left: left.tid, right: right.tid, gap };
						}
					}
				}
				if (best === undefined) {
					break;
				}
				addMatch(best.left, best.right);
			}
		}
	}

	const abbrevToTeam = new Map<string, MyTeam>();
	for (const team of teams) {
		const abbrev = abbrevOf(team);
		if (abbrev !== undefined) {
			abbrevToTeam.set(abbrev, team);
		}
	}
	const protectedPairs = new Set<string>();
	const remember = (left: number, right: number) => {
		protectedPairs.add(left < right ? `${left}-${right}` : `${right}-${left}`);
	};
	const addIfRoom = (left: MyTeam, right: MyTeam, force: boolean) => {
		if (left.tid === right.tid || adj.get(left.tid)!.has(right.tid)) {
			remember(left.tid, right.tid);
			return;
		}
		if (playingWeekZero(left.tid, right.tid)) {
			return;
		}
		if (isArmyNavy(left, right)) {
			return;
		}
		if (
			!force &&
			(adj.get(left.tid)!.size >= gameCap(left.tid) ||
				adj.get(right.tid)!.size >= gameCap(right.tid))
		) {
			return;
		}
		addMatch(left.tid, right.tid);
		remember(left.tid, right.tid);
	};
	const teamByTid = new Map(teams.map((team) => [team.tid, team]));
	for (const contract of locked) {
		if (contract.season !== season || contract.week === 0) {
			continue;
		}
		const home = teamByTid.get(contract.homeTid);
		const away = teamByTid.get(contract.awayTid);
		if (home && away) {
			addIfRoom(home, away, false);
		}
	}
	for (const [leftAbbrev, rightAbbrev] of STANDING_RIVALRIES) {
		const left = abbrevToTeam.get(leftAbbrev);
		const right = abbrevToTeam.get(rightAbbrev);
		if (left && right) {
			addIfRoom(left, right, false);
		}
	}
	const notreDame = abbrevToTeam.get("ND");
	if (notreDame) {
		const accAbbrevs = teams.flatMap((team) => {
			if (confByCid.get(team.seasonAttrs.cid)?.name !== "ACC") {
				return [];
			}
			const abbrev = abbrevOf(team);
			return abbrev ? [abbrev] : [];
		});
		for (const abbrev of notreDameAccSlice(accAbbrevs, season)) {
			const opponent = abbrevToTeam.get(abbrev);
			if (opponent) {
				addIfRoom(notreDame, opponent, false);
			}
		}
	}

	const isPowerOpponent = (team: MyTeam, opponent: MyTeam) => {
		if (team.tid === opponent.tid) {
			return false;
		}
		if (team.seasonAttrs.cid === opponent.seasonAttrs.cid) {
			return false;
		}
		if (abbrevOf(opponent) === "ND") {
			return true;
		}
		return confByCid.get(opponent.seasonAttrs.cid)?.collegiateTier === "P4";
	};

	const powerNeed = new Map<number, number>();
	for (const t of teams) {
		const spec = getCollegiateConferenceScheduleSpec(
			confByCid.get(t.seasonAttrs.cid)?.name,
		);
		if (spec.minimumPowerGames === undefined) {
			continue;
		}
		const ownConferenceIsPower =
			confByCid.get(t.seasonAttrs.cid)?.collegiateTier === "P4";
		const powerGames = ownConferenceIsPower ? adj.get(t.tid)!.size : 0;
		const need = spec.minimumPowerGames - powerGames;
		if (need > 0) {
			powerNeed.set(t.tid, need);
		}
	}

	if (powerNeed.size > 0) {
		const openSlots = (tid: number, extra: Map<number, Set<number>>) =>
			gameCap(tid) - adj.get(tid)!.size - (extra.get(tid)?.size ?? 0);

		let scheduled: [number, number][] = [];
		let bestUnmet = Infinity;

		for (let attempt = 0; attempt < 100; attempt++) {
			const need = new Map(powerNeed);
			const extra = new Map<number, Set<number>>();
			for (const t of teams) {
				extra.set(t.tid, new Set<number>());
			}
			const pairs: [number, number][] = [];
			const skipped = new Set<number>();

			while (true) {
				const needy = teams.filter(
					(t) =>
						(need.get(t.tid) ?? 0) > 0 &&
						openSlots(t.tid, extra) > 0 &&
						!skipped.has(t.tid),
				);
				if (needy.length === 0) {
					break;
				}

				shuffle(needy);
				needy.sort(
					(a, b) =>
						(need.get(b.tid) ?? 0) - (need.get(a.tid) ?? 0) ||
						openSlots(b.tid, extra) - openSlots(a.tid, extra),
				);

				let paired = false;
				for (const uT of needy) {
					const u = uT.tid;
					const candidates = teams.filter((t) => {
						if (t.tid === u) {
							return false;
						}
						if (openSlots(t.tid, extra) <= 0) {
							return false;
						}
						if (
							adj.get(u)!.has(t.tid) ||
							extra.get(u)!.has(t.tid) ||
							playingWeekZero(u, t.tid)
						) {
							return false;
						}
						return isPowerOpponent(uT, t);
					});
					if (candidates.length === 0) {
						skipped.add(u);
						continue;
					}
					shuffle(candidates);
					candidates.sort(
						(a, b) => (need.get(b.tid) ?? 0) - (need.get(a.tid) ?? 0),
					);
					const vT = candidates[0]!;
					const v = vT.tid;
					extra.get(u)!.add(v);
					extra.get(v)!.add(u);
					pairs.push([u, v]);
					if (isPowerOpponent(uT, vT)) {
						need.set(u, (need.get(u) ?? 0) - 1);
					}
					if (isPowerOpponent(vT, uT)) {
						need.set(v, Math.max(0, (need.get(v) ?? 0) - 1));
					}
					paired = true;
					break;
				}
				if (!paired) {
					break;
				}
			}

			const unmet = Array.from(need.values()).reduce(
				(sum, value) => sum + Math.max(0, value),
				0,
			);
			if (unmet < bestUnmet) {
				bestUnmet = unmet;
				scheduled = pairs;
			}
			if (unmet === 0) {
				break;
			}
		}

		for (const [u, v] of scheduled) {
			if (playingWeekZero(u, v) || adj.get(u)!.has(v)) {
				continue;
			}
			addMatch(u, v);
		}
	}

	// Pair FBS and FCS teams for exactly one cross-subdivision non-conference game. Every team plays
	// an even number of games, so pairing an odd number of teams within a subdivision leaves an odd
	// number of open slots there, which the remaining non-conference games can never fill exactly.
	const alreadyPlaysFcs = (tid: number) => {
		for (const opponent of adj.get(tid) ?? []) {
			const other = teamByTid.get(opponent);
			if (
				other &&
				fcsCids.has(other.seasonAttrs.cid) !==
					fcsCids.has(teamByTid.get(tid)!.seasonAttrs.cid)
			) {
				return true;
			}
		}
		return false;
	};
	const shuffledFbs = [...fbsTeams].filter(
		(t) => adj.get(t.tid)!.size < gameCap(t.tid) && !alreadyPlaysFcs(t.tid),
	);
	shuffle(shuffledFbs);
	const shuffledFcs = [...fcsTeams].filter(
		(t) => adj.get(t.tid)!.size < gameCap(t.tid) && !alreadyPlaysFcs(t.tid),
	);
	shuffle(shuffledFcs);
	const maxPairs = Math.min(shuffledFbs.length, shuffledFcs.length);
	const numPairs = maxPairs - (maxPairs % 2);
	for (let i = 0; i < numPairs; i++) {
		const homeTid = shuffledFbs[i]!.tid;
		const awayTid = shuffledFcs[i]!.tid;
		if (playingWeekZero(homeTid, awayTid)) {
			continue;
		}
		addMatch(homeTid, awayTid);
	}

	const solveNonConfForSubdivision = (subTeams: MyTeam[]) => {
		if (subTeams.length <= 1) {
			return;
		}

		let success = false;
		for (let attempt = 0; attempt < 500; attempt++) {
			const tempMatches: [number, number][] = [];
			const tempAdj = new Map<number, Set<number>>();
			for (const t of subTeams) {
				tempAdj.set(t.tid, new Set<number>());
			}

			const degRemaining = new Map<number, number>();
			for (const t of subTeams) {
				const confGames = adj.get(t.tid)!.size;
				degRemaining.set(t.tid, gameCap(t.tid) - confGames);
			}

			let failed = false;
			while (true) {
				let maxDeg = 0;
				let uT: MyTeam | null = null;
				for (const t of subTeams) {
					const deg = degRemaining.get(t.tid)!;
					if (deg > maxDeg) {
						maxDeg = deg;
						uT = t;
					}
				}

				if (maxDeg === 0) {
					break;
				}

				const u = uT!.tid;
				const uCid = uT!.seasonAttrs.cid;

				const candidates: MyTeam[] = [];
				for (const t of subTeams) {
					if (t.tid === u) {
						continue;
					}
					if (t.seasonAttrs.cid === uCid) {
						continue;
					}
					if (degRemaining.get(t.tid)! <= 0) {
						continue;
					}
					if (
						adj.get(u)!.has(t.tid) ||
						tempAdj.get(u)!.has(t.tid) ||
						playingWeekZero(u, t.tid)
					) {
						continue;
					}
					candidates.push(t);
				}

				if (candidates.length === 0) {
					failed = true;
					break;
				}

				shuffle(candidates);
				candidates.sort(
					(a, b) => degRemaining.get(b.tid)! - degRemaining.get(a.tid)!,
				);
				const vT = candidates[0]!;
				const v = vT.tid;

				tempAdj.get(u)!.add(v);
				tempAdj.get(v)!.add(u);
				degRemaining.set(u, degRemaining.get(u)! - 1);
				degRemaining.set(v, degRemaining.get(v)! - 1);
				tempMatches.push([u, v]);
			}

			if (!failed) {
				for (const [u, v] of tempMatches) {
					addMatch(u, v);
				}
				success = true;
				break;
			}
		}

		if (!success) {
			for (let i = 0; i < subTeams.length; i++) {
				for (let j = i + 1; j < subTeams.length; j++) {
					const uT = subTeams[i]!;
					const vT = subTeams[j]!;
					if (uT.seasonAttrs.cid === vT.seasonAttrs.cid) {
						continue;
					}
					const u = uT.tid;
					const v = vT.tid;
					const uTotal = adj.get(u)!.size;
					const vTotal = adj.get(v)!.size;
					if (
						uTotal < gameCap(u) &&
						vTotal < gameCap(v) &&
						!adj.get(u)!.has(v) &&
						!playingWeekZero(u, v)
					) {
						addMatch(u, v);
					}
				}
			}
		}
	};

	solveNonConfForSubdivision(fbsTeams);
	solveNonConfForSubdivision(fcsTeams);

	const finalMatches = isSport("football")
		? applyServiceAcademyRegularSeason(
				matches,
				new Map(
					teams.flatMap((team) => {
						const region = serviceAcademyRegion(team.tid, team.region);
						return region ? [[team.tid, region] as const] : [];
					}),
				),
				season,
				new Map(teams.map((team) => [team.tid, team.seasonAttrs.cid])),
				protectedPairs,
			)
		: matches;
	const cappedMatches = trimToSeasonLength(
		finalMatches,
		gameCap,
		protectedPairs,
	);

	const conferenceGames = new Map<number, number>();
	for (const [left, right] of cappedMatches) {
		const a = teamByTid.get(left);
		const b = teamByTid.get(right);
		if (a && b && a.seasonAttrs.cid === b.seasonAttrs.cid) {
			conferenceGames.set(left, (conferenceGames.get(left) ?? 0) + 1);
			conferenceGames.set(right, (conferenceGames.get(right) ?? 0) + 1);
		}
	}
	const neutralSchools = new Set<number>();
	const academyLocked: {
		homeTid: number;
		awayTid: number;
		neutral: boolean;
	}[] = [];
	for (const [left, right] of cappedMatches) {
		const a = teamByTid.get(left);
		const b = teamByTid.get(right);
		if (!a || !b) {
			continue;
		}
		if (isSport("football")) {
			const leftRegion = serviceAcademyRegion(a.tid, a.region);
			const rightRegion = serviceAcademyRegion(b.tid, b.region);
			if (
				(leftRegion === "Air Force" &&
					(rightRegion === "Army" || rightRegion === "Navy")) ||
				(rightRegion === "Air Force" &&
					(leftRegion === "Army" || leftRegion === "Navy"))
			) {
				academyLocked.push({ homeTid: left, awayTid: right, neutral: false });
			}
		}
		if (a.seasonAttrs.cid !== b.seasonAttrs.cid) {
			continue;
		}
		const leftAbbrev = abbrevOf(a);
		const rightAbbrev = abbrevOf(b);
		if (
			leftAbbrev &&
			rightAbbrev &&
			isNeutralConferencePair(leftAbbrev, rightAbbrev)
		) {
			neutralSchools.add(a.tid);
			neutralSchools.add(b.tid);
		}
	}
	const flexHomes = new Map<number, number>();
	for (const [homeTid] of flexMatchups) {
		flexHomes.set(homeTid, (flexHomes.get(homeTid) ?? 0) + 1);
	}
	const directed = assignCollegiateHomes(
		cappedMatches.map(([a, b]) => ({ a, b })),
		teams.map((team) => ({
			tid: team.tid,
			abbrev: abbrevOf(team) ?? "",
			cid: team.seasonAttrs.cid,
			conferenceGames: conferenceGames.get(team.tid) ?? 0,
			neutralConference: neutralSchools.has(team.tid),
		})),
		season,
		[
			...locked
				.filter((contract) => contract.season === season && contract.week !== 0)
				.map((contract) => ({
					homeTid: contract.homeTid,
					awayTid: contract.awayTid,
					neutral: contract.site === "neutral",
				})),
			...academyLocked,
		],
		flexHomes,
	);

	return {
		matchups: directed.map(
			(game) => [game.homeTid, game.awayTid] as [number, number],
		),
		protectedPairs,
		flexMatchups,
	};
};

const newSchedule = (
	teams: MyTeam[],
	settingsInput?: NewScheduleGoodSettings,
	locked: readonly OocContract[] = [],
	recentMeetings?: ReadonlyMap<string, number>,
) => {
	if (Object.hasOwn(g, "collegiateMode") && g.get("collegiateMode")) {
		const random = Math.random;
		try {
			let lastError: unknown;
			// The first draw keeps the historical seed. Later draws exist so one
			// opponent list that cannot be placed on 13 Saturdays does not stop the phase.
			for (let attempt = 0; attempt < 6; attempt++) {
				Math.random = makeSeededRandom(
					(g.get("season") * 9973 + teams.length * 17 + attempt * 104729) >>> 0,
				);
				try {
					const fcsCids = getFcsCids(g.get("confs"));
					const generated = generateCollegiateSchedule(
						teams,
						fcsCids,
						locked,
						recentMeetings,
					);
					let tids = generated.matchups;
					if (isSport("football")) {
						const fcsTids = new Set(
							teams
								.filter((team) => fcsCids.has(team.seasonAttrs.cid))
								.map((team) => team.tid),
						);
						const rivalryPairs = new Set<string>();
						const seenCids = new Set<number>();
						for (const team of teams) {
							const cid = team.seasonAttrs.cid;
							if (seenCids.has(cid)) {
								continue;
							}
							seenCids.add(cid);
							const abbrevToTid = new Map<string, number>();
							for (const mate of teams) {
								if (mate.seasonAttrs.cid !== cid) {
									continue;
								}
								const abbrev = abbrevOf(mate);
								if (abbrev !== undefined) {
									abbrevToTid.set(abbrev, mate.tid);
								}
							}
							const spec = getCollegiateConferenceScheduleSpec(
								resolveCollegiateConf(cid)?.name,
							);
							for (const [left, right] of rivalryWeekAbbrevPairs(spec)) {
								const home = abbrevToTid.get(left);
								const away = abbrevToTid.get(right);
								if (home === undefined || away === undefined) {
									continue;
								}
								rivalryPairs.add(
									home < away ? `${home}-${away}` : `${away}-${home}`,
								);
							}
						}
						tids = groupCollegiateFootballWeeks(
							tids,
							fcsTids,
							rivalryPairs,
							generated.flexMatchups,
						);
					}

					return {
						tids,
						warning: undefined,
						flexKeys: generated.flexMatchups.map(([home, away]) =>
							home < away ? `${home}-${away}` : `${away}-${home}`,
						),
					};
				} catch (error) {
					lastError = error;
					const layoutMiss =
						error instanceof Error &&
						error.message.startsWith("Could not lay out");
					if (!layoutMiss || attempt === 5) {
						throw error;
					}
				}
			}
			throw lastError;
		} finally {
			Math.random = random;
		}
	}

	const settings = settingsInput ?? {
		divs: g.get("divs"),
		numGames: g.get("numGames"),
		numGamesConf: g.get("numGamesConf"),
		numGamesDiv: g.get("numGamesDiv"),
	};

	let tids;
	let warning: string | undefined;

	if (teams.length >= TOO_MANY_TEAMS_TOO_SLOW) {
		tids = newScheduleGood(teams, settings, true);

		if (!Object.hasOwn(g, "collegiateMode") || !g.get("collegiateMode")) {
			warning = "Too many teams to generate a good schedule.";
		}
	} else {
		tids = newScheduleGood(teams, settings);

		if (typeof tids === "string") {
			// console.log("FAILED FIRST TRY", tids)
			warning = tids;
			tids = newScheduleGood(teams, settings, true);
			// tids = [];
		}
	}

	if (typeof tids === "string") {
		throw new Error("newScheduleGood double fail");
	}

	// Extra check is for unit tests
	if (Object.hasOwn(g, "groupScheduleSeries") && g.get("groupScheduleSeries")) {
		// Group schedule into series
		tids = groupScheduleSeries(tids);
	} else if (__SPORT === "football") {
		// For football, ideally we'd have explicit bye weeks, but failing that we should at least make the schedule as compact as possible. Whereas the code below makes it only somewhat compact.
		tids = groupScheduleCompact(tids);
	} else {
		// Order the schedule so that it takes fewer days to play
		shuffle(tids);
		const days: [number, number][][] = [[]];
		const tidsInDays: number[][] = [[]];
		let jMax = 0;

		for (let i = 0; i < tids.length; i++) {
			let used = false;

			for (let j = 0; j <= jMax; j++) {
				if (
					!tidsInDays[j]!.includes(tids[i]![0]) &&
					!tidsInDays[j]!.includes(tids[i]![1])
				) {
					tidsInDays[j]!.push(tids[i]![0], tids[i]![1]);
					days[j]!.push(tids[i]!);
					used = true;
					break;
				}
			}

			if (!used) {
				days.push([tids[i]!]);
				tidsInDays.push([tids[i]![0], tids[i]![1]]);
				jMax += 1;
			}
		}

		// Otherwise the most dense days will be at the beginning and the least dense days will be at the end
		shuffle(days);

		tids = days.flat();
	}

	return {
		tids,
		warning,
		flexKeys: [] as string[],
	};
};

export default newSchedule;
