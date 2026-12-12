import {
	ATMOSPHERE_OVR_LIMIT,
	FOOTBALL_HOME_COURT_OVR,
	type FieldLayout,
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
	fieldLayout?: FieldLayout;
	totalAttendance?: number;
};

export type AtmosphereBreakdown = {
	studentCrowd: number;
	band: number;
	visitors: number;
	track: number;
	overhang: number;
	proximity: number;
	disruption: number;
	totalOvrDelta: number;
	winProbBoostPct: number;
	crowdDb: number;
};

export const atmosphereBreakdown = ({
	zones,
	track,
	hype,
	studentAttendance,
	visitorFilled,
	rentAway,
	fieldLayout,
	totalAttendance,
}: AtmosphereInput): AtmosphereBreakdown => {
	const hypeScale = bound(hype, 0, 1);
	let studentClose = 0;
	let studentAll = 0;
	let bandClose = 0;
	let visitorClose = 0;
	let overhangSeats = 0;
	let fieldSuiteSeats = 0;
	let closedCount = 0;
	for (const zone of zones) {
		if (zone.closed) {
			closedCount += 1;
			continue;
		}
		if (zone.product === "onFieldSuite" && zone.seats > 0) {
			fieldSuiteSeats += zone.seats;
		}
		if (zone.kind !== "stand") {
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
	const studentCrowd = 2.2 * hypeScale * studentFill;
	const band = bandClose >= 200 ? 0.6 : bandClose > 0 ? 0.3 : 0;
	const visitors =
		visitorClose > 0 ? -1.5 * bound(visitorFilled / visitorClose, 0, 1) : 0;
	const trackPenalty = track ? -1.2 : 0;
	const overhang = overhangSeats >= 2000 ? 0.4 : 0;

	let proximity = 0;
	if (!track) {
		if (fieldLayout && Math.abs(fieldLayout.offsetX) >= 35) {
			proximity += 0.2;
		}
		if (fieldLayout?.snapEastTight) {
			proximity += 0.2;
		}
		if (fieldSuiteSeats > 0) {
			proximity += 0.2;
		}
	}

	const preDisrupt =
		studentCrowd + band + visitors + trackPenalty + overhang + proximity;
	let disruption = 0;
	let delta = preDisrupt;
	if (rentAway) {
		const next = Math.min(delta, 0) + Math.max(delta, 0) * 0.35;
		disruption = next - delta;
		delta = next;
	} else if (closedCount > 0) {
		disruption = -0.2;
		delta += disruption;
	}
	if (studentAll === 0 && bandClose === 0 && !track) {
		delta = Math.min(delta, 0.4);
	}
	const totalOvrDelta = bound(
		delta,
		-ATMOSPHERE_OVR_LIMIT,
		ATMOSPHERE_OVR_LIMIT,
	);
	const winProbBoostPct = Math.max(0, (totalOvrDelta + 1.2) * 1.85);
	const att = totalAttendance ?? studentAttendance * 4;
	const crowdDb = Math.round(
		bound(78 + (totalOvrDelta + 1.5) * 5.2 + Math.min(10, att / 7500), 72, 118),
	);

	return {
		studentCrowd,
		band,
		visitors,
		track: trackPenalty,
		overhang,
		proximity,
		disruption,
		totalOvrDelta,
		winProbBoostPct,
		crowdDb,
	};
};

export const atmosphereOvrDelta = (input: AtmosphereInput) => {
	return atmosphereBreakdown(input).totalOvrDelta;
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
