import { PHASE, POSITIONS } from "../../common/constants.ts";
import { finances, player, season, team } from "../core/index.ts";
import { idb } from "../db/index.ts";
import { g, helpers } from "../util/index.ts";
import type {
	Player,
	Team,
	TeamSeason,
	TeamSeasonAttr,
	TeamStats,
} from "../../common/types.ts";
import { orderBy } from "../../common/utils.ts";
import { defineView, keepType } from "../util/defineView.ts";
import { planPlayerReuse } from "./reusePlayerRows.ts";
import { canReleasePlayers } from "../../common/transactionPhases.ts";
import { addMood } from "./freeAgents.ts";
import addFirstNameShort from "../util/addFirstNameShort.ts";
import { getActualPlayThroughInjuries } from "../core/game/loadTeams.ts";
import { bySport } from "../../common/sportFunctions.ts";
import {
	ORDER_TEAMS_SEASON_ATTRS,
	ORDER_TEAMS_STATS,
	orderTeams,
} from "../util/orderTeams.ts";
import type { RouteParams } from "../../ui/router/types.ts";
import { validateTeam } from "../util/processInputs.ts";
import { validateSeason } from "../util/processInputs.ts";
import { validateSeasonType, type SeasonType } from "../util/processInputs.ts";

const processInputs = (params: RouteParams<"roster">) => {
	// Fix broken links
	if (params.team === "FA" || params.team === "FA_-1") {
		// https://stackoverflow.com/a/59923262/786644
		const returnValue = {
			redirectUrl: helpers.leagueUrl(["free_agents"]),
		};
		return returnValue;
	}

	const season = validateSeason(params.season);

	if (params.team === "DP" || params.team === "DP_-2") {
		let redirectUrl;
		const draftAlreadyHappened =
			season < g.get("season") ||
			(season === g.get("season") && g.get("phase") > PHASE.DRAFT);
		if (draftAlreadyHappened) {
			redirectUrl = helpers.leagueUrl(["draft_history", season]);
		} else {
			redirectUrl = helpers.leagueUrl(["draft_scouting"]);
		}

		// https://stackoverflow.com/a/59923262/786644
		const returnValue = {
			redirectUrl,
		};
		return returnValue;
	}

	const tid = validateTeam(params.team);
	return { playoffs: validateSeasonType(params.playoffs), season, tid };
};

const sortByPos = (p: {
	ratings: {
		ovr: number;
		pos: string;
	};
}) => {
	const ind = POSITIONS.indexOf(p.ratings.pos);
	return (POSITIONS.length - ind) * 1000 + p.ratings.ovr;
};

// Current-season rows are already in the cache. Formatting every school just to rank one team loads payroll and stats the roster page does not show.
const getCurrentSeasonOrderTeams = async (season: number) => {
	const [teamSeasons, teamStats, teams] = await Promise.all([
		idb.cache.teamSeasons.indexGetAll("teamSeasonsBySeasonTid", [
			[season],
			[season, "Z"],
		]),
		idb.cache.teamStats.getAll(),
		idb.cache.teams.getAll(),
	]);

	const teamsByTid = new Map(teams.map((t) => [t.tid, t]));
	const statsByTid = new Map<number, TeamStats>();
	const regularSeasonStats = orderBy(
		teamStats.filter((row) => row.season === season && !row.playoffs),
		["season", "playoffs", "rid"],
	);
	for (const row of regularSeasonStats) {
		if (!statsByTid.has(row.tid)) {
			statsByTid.set(row.tid, row);
		}
	}

	const rows = [];
	for (const ts of teamSeasons) {
		if (ts.season !== season) {
			continue;
		}
		const teamRow = teamsByTid.get(ts.tid);
		if (!teamRow) {
			continue;
		}
		rows.push(orderTeamFromSeason(ts, teamRow, statsByTid.get(ts.tid)));
	}
	rows.sort((a, b) => a.tid - b.tid);
	return rows;
};

const orderTeamFromSeason = (
	ts: TeamSeason,
	teamRow: Team | undefined,
	statsRow: TeamStats | undefined,
) => {
	const seasonAttrs: Record<string, number> = {};
	for (const attr of ORDER_TEAMS_SEASON_ATTRS) {
		if (attr === "winp") {
			seasonAttrs.winp = helpers.calcWinp(ts);
		} else if (attr === "pts") {
			seasonAttrs.pts = team.evaluatePointsFormula(ts, { season: ts.season });
		} else {
			const value = ts[attr];
			if (
				value === undefined &&
				(attr === "cid" || attr === "did") &&
				teamRow
			) {
				seasonAttrs[attr] = teamRow[attr];
			} else if (typeof value === "number") {
				seasonAttrs[attr] = value;
			}
		}
	}

	const stats = team.processStats(
		statsRow ?? ({} as TeamStats),
		ORDER_TEAMS_STATS,
		false,
		"perGame",
	);

	return {
		tid: ts.tid,
		seasonAttrs: seasonAttrs as {
			cid: number;
			did: number;
			won: number;
			lost: number;
			tied: number;
			otl: number;
			winp: number;
			pts: number;
			wonDiv: number;
			lostDiv: number;
			tiedDiv: number;
			otlDiv: number;
			wonConf: number;
			lostConf: number;
			tiedConf: number;
			otlConf: number;
		},
		stats: {
			gp: stats.gp,
			pts: stats.pts,
			oppPts: stats.oppPts,
		},
	};
};

const getStandingsInfo = async (info: { season: number; tid: number }) => {
	const teams =
		info.season === g.get("season")
			? await getCurrentSeasonOrderTeams(info.season)
			: await team.getFormattedAll({
					attrs: ["tid"],
					seasonAttrs: ORDER_TEAMS_SEASON_ATTRS,
					stats: ORDER_TEAMS_STATS,
					season: info.season,
					showNoStats: true,
				});

	const cid = teams.find((t) => t.tid === info.tid)?.seasonAttrs.cid;

	const playoffsByConf = await season.getPlayoffsByConf(info.season);

	const confOrAllTeams = await orderTeams(
		teams.filter((t) => !playoffsByConf || t.seasonAttrs.cid === cid),
		teams,
	);

	const pointsFormula = g.get("pointsFormula", info.season);
	const usePts = pointsFormula !== "";

	const firstPlaceTeam = confOrAllTeams[0];

	if (firstPlaceTeam) {
		let rank = 1;
		for (const t of confOrAllTeams) {
			if (!playoffsByConf || t.seasonAttrs.cid === cid) {
				if (t.tid === info.tid) {
					let gbOtherTeam;
					if (t.tid === firstPlaceTeam.tid) {
						// This team is in first place, so actually show how far ahead they are
						gbOtherTeam = confOrAllTeams[1];
					} else {
						// Games back from first place
						gbOtherTeam = firstPlaceTeam;
					}
					let gb;
					if (gbOtherTeam) {
						gb = usePts
							? gbOtherTeam.seasonAttrs.pts - t.seasonAttrs.pts
							: helpers.gb(gbOtherTeam.seasonAttrs, t.seasonAttrs);
					} else {
						gb = 0;
					}

					return {
						gb,
						playoffsByConf,
						rank,
						usePts,
					};
				}

				rank += 1;
			}
		}
	}

	return {
		gb: 0,
		playoffsByConf,
		rank: undefined,
		usePts,
	};
};

const formatCurrentRosterPlayers = async (
	playersAll: Player[],
	season: number,
	playoffs: SeasonType,
	tid: number,
) => {
	const stats = bySport({
		baseball: ["gp", "keyStats", "war"],
		basketball: ["gp", "min", "pts", "trb", "ast", "per"],
		football: ["gp", "keyStats", "av"],
		hockey: ["gp", "amin", "keyStats", "ops", "dps", "ps"],
	} as const);
	const playersWithMood = await addMood(
		await player.formatAll(playersAll, {
			attrs: [
				"pid",
				"name",
				"tid",
				"draft",
				"firstName",
				"lastName",
				"age",
				"born",
				"contract",
				"rosterOrder",
				"injury",
				"ptModifier",
				"watch",
				"untradable",
				"hof",
				"latestTransaction",
				"value",
				"awards",
				"collegiateClass",
				"collegiateEligibilityRemaining",
				"collegiateSeasonsUsed",
				"collegiatePreLeagueSeasonsUsed",
				"highSchoolClassYear",
				"transactions",
			],
			ratings: ["ovr", "pot", "dovr", "dpot", "skills", "pos", "ovrs"],
			seasonType: playoffs,
			stats: [...stats, "yearsWithTeam", "jerseyNumber", "min", "gp"],
			season,
			tid,
			showNoStats: true,
			showRookies: true,
			fuzz: true,
		}),
		playersAll,
	);

	if (__SPORT === "basketball") {
		playersWithMood.sort((a, b) => a.rosterOrder - b.rosterOrder);
	} else {
		playersWithMood.sort((a, b) => sortByPos(b) - sortByPos(a));
	}

	return playersWithMood;
};

type CurrentRosterPlayer = Awaited<
	ReturnType<typeof formatCurrentRosterPlayers>
>[number];

export default defineView({
	id: "roster",
	processInputs,
	// College rosters are about 105 players, and the standings read every school.
	// A cut sends the current rows back and skips both.
	keepPrevOutput: {
		gb: keepType<number>(),
		playoffsByConf: keepType<number | false>(),
		players: keepType<{ pid: number }[]>(),
		rank: keepType<number | undefined>(),
		usePts: keepType<boolean>(),
	},
	load: async ({ inputs, updateEvents, prevInputs, prevOutput }) => {
		if (
			updateEvents.has("firstRun") ||
			updateEvents.has("gameAttributes") ||
			updateEvents.has("playerMovement") ||
			updateEvents.has("team") ||
			(inputs.season === g.get("season") &&
				(updateEvents.has("gameSim") || updateEvents.has("newPhase"))) ||
			(updateEvents.has("newPhase") && g.get("phase") === PHASE.PRESEASON) ||
			inputs.tid !== prevInputs?.tid ||
			inputs.playoffs !== prevInputs?.playoffs ||
			inputs.season !== prevInputs?.season
		) {
			const stats = bySport({
				baseball: ["gp", "keyStats", "war"],
				basketball: ["gp", "min", "pts", "trb", "ast", "per"],
				football: ["gp", "keyStats", "av"],
				hockey: ["gp", "amin", "keyStats", "ops", "dps", "ps"],
			} as const);

			const editable =
				inputs.season === g.get("season") &&
				inputs.tid === g.get("userTid") &&
				!g.get("spectator") &&
				__SPORT === "basketball";

			const showRelease =
				inputs.season === g.get("season") &&
				inputs.tid === g.get("userTid") &&
				!g.get("spectator");

			const seasonAttrs: TeamSeasonAttr[] = [
				"profit",
				"won",
				"lost",
				"tied",
				"otl",
				"playoffRoundsWon",
				"imgURL",
				"region",
				"name",
				"avgAge",
				"note",
				"alumniWealth",
				"boosterStrength",
				"nilPoolBase",
				"nilPoolLimit",
				"prestige",
			];
			const t = await team.getFormatted({
				season: inputs.season,
				tid: inputs.tid,
				attrs: [
					"tid",
					"strategy",
					"region",
					"name",
					"keepRosterSorted",
					"playThroughInjuries",
					"fourthDownAggressiveness",
					"collegiateTier",
					"budget",
				],
				seasonAttrs,
				stats: ["pts", "oppPts", "gp"],
				addDummySeason: true,
			});

			if (!t) {
				const returnValue = {
					errorMessage: "Invalid team ID.",
				};
				return returnValue;
			}

			// tid and draft are used for checking if a player can be released without paying his salary
			const attrs = [
				"pid",
				"name",
				"tid",
				"draft",
				"firstName",
				"lastName",
				"age",
				"born",
				"contract",
				"rosterOrder",
				"injury",
				"ptModifier",
				"watch",
				"untradable",
				"hof",
				"latestTransaction",
				"value",
				"awards",
				"collegiateClass",
				"collegiateEligibilityRemaining",
				"collegiateSeasonsUsed",
				"collegiatePreLeagueSeasonsUsed",
				"highSchoolClassYear",
				"transactions",
			] as const;

			const ratings = [
				"ovr",
				"pot",
				"dovr",
				"dpot",
				"skills",
				"pos",
				"ovrs",
			] as const;
			const stats2 = [
				...stats,
				"yearsWithTeam",
				"jerseyNumber",
				"min",
				"gp",
			] as const;

			let players;
			let reuseStandings = false;
			let payroll: number | undefined;
			let luxuryTaxAmount: number | undefined;
			let minPayrollAmount: number | undefined;

			if (inputs.season === g.get("season")) {
				// Show players currently on the roster
				const playersAll = await idb.cache.players.indexGetAll(
					"playersByTid",
					inputs.tid,
				);
				payroll = await team.getPayroll(inputs.tid);
				luxuryTaxAmount = finances.getLuxuryTaxAmount(payroll);
				minPayrollAmount = finances.getMinPayrollAmount(payroll);

				const onlyPlayersMoved =
					updateEvents.size === 1 &&
					updateEvents.has("playerMovement") &&
					prevInputs?.tid === inputs.tid &&
					prevInputs?.season === inputs.season &&
					prevInputs?.playoffs === inputs.playoffs &&
					prevOutput.players !== undefined &&
					prevOutput.gb !== undefined &&
					prevOutput.playoffsByConf !== undefined &&
					prevOutput.usePts !== undefined;

				let playersWithMood: CurrentRosterPlayer[] | undefined;
				if (onlyPlayersMoved && prevOutput.players) {
					const plan = planPlayerReuse(
						prevOutput.players,
						playersAll.map((p) => p.pid),
					);
					if (plan) {
						const addedPids = new Set(plan.addedPids);
						const addedRaw = playersAll.filter((p) => addedPids.has(p.pid));
						const added =
							addedRaw.length === 0
								? []
								: await formatCurrentRosterPlayers(
										addedRaw,
										inputs.season,
										inputs.playoffs,
										inputs.tid,
									);
						playersWithMood = [
							...(plan.kept as CurrentRosterPlayer[]),
							...added,
						];
						reuseStandings = true;
						if (__SPORT === "basketball") {
							playersWithMood.sort((a, b) => a.rosterOrder - b.rosterOrder);
						} else {
							playersWithMood.sort((a, b) => sortByPos(b) - sortByPos(a));
						}
					}
				}
				if (!playersWithMood) {
					playersWithMood = await formatCurrentRosterPlayers(
						playersAll,
						inputs.season,
						inputs.playoffs,
						inputs.tid,
					);
				}

				const canRelease =
					inputs.tid === g.get("userTid") &&
					(g.get("collegiateMode") ||
						canReleasePlayers({
							gameOver: g.get("gameOver"),
							minRosterSize: g.get("minRosterSize"),
							numPlayersOnRoster: playersWithMood.length,
							numPlayersToRelease: 1,
							otherTeamsWantToHire: g.get("otherTeamsWantToHire"),
							phase: g.get("phase"),
						}));

				players = playersWithMood.map((p) => ({
					...p,
					canRelease,
				}));
			} else {
				// Show all players with stats for the given team and year
				const playersAll = await idb.merged.players.getAll({
					activeSeason: inputs.season,
					statsTid: inputs.tid,
				});
				const playersFormatted = await player.formatAll(playersAll, {
					attrs,
					ratings,
					seasonType: inputs.playoffs,
					stats: stats2,
					season: inputs.season,
					tid: inputs.tid,
					fuzz: true,
				});

				if (__SPORT === "basketball") {
					playersFormatted.sort(
						(a, b) =>
							(b.stats.gp ?? 0) * (b.stats.min ?? 0) -
							(a.stats.gp ?? 0) * (a.stats.min ?? 0),
					);
				} else {
					playersFormatted.sort((a, b) => sortByPos(b) - sortByPos(a));
				}

				players = playersFormatted.map((p) => ({
					...p,
					canRelease: false,
					mood: undefined,
				}));

				const teamSeason = await idb.merged.teamSeasons.getByTidSeason(
					inputs.tid,
					inputs.season,
				);

				// >0 check handles old leagues that might have it undefined, and real players leagues that have a dummy negative value
				if (teamSeason && teamSeason.payrollEndOfSeason > 0) {
					payroll = teamSeason.payrollEndOfSeason;
					luxuryTaxAmount = teamSeason.expenses.luxuryTax;
					minPayrollAmount = teamSeason.expenses.minTax;
				}
			}

			const playoffsOvr =
				(g.get("phase") === PHASE.PLAYOFFS &&
					g.get("season") === inputs.season) ||
				inputs.playoffs === "playoffs";

			const { gb, playoffsByConf, rank, usePts } =
				reuseStandings &&
				prevOutput.gb !== undefined &&
				prevOutput.playoffsByConf !== undefined &&
				prevOutput.usePts !== undefined
					? {
							gb: prevOutput.gb,
							playoffsByConf: prevOutput.playoffsByConf,
							rank: prevOutput.rank,
							usePts: prevOutput.usePts,
						}
					: await getStandingsInfo(inputs);

			const t2 = {
				...t,
				ovr: team.ovr(players, {
					playoffs: playoffsOvr,
				}),
				ovrCurrent: team.ovr(players, {
					accountForInjuredPlayers: {
						numDaysInFuture: 0,
						playThroughInjuries: getActualPlayThroughInjuries(t),
					},
					playoffs: playoffsOvr,
				}),
				roundsWonText: helpers.roundsWonText({
					playoffRoundsWon: t.seasonAttrs.playoffRoundsWon,
					numPlayoffRounds: g.get("numGamesPlayoffSeries", inputs.season)
						.length,
					playoffsByConf: await season.getPlayoffsByConf(inputs.season),
				}),
				gb,
				rank,
			};
			t2.seasonAttrs.avgAge = t2.seasonAttrs.avgAge ?? team.avgAge(players);

			const playersWithSeasonAwards = players.map((p) => ({
				...p,
				awards: p.awards.filter((award) => award.season === inputs.season),
			}));

			return {
				editable,
				maxRosterSize: g.get("maxRosterSize"),
				numPlayersOnCourt: g.get("numPlayersOnCourt"),
				luxuryTaxAmount,
				minPayrollAmount,
				payroll,
				playoffs: inputs.playoffs,
				playoffsByConf,
				players: addFirstNameShort(playersWithSeasonAwards),
				season: inputs.season,
				showSpectatorWarning:
					inputs.season === g.get("season") &&
					inputs.tid === g.get("userTid") &&
					g.get("spectator"),
				showRelease,
				showTradeFor:
					inputs.season === g.get("season") &&
					inputs.tid !== g.get("userTid") &&
					!g.get("spectator"),
				showTradingBlock:
					inputs.season === g.get("season") &&
					inputs.tid === g.get("userTid") &&
					!g.get("spectator"),
				stats,
				t: t2,
				tid: inputs.tid,
				usePts,
			};
		}
	},
});
