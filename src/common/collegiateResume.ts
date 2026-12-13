import type { HeadToHead } from "./types.ts";

export type ResumeTier = "P4" | "G6" | "FCS";

export type ResumeResult = "win" | "loss" | "tie";

export type ResumeGame = {
	opponentTid: number;
	opponentTier: ResumeTier;
	opponentWinPct: number;
	result: ResumeResult;
	/** Points scored minus points allowed in this game. */
	margin: number;
};

export type CommitteeTeam = {
	tid: number;
	games: readonly ResumeGame[];
	quarterbackUnavailable?: boolean;
};

export type CommitteeRanking = {
	tid: number;
	resume: number;
	sos: number;
};

type HeadToHeadRecord = HeadToHead["regularSeason"][number][number];

const TIER_PRIOR: Record<ResumeTier, number> = {
	P4: 0.78,
	G6: 0.34,
	FCS: 0.08,
};

const PRIOR_WEIGHT = 0.7;
const RECORD_WEIGHT = 0.3;
const WIN_BASE = 1;
const WIN_QUALITY = 3.2;
const LOSS_SCALE = 3.4;
const MARGIN_CAP = 14;
const MARGIN_WEIGHT = 0.025;
const OVR_WEIGHT = 0.12;

/** Resume gaps at least this large are not comparable, so head-to-head cannot cross them. */
export const COMMITTEE_BAND = 2;

/** Inside a comparable group, schedule and the other factors break only a real tie. */
const RESUME_TIE = 0.05;
const SOS_TIE = 1e-9;

const clamp = (value: number, min: number, max: number) =>
	Math.min(max, Math.max(min, value));

export const isResumeTier = (tier: unknown): tier is ResumeTier =>
	tier === "P4" || tier === "G6" || tier === "FCS";

export const recordWinPct = (record: {
	won: number;
	lost: number;
	tied?: number;
	otl?: number;
}) => {
	const tied = record.tied ?? 0;
	const otl = record.otl ?? 0;
	const games = record.won + record.lost + tied + otl;
	if (games <= 0) {
		return 0;
	}
	return (record.won + 0.5 * tied) / games;
};

export const opponentQuality = (tier: ResumeTier, opponentWinPct: number) =>
	PRIOR_WEIGHT * TIER_PRIOR[tier] + RECORD_WEIGHT * clamp(opponentWinPct, 0, 1);

const resultValue = (quality: number, result: ResumeResult) => {
	const win = WIN_BASE + WIN_QUALITY * quality;
	const loss = -LOSS_SCALE * (1 - quality);
	if (result === "win") {
		return win;
	}
	if (result === "loss") {
		return loss;
	}
	return (win + loss) / 2;
};

export const gameResumeValue = (game: ResumeGame) =>
	resultValue(
		opponentQuality(game.opponentTier, game.opponentWinPct),
		game.result,
	);

export const resumeScore = (games: readonly ResumeGame[]) => {
	let score = 0;
	for (const game of games) {
		score += gameResumeValue(game);
	}
	return score;
};

export const averageOpponentQuality = (games: readonly ResumeGame[]) => {
	if (games.length === 0) {
		return 0;
	}
	let sum = 0;
	for (const game of games) {
		sum += opponentQuality(game.opponentTier, game.opponentWinPct);
	}
	return sum / games.length;
};

export const apScore = ({
	games,
	ovr,
	gamesPlayed,
	scheduledGames,
}: {
	games: readonly ResumeGame[];
	ovr: number;
	gamesPlayed: number;
	scheduledGames: number;
}) => {
	let score = resumeScore(games);
	for (const game of games) {
		score += MARGIN_WEIGHT * clamp(game.margin, -MARGIN_CAP, MARGIN_CAP);
	}
	if (scheduledGames > 0) {
		const played = Math.min(Math.max(gamesPlayed, 0), scheduledGames);
		score += ovr * OVR_WEIGHT * (1 - played / scheduledGames);
	}
	return score;
};

/** How many teams receive AP votes. Ranks outside this get no ballot bonus. */
export const AP_BALLOT_SIZE = 25;

/**
 * Bonus for last week's No. 1 versus an unranked team: about one win over a
 * .500 Power opponent. A normal loss still costs several spots.
 */
export const AP_INERTIA_SPAN = 3.3;

/** Each last-ten result above or below .500. Small enough that it does not recount the season. */
const LAST_TEN_WEIGHT = 0.12;

export type ApTeam = {
	tid: number;
	games: readonly ResumeGame[];
	ovr: number;
	gamesPlayed: number;
	scheduledGames: number;
	/** Wins minus losses over the last ten. Overtime losses count as losses. */
	lastTenMargin: number;
	/** 1-based rank on the previous ballot. Absent when the team was unranked. */
	previousRank?: number;
};

export type ApRanking = {
	tid: number;
	score: number;
};

export const lastTenNet = (
	lastTen: readonly (-1 | 0 | 1 | "OTL")[] | undefined,
) => {
	if (!lastTen) {
		return 0;
	}
	let net = 0;
	for (const result of lastTen) {
		if (result === 1) {
			net += 1;
		} else if (result === -1 || result === "OTL") {
			net -= 1;
		}
	}
	return net;
};

export const apInertia = (previousRank: number | undefined) => {
	if (
		previousRank === undefined ||
		previousRank < 1 ||
		previousRank > AP_BALLOT_SIZE
	) {
		return 0;
	}
	return (
		((AP_BALLOT_SIZE + 1 - previousRank) / AP_BALLOT_SIZE) * AP_INERTIA_SPAN
	);
};

/** 1-based ranks for the top of a previous ballot. Later tids are unranked. */
export const previousRanksFromTids = (tids: readonly number[]) => {
	const ranks = new Map<number, number>();
	for (const [index, tid] of tids.entries()) {
		if (index >= AP_BALLOT_SIZE) {
			break;
		}
		ranks.set(tid, index + 1);
	}
	return ranks;
};

// Voters notice a capped margin, recent form, and fading preseason reputation.
// Last week's ballot sticks. Head-to-head and injuries are not separate rules:
// the game is already in the resume, and margin nudges that one result.
export const rankAp = (teams: readonly ApTeam[]): ApRanking[] => {
	const ranked = teams.map((team) => ({
		tid: team.tid,
		score:
			apScore({
				games: team.games,
				ovr: team.ovr,
				gamesPlayed: team.gamesPlayed,
				scheduledGames: team.scheduledGames,
			}) +
			LAST_TEN_WEIGHT * team.lastTenMargin +
			apInertia(team.previousRank),
	}));
	ranked.sort((a, b) => b.score - a.score || a.tid - b.tid);
	return ranked;
};

const gamesFromRecord = (
	record: HeadToHeadRecord,
	reversed: boolean,
	opponentTid: number,
	lookup: (opponentTid: number) => { tier: ResumeTier; winPct: number },
) => {
	const wins = reversed
		? record.lost + (record.otl ?? 0)
		: record.won + (record.otw ?? 0);
	const losses = reversed
		? record.won + (record.otw ?? 0)
		: record.lost + (record.otl ?? 0);
	const ties = record.tied ?? 0;
	const played = wins + losses + ties;
	if (played <= 0) {
		return [];
	}
	const marginTotal = reversed
		? record.oppPts - record.pts
		: record.pts - record.oppPts;
	const margin = marginTotal / played;
	const opponent = lookup(opponentTid);
	const games: ResumeGame[] = [];
	const push = (count: number, result: ResumeResult) => {
		for (let i = 0; i < count; i++) {
			games.push({
				opponentTid,
				opponentTier: opponent.tier,
				opponentWinPct: opponent.winPct,
				result,
				margin,
			});
		}
	};
	push(wins, "win");
	push(losses, "loss");
	push(ties, "tie");
	return games;
};

export const gamesForTeam = (
	tid: number,
	regularSeason: HeadToHead["regularSeason"],
	lookup: (opponentTid: number) => { tier: ResumeTier; winPct: number },
) => {
	const games: ResumeGame[] = [];
	const asFirst = regularSeason[tid];
	if (asFirst) {
		for (const [oppTid, record] of Object.entries(asFirst)) {
			games.push(...gamesFromRecord(record, false, Number(oppTid), lookup));
		}
	}
	for (const [tid0, opponents] of Object.entries(regularSeason)) {
		const firstTid = Number(tid0);
		if (firstTid >= tid) {
			continue;
		}
		const record = opponents[tid];
		if (record) {
			games.push(...gamesFromRecord(record, true, firstTid, lookup));
		}
	}
	return games;
};

/** A win over an FBS team that finished at .500 or better. */
export const beatWinningFbsTeam = (games: readonly ResumeGame[]) =>
	games.some(
		(game) =>
			game.result === "win" &&
			game.opponentTier !== "FCS" &&
			game.opponentWinPct >= 0.5,
	);

type ScoredTeam = {
	team: CommitteeTeam;
	resume: number;
	sos: number;
};

const resumesTied = (a: ScoredTeam, b: ScoredTeam) =>
	Math.abs(a.resume - b.resume) < RESUME_TIE;

const schedulesTied = (a: ScoredTeam, b: ScoredTeam) =>
	Math.abs(a.sos - b.sos) < SOS_TIE;

const sharedOpponents = (slice: readonly ScoredTeam[]) => {
	const counts = new Map<number, number>();
	for (const row of slice) {
		const seen = new Set<number>();
		for (const game of row.team.games) {
			seen.add(game.opponentTid);
		}
		for (const opponentTid of seen) {
			counts.set(opponentTid, (counts.get(opponentTid) ?? 0) + 1);
		}
	}
	const shared = new Set<number>();
	for (const [opponentTid, count] of counts) {
		if (count >= 2) {
			shared.add(opponentTid);
		}
	}
	return shared;
};

const winPctAgainst = (team: CommitteeTeam, opponents: ReadonlySet<number>) => {
	let wins = 0;
	let losses = 0;
	let ties = 0;
	for (const game of team.games) {
		if (!opponents.has(game.opponentTid)) {
			continue;
		}
		if (game.result === "win") {
			wins += 1;
		} else if (game.result === "loss") {
			losses += 1;
		} else {
			ties += 1;
		}
	}
	const played = wins + losses + ties;
	if (played === 0) {
		return 0;
	}
	return (wins + 0.5 * ties) / played;
};

const sortTieSlice = (slice: ScoredTeam[]) => {
	if (slice.length <= 1) {
		return slice;
	}
	const shared = sharedOpponents(slice);
	return [...slice].sort((a, b) => {
		const common =
			winPctAgainst(b.team, shared) - winPctAgainst(a.team, shared);
		if (common !== 0) {
			return common;
		}
		const availability =
			(a.team.quarterbackUnavailable ? 1 : 0) -
			(b.team.quarterbackUnavailable ? 1 : 0);
		if (availability !== 0) {
			return availability;
		}
		return a.team.tid - b.team.tid;
	});
};

const sortByResumeAndSchedule = (cluster: ScoredTeam[]) => {
	const ordered = [...cluster].sort((a, b) => {
		if (!resumesTied(a, b)) {
			return b.resume - a.resume;
		}
		if (!schedulesTied(a, b)) {
			return b.sos - a.sos;
		}
		return a.team.tid - b.team.tid;
	});
	const result: ScoredTeam[] = [];
	let index = 0;
	while (index < ordered.length) {
		let end = index + 1;
		while (
			end < ordered.length &&
			resumesTied(ordered[index]!, ordered[end]!) &&
			schedulesTied(ordered[index]!, ordered[end]!)
		) {
			end += 1;
		}
		result.push(...sortTieSlice(ordered.slice(index, end)));
		index = end;
	}
	return result;
};

const wonHeadToHead = (team: CommitteeTeam, opponentTid: number) =>
	team.games.some(
		(game) => game.opponentTid === opponentTid && game.result === "win",
	);

const applyHeadToHead = (cluster: ScoredTeam[]) => {
	const next = [...cluster];
	const limit = next.length;
	for (let pass = 0; pass < limit; pass++) {
		let swapped = false;
		for (let i = 0; i < next.length - 1; i++) {
			const higher = next[i]!;
			const lower = next[i + 1]!;
			const lowerWon = wonHeadToHead(lower.team, higher.team.tid);
			const higherWon = wonHeadToHead(higher.team, lower.team.tid);
			if (lowerWon && !higherWon) {
				next[i] = lower;
				next[i + 1] = higher;
				swapped = true;
			}
		}
		if (!swapped) {
			return next;
		}
	}
	// A cycle has no stable head-to-head order, so the schedule order stands.
	return cluster;
};

// Resume is the order. Schedule strength, common opponents, quarterback
// availability, and team id break ties. Head-to-head can swap neighbors inside
// a band of one ordinary win, and a cycle leaves that schedule order in place.
export const rankCommittee = (
	teams: readonly CommitteeTeam[],
): CommitteeRanking[] => {
	const scored = teams.map((team) => ({
		team,
		resume: resumeScore(team.games),
		sos: averageOpponentQuality(team.games),
	}));
	scored.sort((a, b) => b.resume - a.resume || a.team.tid - b.team.tid);

	const clusters: ScoredTeam[][] = [];
	for (const row of scored) {
		const current = clusters.at(-1);
		const previous = current?.at(-1);
		if (
			!current ||
			!previous ||
			previous.resume - row.resume >= COMMITTEE_BAND
		) {
			clusters.push([row]);
		} else {
			current.push(row);
		}
	}

	const ordered: ScoredTeam[] = [];
	for (const cluster of clusters) {
		ordered.push(...applyHeadToHead(sortByResumeAndSchedule(cluster)));
	}
	return ordered.map((row) => ({
		tid: row.team.tid,
		resume: row.resume,
		sos: row.sos,
	}));
};
