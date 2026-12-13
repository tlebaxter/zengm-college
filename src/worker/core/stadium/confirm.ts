import { PHASE } from "../../../common/constants.ts";
import { g, helpers } from "../../util/index.ts";
import { idb } from "../../db/index.ts";
import { isCollegeFootballStadiumLeague } from "../../../common/stadium/gate.ts";
import {
	donorCeilingCash,
	stadiumBonds,
	summarizeBondsToDebt,
	totalAnnualDebtService,
	totalBondDebt,
	underwriteCapitalPlan,
} from "../../../common/stadium/funding.ts";
import {
	capitalSummary,
	projectFromDraft,
	projectScope,
} from "../../../common/stadium/project.ts";
import {
	openCapacity,
	towerMeetsPressRule,
} from "../../../common/stadium/capacity.ts";
import { projectStadiumFinances } from "../../../common/stadium/projection.ts";
import {
	aiShouldRenovate,
	aiWantsPremium,
	aiWantsStudents,
	maturedEngaged,
} from "../../../common/stadium/year.ts";
import { isServiceAcademy } from "../../../common/collegiateServiceAcademy.ts";
import {
	DEFAULT_FIELD_LAYOUT,
	type ProjectMode,
	type StadiumDraft,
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
	if (draft.fieldLayout) {
		team.stadium.fieldLayout = {
			...(team.stadium.fieldLayout ?? DEFAULT_FIELD_LAYOUT),
			snapEastTight: draft.fieldLayout.snapEastTight,
		};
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
	void input.bondProceeds;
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
	const scope = projectScope(
		stadium,
		draft.zones,
		draft.track,
		draft.site,
		draft.fieldLayout,
	);
	const structural =
		scope.fitOut ||
		scope.newDeck ||
		scope.newStand ||
		scope.newTower ||
		scope.newGarage ||
		scope.newComplex ||
		scope.removeTrack ||
		scope.fieldShift ||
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
		draftFieldLayout: draft.fieldLayout,
		mode: input.mode,
		startedSeason: startedSeasonForConfirm(g.get("phase"), season),
		season,
		inflationAvg: g.get("inflationAvg"),
	});
	const years = Math.round(input.bondYears);
	if (years !== 0 && (years < 20 || years > 30)) {
		throw new Error("Bonds run 20 to 30 seasons");
	}

	const summary = capitalSummary(
		stadium,
		draft.zones,
		draft.site,
		season,
		g.get("inflationAvg"),
		draft.track,
		draft.fieldLayout,
	);
	const draftStadium = {
		...stadium,
		zones: draft.zones,
		track: draft.track,
		site: draft.site,
		fieldLayout: draft.fieldLayout ?? stadium.fieldLayout,
		project: null,
	};
	const played = input.teamSeason.won + input.teamSeason.lost;
	const draftProjection = projectStadiumFinances({
		stadium: draftStadium,
		homeGames: Math.max(1, Math.round(g.get("numGames") / 2)),
		schoolSize: input.teamSeason.schoolSize ?? input.team.schoolSize ?? 20000,
		hype: input.teamSeason.hype,
		winPct: played > 0 ? helpers.calcWinp(input.teamSeason) : 0.5,
		alumniWealth: input.teamSeason.alumniWealth ?? 40,
		pop: input.teamSeason.pop ?? input.team.pop ?? 1,
		tier: tierOf(input.team),
		prestige: input.teamSeason.prestige ?? input.teamSeason.hype * 100,
		season,
	});
	const draftCapacity = Math.max(openCapacity(draftStadium), 1000);
	const pressLegal = towerMeetsPressRule(draft.zones, draftCapacity);
	const underwriting = underwriteCapitalPlan({
		totalCapitalCost: project.costCash,
		hasConstruction: summary.hasConstruction,
		cash: input.teamSeason.cash,
		donorEscrow: stadium.donorEscrow ?? 0,
		creditLineBalance: stadium.creditLineBalance ?? 0,
		existingDebt: totalBondDebt(stadium),
		existingDebtService: totalAnnualDebtService(stadium),
		tier: tierOf(input.team),
		prestige: input.teamSeason.prestige ?? input.teamSeason.hype * 100,
		bondTerm: years > 0 ? years : 25,
		projectedNoi: draftProjection.noi,
		trailingRevenue: input.trailingRevenue,
		pressLegal,
		inConstruction: false,
	});

	if (underwriting.blockers.length > 0) {
		throw new Error(underwriting.blockers[0]!);
	}

	stadium.donorEscrow = Math.max(
		0,
		(stadium.donorEscrow ?? 0) - underwriting.escrowUsed,
	);
	input.teamSeason.cash -= underwriting.cashUsed;

	const currentBonds = stadiumBonds(stadium);
	if (underwriting.bondPrincipal > 0) {
		const bondTerm = years > 0 ? years : 25;
		const nextBonds = [
			...currentBonds,
			{
				id: `B-${season}-${currentBonds.length + 1}`,
				issuedSeason: season,
				principal: underwriting.bondPrincipal,
				remainingYears: bondTerm,
				totalYears: bondTerm,
				rate: underwriting.rate,
				annualPayment: underwriting.newAnnualPayment,
			},
		];
		stadium.bonds = nextBonds;
		stadium.debt = summarizeBondsToDebt(nextBonds);
	} else {
		stadium.bonds = currentBonds;
		stadium.debt = summarizeBondsToDebt(currentBonds);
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
		nextFieldLayout: project.nextFieldLayout,
		rentPerSeason: project.rentPerSeason,
		temporarySeats: project.temporarySeats,
	};
	stadium.draft = null;
	stadium.drive = null;
	stadium.undo = [];
	input.team.stadiumCapacity = openCapacity(stadium);
	input.teamSeason.stadiumCapacity = input.team.stadiumCapacity;
	input.teamSeason.stadiumDebt = totalBondDebt(stadium);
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
		draftFieldLayout: stadium.draft.fieldLayout,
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
	const gap = Math.max(
		0,
		project.costCash - input.teamSeason.cash - (stadium.donorEscrow ?? 0),
	);
	stadium.drive = {
		goal: Math.min(ceiling, gap > 0 ? gap : project.costCash),
		pledged: 0,
		seasonsLeft: seasons,
		seasonsTotal: seasons,
		startedSeason: g.get("season"),
		draftZones: clone(stadium.draft.zones),
		draftTrack: stadium.draft.track,
		draftSite: clone(stadium.draft.site),
		draftFieldLayout: stadium.draft.fieldLayout
			? clone(stadium.draft.fieldLayout)
			: undefined,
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
		fieldLayout: stadium.fieldLayout ? clone(stadium.fieldLayout) : undefined,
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
