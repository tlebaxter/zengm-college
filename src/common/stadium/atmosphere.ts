import {
	ATMOSPHERE_OVR_LIMIT,
	FOOTBALL_HOME_COURT_OVR,
	type StadiumZone,
} from "./types.ts";

const bound = (value: number, min: number, max: number) =>
	Math.max(min, Math.min(max, value));

const closeSide = (zone: StadiumZone, track: boolean) => {
	if (track) {
		return false;
	}
	if (zone.layer === "upper" && !zone.overhang) {
		return false;
	}
	return zone.side === "west" || zone.side === "east" || zone.side === "south";
};

export type AtmosphereInput = {
	zones: StadiumZone[];
	track: boolean;
	hype: number;
	studentAttendance: number;
	visitorFilled: number;
	rentAway: boolean;
};

export const atmosphereOvrDelta = ({
	zones,
	track,
	hype,
	studentAttendance,
	visitorFilled,
	rentAway,
}: AtmosphereInput) => {
	const hypeScale = bound(hype, 0, 1);
	let studentClose = 0;
	let studentAll = 0;
	let bandClose = 0;
	let visitorClose = 0;
	let overhangSeats = 0;
	for (const zone of zones) {
		if (zone.closed || zone.kind !== "stand") {
			continue;
		}
		if (zone.designation === "student") {
			studentAll += zone.seats;
			if (closeSide(zone, track)) {
				studentClose += zone.seats;
			}
		}
		if (zone.designation === "band" && closeSide(zone, track)) {
			bandClose += zone.seats;
		}
		if (zone.designation === "visitor" && closeSide(zone, track)) {
			visitorClose += zone.seats;
		}
		if (zone.overhang) {
			overhangSeats += zone.seats;
		}
	}

	const studentFill =
		studentClose <= 0 ? 0 : bound(studentAttendance / studentClose, 0, 1);
	let delta = 0;
	delta += 2.2 * hypeScale * studentFill;
	if (bandClose >= 200) {
		delta += 0.6;
	} else if (bandClose > 0) {
		delta += 0.3;
	}
	if (visitorClose > 0) {
		const filled = bound(visitorFilled / visitorClose, 0, 1);
		delta -= 1.5 * filled;
	}
	if (track) {
		delta -= 1.2;
	}
	if (overhangSeats >= 2000) {
		delta += 0.4;
	}
	if (rentAway) {
		delta = Math.min(delta, 0) + Math.max(delta, 0) * 0.35;
	}
	if (studentAll === 0 && bandClose === 0 && !track) {
		delta = Math.min(delta, 0.4);
	}
	return bound(delta, -ATMOSPHERE_OVR_LIMIT, ATMOSPHERE_OVR_LIMIT);
};

export const homeCourtFactorForDelta = (
	settingPercent: number,
	deltaOvr: number,
) => {
	const base = 1 + settingPercent / 100;
	if (base <= 0) {
		return 1;
	}
	const adjusted = settingPercent + deltaOvr / FOOTBALL_HOME_COURT_OVR;
	return (1 + adjusted / 100) / base;
};
