import { idb } from "../db/index.ts";
import { g, helpers } from "../util/index.ts";
import { defineView } from "../util/defineView.ts";
import type { RouteParams } from "../../ui/router/types.ts";
import { validateTeam } from "../util/processInputs.ts";
import { isCollegeFootballStadiumLeague } from "../../common/stadium/gate.ts";
import {
	openCapacity,
	premiumSeats,
	pressSeats,
	requiredPressSeats,
	studentSeats,
	towerMeetsPressRule,
	visitorSeats,
} from "../../common/stadium/capacity.ts";
import {
	capitalLines,
	diffCostCash,
	projectScope,
	scopeTimeline,
} from "../../common/stadium/project.ts";
import { donorCeilingCash } from "../../common/stadium/funding.ts";
import { maturedEngaged } from "../../common/stadium/year.ts";
import { chairDemand, revenueMaxPrice } from "../../common/stadium/pricing.ts";
import { isServiceAcademy } from "../../common/collegiateServiceAcademy.ts";
import { draftOf } from "../../common/stadium/brush.ts";

const processInputs = (params: RouteParams<"teamStadium">) => {
	return { tid: validateTeam(params.team) };
};

export default defineView({
	id: "teamStadium",
	processInputs,
	load: async ({ inputs, updateEvents, prevInputs }) => {
		if (!isCollegeFootballStadiumLeague(g.get("collegiateMode"))) {
			return { redirectUrl: helpers.leagueUrl(["team_finances"]) };
		}
		if (
			updateEvents.has("firstRun") ||
			updateEvents.has("gameSim") ||
			updateEvents.has("newPhase") ||
			updateEvents.has("teamFinances") ||
			inputs.tid !== prevInputs?.tid
		) {
			const team = await idb.cache.teams.get(inputs.tid);
			if (!team) {
				throw new Error("Invalid team");
			}
			if (!team.stadium) {
				return {
					missing: true as const,
					teamName: `${team.region} ${team.name}`,
					region: team.region,
					nickname: team.name,
					tid: team.tid,
					editable: false,
				};
			}
			const season = g.get("season");
			const teamSeason = await idb.cache.teamSeasons.indexGet(
				"teamSeasonsByTidSeason",
				[team.tid, season],
			);
			const draft = draftOf(team.stadium);
			const scope = projectScope(
				team.stadium,
				draft.zones,
				draft.track,
				draft.site,
			);
			const timeline = scopeTimeline(scope);
			const cost = diffCostCash(
				team.stadium,
				draft.zones,
				draft.site,
				season,
				g.get("inflationAvg"),
			);
			const tier =
				team.collegiateTier === "P4" ||
				team.collegiateTier === "G6" ||
				team.collegiateTier === "FCS"
					? team.collegiateTier
					: ("none" as const);
			const ceiling = donorCeilingCash({
				alumniSize: team.alumniSize ?? (team.schoolSize ?? 20000) * 10,
				alumniWealth: teamSeason?.alumniWealth ?? 40,
				boosterStrength: teamSeason?.boosterStrength ?? 0,
				prestige: (teamSeason?.hype ?? 0.5) * 100,
				winPct: teamSeason ? helpers.calcWinp(teamSeason) : 0.5,
				maturedEngaged: maturedEngaged(team.stadium, season),
				fatigue: team.stadium.fatigueUntilSeason > season,
				academy: isServiceAcademy(team.region),
				tier,
			});
			const history = await idb.cache.teamSeasons.indexGetAll(
				"teamSeasonsByTidSeason",
				[
					[team.tid, season - 2],
					[team.tid, season],
				],
			);
			const trailingRevenue = history.reduce((sum, row) => {
				return (
					sum +
					Object.values(row.revenues).reduce(
						(inner, value) => inner + (typeof value === "number" ? value : 0),
						0,
					)
				);
			}, 0);
			const base =
				Math.max(8000, team.pop) * (0.35 + 0.65 * (teamSeason?.hype ?? 0.5));
			const decorate = (zone: (typeof draft.zones)[number]) => {
				const maxPrice =
					zone.seats > 0 &&
					(zone.product === "bench" || zone.product === "chair")
						? revenueMaxPrice(zone.seats, (price) => chairDemand(base, price))
						: null;
				const demand =
					zone.price > 0 ? chairDemand(base, zone.price) : zone.seats;
				const fill =
					zone.seats > 0 ? Math.max(0, Math.min(1, demand / zone.seats)) : 0;
				return { ...zone, revenueMaxPrice: maxPrice, expectedFill: fill };
			};
			const zones = draft.zones.map(decorate);
			const builtZones = team.stadium.zones.map(decorate);
			const lines = capitalLines(
				team.stadium,
				draft.zones,
				draft.site,
				season,
				g.get("inflationAvg"),
			);
			return {
				missing: false as const,
				editable: g.get("userTids").includes(team.tid),
				godMode: g.get("godMode"),
				stadiumAi: g.get("stadiumAi") !== false,
				teamName: `${team.region} ${team.name}`,
				region: team.region,
				nickname: team.name,
				colors: team.colors,
				logoURL: team.imgURLSmall ?? team.imgURL ?? null,
				tid: team.tid,
				cash: teamSeason?.cash ?? 0,
				hype: teamSeason?.hype ?? 0.5,
				openSeats: openCapacity({ ...team.stadium, zones: draft.zones }),
				builtSeats: openCapacity(team.stadium),
				builtStudents: studentSeats(team.stadium.zones),
				builtVisitors: visitorSeats(team.stadium.zones),
				builtPress: pressSeats(team.stadium.zones),
				studentSection: studentSeats(draft.zones),
				visitorSection: visitorSeats(draft.zones),
				premiumSection: premiumSeats(draft.zones),
				press: pressSeats(draft.zones),
				pressRequired: requiredPressSeats(openCapacity(team.stadium)),
				pressLegal: towerMeetsPressRule(
					draft.zones,
					Math.max(openCapacity(team.stadium), 1000),
				),
				track: draft.track,
				builtTrack: team.stadium.track,
				builtSeason: team.stadium.builtSeason,
				orientation: draft.site.orientation,
				parcelId: draft.site.parcelId,
				parcels: draft.site.parcels,
				zones,
				builtZones,
				capitalLines: lines,
				trailingRevenue,
				tier,
				project: team.stadium.project,
				drive: team.stadium.drive,
				debt: team.stadium.debt,
				cohorts: team.stadium.cohorts,
				concessionTier: team.stadium.concessionTier,
				concessionInHouse: team.stadium.concessionInHouse,
				parkingPrice: team.stadium.parkingPrice,
				upkeep: team.stadium.upkeep,
				distressSeasons: team.stadium.distressSeasons,
				cost,
				timelineSeasons: timeline.seasons,
				timelineMode: timeline.mode,
				donorCeiling: ceiling,
				fatigue: team.stadium.fatigueUntilSeason > season,
			};
		}
	},
});
