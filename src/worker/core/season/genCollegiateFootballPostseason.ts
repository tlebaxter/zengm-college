import { COLLEGIATE_GEO_MAP } from "../../../common/collegeTeamGeo.ts";
import {
	assignCelebrationBowl,
	assignCfpBowlPaths,
	assignCollegiateBowls,
	buildCfpField,
	buildFirstRound,
	buildSelectionCards,
	chooseFcsCfpQualifier,
	insertFcsAtLarge,
	type AssignableBowlTeam,
	type BracketGame,
	type CfpCandidate,
	type CfpPathAssignment,
	type CfpSeed,
	type FcsCfpBid,
} from "../../../common/collegiateCfp.ts";
import type {
	BowlMatchup,
	BowlSelectionState,
	HeadToHead,
	PlayoffSeries,
	PlayoffSeriesTeam,
} from "../../../common/types.ts";
import { idb } from "../../db/index.ts";
import ovr from "../team/ovr.ts";
import {
	getCollegiateSos,
	getOpponentTiersFromHeadToHead,
	getPowerRankingScore,
	type CollegiateSosTier,
} from "../../views/powerRankingScore.ts";
import { g } from "../../util/index.ts";
import {
	ORDER_TEAMS_SEASON_ATTRS,
	ORDER_TEAMS_STATS,
	orderTeams,
} from "../../util/orderTeams.ts";
import type { TeamFiltered } from "../../../common/types.ts";

type SourceTeam = TeamFiltered<
	["tid", "region", "collegiateTier"],
	readonly [...typeof ORDER_TEAMS_SEASON_ATTRS, "confChampion"],
	typeof ORDER_TEAMS_STATS,
	number
>;

const conferenceByCid = () => {
	const byCid = new Map<number, { name: string; tier: "P4" | "G6" | "FCS" }>();
	for (const conf of g.get("confs")) {
		byCid.set(conf.cid, {
			name: conf.name,
			tier: conf.collegiateTier ?? "FCS",
		});
	}
	return byCid;
};

const toSeriesTeam = (team: {
	tid: number;
	cid: number;
	seed: number;
}): PlayoffSeriesTeam => ({
	tid: team.tid,
	cid: team.cid,
	seed: team.seed,
	won: 0,
});

const toMatchup = (game: BracketGame) => ({
	home: toSeriesTeam(game.home),
	away: toSeriesTeam(game.away),
	name: game.name,
	city: game.city,
	dateLabel: game.dateLabel,
	postseasonOrder: game.postseasonOrder,
	neutralSite: game.neutralSite,
});

const toBowl = (
	bowl: {
		id: string;
		name: string;
		city: string;
		dateLabel: string;
		postseasonOrder: number;
		payout: number;
		tieIn: string;
		homeTid: number;
		awayTid: number;
		homeCid: number;
		awayCid: number;
		celebration: boolean;
	},
	homeSeed: number,
	awaySeed: number,
): BowlMatchup => ({
	bowlId: bowl.id,
	name: bowl.name,
	city: bowl.city,
	dateLabel: bowl.dateLabel,
	postseasonOrder: bowl.postseasonOrder,
	payout: bowl.payout,
	tieIn: bowl.tieIn,
	neutralSite: true,
	celebration: bowl.celebration,
	home: {
		tid: bowl.homeTid,
		cid: bowl.homeCid,
		seed: homeSeed,
		won: 0,
	},
	away: {
		tid: bowl.awayTid,
		cid: bowl.awayCid,
		seed: awaySeed,
		won: 0,
	},
});

const regularSeasonWinsFor = (
	headToHead: HeadToHead,
	winnerTid: number,
	opponentTid: number,
) => {
	const lowTid = Math.min(winnerTid, opponentTid);
	const highTid = Math.max(winnerTid, opponentTid);
	const record = headToHead.regularSeason[lowTid]?.[highTid];
	if (!record) {
		return 0;
	}
	if (winnerTid === lowTid) {
		return record.won + record.otw;
	}
	return record.lost + record.otl;
};

const beatCommitteeTop25 = (
	headToHead: HeadToHead | undefined,
	fcsTid: number,
	top25Tids: ReadonlySet<number>,
) => {
	if (!headToHead) {
		return false;
	}
	for (const fbsTid of top25Tids) {
		if (regularSeasonWinsFor(headToHead, fcsTid, fbsTid) >= 1) {
			return true;
		}
	}
	return false;
};

const winsLastTenOf = (
	results: readonly (-1 | 0 | 1 | "OTL")[] | undefined,
) => {
	let wins = 0;
	for (const result of results ?? []) {
		if (result === 1) {
			wins += 1;
		}
	}
	return wins;
};

const rosterOvrByTid = async (tids: readonly number[]) => {
	const ovrs = new Map<number, number>();
	if (tids.length === 0) {
		return ovrs;
	}
	const wanted = new Set(tids);
	const players = await idb.cache.players.indexGetAll("playersByTid", [
		Math.min(...tids),
		Math.max(...tids),
	]);
	const rosters = new Map<
		number,
		{
			injury: (typeof players)[number]["injury"];
			value: number;
			ratings: { ovr: number; pos: string };
		}[]
	>();
	for (const player of players) {
		if (!wanted.has(player.tid)) {
			continue;
		}
		const rating = player.ratings.at(-1);
		if (!rating) {
			continue;
		}
		const roster = rosters.get(player.tid) ?? [];
		roster.push({
			injury: player.injury,
			value: player.value,
			ratings: {
				ovr: rating.ovr,
				pos: rating.pos,
			},
		});
		rosters.set(player.tid, roster);
	}
	for (const [tid, roster] of rosters) {
		ovrs.set(tid, roster.length > 0 ? ovr(roster) : 0);
	}
	return ovrs;
};

const powerScoreOf = ({
	team,
	rosterOvrs,
	winsLastTenByTid,
	sosByTid,
	numGames,
}: {
	team: SourceTeam;
	rosterOvrs: ReadonlyMap<number, number>;
	winsLastTenByTid: ReadonlyMap<number, number>;
	sosByTid: ReadonlyMap<number, number>;
	numGames: number;
}) => {
	const gamesPlayed = team.stats.gp;
	const margin =
		gamesPlayed > 0 ? (team.stats.pts - team.stats.oppPts) / gamesPlayed : 0;
	return getPowerRankingScore({
		mov: margin,
		gp: gamesPlayed,
		numGames,
		ovr: rosterOvrs.get(team.tid) ?? 0,
		winsLastTen: winsLastTenByTid.get(team.tid) ?? 0,
		collegiateSos: sosByTid.get(team.tid),
	});
};

const fcsPlayoffLongshot = async ({
	fbsRanked,
	fcsTeams,
	tierByTid,
	conferenceNameByCid,
}: {
	fbsRanked: SourceTeam[];
	fcsTeams: SourceTeam[];
	tierByTid: ReadonlyMap<number, CollegiateSosTier>;
	conferenceNameByCid: ReadonlyMap<number, string>;
}): Promise<
	| {
			team: SourceTeam;
			seed: Omit<CfpSeed, "seed" | "autoBid">;
	  }
	| undefined
> => {
	const cutoff = fbsRanked[23] ?? fbsRanked.at(-1);
	if (!cutoff) {
		return undefined;
	}
	const top25Tids = new Set(fbsRanked.slice(0, 25).map((team) => team.tid));
	const headToHead = await idb.cache.headToHeads.get(g.get("season"));
	const challengers = fcsTeams.filter(
		(team) =>
			team.seasonAttrs.lost <= 1 &&
			beatCommitteeTop25(headToHead, team.tid, top25Tids),
	);
	if (challengers.length === 0) {
		return undefined;
	}

	const scoredTids = [cutoff.tid, ...challengers.map((team) => team.tid)];
	const [rosterOvrs, teamSeasons] = await Promise.all([
		rosterOvrByTid(scoredTids),
		idb.cache.teamSeasons.indexGetAll("teamSeasonsBySeasonTid", [
			[g.get("season")],
			[g.get("season"), "Z"],
		]),
	]);
	const winsLastTenByTid = new Map(
		teamSeasons.map((teamSeason) => [
			teamSeason.tid,
			winsLastTenOf(teamSeason.lastTen),
		]),
	);
	const sosByTid = new Map<number, number>();
	if (headToHead) {
		for (const tid of scoredTids) {
			const sos = getCollegiateSos(
				getOpponentTiersFromHeadToHead(tid, headToHead, tierByTid),
			);
			if (sos !== undefined) {
				sosByTid.set(tid, sos);
			}
		}
	}
	const numGames = Math.max(g.get("numGames"), 1);
	const scoreFor = (team: SourceTeam) =>
		powerScoreOf({
			team,
			rosterOvrs,
			winsLastTenByTid,
			sosByTid,
			numGames,
		});
	const bids: (FcsCfpBid & { team: SourceTeam })[] = challengers.map(
		(team) => ({
			tid: team.tid,
			lost: team.seasonAttrs.lost,
			beatTop25Fbs: true,
			powerScore: scoreFor(team),
			team,
		}),
	);
	const qualifier = chooseFcsCfpQualifier(bids, scoreFor(cutoff));
	if (!qualifier) {
		return undefined;
	}
	const region =
		qualifier.team.region ||
		g.get("teamInfoCache")[qualifier.team.tid]?.region ||
		"";
	const geo = COLLEGIATE_GEO_MAP[region];
	return {
		team: qualifier.team,
		seed: {
			tid: qualifier.team.tid,
			cid: qualifier.team.seasonAttrs.cid,
			region,
			conference: conferenceNameByCid.get(qualifier.team.seasonAttrs.cid) ?? "",
			won: qualifier.team.seasonAttrs.won,
			lost: qualifier.team.seasonAttrs.lost,
			tied: qualifier.team.seasonAttrs.tied,
			lat: geo?.lat ?? 0,
			lon: geo?.lon ?? 0,
		},
	};
};

const buildCollegiateFootballPostseason = async (
	fbsTeams: SourceTeam[],
	allTeams: SourceTeam[],
): Promise<{
	series: PlayoffSeries["series"];
	bowls: BowlMatchup[];
	selection: BowlSelectionState;
	tidPlayoffs: number[];
	fcsAtLargeTid?: number;
}> => {
	const confs = conferenceByCid();
	const ranked = await orderTeams(fbsTeams, allTeams);
	const rankByTid = new Map(ranked.map((team, index) => [team.tid, index]));
	const candidates: CfpCandidate[] = [];
	const bowlTeams: AssignableBowlTeam[] = [];

	for (const team of fbsTeams) {
		const conf = confs.get(team.seasonAttrs.cid);
		const info = g.get("teamInfoCache")[team.tid];
		const region = team.region || info?.region || "";
		const geo = COLLEGIATE_GEO_MAP[region];
		const conference = conf?.name ?? "";
		const tier =
			team.collegiateTier ??
			(conf?.tier === "P4" || conf?.tier === "G6" ? conf.tier : "FCS");
		candidates.push({
			tid: team.tid,
			cid: team.seasonAttrs.cid,
			region,
			conference,
			won: team.seasonAttrs.won,
			lost: team.seasonAttrs.lost,
			tied: team.seasonAttrs.tied,
			rank: rankByTid.get(team.tid) ?? fbsTeams.length,
			confChampion: team.seasonAttrs.confChampion === true,
			lat: geo?.lat ?? 0,
			lon: geo?.lon ?? 0,
		});
		bowlTeams.push({
			tid: team.tid,
			cid: team.seasonAttrs.cid,
			region,
			conference,
			won: team.seasonAttrs.won,
			lost: team.seasonAttrs.lost,
			tied: team.seasonAttrs.tied,
			rank: rankByTid.get(team.tid) ?? fbsTeams.length,
			tier: tier === "FCS" ? "G6" : tier,
		});
	}

	const fcsRanked = await orderTeams(
		allTeams.filter((team) => {
			const tier = confs.get(team.seasonAttrs.cid)?.tier;
			return tier === "FCS";
		}),
		allTeams,
	);
	for (const [index, team] of fcsRanked.entries()) {
		const conf = confs.get(team.seasonAttrs.cid);
		const region =
			team.region || g.get("teamInfoCache")[team.tid]?.region || "";
		bowlTeams.push({
			tid: team.tid,
			cid: team.seasonAttrs.cid,
			region,
			conference: conf?.name ?? "",
			won: team.seasonAttrs.won,
			lost: team.seasonAttrs.lost,
			tied: team.seasonAttrs.tied,
			rank: index,
			tier: "FCS",
		});
	}

	const tierByTid = new Map<number, CollegiateSosTier>();
	for (const team of allTeams) {
		const tier = confs.get(team.seasonAttrs.cid)?.tier;
		if (tier === "P4" || tier === "G6" || tier === "FCS") {
			tierByTid.set(team.tid, tier);
		}
	}
	const conferenceNameByCid = new Map(
		[...confs].map(([cid, conf]) => [cid, conf.name]),
	);
	const longshot = await fcsPlayoffLongshot({
		fbsRanked: ranked,
		fcsTeams: fcsRanked,
		tierByTid,
		conferenceNameByCid,
	});
	const fbsField = buildCfpField(candidates);
	const field = longshot ? insertFcsAtLarge(fbsField, longshot.seed) : fbsField;
	const fcsAtLargeTid =
		longshot && field.some((team) => team.tid === longshot.team.tid)
			? longshot.team.tid
			: undefined;
	const playoffTids = new Set(field.map((team) => team.tid));
	const userTid = g.get("userTid");
	const userSeed = field.find((team) => team.tid === userTid)?.seed;
	const paths: CfpPathAssignment = assignCfpBowlPaths(
		field,
		g.get("season"),
		userSeed === 1 || userSeed === 2 || userSeed === 3 ? userSeed : undefined,
	);
	const firstRound = buildFirstRound(field);
	const series: PlayoffSeries["series"] = [[], [], [], [], []];
	series[0] = firstRound.map(toMatchup);

	const assigned = assignCollegiateBowls({
		teams: bowlTeams,
		season: g.get("season"),
		playoffTids,
	});
	const celebration = assignCelebrationBowl(
		bowlTeams.filter((team) => !playoffTids.has(team.tid)),
	);
	const bowls = assigned.bowls.map((bowl, index) =>
		toBowl(bowl, index * 2 + 1, index * 2 + 2),
	);
	if (celebration) {
		bowls.push(toBowl(celebration, 1, 2));
	}
	bowls.sort(
		(a, b) =>
			(a.postseasonOrder ?? 0) - (b.postseasonOrder ?? 0) ||
			(b.payout ?? 0) - (a.payout ?? 0),
	);

	const cards = buildSelectionCards({
		seedCount: field.length,
		bowlCount: bowls.length,
		hasLeftOut: assigned.leftOutTids.length > 0,
	});

	const selection: BowlSelectionState = {
		cursor: 0,
		loggedThrough: 0,
		done: cards.length === 0,
		payoutsApplied: false,
		paidQuarterfinal: false,
		paidSemifinal: false,
		paidChampionship: false,
		quarterfinalBySeed: paths.quarterfinalBySeed,
		semifinalForSeed1: paths.semifinalForSeed1,
		semifinalOther: paths.semifinalOther,
		awaitingSeed: paths.awaitingSeed,
		seeds: field.map((team) => ({
			seed: team.seed,
			tid: team.tid,
			cid: team.cid,
			autoBid: team.autoBid,
		})),
		leftOutTids: assigned.leftOutTids,
	};

	return {
		series,
		bowls,
		selection,
		tidPlayoffs: field.map((team) => team.tid),
		...(fcsAtLargeTid === undefined ? {} : { fcsAtLargeTid }),
	};
};

export default buildCollegiateFootballPostseason;
