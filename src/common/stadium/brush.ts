import {
	PRESS_PREMIUM_CUTOFF,
	type SeatDesignation,
	type SeatProduct,
	type Stadium,
	type StadiumDraft,
	type StadiumZone,
	type TailgatePolicy,
} from "./types.ts";
import { requiredPressSeats, towerMeetsPressRule } from "./capacity.ts";

export type BrushTool =
	| "bench"
	| "chair"
	| "club"
	| "box"
	| "onFieldSuite"
	| "student"
	| "visitor"
	| "band"
	| "general"
	| "addUpper"
	| "addStand"
	| "addTower"
	| "addBerm"
	| "addParty"
	| "addComplex"
	| "addLot"
	| "addGarage"
	| "erase"
	| "removeTrack";

const clone = <T>(value: T): T => structuredClone(value);

export const draftOf = (stadium: Stadium): StadiumDraft => {
	if (stadium.draft) {
		return stadium.draft;
	}
	return {
		zones: clone(stadium.zones),
		track: stadium.track,
		site: clone(stadium.site),
	};
};

const nextId = (zones: StadiumZone[], prefix: string) => {
	let n = zones.length + 1;
	let id = `${prefix}-${n}`;
	while (zones.some((zone) => zone.id === id)) {
		n += 1;
		id = `${prefix}-${n}`;
	}
	return id;
};

const blank = (
	partial: Omit<
		StadiumZone,
		| "condition"
		| "builtSeason"
		| "closed"
		| "price"
		| "pressSeats"
		| "parkingSpaces"
		| "tailgatePolicy"
		| "acres"
	> &
		Partial<StadiumZone>,
	season: number,
): StadiumZone => ({
	condition: 100,
	builtSeason: season,
	closed: false,
	price: 0,
	pressSeats: 0,
	parkingSpaces: 0,
	tailgatePolicy: "none",
	acres: 0,
	...partial,
});

const refuse = (message: string) => {
	return { ok: false as const, error: message };
};

export const applyBrush = (
	stadium: Stadium,
	tool: BrushTool,
	zoneId: string | null,
	season: number,
) => {
	const draft = clone(draftOf(stadium));
	const zone = zoneId
		? draft.zones.find((item) => item.id === zoneId)
		: undefined;
	const capacity = draft.zones.reduce((sum, item) => sum + item.seats, 0);

	if (
		tool === "bench" ||
		tool === "chair" ||
		tool === "club" ||
		tool === "box" ||
		tool === "onFieldSuite"
	) {
		if (
			!zone ||
			(zone.kind !== "stand" &&
				zone.kind !== "tower" &&
				zone.kind !== "partyDeck")
		) {
			return refuse("Paint a stand that is already there.");
		}
		if (tool === "onFieldSuite" && draft.track) {
			return refuse("The track blocks on-field suites.");
		}
		if (
			(tool === "club" || tool === "box" || tool === "onFieldSuite") &&
			(zone.designation === "student" ||
				zone.designation === "band" ||
				zone.designation === "visitor")
		) {
			zone.designation = "none";
		}
		zone.product = tool;
		if (zone.price <= 0) {
			zone.price =
				tool === "bench"
					? 25
					: tool === "chair"
						? 45
						: tool === "club"
							? 90
							: tool === "box"
								? 180
								: 240;
		}
		return { ok: true as const, draft };
	}

	if (
		tool === "student" ||
		tool === "visitor" ||
		tool === "band" ||
		tool === "general"
	) {
		if (!zone || zone.kind !== "stand") {
			return refuse("Designate a stand.");
		}
		if (
			zone.product === "club" ||
			zone.product === "box" ||
			zone.product === "onFieldSuite"
		) {
			return refuse(
				"Premium seats cannot be a student, visitor, or band section.",
			);
		}
		const designation: SeatDesignation = tool === "general" ? "general" : tool;
		zone.designation = designation;
		if (tool === "student") {
			zone.price = 15;
			if (zone.product === "none") {
				zone.product = "bench";
			}
		}
		return { ok: true as const, draft };
	}

	if (tool === "removeTrack") {
		draft.track = false;
		return { ok: true as const, draft };
	}

	if (tool === "erase") {
		if (!zone) {
			return refuse("Select something to remove.");
		}
		if (zone.pressSeats > 0 && capacity >= PRESS_PREMIUM_CUTOFF) {
			return refuse("Required press cannot be painted away.");
		}
		draft.zones = draft.zones.filter((item) => item.id !== zone.id);
		if (
			!towerMeetsPressRule(draft.zones, Math.max(capacity, 1000)) &&
			zone.kind === "tower"
		) {
			return refuse("The bowl still needs its press tower.");
		}
		return { ok: true as const, draft };
	}

	if (tool === "addUpper") {
		const side = zone?.side ?? "west";
		if (side === "none") {
			return refuse("Pick a side for the upper deck.");
		}
		draft.zones.push(
			blank(
				{
					id: nextId(draft.zones, "upper"),
					kind: "stand",
					side,
					layer: "upper",
					overhang: true,
					seats: 4000,
					product: "bench" as SeatProduct,
					designation: "general",
					price: 25,
				},
				season,
			),
		);
		return { ok: true as const, draft };
	}

	if (tool === "addStand") {
		const side = zone?.side && zone.side !== "none" ? zone.side : "north";
		draft.zones.push(
			blank(
				{
					id: nextId(draft.zones, "stand"),
					kind: "stand",
					side,
					layer: "lower",
					overhang: false,
					seats: 5000,
					product: "bench",
					designation: "general",
					price: 25,
				},
				season,
			),
		);
		return { ok: true as const, draft };
	}

	if (tool === "addTower") {
		const side = zone?.side === "east" ? "east" : "west";
		const seats = capacity >= PRESS_PREMIUM_CUTOFF ? 400 : 0;
		draft.zones.push(
			blank(
				{
					id: nextId(draft.zones, "tower"),
					kind: "tower",
					side,
					layer: "tower",
					overhang: false,
					seats,
					product: seats > 0 ? "box" : "none",
					designation: "none",
					price: seats > 0 ? 180 : 0,
					pressSeats: requiredPressSeats(Math.max(capacity, 8000)),
				},
				season,
			),
		);
		return { ok: true as const, draft };
	}

	if (
		tool === "addBerm" ||
		tool === "addParty" ||
		tool === "addComplex" ||
		tool === "addLot" ||
		tool === "addGarage"
	) {
		const kind =
			tool === "addBerm"
				? "berm"
				: tool === "addParty"
					? "partyDeck"
					: tool === "addComplex"
						? "endComplex"
						: tool === "addLot"
							? "lot"
							: "garage";
		draft.zones.push(
			blank(
				{
					id: nextId(draft.zones, kind),
					kind,
					side:
						kind === "endComplex" || kind === "partyDeck" ? "south" : "none",
					layer:
						kind === "partyDeck" || kind === "endComplex" ? "lower" : "site",
					overhang: false,
					seats: kind === "partyDeck" ? 800 : kind === "endComplex" ? 1200 : 0,
					product:
						kind === "partyDeck" || kind === "endComplex" ? "club" : "none",
					designation: "none",
					price:
						kind === "partyDeck"
							? 140
							: kind === "endComplex"
								? 90
								: kind === "lot"
									? 20
									: 30,
					parkingSpaces: kind === "lot" ? 2000 : kind === "garage" ? 3500 : 0,
					tailgatePolicy: (kind === "berm"
						? "comped"
						: kind === "lot"
							? "included"
							: "none") as TailgatePolicy | "none",
					acres:
						kind === "lot"
							? 8
							: kind === "berm"
								? 2
								: kind === "garage"
									? 3
									: 0,
				},
				season,
			),
		);
		return { ok: true as const, draft };
	}

	return refuse("Unknown brush.");
};

export const setZonePrice = (
	stadium: Stadium,
	zoneId: string,
	price: number,
) => {
	if (!Number.isFinite(price) || price < 0 || price > 1000) {
		return refuse("Price must be between 0 and 1000.");
	}
	const draft = clone(draftOf(stadium));
	const zone = draft.zones.find((item) => item.id === zoneId);
	if (!zone) {
		return refuse("That zone is not on the draft.");
	}
	zone.price = Math.round(price * 100) / 100;
	return { ok: true as const, draft };
};

export const setTailgate = (
	stadium: Stadium,
	zoneId: string,
	policy: TailgatePolicy | "none",
) => {
	const draft = clone(draftOf(stadium));
	const zone = draft.zones.find((item) => item.id === zoneId);
	if (!zone) {
		return refuse("That zone is not on the draft.");
	}
	if (zone.kind !== "lot" && zone.kind !== "berm" && zone.kind !== "tailgate") {
		return refuse("Tailgating is painted on lots, berms, and lawns.");
	}
	zone.tailgatePolicy = policy;
	return { ok: true as const, draft };
};
