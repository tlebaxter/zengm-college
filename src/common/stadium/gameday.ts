import { atmosphereOvrDelta, homeCourtFactorForDelta } from "./atmosphere.ts";
import {
	averageCondition,
	studentSeats,
	visitorSeats,
	saturdaySeats,
	parkingSpaces,
} from "./capacity.ts";
import { conditionAttendanceFactor, dollarsToCash } from "./costs.ts";
import {
	concessionDemandFactor,
	concessionPerPerson,
	leaseRate,
} from "./pricing.ts";
import type { Stadium, StadiumZone } from "./types.ts";

const bound = (value: number, min: number, max: number) =>
	Math.max(min, Math.min(max, value));

export const milesBetween = (
	a: { lat: number; lon: number },
	b: { lat: number; lon: number },
) => {
	const toRad = (degrees: number) => (degrees * Math.PI) / 180;
	const dLat = toRad(b.lat - a.lat);
	const dLon = toRad(b.lon - a.lon);
	const lat1 = toRad(a.lat);
	const lat2 = toRad(b.lat);
	const h =
		Math.sin(dLat / 2) ** 2 +
		Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
	return 3958.8 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
};

export const proximityFactor = (walkMinutes: number) => {
	if (walkMinutes <= 12) {
		return 1;
	}
	if (walkMinutes <= 25) {
		return 0.75;
	}
	if (walkMinutes <= 40) {
		return 0.45;
	}
	return 0.25;
};

export const tripAttendanceFactor = (walkMinutes: number) => {
	if (walkMinutes <= 15) {
		return 1;
	}
	if (walkMinutes <= 30) {
		return 0.97;
	}
	return 0.93;
};

export const studentDemand = (
	schoolSize: number,
	walkMinutes: number,
	hype: number,
) => {
	return Math.round(
		Math.max(0, schoolSize) *
			proximityFactor(walkMinutes) *
			(0.35 + 0.65 * bound(hype, 0, 1)),
	);
};

export const visitorFill = (input: {
	blockSeats: number;
	rivalry: boolean;
	ranked: boolean;
	gameMatters: boolean;
	tripShort: boolean;
	schoolHype: number;
}) => {
	const block = Math.max(0, input.blockSeats);
	let fanShare = 0.25;
	if (input.rivalry) {
		fanShare += 0.2;
	}
	if (input.ranked) {
		fanShare += 0.15;
	}
	fanShare = Math.min(0.7, fanShare);
	const fanSeats = Math.round(block * fanShare);
	let schoolShare = 0.15;
	if (input.gameMatters) {
		schoolShare += 0.25;
	}
	if (input.tripShort) {
		schoolShare += 0.2;
	}
	schoolShare *= 0.5 + bound(input.schoolHype, 0, 1);
	const schoolSeats = Math.round((block - fanSeats) * Math.min(1, schoolShare));
	const sold = Math.min(block, fanSeats + schoolSeats);
	return {
		fanSeats,
		schoolSeats,
		sold,
		empty: block - sold,
	};
};

const activeParcel = (stadium: Stadium) => {
	return (
		stadium.site.parcels.find(
			(parcel) => parcel.id === stadium.site.parcelId,
		) ?? stadium.site.parcels[0]
	);
};

export const splitSaturdayCrowd = (input: {
	stadium: Stadium;
	formulaCrowd: number;
	schoolSize: number;
	hype: number;
	generalPrice: number;
	rivalry: boolean;
	ranked: boolean;
	gameMatters: boolean;
	tripShort: boolean;
	visitorHype: number;
}) => {
	const parcel = activeParcel(input.stadium);
	const walk = parcel?.walkMinutes ?? 12;
	const zones = input.stadium.zones;
	const studentsAvailable = studentSeats(zones);
	const visitors = visitorSeats(zones);
	const filledVisitors = visitorFill({
		blockSeats: visitors,
		rivalry: input.rivalry,
		ranked: input.ranked,
		gameMatters: input.gameMatters,
		tripShort: input.tripShort,
		schoolHype: input.visitorHype,
	});
	const condition = conditionAttendanceFactor(averageCondition(zones));
	const trip = tripAttendanceFactor(walk);
	const concessionFactor = concessionDemandFactor(input.stadium.concessionTier);
	let crowd =
		Math.max(0, input.formulaCrowd) * condition * trip * concessionFactor;
	const saturday = saturdaySeats(zones);
	const heldEmpty = filledVisitors.empty;
	crowd = Math.min(crowd, Math.max(0, saturday - heldEmpty));
	const wantedStudents = studentDemand(input.schoolSize, walk, input.hype);
	const studentAttendance = Math.min(crowd, studentsAvailable, wantedStudents);
	const generalAttendance = Math.max(0, crowd - studentAttendance);
	const studentPrice =
		zones.find((zone) => zone.designation === "student" && zone.price > 0)
			?.price ?? 15;
	const generalPrice = input.generalPrice > 0 ? input.generalPrice : 45;
	const ticketDollars =
		studentAttendance * studentPrice + generalAttendance * generalPrice;
	let concessionDollars = 0;
	const people = studentAttendance + generalAttendance + filledVisitors.sold;
	if (input.stadium.concessionInHouse) {
		concessionDollars +=
			studentAttendance *
			concessionPerPerson("bench", input.stadium.concessionTier);
		concessionDollars +=
			generalAttendance *
			concessionPerPerson("chair", input.stadium.concessionTier);
	} else {
		concessionDollars +=
			people * concessionPerPerson("chair", input.stadium.concessionTier) * 0.4;
	}
	const drivers = Math.max(0, people - studentAttendance);
	const spaces = parkingSpaces(zones);
	const parked = Math.min(spaces, Math.round(drivers * 0.72));
	const parkingDollars = parked * Math.max(0, input.stadium.parkingPrice);
	let tailgateDollars = 0;
	let tailgateBoost = 0;
	for (const zone of zones) {
		if (
			zone.kind !== "lot" &&
			zone.kind !== "tailgate" &&
			zone.kind !== "berm"
		) {
			continue;
		}
		const near = zone.kind === "berm" || zone.acres < 8 ? 1 : 0.6;
		const spots =
			zone.kind === "lot"
				? Math.round(zone.parkingSpaces * 0.35)
				: Math.round(zone.acres * 40);
		if (zone.tailgatePolicy === "paid") {
			tailgateDollars +=
				spots * near * Math.max(input.stadium.parkingPrice, 20) * 1.8;
			tailgateBoost += spots * near * 0.15;
		} else if (zone.tailgatePolicy === "included") {
			tailgateDollars += spots * near * 8;
			tailgateBoost += spots * near * 0.25;
		} else if (zone.tailgatePolicy === "comped") {
			tailgateBoost += spots * near * 0.45;
		}
	}
	return {
		attendance: Math.round(studentAttendance + generalAttendance),
		studentAttendance: Math.round(studentAttendance),
		visitorFilled: filledVisitors.sold,
		ticketCash: dollarsToCash(ticketDollars),
		concessionCash: dollarsToCash(concessionDollars),
		parkingCash: dollarsToCash(parkingDollars + tailgateDollars),
		tailgateBoost,
	};
};

export const seasonLeaseCash = (input: {
	zones: StadiumZone[];
	hype: number;
	winPct: number;
	alumniWealth: number;
	season: number;
}) => {
	let dollars = 0;
	for (const zone of input.zones) {
		if (zone.closed || zone.seats <= 0) {
			continue;
		}
		const premium =
			zone.product === "club" ||
			zone.product === "box" ||
			zone.product === "onFieldSuite" ||
			zone.kind === "partyDeck";
		if (!premium) {
			continue;
		}
		const price =
			zone.price > 0 ? zone.price : zone.kind === "partyDeck" ? 140 : 90;
		const product = zone.product === "none" ? "club" : zone.product;
		const rate = leaseRate({
			hype: input.hype,
			winPct: input.winPct,
			alumniWealth: input.alumniWealth,
			age: Math.max(0, input.season - zone.builtSeason),
			price,
			product,
		});
		dollars += zone.seats * price * rate;
	}
	return dollarsToCash(dollars);
};

export const collegeHomeCourtFactor = (input: {
	stadium: Stadium;
	settingPercent: number;
	hype: number;
	studentAttendance: number;
	visitorFilled: number;
}) => {
	const delta = atmosphereOvrDelta({
		zones: input.stadium.zones,
		track: input.stadium.track,
		hype: input.hype,
		studentAttendance: input.studentAttendance,
		visitorFilled: input.visitorFilled,
		rentAway: input.stadium.project?.mode === "teardownRent",
	});
	return {
		delta,
		factor: homeCourtFactorForDelta(input.settingPercent, delta),
	};
};
