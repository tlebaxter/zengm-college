import { getPowerRankingScore } from "../../views/powerRankingScore.ts";
import {
	hypeTargetFromRank,
	stepHype,
	type CollegiateTier,
} from "../../../common/collegiateFinance.ts";
import { idb } from "../../db/index.ts";
import { g } from "../../util/index.ts";

const tierOvr = (tier: CollegiateTier) =>
	tier === "P4" ? 75 : tier === "G6" ? 60 : 45;

const tierSos = (tier: CollegiateTier) =>
	tier === "P4" ? 0.4 : tier === "G6" ? 0 : -0.4;

export const updateCollegiateHype = async () => {
	if (!g.get("collegiateMode")) {
		return;
	}
	const season = g.get("season");
	const teams = (await idb.cache.teams.getAll()).filter(
		(team) => !team.disabled && team.collegiateTier !== undefined,
	);
	const rows = [];
	for (const team of teams) {
		const teamSeason = await idb.cache.teamSeasons.indexGet(
			"teamSeasonsByTidSeason",
			[team.tid, season],
		);
		if (!teamSeason) {
			continue;
		}
		const gp =
			teamSeason.won +
			teamSeason.lost +
			teamSeason.tied +
			(teamSeason.otl ?? 0);
		if (gp < 3) {
			continue;
		}
		const stats = await idb.cache.teamStats.indexGet("teamStatsByPlayoffsTid", [
			false,
			team.tid,
		]);
		const winsLastTen = teamSeason.lastTen.filter(
			(result) => result === 1,
		).length;
		const mov =
			stats !== undefined && "mov" in stats && typeof stats.mov === "number"
				? stats.mov
				: 0;
		const tier = team.collegiateTier ?? "FCS";
		rows.push({
			teamSeason,
			score: getPowerRankingScore({
				mov,
				gp,
				numGames: g.get("numGames"),
				ovr: teamSeason.ovrStart ?? tierOvr(tier),
				winsLastTen,
				collegiateSos: tierSos(tier),
			}),
		});
	}
	rows.sort((a, b) => b.score - a.score);
	for (let i = 0; i < rows.length; i++) {
		const row = rows[i]!;
		const prestige = row.teamSeason.prestige ?? 50;
		const target = hypeTargetFromRank(i + 1, rows.length, prestige);
		row.teamSeason.hype = stepHype(row.teamSeason.hype, target);
		await idb.cache.teamSeasons.put(row.teamSeason);
	}
};
