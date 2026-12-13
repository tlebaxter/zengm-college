import { buildWeeklyPolls } from "../../../common/collegiatePolls.ts";
import type {
	StandingsPollRow,
	StandingsPolls,
	WeeklyPollTeam,
} from "../../../common/collegiatePolls.ts";
import { getP4Cids } from "../../../common/collegiateLeagueSetup.ts";
import {
	averageOpponentQuality,
	gamesForTeam,
	isResumeTier,
	lastTenNet,
	recordWinPct,
	type ResumeTier,
} from "../../../common/collegiateResume.ts";
import type { TeamSeason } from "../../../common/types.ts";
import { idb } from "../../db/index.ts";
import { g } from "../../util/index.ts";
import {
	ORDER_TEAMS_SEASON_ATTRS,
	ORDER_TEAMS_STATS,
	orderTeams,
} from "../../util/orderTeams.ts";
import setGameAttributes from "../league/setGameAttributes.ts";
import { formatAll } from "../player/format.ts";
import { getFormattedAll } from "../team/getFormatted.ts";
import rosterOvr from "../team/ovr.ts";

const PRESEASON_OVR: Record<ResumeTier, number> = {
	P4: 75,
	G6: 60,
	FCS: 45,
};

const seasonAttrs = [
	...ORDER_TEAMS_SEASON_ATTRS,
	"abbrev",
	"region",
	"imgURL",
	"imgURLSmall",
] as const;

type PollTeam = Awaited<
	ReturnType<
		typeof getFormattedAll<
			["tid", "region", "collegiateTier", "disabled"],
			typeof seasonAttrs,
			typeof ORDER_TEAMS_STATS,
			number
		>
	>
>[number];

export type CollegiatePollSnapshot = {
	polls: StandingsPolls;
	apScoreByTid: Map<number, number>;
	sosByTid: Map<number, number>;
};

const collegeFootball = () => g.get("collegiateMode") && __SPORT === "football";

const readStoredApPoll = (season: number) => {
	if (!Object.hasOwn(g, "apPoll")) {
		return undefined;
	}
	const poll = g.get("apPoll");
	if (!poll || poll.season !== season) {
		return undefined;
	}
	return poll;
};

const unavailableQuarterbacks = async () => {
	const players = await idb.cache.players.getAll();
	const best = new Map<number, { ovr: number; gamesRemaining: number }>();
	for (const player of players) {
		if (player.tid < 0) {
			continue;
		}
		const ratings = player.ratings.at(-1);
		if (ratings?.pos !== "QB") {
			continue;
		}
		const gamesRemaining = player.injury.gamesRemaining;
		const current = best.get(player.tid);
		if (
			!current ||
			ratings.ovr > current.ovr ||
			(ratings.ovr === current.ovr && gamesRemaining < current.gamesRemaining)
		) {
			best.set(player.tid, { ovr: ratings.ovr, gamesRemaining });
		}
	}
	const out = new Set<number>();
	for (const [tid, quarterback] of best) {
		if (quarterback.gamesRemaining >= 4) {
			out.add(tid);
		}
	}
	return out;
};

const conferenceByCid = (season: number) => {
	const byCid = new Map<
		number,
		{ name: string; tier: ResumeTier | undefined }
	>();
	for (const conf of g.get("confs", season)) {
		byCid.set(conf.cid, {
			name: conf.name,
			tier: isResumeTier(conf.collegiateTier) ? conf.collegiateTier : undefined,
		});
	}
	return byCid;
};

const tierOf = (
	team: PollTeam,
	confs: ReturnType<typeof conferenceByCid>,
): ResumeTier => {
	if (isResumeTier(team.collegiateTier)) {
		return team.collegiateTier;
	}
	const conferenceTier = confs.get(team.seasonAttrs.cid)?.tier;
	if (conferenceTier === "P4" || conferenceTier === "G6") {
		return conferenceTier;
	}
	return "FCS";
};

const displayFrom = (
	team: PollTeam,
	rank: number,
	autoBid?: StandingsPollRow["autoBid"],
): StandingsPollRow => ({
	tid: team.tid,
	rank,
	abbrev: team.seasonAttrs.abbrev,
	region: team.seasonAttrs.region || team.region,
	imgURL: team.seasonAttrs.imgURL,
	imgURLSmall: team.seasonAttrs.imgURLSmall,
	won: team.seasonAttrs.won,
	lost: team.seasonAttrs.lost,
	tied: team.seasonAttrs.tied,
	otl: team.seasonAttrs.otl,
	...(autoBid ? { autoBid } : {}),
});

const assembleWeeklyTeams = async (season: number) => {
	const formatted = (
		await getFormattedAll({
			attrs: ["tid", "region", "collegiateTier", "disabled"],
			seasonAttrs,
			stats: ORDER_TEAMS_STATS,
			season,
			showNoStats: true,
		})
	).filter((team) => !team.disabled);
	const confs = conferenceByCid(season);
	const teamSeasons = await idb.merged.teamSeasons.getAll({ season });
	const seasonByTid = new Map<number, TeamSeason>(
		teamSeasons.map((row) => [row.tid, row]),
	);
	const headToHead = await idb.merged.headToHeads.get(season);
	const winPctByTid = new Map(
		formatted.map((team) => [team.tid, recordWinPct(team.seasonAttrs)]),
	);
	const tierByTid = new Map(
		formatted.map((team) => [team.tid, tierOf(team, confs)]),
	);
	const lookup = (opponentTid: number) => ({
		tier: tierByTid.get(opponentTid) ?? "FCS",
		winPct: winPctByTid.get(opponentTid) ?? 0,
	});
	const quarterbacksOut =
		season === g.get("season")
			? await unavailableQuarterbacks()
			: new Set<number>();
	const leaders = new Set<number>();
	for (const cid of getP4Cids(g.get("confs", season))) {
		const confTeams = formatted.filter((team) => team.seasonAttrs.cid === cid);
		if (confTeams.length === 0) {
			continue;
		}
		const standings = await orderTeams(confTeams, formatted, { season });
		const leader = standings[0];
		if (leader) {
			leaders.add(leader.tid);
		}
	}

	const scheduledGames = g.get("numGames", season);
	const rosterOvrByTid = new Map<number, number>();
	if (
		season === g.get("season") &&
		formatted.some((team) => seasonByTid.get(team.tid)?.ovrStart === undefined)
	) {
		const players = await idb.cache.players.indexGetAll("playersByTid", [
			0,
			Infinity,
		]);
		const playersByTid = Map.groupBy(players, (player) => player.tid);
		for (const team of formatted) {
			if (seasonByTid.get(team.tid)?.ovrStart !== undefined) {
				continue;
			}
			const formattedPlayers = await formatAll(
				playersByTid.get(team.tid) ?? [],
				{
					attrs: ["injury", "value"],
					fuzz: true,
					ratings: ["ovr", "pos", "ovrs"],
					season,
				},
			);
			rosterOvrByTid.set(team.tid, rosterOvr(formattedPlayers));
		}
	}
	const teams: WeeklyPollTeam[] = [];
	const sosByTid = new Map<number, number>();
	const byTid = new Map(formatted.map((team) => [team.tid, team]));
	for (const team of formatted) {
		const games = headToHead
			? gamesForTeam(team.tid, headToHead.regularSeason, lookup)
			: [];
		if (games.length > 0) {
			sosByTid.set(team.tid, averageOpponentQuality(games));
		}
		const tier = tierByTid.get(team.tid) ?? "FCS";
		const row = seasonByTid.get(team.tid);
		const played =
			team.seasonAttrs.won +
			team.seasonAttrs.lost +
			team.seasonAttrs.tied +
			team.seasonAttrs.otl;
		const lastTen = row?.lastTen;
		teams.push({
			tid: team.tid,
			cid: team.seasonAttrs.cid,
			conference: confs.get(team.seasonAttrs.cid)?.name ?? "",
			tier,
			games,
			ovr: row?.ovrStart ?? rosterOvrByTid.get(team.tid) ?? PRESEASON_OVR[tier],
			gamesPlayed: played,
			scheduledGames,
			lastTenMargin: Array.isArray(lastTen) ? lastTenNet(lastTen) : 0,
			quarterbackUnavailable: quarterbacksOut.has(team.tid),
			p4Leader: leaders.has(team.tid),
		});
	}
	return { teams, byTid, sosByTid };
};

const toPolls = (
	built: ReturnType<typeof buildWeeklyPolls>,
	byTid: Map<number, PollTeam>,
): StandingsPolls => {
	const rowFor = (
		entry: { tid: number; rank: number },
		autoBid?: StandingsPollRow["autoBid"],
	) => {
		const team = byTid.get(entry.tid);
		if (!team) {
			return undefined;
		}
		return displayFrom(team, entry.rank, autoBid);
	};
	return {
		field: built.field.flatMap((entry) => {
			const row = rowFor(entry, entry.autoBid);
			return row ? [row] : [];
		}),
		cfp: built.cfp.flatMap((entry) => {
			const row = rowFor(entry);
			return row ? [row] : [];
		}),
		ap: built.ap.flatMap((entry) => {
			const row = rowFor(entry);
			return row ? [row] : [];
		}),
	};
};

/** Current polls. Uses the stored prior ballot and does not write it. */
export const loadCollegiatePollSnapshot = async (
	season: number,
): Promise<CollegiatePollSnapshot | undefined> => {
	if (!collegeFootball()) {
		return undefined;
	}
	const assembled = await assembleWeeklyTeams(season);
	const priorTids = readStoredApPoll(season)?.priorTids ?? [];
	const built = buildWeeklyPolls(assembled.teams, priorTids);
	return {
		polls: toPolls(built, assembled.byTid),
		apScoreByTid: new Map(built.apScores.map((row) => [row.tid, row.score])),
		sosByTid: assembled.sosByTid,
	};
};

/** Publish today's AP ballot. The next day reads `tids` as its prior. */
export const updateApPoll = async () => {
	if (!collegeFootball()) {
		return;
	}
	const season = g.get("season");
	const assembled = await assembleWeeklyTeams(season);
	const priorTids = readStoredApPoll(season)?.tids ?? [];
	const built = buildWeeklyPolls(assembled.teams, priorTids);
	await setGameAttributes({
		apPoll: {
			season,
			priorTids,
			tids: built.apOrder,
		},
	});
};
