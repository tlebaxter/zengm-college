import { getCollegiateAwardName } from "../../common/awardDisplayNames.ts";
import { formatPlayerAwardName } from "../../common/awards.ts";
import { officialBowlName } from "../../common/collegiateBowls2026.ts";
import { idb } from "../db/index.ts";
import { g, helpers } from "../util/index.ts";
import type { Player, PlayerAward, TeamSeason } from "../../common/types.ts";
import { defineView } from "../util/defineView.ts";
import { getBestPos } from "../core/player/checkJerseyNumberRetirement.ts";
import { bySport, isSport } from "../../common/sportFunctions.ts";
import addFirstNameShort from "../util/addFirstNameShort.ts";
import { groupByUnique, last } from "../../common/utils.ts";
import { getPlayoffsByConfBySeason } from "./frivolitiesTeamSeasons.ts";
import { DEFAULT_TEAM_COLORS } from "../../common/constants.ts";
import type { RouteParams } from "../../ui/router/types.ts";
import { validateTeam } from "../util/processInputs.ts";
import { player } from "../core/index.ts";
import {
	careerCountingLine,
	isProAlum,
	proCareerStats,
	type ProAlumniRow,
} from "../../common/proAlumni.ts";
import runOnLeague from "../util/runOnLeague.ts";

const processInputs = (params: RouteParams<"teamHistory">) => {
	const tid = validateTeam(params.team);
	return { tid };
};

type PlayoffsByConfBySeason = Awaited<
	ReturnType<typeof getPlayoffsByConfBySeason>
>;

export const getHistoryTeam = (
	teamSeasons: TeamSeason[],
	playoffsByConfBySeason: PlayoffsByConfBySeason,
) => {
	let bestRecord;
	let worstRecord;
	let bestWinp = -Infinity;
	let worstWinp = Infinity;

	const history: {
		season: number;
		won: number;
		lost: number;
		tied?: number;
		otl?: number;
		playoffRoundsWon: number;
		numPlayoffRounds: number;
		roundsWonText: string;
		name?: string;
		tid: number;
		abbrev: string;
		note?: string;
		colors: [string, string, string];
		imgURL?: string;
		imgURLSmall?: string;
		bowlName?: string;
		bowlWon?: boolean;
	}[] = [];

	let totalWon = 0;
	let totalLost = 0;
	let totalTied = 0;
	let totalOtl = 0;
	let playoffAppearances = 0;
	let finalsAppearances = 0;
	let championships = 0;
	let lastChampionship = undefined;

	for (const teamSeason of teamSeasons) {
		const numPlayoffRounds = g.get(
			"numGamesPlayoffSeries",
			teamSeason.season,
		).length;

		history.push({
			season: teamSeason.season,
			won: teamSeason.won,
			lost: teamSeason.lost,
			tied: teamSeason.tied,
			otl: teamSeason.otl,
			playoffRoundsWon: teamSeason.playoffRoundsWon,
			roundsWonText: helpers.roundsWonText({
				playoffRoundsWon: teamSeason.playoffRoundsWon,
				numPlayoffRounds,
				playoffsByConf: playoffsByConfBySeason.get(teamSeason.season),
				bowlName: teamSeason.bowlName,
				bowlWon: teamSeason.bowlWon,
			}),
			numPlayoffRounds,
			name:
				teamSeason.region && teamSeason.name
					? `${teamSeason.region} ${teamSeason.name}`
					: undefined,
			tid: teamSeason.tid,
			abbrev:
				teamSeason.abbrev ?? g.get("teamInfoCache")[teamSeason.tid]!.abbrev,
			note: teamSeason.note,
			colors: teamSeason.colors ?? DEFAULT_TEAM_COLORS,
			imgURLSmall:
				teamSeason.imgURLSmall ??
				teamSeason.imgURL ??
				g.get("teamInfoCache")[teamSeason.tid]?.imgURLSmall ??
				g.get("teamInfoCache")[teamSeason.tid]?.imgURL,
			bowlName: teamSeason.bowlName,
			bowlWon: teamSeason.bowlWon,
		});
		totalWon += teamSeason.won;
		totalLost += teamSeason.lost;
		totalTied += teamSeason.tied;
		totalOtl += teamSeason.otl;

		if (teamSeason.playoffRoundsWon >= 0) {
			playoffAppearances += 1;
		}

		if (
			teamSeason.playoffRoundsWon >= numPlayoffRounds - 1 &&
			teamSeason.playoffRoundsWon >= 0
		) {
			finalsAppearances += 1;
		}

		if (teamSeason.playoffRoundsWon === numPlayoffRounds) {
			championships += 1;
			lastChampionship = teamSeason.season;
		}

		const gp = helpers.getTeamSeasonGp(teamSeason);
		if (gp > 0) {
			const winp = helpers.calcWinp(teamSeason);

			if (
				!bestRecord ||
				(winp >= bestWinp &&
					(teamSeason.won > bestRecord.won ||
						teamSeason.lost < bestRecord.lost))
			) {
				bestRecord = history.at(-1);
				bestWinp = winp;
			}

			if (
				!worstRecord ||
				(winp <= worstWinp &&
					(teamSeason.lost > worstRecord.lost ||
						teamSeason.won < worstRecord.won))
			) {
				worstRecord = history.at(-1);
				worstWinp = winp;
			}
		}
	}

	history.reverse(); // Show most recent season first

	const totalWinp = helpers.calcWinp({
		won: totalWon,
		lost: totalLost,
		tied: totalTied,
		otl: totalOtl,
	});

	return {
		history,
		totalWon,
		totalLost,
		totalTied,
		totalOtl,
		totalWinp,
		playoffAppearances,
		finalsAppearances,
		championships,
		bestRecord,
		worstRecord,
		lastChampionship,
	};
};

export type PlayerTrophy = {
	award: string;
	name: string;
	pid: number;
	season: number;
};

type CollectedPlayerTrophy = PlayerTrophy & {
	index: number;
};

// National individual winners only. Team honors carry numTeams, conference and
// division awards carry a group, and runner-up votes have rank greater than 1.
export const isNationalIndividualWinner = (award: PlayerAward) => {
	if (award.type !== undefined) {
		return false;
	}
	if (award.numTeams !== undefined) {
		return false;
	}
	if (award.rank !== 1) {
		return false;
	}
	if (award.group !== undefined) {
		return false;
	}
	return true;
};

export const nationalTrophiesForPlayer = (
	p: {
		awards: PlayerAward[];
		firstName: string;
		lastName: string;
		pid: number;
	},
	stats: { season: number }[],
): CollectedPlayerTrophy[] => {
	const seasons = new Set(stats.map((row) => row.season));
	const seen = new Set<string>();
	const trophies: CollectedPlayerTrophy[] = [];

	for (const award of p.awards) {
		if (award.type !== undefined) {
			continue;
		}
		if (!seasons.has(award.season) || !isNationalIndividualWinner(award)) {
			continue;
		}

		const name = formatPlayerAwardName(
			g.get("collegiateMode") === true
				? { ...award, name: getCollegiateAwardName(award.name) }
				: award,
		);
		const key = `${award.season}:${name}`;
		if (seen.has(key)) {
			continue;
		}
		seen.add(key);
		trophies.push({
			award: name,
			index: award.index,
			name: `${p.firstName} ${p.lastName}`,
			pid: p.pid,
			season: award.season,
		});
	}

	return trophies;
};

const INDEPENDENT_CONFERENCE = "FBS Independents";

export type ConferenceChampionship = {
	conference: string;
	imgURL?: string;
	season: number;
};

// Football does not play a conference championship game. The champion is the
// regular-season leader, stored as that season's best conference record.
export const conferenceChampionshipsForTeam = (
	tid: number,
	teamSeasons: { cid: number; season: number }[],
	bestRecordConfsBySeason: ReadonlyMap<number, Record<number, number>>,
	confsForSeason: (
		season: number,
	) => { cid: number; imgURL?: string; name: string }[],
): ConferenceChampionship[] => {
	const titles: ConferenceChampionship[] = [];

	for (const teamSeason of teamSeasons) {
		const bestTid = bestRecordConfsBySeason.get(teamSeason.season)?.[
			teamSeason.cid
		];
		if (bestTid !== tid) {
			continue;
		}
		const conf = confsForSeason(teamSeason.season).find(
			(row) => row.cid === teamSeason.cid,
		);
		if (!conf || conf.name === INDEPENDENT_CONFERENCE) {
			continue;
		}
		titles.push({
			conference: conf.name,
			season: teamSeason.season,
			...(conf.imgURL ? { imgURL: conf.imgURL } : {}),
		});
	}

	titles.sort(
		(a, b) => b.season - a.season || a.conference.localeCompare(b.conference),
	);
	return titles;
};

export type CfpBerth = {
	season: number;
	seed: number;
};

export type CfpBowlWin = {
	bowlId: string;
	bowlName: string;
	season: number;
};

type CfpSeriesSide = {
	seed: number;
	tid: number;
	won: number;
};

type CfpSeriesGame = {
	away?: CfpSeriesSide;
	bowlId?: string;
	home: CfpSeriesSide;
	name?: string;
};

// The shape the trophy helpers read. PlayoffSeries satisfies it.
export type CfpPlayoffSeries = {
	extraSeries?: CfpSeriesGame[][];
	season: number;
	selection?: {
		seeds: { seed: number; tid: number }[];
	};
	series: CfpSeriesGame[][];
};

const roundsOf = (row: CfpPlayoffSeries) => [
	...row.series,
	...(row.extraSeries ?? []),
];

const sideForTeam = (game: CfpSeriesGame, tid: number) => {
	if (game.home.tid === tid) {
		return { opponent: game.away, team: game.home };
	}
	if (game.away?.tid === tid) {
		return { opponent: game.home, team: game.away };
	}
	return undefined;
};

const seedFromCfpGames = (row: CfpPlayoffSeries, tid: number) => {
	for (const round of roundsOf(row)) {
		for (const game of round) {
			if (!game.name?.startsWith("CFP")) {
				continue;
			}
			const side = sideForTeam(game, tid);
			if (side) {
				return side.team.seed;
			}
		}
	}
	return undefined;
};

export const cfpBerthsForTeam = (
	tid: number,
	rows: readonly CfpPlayoffSeries[],
): CfpBerth[] => {
	const berths: CfpBerth[] = [];
	const seen = new Set<number>();

	for (const row of rows) {
		if (seen.has(row.season)) {
			continue;
		}

		const listed = row.selection?.seeds.find((seed) => seed.tid === tid);
		if (row.selection) {
			if (!listed) {
				continue;
			}
			seen.add(row.season);
			berths.push({ season: row.season, seed: listed.seed });
			continue;
		}

		const seed = seedFromCfpGames(row, tid);
		if (seed === undefined) {
			continue;
		}
		seen.add(row.season);
		berths.push({ season: row.season, seed });
	}

	berths.sort((a, b) => b.season - a.season);
	return berths;
};

const teamWonBowl = (game: CfpSeriesGame, tid: number) => {
	if (!game.bowlId) {
		return false;
	}
	const side = sideForTeam(game, tid);
	if (!side?.opponent) {
		return false;
	}
	return side.team.won >= 1 && side.opponent.won < 1;
};

export const cfpBowlWinsForTeam = (
	tid: number,
	rows: readonly CfpPlayoffSeries[],
): CfpBowlWin[] => {
	const wins: (CfpBowlWin & { order: number })[] = [];
	const seen = new Set<string>();
	let order = 0;

	for (const row of rows) {
		for (const round of roundsOf(row)) {
			for (const game of round) {
				const playOrder = order;
				order += 1;
				if (!teamWonBowl(game, tid) || !game.bowlId) {
					continue;
				}
				const key = `${row.season}:${game.bowlId}`;
				if (seen.has(key)) {
					continue;
				}
				seen.add(key);
				wins.push({
					bowlId: game.bowlId,
					bowlName: officialBowlName(game.bowlId, game.name ?? ""),
					order: playOrder,
					season: row.season,
				});
			}
		}
	}

	wins.sort((a, b) => b.season - a.season || a.order - b.order);
	return wins.map(({ bowlId, bowlName, season }) => ({
		bowlId,
		bowlName,
		season,
	}));
};

const sortPlayerTrophies = (
	trophies: CollectedPlayerTrophy[],
): PlayerTrophy[] => {
	return trophies
		.sort(
			(a, b) =>
				b.season - a.season ||
				a.index - b.index ||
				a.award.localeCompare(b.award) ||
				a.pid - b.pid,
		)
		.map(({ award, name, pid, season }) => ({ award, name, pid, season }));
};

export const historyStats = bySport({
	baseball: ["gp", "keyStats", "war"],
	basketball: ["gp", "min", "pts", "trb", "ast", "per", "ewa"],
	football: ["gp", "keyStats", "av"],
	hockey: ["gp", "keyStats", "ops", "dps", "ps"],
} as const);

// Returns a function that turns a player into a row of the players table, or undefined if the player should not be shown. The player's stats should already be filtered to only teamSeasons. The returned function is synchronous, so it can be used in the map function of idb.merged.players.getAll, and then the full player objects are not all held in memory at once.
export const getHistoryPlayerProcessor = (
	teamSeasons: TeamSeason[],
	history: ReturnType<typeof getHistoryTeam>["history"],
	gmHistory: boolean,
) => {
	const formatOptions = {
		attrs: [
			"pid",
			"firstName",
			"lastName",
			"injury",
			"tid",
			"hof",
			"watch",
			"jerseyNumber",
			"awards",
		],
		ratings: ["pos", "season"],
		stats: ["season", "abbrev", ...historyStats],
	} as const;
	// Stats are already filtered to these team seasons, so they're the only ones that abbrevs are needed for
	const abbrevs = player.abbrevsFromTeamSeasons(teamSeasons);
	const formatPlayer = player.createFormatter(formatOptions, abbrevs);

	const champSeasons = new Set(
		history
			.filter((row) => row.playoffRoundsWon >= row.numPlayoffRounds)
			.map((row) => row.season),
	);

	return (pRaw: Player) => {
		const pFormatted = formatPlayer(pRaw);
		if (!pFormatted) {
			return;
		}

		// Sometimes statsTids gets an entry but there is no stats row. A roster year with no games still counts.
		if (pFormatted.stats.length === 0) {
			return;
		}

		const { awards, ratings, stats: playerStats, ...p } = pFormatted;

		let lastYr = "";
		const lastStats = playerStats.at(-1);
		if (lastStats) {
			lastYr = lastStats.season.toString();
			if (gmHistory) {
				lastYr += ` ${lastStats.abbrev}`;
			}
		}

		const numRings = awards.filter(
			(award) =>
				award.type === "Won Championship" && champSeasons.has(award.season),
		).length;

		return {
			...p,
			lastYr,
			numRings,

			// undefined as 2nd argument because we have already filtered stats before getting here
			pos: getBestPos({ ratings, stats: playerStats }, undefined),
		};
	};
};

const loadProAlumniRows = async (
	sources: {
		collegeStatLine: string;
		name: string;
		pick: number;
		pid: number;
		proLid: number;
		proPid: number;
		round: number;
	}[],
): Promise<ProAlumniRow[]> => {
	if (sources.length === 0) {
		return [];
	}

	const proLid = sources[0]!.proLid;
	const proByCollegePid = await runOnLeague(proLid, async () => {
		const rows = new Map<
			number,
			Pick<
				ProAlumniRow,
				"proOvr" | "proPid" | "proStatLine" | "proTeam" | "round" | "pick"
			>
		>();
		for (const source of sources) {
			const cached = await idb.cache.players.get(source.proPid);
			const proPlayer =
				cached ?? (await idb.league.get("players", source.proPid));
			if (!proPlayer) {
				continue;
			}
			const draftYear = proPlayer.draft.year;
			const kept = proCareerStats(proPlayer.stats, draftYear);
			if (kept.length !== proPlayer.stats.length) {
				proPlayer.stats = kept;
				proPlayer.statsTids = [...new Set(kept.map((row) => row.tid))];
				if (cached) {
					await idb.cache.players.put(proPlayer);
				} else {
					await idb.league.put("players", proPlayer);
				}
			}
			if (!isProAlum(proPlayer.tid, proPlayer.stats, draftYear)) {
				continue;
			}
			const ratings = last(proPlayer.ratings);
			const tid = proPlayer.tid >= 0 ? proPlayer.tid : undefined;
			const abbrev =
				tid === undefined ? "FA" : g.get("teamInfoCache")[tid]?.abbrev;
			rows.set(source.pid, {
				pick: proPlayer.draft.round > 0 ? proPlayer.draft.pick : source.pick,
				proOvr: ratings?.ovr,
				proPid: proPlayer.pid,
				proStatLine: careerCountingLine(proPlayer.stats),
				proTeam: abbrev ?? "FA",
				round: proPlayer.draft.round > 0 ? proPlayer.draft.round : 0,
			});
		}
		return rows;
	});

	const rows: ProAlumniRow[] = [];
	for (const source of sources) {
		const pro = proByCollegePid.get(source.pid);
		if (!pro) {
			continue;
		}
		rows.push({
			collegeStatLine: source.collegeStatLine,
			name: source.name,
			pick: pro.pick,
			pid: source.pid,
			proLid: source.proLid,
			proOvr: pro.proOvr,
			proPid: pro.proPid,
			proStatLine: pro.proStatLine,
			proTeam: pro.proTeam,
			round: pro.round,
		});
	}
	return rows.sort((a, b) => {
		const roundA = a.round > 0 ? a.round : 99;
		const roundB = b.round > 0 ? b.round : 99;
		return roundA - roundB || a.pick - b.pick || a.name.localeCompare(b.name);
	});
};

export default defineView({
	id: "teamHistory",
	processInputs,
	load: async ({ inputs, updateEvents, prevInputs }) => {
		if (
			updateEvents.has("firstRun") ||
			updateEvents.has("gameSim") ||
			updateEvents.has("retiredJerseys") ||
			updateEvents.has("gameAttributes") ||
			inputs.tid !== prevInputs?.tid
		) {
			const t = await idb.cache.teams.get(inputs.tid);
			if (!t) {
				throw new Error("Invalid team ID number");
			}

			const teamSeasons = await idb.merged.teamSeasons.getAll({
				tid: inputs.tid,
			});

			const retiredJerseyNumbers = await Promise.all(
				(t.retiredJerseyNumbers ?? []).map(async (row) => {
					const ts = teamSeasons.find((ts) => ts.season === row.seasonTeamInfo);
					const teamInfo = {
						colors: ts ? ts.colors : t.colors,
						name: ts ? ts.name : t.name,
						region: ts ? ts.region : t.region,
					};

					let firstName;
					let lastName;
					let pos;
					let lastSeasonWithTeam = -Infinity;
					if (row.pid !== undefined) {
						const p = await idb.merged.players.get(row.pid);
						if (p) {
							firstName = p.firstName;
							lastName = p.lastName;
							pos = getBestPos(p, inputs.tid);
							for (const row of p.stats) {
								if (row.tid === inputs.tid && row.season > lastSeasonWithTeam) {
									lastSeasonWithTeam = row.season;
								}
							}
						}
					}

					return {
						...row,
						teamInfo,
						firstName,
						lastName,
						pos,
						lastSeasonWithTeam,
					};
				}),
			);

			const retiredByPid: Record<number, Set<string>> = {};
			for (const { pid, number } of retiredJerseyNumbers) {
				if (pid !== undefined) {
					if (!retiredByPid[pid]) {
						retiredByPid[pid] = new Set();
					}
					retiredByPid[pid].add(number);
				}
			}

			const playoffsByConfBySeason = await getPlayoffsByConfBySeason();
			const teamHistory = getHistoryTeam(teamSeasons, playoffsByConfBySeason);

			// Seasons when the user was the GM of this team
			let userTeamSeasons = teamSeasons.filter(
				(ts) =>
					ts.season >= g.get("startingSeason") &&
					g.get("userTid", ts.season) === inputs.tid,
			);

			// If the user was the GM for every season of this team and never controlled any other team, the user-specific UI would just duplicate the normal UI, so hide it. Checking for other userTid entries prevents it from being hidden for some teams but not others in the same league.
			if (
				userTeamSeasons.length === teamSeasons.length &&
				g.getRaw("userTid").length === 1
			) {
				userTeamSeasons = [];
			}
			const userSeasons = userTeamSeasons.map((ts) => ts.season);
			const userSeasonsSet = new Set(userSeasons);
			let userTotals;
			let processUserPlayer:
				| ReturnType<typeof getHistoryPlayerProcessor>
				| undefined;
			if (userTeamSeasons.length > 0) {
				// history is not returned, since it's a subset of teamHistory.history
				const { history, ...userHistory } = getHistoryTeam(
					userTeamSeasons,
					playoffsByConfBySeason,
				);
				userTotals = {
					...userHistory,
					numSeasons: history.length,
				};
				processUserPlayer = getHistoryPlayerProcessor(
					userTeamSeasons,
					history,
					false,
				);
			}

			const processPlayer = getHistoryPlayerProcessor(
				teamSeasons,
				teamHistory.history,
				false,
			);

			const linkedProLid = g.get("feederProLid");
			const showProAlumni =
				g.get("collegiateMode") &&
				isSport("football") &&
				linkedProLid !== undefined;
			const proAlumniSources: {
				collegeStatLine: string;
				name: string;
				pick: number;
				pid: number;
				proLid: number;
				proPid: number;
				round: number;
			}[] = [];

			// Same as players, but only counting stats from userSeasons
			const userPlayers: (NonNullable<ReturnType<typeof processPlayer>> & {
				retirableJerseyNumbers: Record<string, number[]>;
			})[] = [];

			const playerTrophies: CollectedPlayerTrophy[] = [];

			const players = addFirstNameShort(
				(
					await idb.merged.players.getAll(
						{ statsTid: inputs.tid },
						{
							map: (pRaw) => {
								const proPid = pRaw.feederCareer?.pid;
								const proLid = pRaw.feederCareer?.lid;
								if (
									showProAlumni &&
									linkedProLid !== undefined &&
									proPid !== undefined &&
									proLid === linkedProLid
								) {
									proAlumniSources.push({
										collegeStatLine: careerCountingLine(pRaw.stats),
										name: `${pRaw.firstName} ${pRaw.lastName}`,
										pick: pRaw.feederProSummary?.pick ?? 0,
										pid: pRaw.pid,
										proLid,
										proPid,
										round: pRaw.feederProSummary?.round ?? 0,
									});
								}

								// Only stats for this team. This makes a new object, so the player in the cache is not changed.
								// College rows copied onto a pro player share a tid with a pro team. Drop them before the games-played check.
								const careerStats =
									!g.get("collegiateMode") && pRaw.feederCareer
										? proCareerStats(pRaw.stats, pRaw.draft.year)
										: pRaw.stats;
								const stats = careerStats.filter(
									(row) => row.tid === inputs.tid,
								);

								playerTrophies.push(...nationalTrophiesForPlayer(pRaw, stats));

								const row = processPlayer({ ...pRaw, stats });
								if (!row) {
									return;
								}

								const retirableJerseyNumbers: Record<string, number[]> = {};
								for (const { gp, jerseyNumber, playoffs, season } of stats) {
									if (
										!playoffs &&
										(gp ?? 0) > 0 &&
										jerseyNumber !== undefined &&
										!retiredByPid[pRaw.pid]?.has(jerseyNumber)
									) {
										retirableJerseyNumbers[jerseyNumber] ??= [];
										retirableJerseyNumbers[jerseyNumber].push(season);
									}
								}

								if (processUserPlayer) {
									const userRow = processUserPlayer({
										...pRaw,
										stats: stats.filter((row) =>
											userSeasonsSet.has(row.season),
										),
									});
									if (userRow) {
										// Jersey retirement is still based on all seasons with this team
										userPlayers.push({
											...userRow,
											retirableJerseyNumbers,
										});
									}
								}

								return {
									...row,
									retirableJerseyNumbers,
								};
							},
						},
					)
				).filter((p) => p !== undefined),
			);

			const playersByPid = groupByUnique(players, "pid");
			const retiredJerseyNumbers2 = retiredJerseyNumbers.map((row) => {
				let numRings = 0;
				if (row.pid !== undefined) {
					numRings = playersByPid[row.pid]?.numRings ?? 0;
				}

				return {
					firstName: row.firstName,
					lastName: row.lastName,
					number: row.number,
					pid: row.pid,
					pos: row.pos,
					score: row.score,
					lastSeasonWithTeam: row.lastSeasonWithTeam,
					seasonRetired: row.seasonRetired,
					seasonTeamInfo: row.seasonTeamInfo,
					teamInfo: row.teamInfo,
					text: row.text,
					numRings,
				};
			});

			const proAlumni = showProAlumni
				? await loadProAlumniRows(proAlumniSources)
				: [];

			const bestRecordConfsBySeason = new Map<number, Record<number, number>>();
			const seasons = [...new Set(teamSeasons.map((row) => row.season))];
			await Promise.all(
				seasons.map(async (season) => {
					const awards = await idb.merged.awards.get(season);
					if (awards) {
						bestRecordConfsBySeason.set(season, awards.bestRecordConfs);
					}
				}),
			);
			const conferenceChampionships = conferenceChampionshipsForTeam(
				inputs.tid,
				teamSeasons,
				bestRecordConfsBySeason,
				(season) => g.get("confs", season),
			);

			let cfpBerths: CfpBerth[] = [];
			let cfpBowlWins: CfpBowlWin[] = [];
			if (isSport("football") && g.get("collegiateMode") === true) {
				const playoffSeries = await idb.merged.playoffSeries.getAll();
				cfpBerths = cfpBerthsForTeam(inputs.tid, playoffSeries);
				cfpBowlWins = cfpBowlWinsForTeam(inputs.tid, playoffSeries);
			}

			return {
				...teamHistory,
				cfpBerths,
				cfpBowlWins,
				conferenceChampionships,
				playerTrophies: sortPlayerTrophies(playerTrophies),
				players,
				proAlumni,
				showProAlumni,
				stats: historyStats,
				tid: inputs.tid,
				retiredJerseyNumbers: retiredJerseyNumbers2,
				userPlayers: processUserPlayer
					? addFirstNameShort(userPlayers)
					: undefined,
				userSeasons,
				userTotals,
			};
		}
	},
});
