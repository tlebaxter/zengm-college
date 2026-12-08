import { PHASE, PLAYER } from "../../../common/constants.ts";
import { idb } from "../../db/index.ts";
import { g, helpers, logEvent } from "../../util/index.ts";
import type {
	Award,
	AwardInfoIndividual,
	AwardInfoTeam,
	AwardSettingIndividual,
	AwardSettingTeam,
	Conditions,
	Conf,
	Player,
	PlayerStatAttr,
	PlayerStatType,
	TeamFiltered,
} from "../../../common/types.ts";
import { POS_NUMBERS_INVERSE } from "../../../common/constants.baseball.ts";
import addAward from "../player/addAward.ts";
import { bySport, isSport } from "../../../common/sportFunctions.ts";
import {
	ORDER_TEAMS_SEASON_ATTRS,
	ORDER_TEAMS_STATS,
	orderTeams,
} from "../../util/orderTeams.ts";
import getLeaderRequirements, {
	getLeaderRequirementsStats,
} from "./getLeaderRequirements.ts";
import {
	GamesPlayedCache,
	getCategoryRequirementFactors,
	playerMeetsCategoryRequirements,
} from "../../views/leaders.ts";
import {
	formatAllConferenceAwardType,
	getCollegiateAwardName,
} from "../../../common/awardDisplayNames.ts";
import { formatPlayerAwardName } from "../../../common/awards.ts";
import { getCollegiateEligibilityInfo } from "../../../common/collegiateEligibility.ts";
import player from "../player/index.ts";
import { getActiveSeasonSelector } from "../../db/merged/players.ts";

// Minimal structural type for award candidates. Upstream PlayerFiltered is
// generic over format options; the fork's per-sport doAwards files only need
// these fields, so use a concrete shape instead of the generic.
export type AwardCandidate = {
	pid: number;
	tid: number;
	name: string;
	pos: string;
	draft: { year: number; round?: number };
	born: { year: number };
	age: number;
	ratings: { pos: string }[];
	stats: Record<string, any>[];
	currentStats: Record<string, any> & { season: number; tid: number };
	teamInfo: { gp: number; winp: number };
};

export type AwardsByPlayer = {
	pid: number;
	tid: number;
	name: string;
	type: string;
}[];

export type GetTopPlayersOptions = {
	allowNone?: boolean;
	amount?: number;
	filter?: (a: AwardCandidate) => boolean;
	score: (a: AwardCandidate) => number;
};

export const awardStats = bySport({
	baseball: [
		"keyStats",
		"gpPit",
		"gsPit",
		"w",
		"l",
		"sv",
		"era",
		"ip",
		"war",
		"rpit",
		"season",
		"abbrev",
		"tid",
		"jerseyNumber",
		"rbat",
		"rbr",
		"rfld",
		"gpF",
		"hr",
		"rbi",
		"r",
		"sb",
		"bb",
		"soPit",
		"ba",
		"ops",
	],
	basketball: [
		"gp",
		"gs",
		"min",
		"pts",
		"trb",
		"ast",
		"blk",
		"stl",
		"per",
		"ewa",
		"ws",
		"dws",
		"vorp",
		"ws48",
		"season",
		"abbrev",
		"tid",
		"jerseyNumber",
	],
	football: [
		"keyStats",
		"pntYds",
		"fg",
		"krTD",
		"krYds",
		"prTD",
		"prYds",
		"pssYds",
		"pssTD",
		"pssInt",
		"rusYds",
		"rusTD",
		"recYds",
		"recTD",
		"fmbLost",
		"ydsFromScrimmage",
		"season",
		"abbrev",
		"tid",
		"jerseyNumber",
		"defIntTD",
		"defFmbTD",
		"defSft",
		"defSk",
		"defInt",
		"defPssDef",
		"defFmbFrc",
		"defFmbRec",
		"defTckSolo",
		"defTckAst",
		"defTckLoss",
		"totTD",
		"pbw",
		"pba",
		"pbwr",
		"rbw",
		"rba",
		"rbwr",
	],
	hockey: [
		"keyStats",
		"gpGoalie",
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
});

const getProcessedPlayers = async (
	playersAll: Player[],
	season: number,
	playoffs?: boolean,
): Promise<AwardCandidate[]> => {
	const stats = Array.from(
		new Set([
			...awardStats,
			...getLeaderRequirementsStats(getLeaderRequirements(), awardStats),
		]),
	) as PlayerStatAttr[];

	const players = (await player.formatAll(playersAll, {
		attrs: [
			"pid",
			"name",
			"firstName",
			"lastName",
			"tid",
			"abbrev",
			"draft",
			"injury",
			"born",
			"watch",
		],
		ratings: ["pos", "season", "ovr", "dovr", "pot", "skills"],
		stats: ["season", "tid", "abbrev", "jerseyNumber", ...stats],
		seasonType: playoffs ? ["playoffs"] : ["regularSeason"],
		fuzz: true,
		mergeStats: "totOnly",
	})) as unknown as AwardCandidate[];

	// Only keep players who actually have a stats entry for the latest season
	const filtered = players.filter((p) =>
		p.stats.some((ps: any) => ps.season === season),
	);

	// This can happen if there are 0 games in the regular season - in that case, might as well look for playoff stats too
	if (filtered.length === 0 && !playoffs) {
		return getProcessedPlayers(playersAll, season, true);
	}

	return filtered;
};

const getPlayers = async (season: number): Promise<AwardCandidate[]> => {
	let playersAll: Player[];
	if (g.get("season") === season && g.get("phase") <= PHASE.PLAYOFFS) {
		playersAll = await idb.cache.players.indexGetAll("playersByTid", [
			PLAYER.FREE_AGENT,
			Infinity,
		]);
	} else {
		playersAll = await idb.merged.players.getAll(
			getActiveSeasonSelector(season),
		);
	}

	const players = await getProcessedPlayers(playersAll, season);

	// Add winp, for later
	const teamSeasons = await idb.merged.teamSeasons.getAll({ season });
	const teamInfos: Record<
		number,
		{
			gp: number;
			winp: number;
		}
	> = {};
	for (const teamSeason of teamSeasons) {
		teamInfos[teamSeason.tid] = {
			gp: helpers.getTeamSeasonGp(teamSeason),
			winp: helpers.calcWinp(teamSeason),
		};
	}

	// For convenience later
	for (const p of players) {
		p.currentStats = (p.stats.at(-1) ?? { season, tid: p.tid }) as any;
		for (let i = p.stats.length - 1; i >= 0; i--) {
			if (p.stats[i]!.season === season) {
				p.currentStats = p.stats[i] as any;
				break;
			}
		}

		p.pos = p.ratings.at(-1)?.pos ?? "";
		if (isSport("baseball")) {
			// Overwrite position with actual position played
			const gpF = (
				(p.currentStats.gpF as (number | undefined)[] | undefined) ?? []
			).map((gp) => (gp === undefined ? 0 : gp));
			let maxGP = 0; // Start at 0 rather than -Infinity because we're not interested in positions with 0 games played
			let maxIndex;
			for (const [i, gp] of gpF.entries()) {
				if (gp > maxGP) {
					maxGP = gp;
					maxIndex = i;
				}
			}

			if (maxIndex !== undefined) {
				p.pos = (POS_NUMBERS_INVERSE as any)[maxIndex + 1];
			}
		}

		// Otherwise it's always the current season
		p.age = season - p.born.year;

		// Player somehow on an inactive team needs this fallback, should only happen in a weird custom roster
		p.teamInfo = teamInfos[p.currentStats.tid] ?? {
			gp: 0,
			winp: 0,
		};
	}

	// Add fracWS for basketball current season
	if (isSport("basketball")) {
		const totalWS: Record<number, number> = {};
		for (const p of players) {
			if (totalWS[p.currentStats.tid] === undefined) {
				totalWS[p.currentStats.tid] = 0;
			}
			totalWS[p.currentStats.tid] += p.currentStats.ws;
		}

		for (const p of players) {
			p.currentStats.fracWS = Math.min(
				// Inner max is to handle negative totalWS
				p.currentStats.ws / Math.max(totalWS[p.currentStats.tid]!, 1),

				// In the rare case that a team has very low or even negative WS, don't let anybody have a crazy high fracWS
				0.8,
			);
		}
	}

	return players;
};

export const makeRoyFilter = (season: number) => {
	if (g.get("collegiateMode")) {
		return (p: AwardCandidate) =>
			getCollegiateEligibilityInfo(p as any, season).collegiateClass === "Fr";
	}

	const repeatSeason = g.get("repeatSeason");
	return (p: AwardCandidate) =>
		p.draft.year === p.currentStats.season - 1 ||
		(repeatSeason !== undefined &&
			p.draft.year === repeatSeason.startingSeason - 1);
};

export const buildTidToCidMap = (
	teams: { tid: number; seasonAttrs: { cid: number } }[],
) => {
	const tidToCid = new Map<number, number>();
	for (const t of teams) {
		tidToCid.set(t.tid, t.seasonAttrs.cid);
	}
	return tidToCid;
};

export const filterPlayersByConference = (
	players: AwardCandidate[],
	tidToCid: Map<number, number>,
	cid: number,
) => players.filter((p) => tidToCid.get(p.tid) === cid);

export const makeAllConferenceTeams = <T>(
	confs: Conf[],
	players: AwardCandidate[],
	tidToCid: Map<number, number>,
	buildTeamsForConference: (confPlayers: AwardCandidate[]) => T,
): Array<{ cid: number; name: string; teams: T }> => {
	if (!g.get("collegiateMode")) {
		return [];
	}

	return confs.map((conf) => {
		const confPlayers = filterPlayersByConference(players, tidToCid, conf.cid);
		return {
			cid: conf.cid,
			name: conf.name,
			teams: buildTeamsForConference(confPlayers),
		};
	});
};

const teamAwards = async (
	teamsUnsorted: TeamFiltered<
		["tid"],
		typeof ORDER_TEAMS_SEASON_ATTRS,
		typeof ORDER_TEAMS_STATS,
		number
	>[],
) => {
	const teams = await orderTeams(teamsUnsorted, teamsUnsorted);
	if (!teams[0]) {
		throw new Error("No teams found");
	}

	const bestRecord = teams[0].tid;

	const bestRecordConfs: Record<number, number> = {};
	for (const conf of g.get("confs", "current")) {
		const teamsConf = await orderTeams(
			teams.filter((t2) => t2.seasonAttrs.cid === conf.cid),
			teams,
		);
		const t = teamsConf[0];
		if (t) {
			bestRecordConfs[conf.cid] = t.tid;
		}
	}

	const bestRecordDivs: Record<number, number> = {};
	for (const div of g.get("divs", "current")) {
		const teamsDiv = await orderTeams(
			teams.filter((t2) => t2.seasonAttrs.did === div.did),
			teams,
		);
		const t = teamsDiv[0];
		if (t) {
			bestRecordDivs[div.did] = t.tid;
		}
	}

	return {
		bestRecord,
		bestRecordConfs,
		bestRecordDivs,
	};
};

const leagueLeaders = async (
	players: AwardCandidate[],
	categories: {
		name: string;
		stat: PlayerStatAttr;
	}[],
	awardsByPlayer: AwardsByPlayer,
) => {
	const requirements = getLeaderRequirements();
	const statType: PlayerStatType = bySport({
		baseball: "totals",
		basketball: "perGame",
		football: "totals",
		hockey: "totals",
	});
	const season = g.get("season");

	const gamesPlayedCache = new GamesPlayedCache();
	await gamesPlayedCache.loadSeasons([season], false);

	for (const { stat, name } of categories) {
		if (!requirements[stat]) {
			throw new Error(`Missing leader requirements for ${stat}`);
		}

		const statInfo = {
			stat,
			...requirements[stat],
		};

		let leaders: AwardCandidate[] = [];
		let leaderValue = statInfo.sortAscending ? Infinity : -Infinity;
		for (const p of players) {
			const playerValue = p.currentStats[stat];

			const pass = playerMeetsCategoryRequirements({
				career: false,
				cat: statInfo as any,
				gamesPlayedCache,
				requirementFactors: getCategoryRequirementFactors(),
				p: p as any,
				playerStats: p.currentStats as any,
				seasonType: "regularSeason",
				season,
				statType,
			});

			if (pass) {
				if (
					statInfo.sortAscending
						? playerValue < leaderValue
						: playerValue > leaderValue
				) {
					leaders = [p];
					leaderValue = playerValue;
				} else if (playerValue === leaderValue) {
					leaders.push(p);
				}
			}
		}

		for (const p of leaders) {
			awardsByPlayer.push({
				pid: p.pid,
				tid: p.tid,
				name: p.name,
				type: name,
			});
		}
	}
};

const getTopPlayers = (
	{ amount, filter, score }: GetTopPlayersOptions,
	playersUnsorted: AwardCandidate[],
): AwardCandidate[] => {
	if (playersUnsorted.length === 0) {
		return [];
	}

	const actualFilter = filter ?? (() => true);
	const actualAmount = amount ?? 1;
	const cache: Map<number, number> = new Map();
	const players = playersUnsorted.filter(actualFilter).sort((a, b) => {
		let aScore = cache.get(a.pid);

		if (aScore === undefined) {
			aScore = score(a);
			cache.set(a.pid, aScore);
		}

		let bScore = cache.get(b.pid);

		if (bScore === undefined) {
			bScore = score(b);
			cache.set(b.pid, bScore);
		}

		return bScore - aScore;
	});

	// If all players are filtered out above (like MIP initial year), then this will return an empty array
	return players.slice(0, actualAmount);
};

const saveAwardsByPlayer = async (
	awardsByPlayer: AwardsByPlayer,
	conditions: Conditions,
	season: number = g.get("season"),
	logEvents: boolean = true,
	allStarGID?: number,
) => {
	if (awardsByPlayer.length === 0) {
		return;
	}

	if (g.get("collegiateMode")) {
		for (const p of awardsByPlayer) {
			p.type = getCollegiateAwardName(p.type);
		}
	}

	// None of this stuff needs to block, it's just notifications
	for (const p of awardsByPlayer) {
		let text = `<a href="${helpers.leagueUrl(["player", p.pid])}">${
			p.name
		}</a> (<a href="${helpers.leagueUrl([
			"roster",
			`${g.get("teamInfoCache")[p.tid]?.abbrev}_${p.tid}`,
			g.get("season"),
		])}">${g.get("teamInfoCache")[p.tid]?.abbrev}</a>) `;
		let score;

		if (p.type.includes("Team") || p.type.includes("All-American")) {
			text += `made the ${p.type}.`;
			score = 10;
		} else if (p.type.includes("Leader")) {
			text += `led the league in ${p.type
				.replace("League ", "")
				.replace(" Leader", "")
				.toLowerCase()}.`;
			score = 10;
		} else if (p.type === "All-Star") {
			text += "made the All-Star team.";
			score = 10;
		} else if (p.type === "All-Star MVP") {
			text += `won the <a href="${helpers.leagueUrl([
				"game_log",
				"special",
				season,
				allStarGID,
			])}">All-Star MVP</a> award.`;
			score = 10;
		} else if (p.type === "Slam Dunk Contest Winner") {
			text += "won the slam dunk contest.";
			score = 10;
		} else if (p.type === "Three-Point Contest Winner") {
			text += "won the three-point contest.";
			score = 10;
		} else {
			text += `won the ${p.type} award.`;
			score = 20;
		}

		if (logEvents) {
			logEvent(
				{
					type: "award",
					text,
					showNotification: false,
					pids: [p.pid],
					tids: [p.tid],
					score,
				},
				conditions,
			);
		}
	}
	const pids = Array.from(
		new Set(awardsByPlayer.map((award) => award.pid)),
	).filter((x) => x != undefined);
	for (const pid of pids) {
		let p = await idb.cache.players.get(pid);
		if (!p) {
			p = await idb.merged.players.get(pid);
		}

		if (p && pid != undefined) {
			for (const awardByPlayer of awardsByPlayer) {
				if (awardByPlayer.pid === pid) {
					addAward(p, {
						season,
						type: awardByPlayer.type,
					});
				}
			}
			await idb.cache.players.put(p);
		}
	}
};

const deleteAwardsByPlayer = async (
	awardsByPlayer: {
		pid: number;
		type: string;
	}[],
	season: number,
) => {
	if (awardsByPlayer.length === 0) {
		return;
	}

	const pids = Array.from(new Set(awardsByPlayer.map((award) => award.pid)));
	const players = await idb.merged.players.getAll({ pids });
	for (const p of players) {
		const typesToDelete = awardsByPlayer
			.filter((award) => award.pid === p.pid)
			.map((award) => award.type);
		p.awards = p.awards.filter(
			(award) =>
				award.season != season || !typesToDelete.includes(award.type as string),
		);
		await idb.cache.players.put(p);
	}
};

// --- Upstream Awards (Zod) construction helpers ---
// Stored award names stay in pro form (e.g. "Most Valuable Player");
// display layers map them to college names via getCollegiateAwardName
// (Heisman / Naismith / Golden Spikes / Hobey Baker, etc.).

export const toAwardPlayer = (p: {
	pid: number;
	tid: number;
}): { pid: number; tid: number } => ({ pid: p.pid, tid: p.tid });

export const toTeamAwardPlayer = (p: {
	pid: number;
	tid: number;
	pos?: string;
}): { pid: number; tid: number; pos?: string } =>
	p.pos !== undefined
		? { pid: p.pid, tid: p.tid, pos: p.pos }
		: { pid: p.pid, tid: p.tid };

export const makeIndividualAward = (
	setting: AwardSettingIndividual,
	winner: AwardCandidate | { pid: number; tid: number } | undefined,
): AwardInfoIndividual => {
	const { group: _group, ...rest } = setting as any;
	return {
		...rest,
		winner: winner ? [toAwardPlayer(winner)] : [],
	};
};

export const makeIndividualAwardFromPlayers = (
	setting: AwardSettingIndividual,
	winners: ({ pid: number; tid: number } | undefined)[],
): AwardInfoIndividual => {
	const { group: _group, ...rest } = setting as any;
	return {
		...rest,
		winner: winners
			.filter((p): p is { pid: number; tid: number } => p !== undefined)
			.map(toAwardPlayer),
	};
};

export const makeTeamAward = (
	setting: AwardSettingTeam,
	teams: {
		players: ({ pid: number; tid: number; pos?: string } | undefined)[];
	}[],
): AwardInfoTeam => {
	const { group: _group, ...rest } = setting as any;
	return {
		...rest,
		winner: teams.map((team) =>
			team.players
				.filter(
					(p): p is { pid: number; tid: number; pos?: string } =>
						p !== undefined,
				)
				.map(toTeamAwardPlayer),
		),
	};
};

export const makeTeamAwardFromList = (
	setting: AwardSettingTeam,
	playersList: ({ pid: number; tid: number; pos?: string } | undefined)[],
): AwardInfoTeam => {
	const { group: _group, ...rest } = setting as any;
	return {
		...rest,
		winner: [
			playersList
				.filter(
					(p): p is { pid: number; tid: number; pos?: string } =>
						p !== undefined,
				)
				.map(toTeamAwardPlayer),
		],
	};
};

export const makeConfTeamAwards = (
	setting: AwardSettingTeam,
	allConference: {
		cid: number;
		teams: {
			players: ({ pid: number; tid: number; pos?: string } | undefined)[];
		}[];
	}[],
): AwardInfoTeam[] => {
	const { group: _group, ...rest } = setting as any;
	return allConference.map((conf) => ({
		...rest,
		group: { type: "conf" as const, cid: conf.cid },
		winner: conf.teams.map((team) =>
			team.players
				.filter(
					(p): p is { pid: number; tid: number; pos?: string } =>
						p !== undefined,
				)
				.map(toTeamAwardPlayer),
		),
	}));
};

const addSimpleAndTeamAwardsToAwardsByPlayer = (
	awards: Award[],
	players: AwardCandidate[],
	awardsByPlayer: AwardsByPlayer,
) => {
	const playersByPid = new Map(players.map((p) => [p.pid, p]));

	for (const award of awards) {
		const type = formatPlayerAwardName(award as any);

		if (award.numTeams === undefined) {
			for (const winner of award.winner) {
				if (winner?.pid === undefined) {
					continue;
				}
				const p = playersByPid.get(winner.pid);
				awardsByPlayer.push({
					pid: winner.pid,
					tid: winner.tid ?? p?.tid ?? 0,
					name: p?.name ?? "",
					type,
				});
			}
		} else {
			for (const [teamIndex, team] of award.winner.entries()) {
				for (const winner of team) {
					if (winner?.pid === undefined) {
						continue;
					}
					const p = playersByPid.get(winner.pid);
					const group = award.group;
					const teamType =
						group?.type === "conf"
							? formatAllConferenceAwardType(
									teamIndex === 0
										? "First Team"
										: teamIndex === 1
											? "Second Team"
											: "Third Team",
									g.get("confs").find((c: any) => c.cid === group.cid)?.name ??
										"",
								)
							: type;
					awardsByPlayer.push({
						pid: winner.pid,
						tid: winner.tid ?? p?.tid ?? 0,
						name: p?.name ?? "",
						type: teamType,
					});
				}
			}
		}
	}
};

export {
	getPlayers,
	getTopPlayers,
	leagueLeaders,
	deleteAwardsByPlayer,
	saveAwardsByPlayer,
	addSimpleAndTeamAwardsToAwardsByPlayer,
	teamAwards,
};
