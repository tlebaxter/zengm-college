import type {
	Player,
	Team,
	TeamSeasonWithoutKey,
} from "../../../common/types.ts";

type TeamLike = Pick<Team, "tid" | "collegiateTier">;

type TeamSeasonLike = Pick<
	TeamSeasonWithoutKey,
	"won" | "lost" | "tied" | "otl" | "playoffRoundsWon" | "boosterStrength"
>;

type AwardPlayerLike = {
	tid?: number;
};

type AwardsLike = Record<string, unknown>;

export type ComputeStarBoostsInput = {
	team: TeamLike;
	teamSeason: TeamSeasonLike;
	players: Pick<Player, "tid" | "awards" | "stats">[];
	awards?: AwardsLike;
	season: number;
	numPlayoffRounds: number;
	recentTeamSeasons?: TeamSeasonLike[];
};

const bound = (value: number, min: number, max: number) =>
	Math.max(min, Math.min(max, value));

const isAwardPlayerForTid = (
	value: unknown,
	tid: number,
): value is AwardPlayerLike =>
	typeof value === "object" &&
	value !== null &&
	"tid" in value &&
	(value as AwardPlayerLike).tid === tid;

const awardWinnerTidMatches = (
	awards: AwardsLike | undefined,
	keys: string[],
	tid: number,
) => keys.some((key) => isAwardPlayerForTid(awards?.[key], tid));

const countFirstTeamAllAmericans = (
	players: Pick<Player, "tid" | "awards">[],
	tid: number,
	season: number,
) =>
	players.filter(
		(p) =>
			p.tid === tid &&
			p.awards.some(
				(award) =>
					award.season === season &&
					(award.type === "First Team All-American" ||
						award.type === "First Team All-League"),
			),
	).length;

const getNumericStat = (row: unknown, key: string) => {
	if (typeof row !== "object" || row === null) {
		return 0;
	}

	const value = (row as Record<string, unknown>)[key];
	return typeof value === "number" ? value : 0;
};

const hasTopThreeMajorFootballStat = (
	players: Pick<Player, "tid" | "stats">[],
	tid: number,
	season: number,
) => {
	const statKeys = ["pssYds", "rusYds", "recYds", "allPurposeYds"] as const;

	for (const statKey of statKeys) {
		const ranked = players
			.map((p) => {
				const row = p.stats.find(
					(statRow) => statRow.season === season && statRow.playoffs !== true,
				);
				if (!row) {
					return undefined;
				}

				const value =
					statKey === "allPurposeYds"
						? getNumericStat(row, "rusYds") +
							getNumericStat(row, "recYds") +
							getNumericStat(row, "krYds") +
							getNumericStat(row, "prYds")
						: getNumericStat(row, statKey);

				return {
					tid: p.tid,
					value,
				};
			})
			.filter((row): row is { tid: number; value: number } => row !== undefined)
			.sort((a, b) => b.value - a.value);

		if (ranked.slice(0, 3).some((row) => row.tid === tid && row.value > 0)) {
			return true;
		}
	}

	return false;
};

const getGamesPlayed = (teamSeason: TeamSeasonLike) =>
	teamSeason.won +
	teamSeason.lost +
	(teamSeason.tied ?? 0) +
	(teamSeason.otl ?? 0);

const isSub500 = (teamSeason: TeamSeasonLike) => {
	const gamesPlayed = getGamesPlayed(teamSeason);
	if (gamesPlayed === 0) {
		return false;
	}

	return (teamSeason.won + 0.5 * (teamSeason.tied ?? 0)) / gamesPlayed < 0.5;
};

export const computeStarBoosts = ({
	team,
	teamSeason,
	players,
	awards,
	season,
	numPlayoffRounds,
	recentTeamSeasons = [],
}: ComputeStarBoostsInput) => {
	let boost = 0;

	if (awardWinnerTidMatches(awards, ["mvp"], team.tid)) {
		boost += 25;
	}

	if (awardWinnerTidMatches(awards, ["opoy", "poy", "dpoy"], team.tid)) {
		boost += 10;
	}

	boost += Math.min(
		20,
		countFirstTeamAllAmericans(players, team.tid, season) * 8,
	);

	const isLowerTier =
		team.collegiateTier === "G6" || team.collegiateTier === "FCS";
	if (
		isLowerTier &&
		teamSeason.won >= 8 &&
		hasTopThreeMajorFootballStat(players, team.tid, season)
	) {
		boost += 15;
	}

	if (isLowerTier && teamSeason.won >= 10) {
		boost += 10;
	}

	if (numPlayoffRounds > 0 && teamSeason.playoffRoundsWon >= numPlayoffRounds) {
		boost += 20;
	} else if (teamSeason.playoffRoundsWon > 0) {
		boost += 5;
	}

	if (
		[teamSeason, ...recentTeamSeasons].slice(0, 3).length === 3 &&
		[teamSeason, ...recentTeamSeasons].slice(0, 3).every(isSub500)
	) {
		boost -= 10;
	}

	return bound(boost, 0, 100);
};
