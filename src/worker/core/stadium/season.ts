import { idb } from "../../db/index.ts";
import { g, helpers } from "../../util/index.ts";
import { isCollegeFootballStadiumLeague } from "../../../common/stadium/gate.ts";
import {
	advanceStadiumYear,
	maturedEngaged,
} from "../../../common/stadium/year.ts";
import { openCapacity } from "../../../common/stadium/capacity.ts";
import { totalBondDebt } from "../../../common/stadium/funding.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { isServiceAcademy } from "../../../common/collegiateServiceAcademy.ts";
import type { Team, TeamSeason } from "../../../common/types.ts";
import { chooseAiEdit, confirmDraft, startDonorDrive } from "./confirm.ts";

const tierOf = (team: Team): "P4" | "G6" | "FCS" | "none" => {
	if (
		team.collegiateTier === "P4" ||
		team.collegiateTier === "G6" ||
		team.collegiateTier === "FCS"
	) {
		return team.collegiateTier;
	}
	return "none";
};

const trailingRevenue = async (tid: number, season: number) => {
	const rows = await idb.cache.teamSeasons.indexGetAll(
		"teamSeasonsByTidSeason",
		[
			[tid, season - 2],
			[tid, season],
		],
	);
	return rows.reduce((sum, row) => {
		const revenue = Object.values(row.revenues).reduce(
			(inner, value) => inner + (typeof value === "number" ? value : 0),
			0,
		);
		return sum + revenue;
	}, 0);
};

const applyFacilitiesFloor = (team: Team) => {
	if (!team.stadium) {
		return;
	}
	const complex = team.stadium.zones.find(
		(zone) => zone.kind === "endComplex" && !zone.closed && zone.seats > 0,
	);
	const floors = [45, 55, 70];
	if (complex) {
		const floor = complex.seats >= 2000 ? 70 : complex.seats >= 800 ? 55 : 45;
		if (team.budget.facilities < floor) {
			team.budget.facilities = floor;
		}
		return;
	}
	if (floors.includes(team.budget.facilities)) {
		team.budget.facilities = DEFAULT_LEVEL;
	}
};

const donorFor = (team: Team, teamSeason: TeamSeason) => {
	const stadium = team.stadium;
	if (!stadium) {
		throw new Error("College football team is missing a stadium");
	}
	const played = teamSeason.won + teamSeason.lost;
	return {
		alumniSize: team.alumniSize ?? (team.schoolSize ?? 20000) * 10,
		alumniWealth: teamSeason.alumniWealth ?? 40,
		boosterStrength: teamSeason.boosterStrength ?? 0,
		prestige: teamSeason.hype * 100,
		winPct: played > 0 ? helpers.calcWinp(teamSeason) : 0.5,
		maturedEngaged: maturedEngaged(stadium, g.get("season")),
		fatigue: stadium.fatigueUntilSeason > g.get("season"),
		academy: isServiceAcademy(team.region),
		tier: tierOf(team),
	};
};

export const applyStadiumSeasonEnd = async () => {
	if (!isCollegeFootballStadiumLeague(g.get("collegiateMode"))) {
		return;
	}
	const season = g.get("season");
	const teams = await idb.cache.teams.getAll();
	for (const team of teams) {
		if (team.disabled || !team.stadium) {
			continue;
		}
		const teamSeason = await idb.cache.teamSeasons.indexGet(
			"teamSeasonsByTidSeason",
			[team.tid, season],
		);
		if (!teamSeason) {
			continue;
		}
		const revenue = await trailingRevenue(team.tid, season);
		const played = teamSeason.won + teamSeason.lost;
		const { stadium, charges } = advanceStadiumYear({
			stadium: team.stadium,
			season,
			donor: donorFor(team, teamSeason),
			hype: teamSeason.hype,
			winPct: played > 0 ? helpers.calcWinp(teamSeason) : 0.5,
			alumniWealth: teamSeason.alumniWealth ?? 40,
			trailingRevenue: revenue,
			cash: teamSeason.cash,
		});
		team.stadium = stadium;
		teamSeason.revenues.premium =
			(teamSeason.revenues.premium ?? 0) + charges.leaseCash;
		teamSeason.expenses.stadiumUpkeep =
			(teamSeason.expenses.stadiumUpkeep ?? 0) + charges.upkeepCash;
		teamSeason.expenses.stadiumDebt =
			(teamSeason.expenses.stadiumDebt ?? 0) + charges.debtCash;
		teamSeason.expenses.stadiumRent =
			(teamSeason.expenses.stadiumRent ?? 0) + charges.rentCash;
		teamSeason.cash +=
			charges.leaseCash +
			charges.creditLineDelta -
			charges.upkeepCash -
			charges.debtCash -
			charges.rentCash;
		teamSeason.stadiumDebt = totalBondDebt(team.stadium);
		if (charges.hypeBoost > 0) {
			teamSeason.hype = Math.min(1, teamSeason.hype + charges.hypeBoost);
		}
		applyFacilitiesFloor(team);
		team.stadiumCapacity = openCapacity(team.stadium);
		await idb.cache.teams.put(team);
		await idb.cache.teamSeasons.put(teamSeason);
	}
};

export const applyStadiumDistressMood = async (
	response:
		| {
				cappedDeltas: { money: number; playoffs: number; wins: number };
				deltas: { money: number; playoffs: number; wins: number };
		  }
		| undefined,
) => {
	if (!response || !isCollegeFootballStadiumLeague(g.get("collegiateMode"))) {
		return response;
	}
	const team = await idb.cache.teams.get(g.get("userTid"));
	if (!team?.stadium || team.stadium.distressSeasons < 2) {
		return response;
	}
	const teamSeason = await idb.cache.teamSeasons.indexGet(
		"teamSeasonsByTidSeason",
		[g.get("userTid"), g.get("season")],
	);
	if (teamSeason?.ownerMood) {
		teamSeason.ownerMood.money -= 0.6;
		await idb.cache.teamSeasons.put(teamSeason);
	}
	response.deltas.money -= 0.6;
	response.cappedDeltas.money -= 0.6;
	return response;
};

export const applyStadiumOffseason = async () => {
	if (!isCollegeFootballStadiumLeague(g.get("collegiateMode"))) {
		return;
	}
	if (g.get("stadiumAi") === false) {
		return;
	}
	const season = g.get("season");
	const teams = await idb.cache.teams.getAll();
	for (const team of teams) {
		if (
			team.disabled ||
			!team.stadium ||
			g.get("userTids").includes(team.tid)
		) {
			continue;
		}
		if (team.stadium.project || team.stadium.drive) {
			continue;
		}
		const teamSeason = await idb.cache.teamSeasons.indexGet(
			"teamSeasonsByTidSeason",
			[team.tid, season],
		);
		if (!teamSeason) {
			continue;
		}
		const edit = chooseAiEdit(team, teamSeason);
		if (!edit) {
			continue;
		}
		team.stadium.draft = edit;
		const revenue = await trailingRevenue(team.tid, season);
		try {
			await confirmDraft({
				team,
				teamSeason,
				mode: "phased",
				bondYears: 25,
				trailingRevenue: revenue,
			});
		} catch {
			team.stadium.draft = edit;
			try {
				await startDonorDrive({
					team,
					teamSeason,
					seasons: 2,
				});
			} catch {
				team.stadium.draft = null;
				await idb.cache.teams.put(team);
			}
		}
	}
};
