import { PHASE } from "../../../common/constants.ts";
import { g } from "../../util/index.ts";
import { idb } from "../../db/index.ts";
import { isCollegeFootballStadiumLeague } from "../../../common/stadium/gate.ts";
import {
	annualBondPayment,
	bondIsLegal,
	bondRate,
	donorCeilingCash,
} from "../../../common/stadium/funding.ts";
import {
	projectFromDraft,
	projectScope,
} from "../../../common/stadium/project.ts";
import { openCapacity } from "../../../common/stadium/capacity.ts";
import {
	aiShouldRenovate,
	aiWantsPremium,
	aiWantsStudents,
	maturedEngaged,
} from "../../../common/stadium/year.ts";
import { isServiceAcademy } from "../../../common/collegiateServiceAcademy.ts";
import type {
	ProjectMode,
	StadiumDraft,
} from "../../../common/stadium/types.ts";
import type { Team, TeamSeason } from "../../../common/types.ts";

const OFFSEASON = new Set<number>([
	PHASE.PRESEASON,
	PHASE.DRAFT_LOTTERY,
	PHASE.DRAFT,
	PHASE.AFTER_DRAFT,
	PHASE.RESIGN_PLAYERS,
	PHASE.FREE_AGENCY,
]);

const clone = <T>(value: T): T => structuredClone(value);

export const startedSeasonForConfirm = (phase: number, season: number) => {
	return phase === PHASE.PRESEASON ? season : season + 1;
};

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

const applyOpenChanges = (team: Team, draft: StadiumDraft) => {
	if (!team.stadium) {
		return;
	}
	for (const zone of team.stadium.zones) {
		const next = draft.zones.find((item) => item.id === zone.id);
		if (!next || zone.closed) {
			continue;
		}
		zone.designation = next.designation;
		zone.price = next.price;
		zone.tailgatePolicy = next.tailgatePolicy;
	}
	team.stadium.parkingPrice =
		draft.zones.find((zone) => zone.kind === "lot")?.price ??
		team.stadium.parkingPrice;
	team.stadium.draft = null;
	team.stadium.undo = [];
};

export const confirmDraft = async (input: {
	team: Team;
	teamSeason: TeamSeason;
	mode: ProjectMode;
	bondYears: number;
	bondProceeds?: number;
	trailingRevenue: number;
}) => {
	if (!isCollegeFootballStadiumLeague(g.get("collegiateMode"))) {
		throw new Error("Stadium projects are only for college football");
	}
	const stadium = input.team.stadium;
	if (!stadium) {
		throw new Error("This school has no stadium");
	}
	if (!OFFSEASON.has(g.get("phase"))) {
		throw new Error("Construction starts in the offseason");
	}
	if (stadium.project) {
		throw new Error("A stadium project is already underway");
	}
	if (!stadium.draft) {
		throw new Error("There is no stadium draft to build");
	}
	if (stadium.drive && stadium.drive.seasonsLeft > 0) {
		throw new Error("The donor drive has to finish before construction starts");
	}
	const draft = stadium.draft;
	const scope = projectScope(stadium, draft.zones, draft.track, draft.site);
	const structural =
		scope.fitOut ||
		scope.newDeck ||
		scope.newStand ||
		scope.newTower ||
		scope.newGarage ||
		scope.newComplex ||
		scope.removeTrack ||
		scope.teardown ||
		scope.relocate;
	if (!structural) {
		applyOpenChanges(input.team, draft);
		input.team.stadiumCapacity = openCapacity(stadium);
		input.teamSeason.stadiumCapacity = input.team.stadiumCapacity;
		await idb.cache.teams.put(input.team);
		await idb.cache.teamSeasons.put(input.teamSeason);
		return;
	}
	const season = g.get("season");
	const project = projectFromDraft({
		current: stadium,
		draftZones: draft.zones,
		draftTrack: draft.track,
		draftSite: draft.site,
		mode: input.mode,
		startedSeason: startedSeasonForConfirm(g.get("phase"), season),
		season,
		inflationAvg: g.get("inflationAvg"),
	});
	const years = Math.round(input.bondYears);
	if (years !== 0 && (years < 20 || years > 30)) {
		throw new Error("Bonds run 20 to 30 seasons");
	}
	const existingPayment = stadium.debt?.annualPayment ?? 0;
	const cash = input.teamSeason.cash;
	const requested = input.bondProceeds ?? Math.max(0, project.costCash - cash);
	if (requested < 0) {
		throw new Error("Bond proceeds cannot be negative");
	}
	if (cash + requested < project.costCash) {
		throw new Error(
			"Cash and bond proceeds have to cover the project before groundbreaking",
		);
	}
	const rate = bondRate(
		tierOf(input.team),
		input.teamSeason.hype * 100,
		input.trailingRevenue > 0 ? existingPayment / input.trailingRevenue : 0,
	);
	const payment = requested > 0 ? annualBondPayment(requested, rate, years) : 0;
	if (!bondIsLegal(payment, existingPayment, input.trailingRevenue)) {
		throw new Error("That bond would push debt service past the cap");
	}
	input.teamSeason.cash = cash + requested - project.costCash;
	if (requested > 0) {
		stadium.debt = {
			principal: (stadium.debt?.principal ?? 0) + requested,
			annualPayment: payment + existingPayment,
			rate,
			seasonsRemaining: years,
		};
	}
	const closed = new Set(project.closedZoneIds);
	stadium.zones = stadium.zones.map((zone) => ({
		...zone,
		closed: closed.has(zone.id) || zone.closed,
	}));
	stadium.project = {
		seasonsRemaining: project.seasonsRemaining,
		totalSeasons: project.totalSeasons,
		startedSeason: project.startedSeason,
		mode: project.mode,
		closedZoneIds: project.closedZoneIds,
		nextZones: project.nextZones,
		nextSite: project.nextSite,
		nextTrack: project.nextTrack,
		rentPerSeason: project.rentPerSeason,
		temporarySeats: project.temporarySeats,
	};
	stadium.draft = null;
	stadium.drive = null;
	stadium.undo = [];
	input.team.stadiumCapacity = openCapacity(stadium);
	input.teamSeason.stadiumCapacity = input.team.stadiumCapacity;
	await idb.cache.teams.put(input.team);
	await idb.cache.teamSeasons.put(input.teamSeason);
};

export const startDonorDrive = async (input: {
	team: Team;
	teamSeason: TeamSeason;
	seasons: number;
}) => {
	const stadium = input.team.stadium;
	if (!stadium?.draft) {
		throw new Error("Price a draft before asking donors");
	}
	if (stadium.drive) {
		throw new Error("A donor drive is already running");
	}
	if (stadium.fatigueUntilSeason > g.get("season")) {
		throw new Error("Donors are tired of being asked");
	}
	const seasons = Math.round(input.seasons);
	if (seasons < 1 || seasons > 3) {
		throw new Error("A drive runs one to three seasons");
	}
	const project = projectFromDraft({
		current: stadium,
		draftZones: stadium.draft.zones,
		draftTrack: stadium.draft.track,
		draftSite: stadium.draft.site,
		mode: "phased",
		startedSeason: g.get("season"),
		season: g.get("season"),
		inflationAvg: g.get("inflationAvg"),
	});
	const ceiling = donorCeilingCash({
		alumniSize: input.team.alumniSize ?? (input.team.schoolSize ?? 20000) * 10,
		alumniWealth: input.teamSeason.alumniWealth ?? 40,
		boosterStrength: input.teamSeason.boosterStrength ?? 0,
		prestige: input.teamSeason.hype * 100,
		winPct: 0.5,
		maturedEngaged: maturedEngaged(stadium, g.get("season")),
		fatigue: false,
		academy: isServiceAcademy(input.team.region),
		tier: tierOf(input.team),
	});
	const gap = Math.max(0, project.costCash - input.teamSeason.cash);
	stadium.drive = {
		goal: Math.min(ceiling, gap > 0 ? gap : project.costCash),
		pledged: 0,
		seasonsLeft: seasons,
		seasonsTotal: seasons,
		startedSeason: g.get("season"),
		draftZones: clone(stadium.draft.zones),
		draftTrack: stadium.draft.track,
		draftSite: clone(stadium.draft.site),
		mode: "phased",
	};
	await idb.cache.teams.put(input.team);
};

export const chooseAiEdit = (
	team: Team,
	teamSeason: TeamSeason,
): StadiumDraft | null => {
	const stadium = team.stadium;
	if (!stadium) {
		return null;
	}
	const draft: StadiumDraft = {
		zones: clone(stadium.zones),
		track: stadium.track,
		site: clone(stadium.site),
	};
	const worn = aiShouldRenovate(stadium);
	if (worn) {
		const zone = draft.zones.find((item) => item.id === worn.id);
		if (zone) {
			zone.condition = 100;
			zone.builtSeason = g.get("season") + 1;
			if (zone.product === "none") {
				zone.product = "chair";
			}
		}
		return draft;
	}
	if (aiWantsStudents(stadium, teamSeason.hype, team.schoolSize ?? 20000)) {
		const stand = draft.zones.find(
			(zone) =>
				zone.kind === "stand" &&
				zone.designation === "general" &&
				(zone.product === "bench" || zone.product === "chair"),
		);
		if (stand) {
			stand.designation = "student";
			stand.product = "bench";
			stand.price = 15;
			return draft;
		}
	}
	if (aiWantsPremium(stadium, teamSeason.hype, teamSeason.alumniWealth ?? 40)) {
		const stand = draft.zones.find(
			(zone) =>
				zone.kind === "stand" &&
				(zone.side === "west" || zone.side === "east") &&
				zone.designation === "general" &&
				zone.product === "chair" &&
				zone.seats > 2000,
		);
		if (stand) {
			stand.product = "club";
			stand.designation = "none";
			stand.seats = Math.round(stand.seats * 0.55);
			stand.price = 90;
			stand.condition = 100;
			stand.builtSeason = g.get("season") + 1;
			return draft;
		}
	}
	if (!draft.zones.some((zone) => zone.kind === "endComplex")) {
		const facilitiesLag = team.budget.facilities < 40;
		if (
			facilitiesLag &&
			(team.collegiateTier === "P4" || team.collegiateTier === "G6")
		) {
			draft.zones.push({
				id: "ai-complex",
				kind: "endComplex",
				side: "south",
				layer: "lower",
				overhang: false,
				seats: team.collegiateTier === "P4" ? 1600 : 800,
				product: "club",
				designation: "none",
				condition: 100,
				builtSeason: g.get("season") + 1,
				closed: false,
				price: 90,
				pressSeats: 0,
				parkingSpaces: 0,
				tailgatePolicy: "none",
				acres: 0,
			});
			return draft;
		}
	}
	return null;
};
