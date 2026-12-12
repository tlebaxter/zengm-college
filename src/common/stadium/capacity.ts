import {
	PRESS_PREMIUM_CUTOFF,
	type Stadium,
	type StadiumZone,
} from "./types.ts";

const isSaturdaySeat = (zone: StadiumZone) => {
	if (zone.closed) {
		return false;
	}
	if (zone.kind !== "stand") {
		return false;
	}
	if (zone.designation === "band") {
		return false;
	}
	if (
		zone.product === "none" ||
		zone.product === "club" ||
		zone.product === "box" ||
		zone.product === "onFieldSuite"
	) {
		return false;
	}
	return zone.seats > 0;
};

export const saturdaySeats = (zones: StadiumZone[]) => {
	return zones.reduce((sum, zone) => {
		if (!isSaturdaySeat(zone)) {
			return sum;
		}
		return sum + zone.seats;
	}, 0);
};

export const openCapacity = (stadium: Stadium) => {
	if (
		stadium.project &&
		(stadium.project.mode === "teardownOnParcel" ||
			stadium.project.mode === "teardownRent")
	) {
		return stadium.project.temporarySeats;
	}
	return saturdaySeats(stadium.zones);
};

export const studentSeats = (zones: StadiumZone[]) => {
	return zones.reduce((sum, zone) => {
		if (!isSaturdaySeat(zone) || zone.designation !== "student") {
			return sum;
		}
		return sum + zone.seats;
	}, 0);
};

export const visitorSeats = (zones: StadiumZone[]) => {
	return zones.reduce((sum, zone) => {
		if (
			zone.closed ||
			zone.kind !== "stand" ||
			zone.designation !== "visitor"
		) {
			return sum;
		}
		return sum + zone.seats;
	}, 0);
};

export const bandSeats = (zones: StadiumZone[]) => {
	return zones.reduce((sum, zone) => {
		if (zone.closed || zone.designation !== "band") {
			return sum;
		}
		return sum + zone.seats;
	}, 0);
};

export const premiumSeats = (zones: StadiumZone[]) => {
	return zones.reduce((sum, zone) => {
		if (zone.closed) {
			return sum;
		}
		if (
			zone.product === "club" ||
			zone.product === "box" ||
			zone.product === "onFieldSuite" ||
			zone.kind === "partyDeck"
		) {
			return sum + zone.seats;
		}
		return sum;
	}, 0);
};

export const pressSeats = (zones: StadiumZone[]) => {
	return zones.reduce((sum, zone) => sum + zone.pressSeats, 0);
};

export const requiredPressSeats = (capacity: number) => {
	return Math.max(20, Math.round(capacity / 500));
};

export const towerMeetsPressRule = (zones: StadiumZone[], capacity: number) => {
	const towers = zones.filter((zone) => zone.kind === "tower");
	if (towers.length === 0) {
		return false;
	}
	const press = pressSeats(zones);
	if (press < requiredPressSeats(capacity)) {
		return false;
	}
	if (capacity < PRESS_PREMIUM_CUTOFF) {
		return true;
	}
	return towers.some(
		(zone) =>
			zone.seats >= 200 && (zone.product === "club" || zone.product === "box"),
	);
};

export const parkingSpaces = (zones: StadiumZone[]) => {
	return zones.reduce((sum, zone) => {
		if (zone.kind === "lot" || zone.kind === "garage") {
			return sum + zone.parkingSpaces;
		}
		return sum;
	}, 0);
};

export const averageCondition = (zones: StadiumZone[]) => {
	const seats = zones.filter(
		(zone) =>
			zone.kind === "stand" ||
			zone.kind === "tower" ||
			zone.kind === "partyDeck",
	);
	const weighted = seats.reduce(
		(sum, zone) => {
			const weight = Math.max(zone.seats, zone.pressSeats, 1);
			return {
				condition: sum.condition + zone.condition * weight,
				weight: sum.weight + weight,
			};
		},
		{ condition: 0, weight: 0 },
	);
	if (weighted.weight === 0) {
		return 100;
	}
	return weighted.condition / weighted.weight;
};
