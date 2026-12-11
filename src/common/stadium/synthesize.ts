import { COLLEGIATE_GEO_MAP } from "../collegeTeamGeo.ts";
import {
	PRESS_PREMIUM_CUTOFF,
	type Stadium,
	type StadiumParcel,
	type StadiumZone,
} from "./types.ts";
import { hashString, profileForRegion } from "./profiles.ts";
import { requiredPressSeats } from "./capacity.ts";

const defaultPrice = (
	product: StadiumZone["product"],
	designation: StadiumZone["designation"],
) => {
	if (designation === "student") {
		return 15;
	}
	if (product === "bench") {
		return 25;
	}
	if (product === "chair") {
		return 45;
	}
	if (product === "club") {
		return 90;
	}
	if (product === "box") {
		return 180;
	}
	if (product === "onFieldSuite") {
		return 240;
	}
	return 0;
};

const parcel = (
	id: string,
	name: string,
	acres: number,
	landPrice: number,
	demolition: number,
	walkMinutes: number,
	estimated: boolean,
): StadiumParcel => ({
	id,
	name,
	acres,
	landPrice,
	demolition,
	walkMinutes,
	estimated,
});

export const siteForRegion = (region: string, capacity: number) => {
	const geo = COLLEGIATE_GEO_MAP[region];
	const hash = hashString(region || "fictional");
	const lat = geo?.lat ?? 39 + (hash % 1000) / 100;
	const lon = geo?.lon ?? -98 - (hash % 1000) / 100;
	const estimated = geo === undefined || region === "";
	const tight = capacity >= 70000 ? 180 : capacity >= 30000 ? 80 : 40;
	return {
		parcelId: "current",
		orientation: hash % 360,
		campusLat: lat,
		campusLon: lon,
		parcels: [
			parcel(
				"current",
				"Current site",
				Math.round(Math.max(12, capacity / 2500)),
				0,
				Math.round(capacity * 0.4),
				geo ? 8 : 12,
				estimated,
			),
			parcel(
				"edge",
				"Edge of campus",
				Math.round(Math.max(20, capacity / 1800)),
				tight,
				Math.round(capacity * 0.15),
				22,
				true,
			),
			parcel(
				"remote",
				"Highway parcel",
				Math.round(Math.max(40, capacity / 1200)),
				Math.round(tight * 0.35),
				0,
				48,
				true,
			),
		],
	};
};

export const zonesFromProfile = (
	region: string,
	capacity: number,
	season: number,
	condition: number,
) => {
	const profile = profileForRegion(region, Math.max(capacity, 1000));
	const saturdaySpecs = profile.zones.filter(
		(zone) =>
			zone.weight > 0 &&
			(zone.product === "bench" || zone.product === "chair") &&
			zone.designation !== "band",
	);
	const saturdayWeight = saturdaySpecs.reduce(
		(sum, zone) => sum + zone.weight,
		0,
	);
	const zones: StadiumZone[] = [];
	let index = 0;
	for (const spec of profile.zones) {
		const saturday =
			spec.weight > 0 &&
			(spec.product === "bench" || spec.product === "chair") &&
			spec.designation !== "band";
		const seats = saturday
			? Math.round((spec.weight / saturdayWeight) * capacity)
			: spec.weight > 0
				? Math.round(spec.weight * capacity * 0.04)
				: 0;
		const press = spec.press ? requiredPressSeats(capacity) : 0;
		let product = spec.product;
		if (
			capacity >= PRESS_PREMIUM_CUTOFF &&
			spec.kind === "tower" &&
			product === "none"
		) {
			product = "box";
		}
		const id = `${spec.kind}-${spec.side}-${spec.layer}-${index}`;
		index += 1;
		zones.push({
			id,
			kind: spec.kind,
			side: spec.side,
			layer: spec.layer,
			overhang: spec.overhang,
			seats:
				spec.kind === "tower" && seats === 0
					? capacity >= PRESS_PREMIUM_CUTOFF
						? 400
						: 0
					: seats,
			product,
			designation: spec.designation,
			condition,
			builtSeason: season,
			closed: false,
			price: defaultPrice(product, spec.designation),
			pressSeats: press,
			parkingSpaces: 0,
			tailgatePolicy: spec.kind === "berm" ? "comped" : "none",
			acres: spec.kind === "berm" ? 2 : 0,
		});
	}
	const bowl = zones.filter(
		(zone) =>
			zone.kind === "stand" &&
			!zone.closed &&
			zone.designation !== "band" &&
			(zone.product === "bench" || zone.product === "chair"),
	);
	const bowlSeats = bowl.reduce((sum, zone) => sum + zone.seats, 0);
	const largest = bowl.sort((a, b) => b.seats - a.seats)[0];
	if (largest && bowlSeats !== capacity) {
		largest.seats += capacity - bowlSeats;
	}
	const lotSeats = Math.round(capacity * 0.55);
	zones.push({
		id: "lot-current",
		kind: "lot",
		side: "none",
		layer: "site",
		overhang: false,
		seats: 0,
		product: "none",
		designation: "none",
		condition,
		builtSeason: season,
		closed: false,
		price: 20,
		pressSeats: 0,
		parkingSpaces: Math.round(lotSeats / 2.2),
		tailgatePolicy: "included",
		acres: Math.max(4, capacity / 8000),
	});
	return { track: profile.track, zones };
};

export const synthesizeStadium = (input: {
	region: string;
	capacity: number;
	season: number;
	condition?: number;
}): Stadium => {
	const condition = input.condition ?? 55 + (hashString(input.region) % 35);
	const built = zonesFromProfile(
		input.region,
		input.capacity,
		input.season,
		condition,
	);
	return {
		track: built.track,
		builtSeason: input.season - (hashString(input.region) % 40),
		zones: built.zones,
		site: siteForRegion(input.region, input.capacity),
		debt: null,
		project: null,
		drive: null,
		draft: null,
		cohorts: [],
		distressSeasons: 0,
		concessionTier: "standard",
		concessionInHouse: true,
		parkingPrice: 20,
		upkeep: "full",
		fatigueUntilSeason: 0,
		studentAttendanceTotal: 0,
		studentGames: 0,
	};
};
