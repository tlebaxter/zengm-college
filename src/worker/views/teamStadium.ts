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
	capitalSummary,
	diffCostCash,
	projectScope,
	scopeTimeline,
} from "../../common/stadium/project.ts";
import {
	alumniCurveMultiplier,
	debtCapForTier,
	donorCeilingCash,
	reserveFloorForTier,
	stadiumBonds,
	totalAnnualDebtService,
	totalBondDebt,
	underwriteCapitalPlan,
} from "../../common/stadium/funding.ts";
import { maturedEngaged } from "../../common/stadium/year.ts";
import { chairDemand, revenueMaxPrice } from "../../common/stadium/pricing.ts";
import { isServiceAcademy } from "../../common/collegiateServiceAcademy.ts";
import { draftOf } from "../../common/stadium/brush.ts";
import { projectStadiumFinances } from "../../common/stadium/projection.ts";
import {
	COHORT_MATURITY_SEASONS,
	DEFAULT_FIELD_LAYOUT,
	type Stadium,
} from "../../common/stadium/types.ts";

const processInputs = (params: RouteParams<"teamStadium">) => {
	return { tid: validateTeam(params.team) };
};

const tierOf = (tier: string | undefined): "P4" | "G6" | "FCS" | "none" => {
	if (tier === "P4" || tier === "G6" || tier === "FCS") {
		return tier;
	}
	return "none";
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
				draft.fieldLayout,
			);
			const timeline = scopeTimeline(scope);
			const cost = diffCostCash(
				team.stadium,
				draft.zones,
				draft.site,
				season,
				g.get("inflationAvg"),
				draft.track,
				draft.fieldLayout,
			);
			const summary = capitalSummary(
				team.stadium,
				draft.zones,
				draft.site,
				season,
				g.get("inflationAvg"),
				draft.track,
				draft.fieldLayout,
			);
			const tier = tierOf(team.collegiateTier);
			const played = teamSeason ? teamSeason.won + teamSeason.lost : 0;
			const winPct =
				teamSeason && played > 0 ? helpers.calcWinp(teamSeason) : 0.5;
			const ceiling = donorCeilingCash({
				alumniSize: team.alumniSize ?? (team.schoolSize ?? 20000) * 10,
				alumniWealth: teamSeason?.alumniWealth ?? 40,
				boosterStrength: teamSeason?.boosterStrength ?? 0,
				prestige: (teamSeason?.hype ?? 0.5) * 100,
				winPct,
				maturedEngaged: maturedEngaged(team.stadium, season),
				fatigue: team.stadium.fatigueUntilSeason > season,
				academy: isServiceAcademy(team.region),
				tier,
			});
			const history = await idb.cache.teamSeasons.indexGetAll(
				"teamSeasonsByTidSeason",
				[
					[team.tid, season - 8],
					[team.tid, season],
				],
			);
			const trailingRevenue = history
				.filter((row) => row.season >= season - 2)
				.reduce((sum, row) => {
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
				draft.track,
				draft.fieldLayout,
			);
			const homeGames = Math.max(1, Math.round(g.get("numGames") / 2));
			const schoolSize = teamSeason?.schoolSize ?? team.schoolSize ?? 20000;
			const hype = teamSeason?.hype ?? 0.5;
			const alumniWealth = teamSeason?.alumniWealth ?? 40;
			const pop = teamSeason?.pop ?? team.pop ?? 1;
			const prestige = teamSeason?.prestige ?? hype * 100;
			const overlay = (source: Stadium, next: Partial<Stadium>): Stadium => ({
				...source,
				...next,
				project: next.project === undefined ? source.project : next.project,
			});
			const builtProjection = projectStadiumFinances({
				stadium: team.stadium,
				homeGames,
				schoolSize,
				hype,
				winPct,
				alumniWealth,
				pop,
				tier,
				prestige,
				season,
			});
			const draftStadium = overlay(team.stadium, {
				zones: draft.zones,
				track: draft.track,
				site: draft.site,
				fieldLayout: draft.fieldLayout ?? team.stadium.fieldLayout,
				project: null,
			});
			const draftProjection = projectStadiumFinances({
				stadium: draftStadium,
				homeGames,
				schoolSize,
				hype,
				winPct,
				alumniWealth,
				pop,
				tier,
				prestige,
				season,
			});
			const draftCapacity = Math.max(openCapacity(draftStadium), 1000);
			const pressLegal = towerMeetsPressRule(draft.zones, draftCapacity);
			const underwriting = underwriteCapitalPlan({
				totalCapitalCost: cost,
				hasConstruction: summary.hasConstruction,
				cash: teamSeason?.cash ?? 0,
				donorEscrow: team.stadium.donorEscrow ?? 0,
				creditLineBalance: team.stadium.creditLineBalance ?? 0,
				existingDebt: totalBondDebt(team.stadium),
				existingDebtService: totalAnnualDebtService(team.stadium),
				tier,
				prestige,
				bondTerm: 25,
				projectedNoi: draftProjection.noi,
				trailingRevenue,
				pressLegal,
				inConstruction: team.stadium.project !== null,
			});
			const ledger = history.slice(-8).map((row) => ({
				season: row.season,
				won: row.won,
				lost: row.lost,
				att: row.gpHome > 0 ? Math.round(row.att / row.gpHome) : 0,
				netCash:
					(row.revenues.ticket ?? 0) +
					(row.revenues.premium ?? 0) +
					(row.revenues.concession ?? 0) +
					(row.revenues.parking ?? 0) -
					(row.expenses.stadiumUpkeep ?? 0) -
					(row.expenses.stadiumDebt ?? 0) -
					(row.expenses.stadiumRent ?? 0),
				escrow: 0,
			}));
			const curve = Array.from(
				{ length: COHORT_MATURITY_SEASONS },
				(_, index) => alumniCurveMultiplier(index + 1),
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
				season,
				won: teamSeason?.won ?? 0,
				lost: teamSeason?.lost ?? 0,
				cash: teamSeason?.cash ?? 0,
				hype,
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
				pressLegal,
				track: draft.track,
				builtTrack: team.stadium.track,
				builtSeason: team.stadium.builtSeason,
				orientation: draft.site.orientation,
				parcelId: draft.site.parcelId,
				parcels: draft.site.parcels,
				zones,
				builtZones,
				capitalLines: lines,
				capitalSummary: summary,
				trailingRevenue,
				tier,
				project: team.stadium.project,
				drive: team.stadium.drive,
				debt: team.stadium.debt,
				bonds: stadiumBonds(team.stadium),
				donorEscrow: team.stadium.donorEscrow ?? 0,
				creditLineBalance: team.stadium.creditLineBalance ?? 0,
				debtCap: debtCapForTier(tier),
				reserveFloor: reserveFloorForTier(tier),
				fieldLayout: draft.fieldLayout ?? DEFAULT_FIELD_LAYOUT,
				builtFieldLayout: team.stadium.fieldLayout ?? DEFAULT_FIELD_LAYOUT,
				cohorts: team.stadium.cohorts,
				alumniCurve: curve,
				ledger,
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
				builtProjection,
				draftProjection,
				underwriting,
			};
		}
	},
});
