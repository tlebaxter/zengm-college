import { COLLEGIATE_GEO_MAP } from "../../../common/collegeTeamGeo.ts";
import {
	assignCelebrationBowl,
	assignCfpBowlPaths,
	assignCollegiateBowls,
	buildCfpField,
	buildFirstRound,
	buildSelectionCards,
	type AssignableBowlTeam,
	type BracketGame,
	type CfpCandidate,
	type CfpPathAssignment,
} from "../../../common/collegiateCfp.ts";
import type {
	BowlMatchup,
	BowlSelectionState,
	PlayoffSeries,
	PlayoffSeriesTeam,
} from "../../../common/types.ts";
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

const buildCollegiateFootballPostseason = async (
	fbsTeams: SourceTeam[],
	allTeams: SourceTeam[],
): Promise<{
	series: PlayoffSeries["series"];
	bowls: BowlMatchup[];
	selection: BowlSelectionState;
	tidPlayoffs: number[];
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

	const field = buildCfpField(candidates);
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
	const celebration = assignCelebrationBowl(bowlTeams);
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
	};
};

export default buildCollegiateFootballPostseason;
