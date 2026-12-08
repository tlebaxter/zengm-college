import {
	type AwardCandidate,
	getPlayers,
	getTopPlayers,
	leagueLeaders,
	teamAwards,
	type AwardsByPlayer,
	addSimpleAndTeamAwardsToAwardsByPlayer,
	saveAwardsByPlayer,
	buildTidToCidMap,
	makeAllConferenceTeams,
	makeRoyFilter,
	makeIndividualAward,
	makeTeamAward,
	makeTeamAwardFromList,
	makeConfTeamAwards,
} from "./awards.ts";
import { idb } from "../../db/index.ts";
import { g } from "../../util/index.ts";
import type { Award, Awards, Conditions } from "../../../common/types.ts";
import { team } from "../index.ts";
import {
	ORDER_TEAMS_SEASON_ATTRS,
	ORDER_TEAMS_STATS,
} from "../../util/orderTeams.ts";
import {
	defaultAwards,
	defaultAwardsHockey,
} from "../../db/migrations/73/defaultAwards.ts";
import player from "../player/index.ts";

type WinnerPlayer = { pid: number; tid: number; pos?: string };
const getPlayerInfo = (p: AwardCandidate): WinnerPlayer => {
	return {
		pid: p.pid,
		tid: p.tid,
		pos: p.pos,
	};
};

const getTopByPos = (
	players: WinnerPlayer[],
	positions?: string[],
	usedPids?: Set<number>,
) => {
	for (const p of players) {
		if (usedPids) {
			if (usedPids.has(p.pid)) {
				continue;
			}
		}

		if (
			positions === undefined ||
			(p.pos !== undefined && positions.includes(p.pos))
		) {
			if (usedPids) {
				usedPids.add(p.pid);
			}

			return p;
		}
	}
};

const makeTeams = (players: WinnerPlayer[], rookie: boolean = false): any => {
	const usedPids = new Set<number>();
	const teamPositions = [["C"], ["W"], ["W"], ["D"], ["D"], ["G"]];

	if (rookie) {
		const teams = teamPositions.map((positions) =>
			getTopByPos(players, positions, usedPids),
		);
		return teams;
	}

	const teams = [
		{
			title: "First Team",
			players: teamPositions.map((positions) =>
				getTopByPos(players, positions, usedPids),
			),
		},
		{
			title: "Second Team",
			players: teamPositions.map((positions) =>
				getTopByPos(players, positions, usedPids),
			),
		},
	];
	return teams;
};

const GOALIE_ADJUSTMENT = 0.225;

export const mvpScore = (p: AwardCandidate) => {
	let teamFactor = 0;
	if (p.currentStats.gp >= 20) {
		teamFactor =
			(Math.min(p.currentStats.gp - 20, 40) / 40) * p.teamInfo.winp * 20;
	}

	return (
		p.currentStats.pts / 25 +
		p.currentStats.ps -
		GOALIE_ADJUSTMENT * p.currentStats.gps +
		teamFactor
	);
};

export const royScore = (p: AwardCandidate) =>
	p.currentStats.pts / 25 +
	p.currentStats.ps -
	GOALIE_ADJUSTMENT * p.currentStats.gps;

export const dpoyScore = (p: AwardCandidate) =>
	p.currentStats.tk / 25 + p.currentStats.hit / 25 + p.currentStats.dps;

export const dfoyFilter = (p: AwardCandidate) => p.pos === "C" || p.pos === "W";

export const goyScore = (p: AwardCandidate) => {
	// This will be inconsistent when viewing past seasons if this setting changed
	const numGames = g.get("numGames");

	// Only credit GPS up to 75% of games played, so as to not penalize goalies with good backups who play a bit less
	const numGamesMax = Math.round(0.75 * numGames);
	const gpsPerGame =
		p.currentStats.gpGoalie === 0
			? 0
			: p.currentStats.gps / p.currentStats.gpGoalie;
	return gpsPerGame * Math.min(numGamesMax, p.currentStats.gpGoalie);
};

// This doesn't factor in players who didn't start playing right after being drafted, because currently that doesn't really happen in the game.
export const royFilter = (p: AwardCandidate) =>
	makeRoyFilter(p.currentStats.season)(p);

const doAwards = async (conditions: Conditions) => {
	// Careful - this array is mutated in various functions called below
	const awardsByPlayer: AwardsByPlayer = [];
	const teams = await team.getFormattedAll({
		attrs: ["tid"],
		seasonAttrs: [...ORDER_TEAMS_SEASON_ATTRS, "playoffRoundsWon"],
		stats: ORDER_TEAMS_STATS,
		season: g.get("season"),
		showNoStats: true,
	});
	const players = await getPlayers(g.get("season"));
	const { bestRecord, bestRecordConfs, bestRecordDivs } = await teamAwards(
		teams as any,
	);
	const categories = [
		{
			name: "League Points Leader",
			stat: "pts",
		},
		{
			name: "League Goals Leader",
			stat: "g",
		},
		{
			name: "League Assists Leader",
			stat: "a",
		},
	];
	await leagueLeaders(players, categories as any, awardsByPlayer);

	const dpoyPlayers = getTopPlayers(
		{
			amount: 1,
			score: dpoyScore,
		},
		players,
	).map(getPlayerInfo);
	const dpoy = dpoyPlayers[0];

	let mvpPlayers = getTopPlayers(
		{
			amount: Infinity,
			score: mvpScore,
		},
		players,
	).map(getPlayerInfo);
	const mvp = mvpPlayers[0];

	// Move dpoy to top, so he's always on All-League team
	if (dpoy) {
		mvpPlayers = [dpoy, ...mvpPlayers.filter((p) => p.pid !== dpoy.pid)];
	}

	const allLeague = makeTeams(mvpPlayers);

	const tidToCid = buildTidToCidMap(teams);
	const allConference = makeAllConferenceTeams(
		g.get("confs"),
		players,
		tidToCid,
		(confPlayers) => {
			let confMvpPlayers = getTopPlayers(
				{
					amount: Infinity,
					score: mvpScore,
				},
				confPlayers,
			).map(getPlayerInfo);
			const confDpoy = getTopPlayers(
				{
					amount: 1,
					score: dpoyScore,
				},
				confPlayers,
			).map(getPlayerInfo)[0];
			if (confDpoy) {
				confMvpPlayers = [
					confDpoy,
					...confMvpPlayers.filter((p) => p.pid !== confDpoy.pid),
				];
			}
			return makeTeams(confMvpPlayers);
		},
	);

	const royPlayers = getTopPlayers(
		{
			amount: Infinity,
			filter: royFilter,
			score: royScore,
		},
		players,
	).map(getPlayerInfo);

	// Unlike mvp and allLeague, roy can be undefined and allRookie can be any length <= 5
	const roy = royPlayers[0];
	const allRookie = makeTeams(royPlayers, true);

	const dfoyPlayers = getTopPlayers(
		{
			amount: 1,
			filter: dfoyFilter,
			score: dpoyScore,
		},
		players,
	).map(getPlayerInfo);
	const dfoy = dfoyPlayers[0];

	const goyPlayers = getTopPlayers(
		{
			amount: 1,
			score: goyScore,
		},
		players,
	).map(getPlayerInfo);
	const goy = goyPlayers[0];

	let finalsMvp;
	const champTeam = teams.find(
		(t) =>
			t.seasonAttrs.playoffRoundsWon ===
			g.get("numGamesPlayoffSeries", "current").length,
	);

	if (champTeam) {
		const champTid = champTeam.tid;
		const champPlayersAll = await idb.cache.players.indexGetAll(
			"playersByTid",
			champTid,
		);

		const noPlayoffs = g.get("numGamesPlayoffSeries", "current").length === 0;

		const champPlayers = (await player.formatAll(champPlayersAll, {
			attrs: ["pid", "name", "tid", "abbrev"],
			ratings: ["pos"],
			stats: [
				"keyStats",
				"g",
				"a",
				"pts",
				"hit",
				"tk",
				"gaa",
				"svPct",
				"ops",
				"dps",
				"gps",
				"ps",
				"season",
				"abbrev",
				"tid",
				"jerseyNumber",
			],
			season: g.get("season"),
			seasonType: noPlayoffs ? ["regularSeason"] : ["playoffs"],
		})) as unknown as AwardCandidate[];

		// For symmetry with players array
		for (const p of champPlayers) {
			p.currentStats = (p.stats.at(-1) ?? {
				season: g.get("season"),
				tid: champTid,
			}) as any;
			p.pos = p.ratings.at(-1)?.pos ?? "";
		}

		// In hockey, it's the MVP of the playoffs, not just the finals
		const p = getTopPlayers(
			{
				score: mvpScore,
			},
			champPlayers,
		)[0];

		if (p) {
			finalsMvp = getPlayerInfo(p);
		}
	}

	const awardsList: Award[] = [
		makeIndividualAward(defaultAwards.mvp, mvp),
		makeIndividualAward(defaultAwardsHockey.dpoy, dpoy),
		makeIndividualAward(defaultAwardsHockey.dfoy, dfoy),
		makeIndividualAward(defaultAwardsHockey.goy, goy),
		makeIndividualAward(defaultAwardsHockey.roy, roy),
		makeIndividualAward(defaultAwards.fmvp, finalsMvp),
		makeTeamAward(defaultAwards.all, allLeague),
		makeTeamAwardFromList(defaultAwards.alr, allRookie),
		...makeConfTeamAwards(defaultAwards.all, allConference),
	];
	const awards: Awards = {
		bestRecord,
		bestRecordConfs,
		bestRecordDivs,
		awards: awardsList,
		season: g.get("season"),
	};
	addSimpleAndTeamAwardsToAwardsByPlayer(awardsList, players, awardsByPlayer);
	await idb.cache.awards.put(awards);
	await saveAwardsByPlayer(awardsByPlayer, conditions, awards.season);
};

export default doAwards;
