import {
	STADIUM_COST_BASE_SEASON,
	type SeatProduct,
	type StadiumLayer,
	type StadiumZone,
} from "./types.ts";

const bound = (value: number, min: number, max: number) =>
	Math.max(min, Math.min(max, value));

export const FIT_OUT_PER_SEAT: Record<SeatProduct, number> = {
	bench: 400,
	chair: 1200,
	club: 6000,
	box: 31250,
	onFieldSuite: 80000,
};

export const UPKEEP_PER_SEAT: Record<SeatProduct, number> = {
	bench: 15,
	chair: 40,
	club: 120,
	box: 400,
	onFieldSuite: 520,
};

export const DECAY_PER_YEAR: Record<SeatProduct, number> = {
	bench: 1,
	chair: 1.8,
	club: 2.5,
	box: 3.5,
	onFieldSuite: 4,
};

export const SHELL_PER_SEAT: Record<StadiumLayer, number> = {
	lower: 6000,
	upper: 8000,
	tower: 9000,
	site: 0,
};

export const SURFACE_SPACE_COST = 6000;
export const GARAGE_SPACE_COST = 30000;
export const SURFACE_SPACE_UPKEEP = 200;
export const GARAGE_SPACE_UPKEEP = 500;
export const SPACES_PER_ACRE = 120;

export const constructionPriceIndex = (
	season: number,
	inflationAvg: number,
) => {
	const inflation = Number.isFinite(inflationAvg) ? inflationAvg : 2;
	if (season >= STADIUM_COST_BASE_SEASON) {
		const years = season - STADIUM_COST_BASE_SEASON;
		return (1 + inflation / 100) ** years;
	}

	const yearsBack = STADIUM_COST_BASE_SEASON - season;
	const historical = inflation + 2.5;
	return (1 + historical / 100) ** -yearsBack;
};

export const dollarsToCash = (dollars: number) => dollars / 1000;

export const shellCost = (zone: StadiumZone) => {
	if (zone.kind === "lot") {
		return zone.parkingSpaces * SURFACE_SPACE_COST;
	}
	if (zone.kind === "garage") {
		return zone.parkingSpaces * GARAGE_SPACE_COST;
	}
	if (zone.kind === "tailgate" || zone.kind === "berm") {
		return zone.acres * 250000;
	}
	if (
		zone.kind === "stand" ||
		zone.kind === "tower" ||
		zone.kind === "partyDeck" ||
		zone.kind === "endComplex"
	) {
		const perSeat = SHELL_PER_SEAT[zone.layer];
		const overhang = zone.overhang ? 1.25 : 1;
		const end =
			zone.side === "north" || zone.side === "south" ? 5500 / 6000 : 1;
		return zone.seats * perSeat * overhang * end;
	}
	return 0;
};

export const fitOutCost = (zone: StadiumZone) => {
	if (zone.product === "none" || zone.seats <= 0) {
		return 0;
	}
	return zone.seats * FIT_OUT_PER_SEAT[zone.product];
};

export const zoneUpkeep = (zone: StadiumZone) => {
	if (zone.closed) {
		return 0;
	}
	let cost = 0;
	if (zone.product !== "none" && zone.seats > 0) {
		cost += zone.seats * UPKEEP_PER_SEAT[zone.product];
	}
	if (zone.kind === "lot") {
		cost += zone.parkingSpaces * SURFACE_SPACE_UPKEEP;
	}
	if (zone.kind === "garage") {
		cost += zone.parkingSpaces * GARAGE_SPACE_UPKEEP;
	}
	if (zone.kind === "tailgate" || zone.kind === "berm") {
		cost += zone.acres * 8000;
	}
	if (zone.pressSeats > 0) {
		cost += zone.pressSeats * 250;
	}
	return cost;
};

export const conditionAttendanceFactor = (condition: number) => {
	if (condition >= 60) {
		return 1;
	}
	if (condition >= 40) {
		return 0.97;
	}
	if (condition >= 25) {
		return 0.93;
	}
	return 0.88;
};

export const nextCondition = (
	condition: number,
	product: StadiumZone["product"],
	upkeep: "full" | "deferred",
) => {
	if (product === "none") {
		const drop = upkeep === "deferred" ? 1.2 : 0.6;
		return bound(condition - drop, 0, 100);
	}
	const drop = DECAY_PER_YEAR[product] * (upkeep === "deferred" ? 2.2 : 1);
	return bound(condition - drop, 0, 100);
};

export const temporaryRent = (
	baselineSeats: number,
	mode: "teardownOnParcel" | "teardownRent",
) => {
	const perSeat = mode === "teardownOnParcel" ? 80 : 250;
	return dollarsToCash(baselineSeats * perSeat);
};
