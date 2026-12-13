import { buildCfpField, type CfpAutoBid } from "./collegiateCfp.ts";
import { PHASE } from "./constants.ts";
import {
	beatWinningFbsTeam,
	previousRanksFromTids,
	rankAp,
	rankCommittee,
	type CommitteeTeam,
	type ResumeGame,
	type ResumeTier,
} from "./collegiateResume.ts";

export type StandingsPollRow = {
	tid: number;
	rank: number;
	abbrev: string;
	region: string;
	imgURL?: string;
	imgURLSmall?: string;
	won: number;
	lost: number;
	tied: number;
	otl: number;
	autoBid?: CfpAutoBid;
};

export type StandingsPolls = {
	field: StandingsPollRow[];
	cfp: StandingsPollRow[];
	ap: StandingsPollRow[];
};

export const CFP_TOP_COUNT = 25;
export const AP_TOP_COUNT = 25;
/** First CFP top 25. Schedule day 1 is week 1, so this is week 10. */
export const CFP_RANKINGS_FIRST_WEEK = 10;

// The committee's first rankings come out in week 10. A finished season and
// the playoffs already have them. The preseason does not.
export const cfpRankingsAreAvailable = ({
	currentSeason,
	nextWeek,
	phase,
	season,
}: {
	currentSeason: number;
	nextWeek: number | undefined;
	phase: number;
	season: number;
}): boolean => {
	if (season < currentSeason) {
		return true;
	}
	if (season > currentSeason) {
		return false;
	}
	if (phase >= PHASE.PLAYOFFS) {
		return true;
	}
	if (phase < PHASE.REGULAR_SEASON) {
		return false;
	}
	if (nextWeek === undefined) {
		return true;
	}
	return nextWeek >= CFP_RANKINGS_FIRST_WEEK;
};

export type WeeklyPollTeam = {
	tid: number;
	cid: number;
	conference: string;
	tier: ResumeTier;
	games: readonly ResumeGame[];
	ovr: number;
	gamesPlayed: number;
	scheduledGames: number;
	lastTenMargin: number;
	quarterbackUnavailable?: boolean;
	/** Current standings leader of a Power conference. */
	p4Leader: boolean;
};

export type PollRank = {
	tid: number;
	rank: number;
};

export type FieldRank = PollRank & {
	autoBid: CfpAutoBid;
};

export type WeeklyPolls = {
	field: FieldRank[];
	cfp: PollRank[];
	ap: PollRank[];
	/** Full FBS order. The next simulated day uses this as its prior ballot. */
	apOrder: number[];
	apScores: { tid: number; score: number }[];
};

const committeeTeam = (team: WeeklyPollTeam): CommitteeTeam => ({
	tid: team.tid,
	games: team.games,
	quarterbackUnavailable: team.quarterbackUnavailable,
});

const cfpPool = (teams: readonly WeeklyPollTeam[]) =>
	teams.filter((team) => team.tier !== "FCS" || beatWinningFbsTeam(team.games));

// Power-conference leaders are the only conference autobids. One Group of Six
// spot goes to the highest-ranked Group of Six team. The committee orders the
// top 25 and the field. The AP ballot is a separate vote.
export const buildWeeklyPolls = (
	teams: readonly WeeklyPollTeam[],
	previousApTids: readonly number[],
): WeeklyPolls => {
	const pool = cfpPool(teams);
	const committee = rankCommittee(pool.map(committeeTeam));
	const rankByTid = new Map(committee.map((row, index) => [row.tid, index]));
	const powerChampionTids = new Set(
		teams.filter((team) => team.p4Leader).map((team) => team.tid),
	);
	const field = buildCfpField(
		pool.map((team) => ({
			tid: team.tid,
			cid: team.cid,
			region: team.conference,
			conference: team.conference,
			won: 0,
			lost: 0,
			tied: 0,
			rank: rankByTid.get(team.tid) ?? pool.length,
			confChampion: team.p4Leader,
			lat: 0,
			lon: 0,
		})),
		powerChampionTids,
	).map((team) => ({
		tid: team.tid,
		rank: team.seed,
		autoBid: team.autoBid,
	}));

	const cfp = committee.slice(0, CFP_TOP_COUNT).map((row, index) => ({
		tid: row.tid,
		rank: index + 1,
	}));

	const previousRank = previousRanksFromTids(previousApTids);
	const apRanked = rankAp(
		teams.map((team) => ({
			tid: team.tid,
			games: team.games,
			ovr: team.ovr,
			gamesPlayed: team.gamesPlayed,
			scheduledGames: team.scheduledGames,
			lastTenMargin: team.lastTenMargin,
			previousRank: previousRank.get(team.tid),
		})),
	);
	const fbs = new Set(
		teams.filter((team) => team.tier !== "FCS").map((team) => team.tid),
	);
	const apOrder = apRanked
		.filter((row) => fbs.has(row.tid))
		.map((row) => row.tid);

	return {
		field,
		cfp,
		ap: apOrder.slice(0, AP_TOP_COUNT).map((tid, index) => ({
			tid,
			rank: index + 1,
		})),
		apOrder,
		apScores: apRanked.map((row) => ({ tid: row.tid, score: row.score })),
	};
};
