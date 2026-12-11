import { idb } from "../db/index.ts";
import { g } from "../util/index.ts";
import type { TeamFiltered } from "../../common/types.ts";
import { defineView, type ViewArgs } from "../util/defineView.ts";
import { player, team } from "../core/index.ts";
import { getTeamOdds, isTeamOddsAvailable } from "../core/team/getTeamOdds.ts";
import {
	NOT_REAL_POSITIONS,
	POSITIONS,
	RATINGS,
} from "../../common/constants.ts";
import hasTies from "../core/season/hasTies.ts";
import { getActualPlayThroughInjuries } from "../core/game/loadTeams.ts";
import {
	apScore,
	averageOpponentQuality,
	gamesForTeam,
	isResumeTier,
	recordWinPct,
} from "../../common/collegiateResume.ts";
import {
	getCollegiateSos,
	getOpponentTiersFromHeadToHead,
	getPowerRankingScore,
	type CollegiateSosTier,
} from "./powerRankingScore.ts";
import { PHASE } from "../../common/constants.ts";
import type { RouteParams } from "../../ui/router/types.ts";
import { validatePlayoffs, validateSeason } from "../util/processInputs.ts";
import type { CollegiateSubdivision } from "../../common/collegiateSubdivision.ts";
import { loadSubdivisionByTid } from "../util/collegiateSubdivision.ts";

const processInputs = (params: RouteParams<"powerRankings">) => {
	return {
		playoffs: validatePlayoffs(
			params.playoffs,
			g.get("phase") === PHASE.PLAYOFFS ? "playoffs" : "regularSeason",
		),
		season: validateSeason(params.season),
	};
};

const otherToRanks = (
	teams: {
		powerRankings: {
			other: Record<string, number>;
			otherCurrent: Record<string, number>;
		};
	}[],
) => {
	if (!teams[0]) {
		return;
	}

	for (const field of ["other", "otherCurrent"] as const) {
		for (const key of Object.keys(teams[0].powerRankings[field])) {
			const values = teams.map((t) => t.powerRankings[field][key]!);
			const sorted = values.toSorted((a, b) => b - a);
			const ranks = values.map((value) => sorted.indexOf(value) + 1);
			for (const [t, rank] of Iterator.zip([teams, ranks], {
				mode: "strict",
			})) {
				t.powerRankings[field][key] = rank;
			}
		}
	}
};

export const addPowerRankingsStuffToTeams = async <
	T extends TeamFiltered<
		["playThroughInjuries", "tid"],
		["lastTen"],
		["gp", "mov"],
		number
	>,
>(
	teams: T[],
	season: number,
	playoffs: "regularSeason" | "playoffs",
) => {
	const collegiateMode = g.get("collegiateMode");
	const useApPoll = collegiateMode && __SPORT === "football";
	const sosByTid = new Map<number, number>();
	const gamesByTid = new Map<number, ReturnType<typeof gamesForTeam>>();
	if (collegiateMode) {
		const headToHead = await idb.merged.headToHeads.get(season);
		if (headToHead) {
			const cacheTeams = await idb.cache.teams.getAll();
			const tierByTid = new Map<number, CollegiateSosTier | undefined>(
				cacheTeams.map((t) => [t.tid, t.collegiateTier]),
			);
			if (useApPoll) {
				const teamSeasons = await idb.merged.teamSeasons.getAll({ season });
				const winPctByTid = new Map(
					teamSeasons.map((row) => [row.tid, recordWinPct(row)]),
				);
				const lookup = (opponentTid: number) => {
					const tier = tierByTid.get(opponentTid);
					return {
						tier: isResumeTier(tier) ? tier : ("FCS" as const),
						winPct: winPctByTid.get(opponentTid) ?? 0,
					};
				};
				for (const t of teams) {
					const games = gamesForTeam(t.tid, headToHead.regularSeason, lookup);
					gamesByTid.set(t.tid, games);
					if (games.length > 0) {
						sosByTid.set(t.tid, averageOpponentQuality(games));
					}
				}
			} else {
				for (const t of teams) {
					const sos = getCollegiateSos(
						getOpponentTiersFromHeadToHead(t.tid, headToHead, tierByTid),
					);
					if (sos !== undefined) {
						sosByTid.set(t.tid, sos);
					}
				}
			}
		}
	}

	const currentSeason = g.get("season") === season;

	const formatOptions = {
		attrs: ["tid", "injury", "value", "age", "pid"],
		ratings: [
			"ovr",
			"pos",
			"ovrs",
			...(__SPORT === "basketball" ? RATINGS : []),
		],
		stats: ["season", "tid", "gp", "min"],
		season,
		showNoStats: currentSeason,
		showRookies: currentSeason,
		fuzz: true,
	} as const;
	const abbrevs = await player.loadAbbrevs(formatOptions);
	const formattersByTid = new Map(
		teams.map((t) => [
			t.tid,
			player.createFormatter({ ...formatOptions, tid: t.tid }, abbrevs),
		]),
	);

	// Read each player once and format them for every team they were on, rather than reading players separately for each team. In the current season, that's their current team. In past seasons, it's every team they have stats for that season.
	const rows = (
		await idb.merged.players.getAll(
			currentSeason ? { tid: [0, Infinity] } : { activeSeason: season },
			{
				map: (pRaw) => {
					const tids = currentSeason
						? [pRaw.tid]
						: new Set(
								pRaw.stats
									.filter((row) => row.season === season)
									.map((row) => row.tid),
							);

					const playerRows = [];
					for (const tid of tids) {
						const p = formattersByTid.get(tid)?.(pRaw);
						if (p) {
							playerRows.push({ tid, p });
						}
					}
					return playerRows;
				},
			},
		)
	).flat();
	const rowsByTid = Map.groupBy(rows, (row) => row.tid);

	// Calculate team ovr ratings
	const teamsWithRankings = teams.map((t) => {
		// Sorted by pid so ties in team.ovr are broken the same way regardless of which index the players were read from
		const teamPlayers = (rowsByTid.get(t.tid) ?? [])
			.map((row) => row.p)
			.sort((a, b) => a.pid - b.pid);

		const playThroughInjuries = getActualPlayThroughInjuries(t);

		const ovr = team.ovr(teamPlayers, {
			playoffs: playoffs === "playoffs",
		});
		const ovrCurrent = team.ovr(teamPlayers, {
			accountForInjuredPlayers: {
				numDaysInFuture: 0,
				playThroughInjuries,
			},
			playoffs: playoffs === "playoffs",
		});

		// Calculate score
		let winsLastTen = Number.parseInt(t.seasonAttrs.lastTen.split("-")[0]!);

		if (Number.isNaN(winsLastTen)) {
			winsLastTen = 0;
		}

		const collegiateSos = sosByTid.get(t.tid);
		const scheduledGames = g.get("numGames", season);
		const score = useApPoll
			? apScore({
					games: gamesByTid.get(t.tid) ?? [],
					ovr,
					gamesPlayed: t.stats.gp,
					scheduledGames,
				})
			: getPowerRankingScore({
					mov: t.stats.mov,
					gp: t.stats.gp,
					numGames: scheduledGames,
					ovr,
					winsLastTen,
					collegiateSos,
				});

		const other: Record<string, number> = {};
		const otherCurrent: Record<string, number> = {};
		if (__SPORT === "basketball") {
			for (const rating of RATINGS) {
				other[rating] = team.ovr(teamPlayers, {
					playoffs: playoffs === "playoffs",
					rating,
				});
				otherCurrent[rating] = team.ovr(teamPlayers, {
					accountForInjuredPlayers: {
						numDaysInFuture: 0,
						playThroughInjuries,
					},
					playoffs: playoffs === "playoffs",
					rating,
				});
			}
		} else {
			for (const pos of POSITIONS) {
				if (NOT_REAL_POSITIONS.has(pos)) {
					continue;
				}
				other[pos] = team.ovr(teamPlayers, {
					playoffs: playoffs === "playoffs",
					onlyPos: pos,
				});
				otherCurrent[pos] = team.ovr(teamPlayers, {
					accountForInjuredPlayers: {
						numDaysInFuture: 0,
						playThroughInjuries,
					},
					playoffs: playoffs === "playoffs",
					onlyPos: pos,
				});
			}
		}

		return {
			...t,
			powerRankings: {
				score,
				ovr,
				ovrCurrent,
				other,
				otherCurrent,
				avgAge: team.avgAge(teamPlayers),
				sos: collegiateSos,

				// Placeholder
				rank: -1,
			},
		};
	});

	const subdivisionByTid = await loadSubdivisionByTid();
	const teamsWithSubdivision = teamsWithRankings.map((team) => ({
		...team,
		subdivision: subdivisionByTid
			? (subdivisionByTid.get(team.tid) ?? ("fbs" as const))
			: undefined,
	}));

	assignPowerRankingRanks(teamsWithSubdivision, subdivisionByTid !== undefined);

	return teamsWithSubdivision;
};

export const assignPowerRankingRanks = <
	T extends {
		subdivision?: CollegiateSubdivision;
		powerRankings: {
			score: number;
			rank: number;
			other: Record<string, number>;
			otherCurrent: Record<string, number>;
		};
	},
>(
	teams: T[],
	split: boolean,
) => {
	const groups = split
		? [
				teams.filter((team) => team.subdivision !== "fcs"),
				teams.filter((team) => team.subdivision === "fcs"),
			]
		: [teams];

	for (const group of groups) {
		otherToRanks(group);
		group.sort((a, b) => b.powerRankings.score - a.powerRankings.score);
		for (const [i, team] of group.entries()) {
			team.powerRankings.rank = i + 1;
		}
	}
};

type Args = ViewArgs<typeof processInputs>;

// Both the rankings and the odds of the current season change when games are played or rosters change
const isCurrentSeasonChanged = ({ inputs: { season }, updateEvents }: Args) =>
	season === g.get("season") &&
	(updateEvents.has("gameSim") || updateEvents.has("playerMovement"));

const updateTeams = async (args: Args) => {
	const {
		inputs: { playoffs, season },
		prevInputs,
	} = args;
	if (
		isCurrentSeasonChanged(args) ||
		season !== prevInputs?.season ||
		playoffs !== prevInputs?.playoffs
	) {
		const teams = await team.getFormattedAll({
			attrs: ["tid", "playThroughInjuries"],
			seasonAttrs: [
				"won",
				"lost",
				"tied",
				"otl",
				"lastTen",
				"abbrev",
				"region",
				"name",
				"cid",
				"did",
				"imgURL",
				"imgURLSmall",
			],
			stats: ["gp", "mov", "pts", "oppPts"],
			season,
			showNoStats: true,
		});

		const teamsWithRankings = await addPowerRankingsStuffToTeams(
			teams,
			season,
			playoffs,
		);

		let ties = false;
		let otl = false;
		for (const t of teams) {
			if (t.seasonAttrs.tied > 0) {
				ties = true;
			}
			if (t.seasonAttrs.otl > 0) {
				otl = true;
			}
			if (ties && otl) {
				break;
			}
		}

		return {
			confs: g.get("confs", season),
			divs: g.get("divs", season),
			playoffs,
			season,
			teams: teamsWithRankings,
			ties: hasTies(season) || ties,
			otl: g.get("otl", season) || otl,
		};
	}
};

// Separate from updateTeams, because the odds don't depend on the playoffs input and they are slow to compute
const updateTeamOdds = async (args: Args) => {
	const {
		inputs: { season },
		prevInputs,
	} = args;
	if (isCurrentSeasonChanged(args) || season !== prevInputs?.season) {
		const teamOddsAvailable = isTeamOddsAvailable(season);
		return {
			teamOdds: teamOddsAvailable ? await getTeamOdds() : undefined,
			teamOddsAvailable,
		};
	}
};

export default defineView({
	id: "powerRankings",
	processInputs,
	load: async (args) => {
		return Object.assign(
			{},
			await updateTeams(args),
			await updateTeamOdds(args),
		);
	},
});
