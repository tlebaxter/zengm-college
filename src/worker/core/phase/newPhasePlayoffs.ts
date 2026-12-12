import {
	finances,
	league,
	player,
	realRosters,
	season,
	team,
} from "../index.ts";
import { idb } from "../../db/index.ts";
import { achievement, g, helpers, local, logEvent } from "../../util/index.ts";
import { isSport } from "../../../common/sportFunctions.ts";
import type {
	Conditions,
	PhaseReturn,
	PlayoffSeries,
} from "../../../common/types.ts";
import { PHASE } from "../../../common/constants.ts";
import loadTeams from "../game/loadTeams.ts";
import writePlayerStats from "../game/writePlayerStats.ts";
import writeTeamStats from "../game/writeTeamStats.ts";
import writeGameStats from "../game/writeGameStats.ts";
import { GameSim } from "../index.ts";
import { orderTeams } from "../../util/orderTeams.ts";
import { getCollegiateGameSides } from "../../../common/collegiatePostseason.ts";
import {
	getFcsCids,
	getP4Cids,
} from "../../../common/collegiateLeagueSetup.ts";
import {
	armyNavyAlreadyPlayed,
	findActiveServiceAcademies,
} from "../season/serviceAcademySchedule.ts";

// FBS Independents (and any other small grouping) don't play a conference championship game
const MIN_TEAMS_FOR_CONF_CHAMPIONSHIP_GAME = 4;

export const simulateConferenceChampionships = async (
	conditions: Conditions,
) => {
	if (!g.get("collegiateMode")) {
		return;
	}

	// The 24-team football playoff has no conference championship games.
	// A power-conference auto bid is the regular-season leader.
	if (isSport("football")) {
		return;
	}

	const teams = await team.getFormattedAll({
		attrs: ["tid", "abbrev", "name"],
		seasonAttrs: [
			"cid",
			"did",
			"won",
			"lost",
			"tied",
			"otl",
			"winp",
			"pts",
			"wonDiv",
			"lostDiv",
			"tiedDiv",
			"otlDiv",
			"wonConf",
			"lostConf",
			"tiedConf",
			"otlConf",
		],
		stats: ["pts", "oppPts", "gp"],
		season: g.get("season"),
		showNoStats: true,
	});

	const fcsCids = getFcsCids(g.get("confs"));
	const p4Cids = getP4Cids(g.get("confs"));

	for (const conf of g.get("confs")) {
		// Power conferences no longer play a championship game. FCS and tiny
		// groupings don't either.
		if (fcsCids.has(conf.cid) || p4Cids.has(conf.cid)) {
			continue;
		}
		const cid = conf.cid;
		const confTeams = teams.filter((t) => t.seasonAttrs.cid === cid);
		if (confTeams.length < MIN_TEAMS_FOR_CONF_CHAMPIONSHIP_GAME) {
			continue;
		}
		const sorted = await orderTeams(confTeams, teams);
		const homeTeam = sorted[0];
		const awayTeam = sorted[1];
		if (!homeTeam || !awayTeam) {
			continue;
		}

		// Create a temporary schedule game
		const game = {
			homeTid: homeTeam.tid,
			awayTid: awayTeam.tid,
			season: g.get("season"),
			playoffs: false,
			day: 0,
		};
		const gid = await idb.cache.schedule.add(game);

		const loadedTeams = await loadTeams(
			[homeTeam.tid, awayTeam.tid],
			conditions,
		);
		const home = loadedTeams[homeTeam.tid]!;
		const away = loadedTeams[awayTeam.tid]!;
		const teamsForSim: [typeof home, typeof away] = [home, away];

		for (const t of teamsForSim) {
			if (t.depth !== undefined) {
				t.depth = team.getDepthPlayers(t.depth, t.player);
			}
		}

		const sim = new GameSim({
			gid,
			day: 0,
			teams: teamsForSim,
			doPlayByPlay: false,
			homeCourtFactor: 1,
			neutralSite: true,
			allStarGame: false,
			baseInjuryRate: g.get("injuryRate"),
			dh: false,
		});
		sim.maxOvertimes = Infinity;
		const result = sim.run();

		await writePlayerStats([result], conditions);
		const att = await writeTeamStats(result);
		await writeGameStats(result, att, conditions);

		// Delete temporary game from schedule
		await idb.cache.schedule.delete(gid);

		// Log CCG event to feed
		const { winner, loser } = getCollegiateGameSides(
			result.team[0],
			result.team[1],
		);
		const winnerTid = winner.id;
		const loserTid = loser.id;
		const winnerSeason = await idb.cache.teamSeasons.indexGet(
			"teamSeasonsBySeasonTid",
			[g.get("season"), winnerTid],
		);
		if (winnerSeason) {
			winnerSeason.confChampion = true;
			await idb.cache.teamSeasons.put(winnerSeason);
		}
		const winnerScore = winner.stat.pts;
		const loserScore = loser.stat.pts;
		const winnerName = g.get("teamInfoCache")[winnerTid]?.name;
		const loserName = g.get("teamInfoCache")[loserTid]?.name;
		const confName = conf.name;

		logEvent(
			{
				type: "playoffs",
				text: `The <a href="${helpers.leagueUrl([
					"roster",
					`${g.get("teamInfoCache")[winnerTid]?.abbrev}_${winnerTid}`,
					g.get("season"),
				])}">${winnerName}</a> defeated the <a href="${helpers.leagueUrl([
					"roster",
					`${g.get("teamInfoCache")[loserTid]?.abbrev}_${loserTid}`,
					g.get("season"),
				])}">${loserName}</a> ${winnerScore}-${loserScore} in the ${confName} Championship Game.`,
				showNotification:
					winnerTid === g.get("userTid") || loserTid === g.get("userTid"),
				tids: [winnerTid, loserTid],
				score: 20,
			},
			conditions,
		);
	}
};

const isArmyNavyMatchup = (
	homeTid: number,
	awayTid: number,
	armyTid: number,
	navyTid: number,
) => {
	return (
		(homeTid === armyTid && awayTid === navyTid) ||
		(homeTid === navyTid && awayTid === armyTid)
	);
};

// Skip-to-playoffs still plays Army-Navy and counts it before the bracket.
const simulateArmyNavyIfUnplayed = async (conditions: Conditions) => {
	const academies = await findActiveServiceAcademies();
	if (!academies) {
		return;
	}
	const season = g.get("season");
	const schedule = await idb.cache.schedule.getAll();
	const scheduled = schedule.find((game) =>
		isArmyNavyMatchup(
			game.homeTid,
			game.awayTid,
			academies.armyTid,
			academies.navyTid,
		),
	);
	if (
		await armyNavyAlreadyPlayed(academies.armyTid, academies.navyTid, season)
	) {
		if (scheduled) {
			await idb.cache.schedule.delete(scheduled.gid);
		}
		return;
	}

	const navyHome = season % 2 === 0;
	const homeTid = navyHome ? academies.navyTid : academies.armyTid;
	const awayTid = navyHome ? academies.armyTid : academies.navyTid;
	const gid =
		scheduled?.gid ??
		(await idb.cache.schedule.add({
			homeTid,
			awayTid,
			day: 0,
			neutralSite: true,
		}));

	const loadedTeams = await loadTeams([homeTid, awayTid], conditions);
	const home = loadedTeams[homeTid]!;
	const away = loadedTeams[awayTid]!;
	const teamsForSim: [typeof home, typeof away] = [home, away];
	for (const t of teamsForSim) {
		if (t.depth !== undefined) {
			t.depth = team.getDepthPlayers(t.depth, t.player);
		}
	}

	const sim = new GameSim({
		gid,
		day: scheduled?.day ?? 0,
		teams: teamsForSim,
		doPlayByPlay: false,
		homeCourtFactor: 1,
		neutralSite: true,
		allStarGame: false,
		baseInjuryRate: g.get("injuryRate"),
		dh: false,
	});
	sim.maxOvertimes = Infinity;
	const result = sim.run();
	await writePlayerStats([result], conditions);
	const att = await writeTeamStats(result);
	await writeGameStats(result, att, conditions);
	await idb.cache.schedule.delete(gid);

	const { winner, loser } = getCollegiateGameSides(
		result.team[0],
		result.team[1],
	);
	logEvent(
		{
			type: "playoffs",
			text: `The <a href="${helpers.leagueUrl([
				"roster",
				`${g.get("teamInfoCache")[winner.id]?.abbrev}_${winner.id}`,
				g.get("season"),
			])}">${g.get("teamInfoCache")[winner.id]?.name}</a> defeated the <a href="${helpers.leagueUrl(
				[
					"roster",
					`${g.get("teamInfoCache")[loser.id]?.abbrev}_${loser.id}`,
					g.get("season"),
				],
			)}">${g.get("teamInfoCache")[loser.id]?.name}</a> ${winner.stat.pts}-${loser.stat.pts} in the Army-Navy Game.`,
			showNotification:
				winner.id === g.get("userTid") || loser.id === g.get("userTid"),
			tids: [winner.id, loser.id],
			score: 20,
		},
		conditions,
	);
};

const newPhasePlayoffs = async (
	conditions: Conditions,
	liveGameSim: boolean = false,
): Promise<PhaseReturn> => {
	await achievement.check("afterRegularSeason", conditions);

	// In case this was somehow set already
	local.playingUntilEndOfRound = false;

	if (g.get("collegiateMode")) {
		const season = g.get("season");
		const championshipsDone =
			Object.hasOwn(g, "confChampionshipsSeason") &&
			g.get("confChampionshipsSeason") === season;
		if (!championshipsDone) {
			await simulateConferenceChampionships(conditions);
			await league.setGameAttributes({
				confChampionshipsSeason: season,
			});
		}
		if (isSport("football")) {
			await simulateArmyNavyIfUnplayed(conditions);
		}
	}

	// Set playoff matchups
	const {
		byConf,
		playIns,
		series,
		tidPlayIn,
		tidPlayoffs,
		bowls,
		extraSeries,
		selection,
		fcsSelection,
	} = await season.genPlayoffSeries();

	if (g.get("collegiateMode") && isSport("football") && series.length > 0) {
		const currentRounds = g.get("numGamesPlayoffSeries", "current");
		const needsSync =
			currentRounds.length !== series.length ||
			currentRounds.some((numGames) => numGames !== 1);
		if (needsSync) {
			await league.setGameAttributes({
				numGamesPlayoffSeries: series.map(() => 1),
			});
		}
	}

	const extraSeriesTids: number[] = [];
	if (extraSeries?.[0]) {
		for (const matchup of extraSeries[0]) {
			extraSeriesTids.push(matchup.home.tid);
			if (matchup.away !== undefined) {
				extraSeriesTids.push(matchup.away.tid);
			}
		}
	}
	const allPlayoffTids = [...new Set([...tidPlayoffs, ...extraSeriesTids])];

	const cfpTids = new Set(selection?.seeds.map((seed) => seed.tid) ?? []);
	const fcsTids = new Set(fcsSelection?.seeds.map((seed) => seed.tid) ?? []);

	for (const type of ["playoffs", "play-in tournament"] as const) {
		const tids = type === "playoffs" ? allPlayoffTids : tidPlayIn;

		for (const tid of tids) {
			// Selection Day writes the playoff bid, seed, and opponent.
			if (type === "playoffs" && (cfpTids.has(tid) || fcsTids.has(tid))) {
				continue;
			}
			logEvent(
				{
					type: "madePlayoffs",
					text: `The <a href="${helpers.leagueUrl([
						"roster",
						`${g.get("teamInfoCache")[tid]?.abbrev}_${tid}`,
						g.get("season"),
					])}">${
						g.get("teamInfoCache")[tid]?.name
					}</a> made the <a href="${helpers.leagueUrl([
						"playoffs",
						g.get("season"),
					])}">${type}</a>.`,
					showNotification: tid === g.get("userTid"),
					tids: [tid],
					score: 0,
				},
				conditions,
			);
		}
	}

	const playoffSeries: PlayoffSeries = {
		byConf,
		season: g.get("season"),
		currentRound: 0,
		series,
		bowls,
	};
	if (extraSeries) {
		playoffSeries.extraSeries = extraSeries;
	}
	if (selection) {
		playoffSeries.selection = selection;
	}
	if (fcsSelection) {
		playoffSeries.fcsSelection = fcsSelection;
	}
	if (playIns) {
		playoffSeries.currentRound = -1;
		playoffSeries.playIns = playIns;
	}
	await idb.cache.playoffSeries.put(playoffSeries);

	// Add row to team stats and team season attributes
	const teamSeasons = await idb.cache.teamSeasons.indexGetAll(
		"teamSeasonsBySeasonTid",
		[[g.get("season")], [g.get("season"), "Z"]],
	);

	const tidAll = new Set([...allPlayoffTids, ...tidPlayIn]);
	const bowlTids = new Set(
		(bowls ?? []).flatMap((bowl) => [bowl.home.tid, bowl.away.tid]),
	);

	const teamStatsToSave = [];
	for (const teamSeason of teamSeasons) {
		if (tidAll.has(teamSeason.tid)) {
			teamStatsToSave.push(team.genStatsRow(teamSeason.tid, true));

			// Play-in teams have not made the playoffs yet, technically
			if (allPlayoffTids.includes(teamSeason.tid)) {
				teamSeason.playoffRoundsWon = 0;
			}

			// More hype for making the playoffs
			teamSeason.hype += 0.05;
		} else if (!bowlTids.has(teamSeason.tid)) {
			// A bowl bid is not a missed playoff. Its hype is paid with the check.
			teamSeason.hype -= 0.05;
		}
		teamSeason.hype = helpers.bound(teamSeason.hype, 0, 1);

		// Average age and team ovr, cache now that season is over
		const playersRaw = await idb.cache.players.indexGetAll(
			"playersByTid",
			teamSeason.tid,
		);
		const players = await player.formatAll(playersRaw, {
			attrs: ["age", "injury", "value"],
			fuzz: true,
			stats: ["gp", "min"],
			ratings: ["ovr", "pos", "ovrs"],
			season: g.get("season"),
			tid: teamSeason.tid,
		});
		teamSeason.avgAge = team.avgAge(players);
		teamSeason.ovrEnd = team.ovr(players);
	}
	await idb.cache.teamStats.addAll(teamStatsToSave);
	await idb.cache.teamSeasons.putAll(teamSeasons);

	await finances.assessPayrollMinLuxury();
	if (!selection || selection.done) {
		await season.newSchedulePlayoffsDay();
	}

	// Update clinchedPlayoffs with final values
	await team.updateClinchedPlayoffs(true, conditions);

	await realRosters.checkDisableForceHistoricalRosters(
		g.get("season"),
		PHASE.PLAYOFFS,
	);

	// Don't redirect if we're viewing a live game now
	let redirect;
	if (!liveGameSim) {
		redirect = {
			url: helpers.leagueUrl(["playoffs"]),
			text: "View playoff bracket",
		};
	}

	return {
		redirect,
		updateEvents: ["teamFinances"],
	};
};

export default newPhasePlayoffs;
