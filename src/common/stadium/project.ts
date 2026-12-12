import {
	shellCost,
	fitOutCost,
	temporaryRent,
	dollarsToCash,
	constructionPriceIndex,
} from "./costs.ts";
import { saturdaySeats } from "./capacity.ts";
import {
	CONSTRUCTION_CONTINGENCY_RATE,
	DEFAULT_FIELD_LAYOUT,
	FIELD_SHIFT_COST_DOLLARS,
	TRACK_REMOVAL_COST_DOLLARS,
	type FieldLayout,
	type ProjectMode,
	type Stadium,
	type StadiumSite,
	type StadiumZone,
} from "./types.ts";

export type ProjectScope = {
	fitOut: boolean;
	newDeck: boolean;
	newStand: boolean;
	newTower: boolean;
	newGarage: boolean;
	newComplex: boolean;
	removeTrack: boolean;
	fieldShift: boolean;
	teardown: boolean;
	relocate: boolean;
};

const normalizedLayout = (layout?: FieldLayout): FieldLayout => ({
	offsetX: layout?.offsetX ?? DEFAULT_FIELD_LAYOUT.offsetX,
	offsetY: layout?.offsetY ?? DEFAULT_FIELD_LAYOUT.offsetY,
	snapEastTight: layout?.snapEastTight ?? DEFAULT_FIELD_LAYOUT.snapEastTight,
});

export const scopeTimeline = (scope: ProjectScope) => {
	if (scope.relocate) {
		return { seasons: 4, mode: "relocate" as const };
	}
	if (scope.teardown) {
		return { seasons: 3, mode: "teardownOnParcel" as const };
	}
	let seasons = 0;
	if (scope.fitOut) {
		seasons = Math.max(seasons, 1);
	}
	if (scope.newDeck || scope.newStand || scope.removeTrack) {
		seasons = Math.max(seasons, 2);
	}
	if (scope.newTower || scope.newGarage || scope.newComplex) {
		seasons = Math.max(seasons, 2);
	}
	if (scope.fieldShift) {
		seasons = Math.max(seasons, 1);
	}
	if (
		scope.newDeck ||
		scope.newStand ||
		scope.removeTrack ||
		scope.newTower ||
		scope.fieldShift
	) {
		return { seasons, mode: "phased" as const };
	}
	return { seasons: Math.max(seasons, 1), mode: "fitOut" as const };
};

export const projectScope = (
	current: Stadium,
	draftZones: StadiumZone[],
	draftTrack: boolean,
	draftSite: StadiumSite,
	draftFieldLayout?: FieldLayout,
): ProjectScope => {
	const currentIds = new Set(current.zones.map((zone) => zone.id));
	const draftIds = new Set(draftZones.map((zone) => zone.id));
	let fitOut = false;
	let newDeck = false;
	let newStand = false;
	let newTower = false;
	let newGarage = false;
	let newComplex = false;
	let removedShell = false;
	for (const zone of draftZones) {
		const previous = current.zones.find((item) => item.id === zone.id);
		if (!previous) {
			if (zone.layer === "upper") {
				newDeck = true;
			} else if (zone.kind === "stand") {
				newStand = true;
			} else if (zone.kind === "tower") {
				newTower = true;
			} else if (zone.kind === "garage") {
				newGarage = true;
			} else if (zone.kind === "endComplex") {
				newComplex = true;
			} else if (
				zone.kind === "lot" ||
				zone.kind === "tailgate" ||
				zone.kind === "berm"
			) {
				continue;
			}
			continue;
		}
		if (
			previous.product !== zone.product ||
			previous.seats !== zone.seats ||
			(zone.condition >= 100 && previous.condition < 60)
		) {
			fitOut = true;
		}
	}
	for (const zone of current.zones) {
		if (
			!draftIds.has(zone.id) &&
			(zone.kind === "stand" || zone.kind === "tower")
		) {
			removedShell = true;
		}
	}
	const relocate = draftSite.parcelId !== current.site.parcelId;
	const removeTrack = current.track && !draftTrack;
	const curLayout = normalizedLayout(current.fieldLayout);
	const nextLayout = normalizedLayout(draftFieldLayout ?? current.fieldLayout);
	const fieldShift =
		!draftTrack &&
		(curLayout.offsetX !== nextLayout.offsetX ||
			curLayout.offsetY !== nextLayout.offsetY);
	const teardown =
		removedShell && (removeTrack || currentIds.size - draftIds.size > 2);
	return {
		fitOut,
		newDeck,
		newStand,
		newTower,
		newGarage,
		newComplex,
		removeTrack,
		fieldShift,
		teardown: teardown && !relocate,
		relocate,
	};
};

export type CapitalLineKind =
	| "shell"
	| "fitOut"
	| "demolition"
	| "land"
	| "contingency";

export type CapitalLine = {
	label: string;
	kind: CapitalLineKind;
	cash: number;
};

type DollarLine = {
	label: string;
	kind: CapitalLineKind;
	dollars: number;
};

const capitalDollars = (
	current: Stadium,
	draftZones: StadiumZone[],
	draftSite: StadiumSite,
	draftTrack?: boolean,
	draftFieldLayout?: FieldLayout,
) => {
	const lines: DollarLine[] = [];
	for (const zone of draftZones) {
		const previous = current.zones.find((item) => item.id === zone.id);
		const name = `${zone.kind} ${zone.side}`;
		if (!previous) {
			const shell = shellCost(zone);
			const fit = fitOutCost(zone);
			if (shell > 0) {
				lines.push({ label: `New ${name}`, kind: "shell", dollars: shell });
			}
			if (fit > 0) {
				lines.push({ label: `Fit-out ${name}`, kind: "fitOut", dollars: fit });
			}
			continue;
		}
		if (
			previous.product !== zone.product ||
			previous.seats !== zone.seats ||
			(zone.condition >= 100 && previous.condition < 60)
		) {
			const fit = fitOutCost(previous) * 0.15 + fitOutCost(zone);
			if (fit > 0) {
				lines.push({ label: `Fit-out ${name}`, kind: "fitOut", dollars: fit });
			}
			if (zone.seats > previous.seats) {
				const shell = shellCost({
					...zone,
					seats: zone.seats - previous.seats,
				});
				if (shell > 0) {
					lines.push({ label: `Shell ${name}`, kind: "shell", dollars: shell });
				}
			}
		}
	}
	for (const zone of current.zones) {
		if (!draftZones.some((item) => item.id === zone.id)) {
			const demolition = shellCost(zone) * 0.25;
			if (demolition > 0) {
				lines.push({
					label: `Demolish ${zone.kind} ${zone.side}`,
					kind: "demolition",
					dollars: demolition,
				});
			}
		}
	}
	const nextTrack = draftTrack ?? current.track;
	if (current.track && !nextTrack) {
		lines.push({
			label: "Demolish 400m running track & re-grade",
			kind: "demolition",
			dollars: TRACK_REMOVAL_COST_DOLLARS,
		});
	}
	const curLayout = normalizedLayout(current.fieldLayout);
	const nextLayout = normalizedLayout(draftFieldLayout ?? current.fieldLayout);
	if (
		!nextTrack &&
		(curLayout.offsetX !== nextLayout.offsetX ||
			curLayout.offsetY !== nextLayout.offsetY)
	) {
		lines.push({
			label: "Relocate turf, drainage & goalposts",
			kind: "shell",
			dollars: FIELD_SHIFT_COST_DOLLARS,
		});
	}
	if (draftSite.parcelId !== current.site.parcelId) {
		const parcel = draftSite.parcels.find(
			(item) => item.id === draftSite.parcelId,
		);
		if (parcel) {
			const land = (parcel.landPrice + parcel.demolition) * 1000;
			if (land > 0) {
				lines.push({
					label: `Land ${parcel.name}`,
					kind: "land",
					dollars: land,
				});
			}
		}
	}
	const constructionBase = lines.reduce(
		(sum, line) => (line.kind === "fitOut" ? sum : sum + line.dollars),
		0,
	);
	if (constructionBase > 0) {
		lines.push({
			label: "10% construction contingency",
			kind: "contingency",
			dollars: Math.round(constructionBase * CONSTRUCTION_CONTINGENCY_RATE),
		});
	}
	return lines;
};

export const capitalLines = (
	current: Stadium,
	draftZones: StadiumZone[],
	draftSite: StadiumSite,
	season: number,
	inflationAvg: number,
	draftTrack?: boolean,
	draftFieldLayout?: FieldLayout,
): CapitalLine[] => {
	const index = constructionPriceIndex(season, inflationAvg);
	return capitalDollars(
		current,
		draftZones,
		draftSite,
		draftTrack,
		draftFieldLayout,
	).map((line) => ({
		label: line.label,
		kind: line.kind,
		cash: dollarsToCash(line.dollars * index),
	}));
};

export const diffCostCash = (
	current: Stadium,
	draftZones: StadiumZone[],
	draftSite: StadiumSite,
	season: number,
	inflationAvg: number,
	draftTrack?: boolean,
	draftFieldLayout?: FieldLayout,
) => {
	return capitalLines(
		current,
		draftZones,
		draftSite,
		season,
		inflationAvg,
		draftTrack,
		draftFieldLayout,
	).reduce((sum, line) => sum + line.cash, 0);
};

export const capitalSummary = (
	current: Stadium,
	draftZones: StadiumZone[],
	draftSite: StadiumSite,
	season: number,
	inflationAvg: number,
	draftTrack?: boolean,
	draftFieldLayout?: FieldLayout,
) => {
	const lines = capitalLines(
		current,
		draftZones,
		draftSite,
		season,
		inflationAvg,
		draftTrack,
		draftFieldLayout,
	);
	let fitOutCash = 0;
	let buildBaseCash = 0;
	let contingencyCash = 0;
	for (const line of lines) {
		if (line.kind === "fitOut") {
			fitOutCash += line.cash;
		} else if (line.kind === "contingency") {
			contingencyCash += line.cash;
		} else {
			buildBaseCash += line.cash;
		}
	}
	const totalBuildCash = buildBaseCash + contingencyCash;
	return {
		lines,
		fitOutCash,
		buildBaseCash,
		contingencyCash,
		totalBuildCash,
		totalCash: fitOutCash + totalBuildCash,
		hasConstruction: buildBaseCash > 0,
	};
};

export const closedIdsForScope = (
	current: Stadium,
	draftZones: StadiumZone[],
	mode: ProjectMode,
) => {
	if (
		mode === "teardownOnParcel" ||
		mode === "teardownRent" ||
		mode === "relocate"
	) {
		return [];
	}
	const ids: string[] = [];
	for (const zone of draftZones) {
		const previous = current.zones.find((item) => item.id === zone.id);
		if (!previous) {
			continue;
		}
		if (
			previous.product !== zone.product ||
			previous.seats !== zone.seats ||
			(zone.condition >= 100 && previous.condition < 60)
		) {
			ids.push(zone.id);
		}
	}
	for (const zone of current.zones) {
		if (
			zone.kind === "stand" &&
			!draftZones.some((item) => item.id === zone.id)
		) {
			ids.push(zone.id);
		}
	}
	return ids;
};

export const projectFromDraft = (input: {
	current: Stadium;
	draftZones: StadiumZone[];
	draftTrack: boolean;
	draftSite: StadiumSite;
	draftFieldLayout?: FieldLayout;
	mode: ProjectMode;
	startedSeason: number;
	season: number;
	inflationAvg: number;
}) => {
	const scope = projectScope(
		input.current,
		input.draftZones,
		input.draftTrack,
		input.draftSite,
		input.draftFieldLayout,
	);
	const timed = scopeTimeline({
		...scope,
		teardown:
			input.mode === "teardownOnParcel" ||
			input.mode === "teardownRent" ||
			scope.teardown,
		relocate: input.mode === "relocate" || scope.relocate,
	});
	const mode: ProjectMode =
		input.mode === "teardownRent" ||
		input.mode === "teardownOnParcel" ||
		input.mode === "relocate"
			? input.mode
			: timed.mode === "relocate"
				? "relocate"
				: timed.mode === "teardownOnParcel"
					? input.mode
					: timed.mode;
	const baseline = saturdaySeats(input.current.zones);
	const rent =
		mode === "teardownOnParcel" || mode === "teardownRent"
			? temporaryRent(
					baseline,
					mode === "teardownRent" ? "teardownRent" : "teardownOnParcel",
				)
			: 0;
	const temporarySeats =
		mode === "teardownOnParcel"
			? Math.round(baseline * 0.35)
			: mode === "teardownRent"
				? Math.round(baseline * 0.55)
				: 0;
	return {
		seasonsRemaining: timed.seasons,
		totalSeasons: timed.seasons,
		startedSeason: input.startedSeason,
		mode,
		closedZoneIds: closedIdsForScope(input.current, input.draftZones, mode),
		nextZones: input.draftZones,
		nextSite: mode === "relocate" ? input.draftSite : null,
		nextTrack: input.draftTrack,
		nextFieldLayout: input.draftFieldLayout,
		rentPerSeason: rent,
		temporarySeats,
		costCash: diffCostCash(
			input.current,
			input.draftZones,
			input.draftSite,
			input.season,
			input.inflationAvg,
			input.draftTrack,
			input.draftFieldLayout,
		),
	};
};
