import {
	shellCost,
	fitOutCost,
	temporaryRent,
	dollarsToCash,
	constructionPriceIndex,
} from "./costs.ts";
import { saturdaySeats } from "./capacity.ts";
import type {
	ProjectMode,
	Stadium,
	StadiumSite,
	StadiumZone,
} from "./types.ts";

export type ProjectScope = {
	fitOut: boolean;
	newDeck: boolean;
	newStand: boolean;
	newTower: boolean;
	newGarage: boolean;
	newComplex: boolean;
	removeTrack: boolean;
	teardown: boolean;
	relocate: boolean;
};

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
	if (scope.newDeck || scope.newStand || scope.removeTrack || scope.newTower) {
		return { seasons, mode: "phased" as const };
	}
	return { seasons: Math.max(seasons, 1), mode: "fitOut" as const };
};

export const projectScope = (
	current: Stadium,
	draftZones: StadiumZone[],
	draftTrack: boolean,
	draftSite: StadiumSite,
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
		teardown: teardown && !relocate,
		relocate,
	};
};

export const diffCostCash = (
	current: Stadium,
	draftZones: StadiumZone[],
	draftSite: StadiumSite,
	season: number,
	inflationAvg: number,
) => {
	const index = constructionPriceIndex(season, inflationAvg);
	let dollars = 0;
	for (const zone of draftZones) {
		const previous = current.zones.find((item) => item.id === zone.id);
		if (!previous) {
			dollars += shellCost(zone) + fitOutCost(zone);
			continue;
		}
		if (
			previous.product !== zone.product ||
			previous.seats !== zone.seats ||
			(zone.condition >= 100 && previous.condition < 60)
		) {
			dollars += fitOutCost(previous) * 0.15 + fitOutCost(zone);
			if (zone.seats > previous.seats) {
				dollars += shellCost({ ...zone, seats: zone.seats - previous.seats });
			}
		}
	}
	for (const zone of current.zones) {
		if (!draftZones.some((item) => item.id === zone.id)) {
			dollars += shellCost(zone) * 0.25;
		}
	}
	if (draftSite.parcelId !== current.site.parcelId) {
		const parcel = draftSite.parcels.find(
			(item) => item.id === draftSite.parcelId,
		);
		if (parcel) {
			dollars += (parcel.landPrice + parcel.demolition) * 1000;
		}
	}
	return dollarsToCash(dollars * index);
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
		rentPerSeason: rent,
		temporarySeats,
		costCash: diffCostCash(
			input.current,
			input.draftZones,
			input.draftSite,
			input.season,
			input.inflationAvg,
		),
	};
};
