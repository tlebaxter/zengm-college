import { layoutBlueprint, stadiumSilhouette } from "./blueprint.ts";
import type { BlueprintSector } from "./blueprint.ts";
import { requiredPressSeats } from "./capacity.ts";
import {
	PRESS_PREMIUM_CUTOFF,
	type StadiumPlace,
	type StadiumZone,
} from "./types.ts";
import type { BrushTool } from "./brush.ts";

export type GhostSlot = {
	id: string;
	tool: BrushTool;
	zoneId: string;
	side: StadiumPlace;
	label: string;
	d: string;
	lx: number;
	ly: number;
	bounds: { x: number; y: number; w: number; h: number };
};

const SIDES = ["west", "east", "north", "south"] as const;

const sameBox = (left: GhostSlot["bounds"], right: GhostSlot["bounds"]) => {
	return (
		Math.abs(left.x - right.x) < 1 &&
		Math.abs(left.y - right.y) < 1 &&
		Math.abs(left.w - right.w) < 1 &&
		Math.abs(left.h - right.h) < 1
	);
};

const unionBounds = (sectors: BlueprintSector[]) => {
	const x = Math.min(...sectors.map((sector) => sector.bounds.x));
	const y = Math.min(...sectors.map((sector) => sector.bounds.y));
	const right = Math.max(
		...sectors.map((sector) => sector.bounds.x + sector.bounds.w),
	);
	const bottom = Math.max(
		...sectors.map((sector) => sector.bounds.y + sector.bounds.h),
	);
	return { x, y, w: right - x, h: bottom - y };
};

const ghostZone = (
	partial: Pick<
		StadiumZone,
		| "id"
		| "kind"
		| "side"
		| "layer"
		| "overhang"
		| "seats"
		| "product"
		| "designation"
		| "price"
		| "pressSeats"
	> &
		Partial<StadiumZone>,
): StadiumZone => ({
	condition: 100,
	builtSeason: 0,
	closed: false,
	parkingSpaces: 0,
	tailgatePolicy: "none",
	acres: 0,
	...partial,
});

export const stagedZoneIds = (
	built: readonly { id: string }[],
	draft: readonly { id: string }[],
) => {
	const ids = new Set(built.map((zone) => zone.id));
	return draft.filter((zone) => !ids.has(zone.id)).map((zone) => zone.id);
};

export const ghostSlots = (input: {
	zones: readonly StadiumZone[];
	track: boolean;
	region: string;
	nickname: string;
	enabled: boolean;
}): GhostSlot[] => {
	if (!input.enabled || input.zones.length === 0) {
		return [];
	}
	const zones = input.zones;
	const anchor = zones[0];
	if (!anchor) {
		return [];
	}
	const silhouette = stadiumSilhouette(zones, input.track);
	const standsOn = (side: StadiumPlace) =>
		zones.filter((zone) => zone.kind === "stand" && zone.side === side);
	const openEnd = (side: "north" | "south") =>
		(silhouette === "horseshoe" || silhouette === "track") &&
		standsOn(side).length === 0;
	const capacity = zones.reduce((sum, zone) => sum + zone.seats, 0);

	const proposals: {
		tool: BrushTool;
		side: StadiumPlace;
		label: string;
		zone: StadiumZone;
		zoneId: string;
	}[] = [];

	for (const side of SIDES) {
		const lower = standsOn(side).find((zone) => zone.layer !== "upper");
		const upper = standsOn(side).some((zone) => zone.layer === "upper");
		if (!lower || upper) {
			continue;
		}
		proposals.push({
			tool: "addUpper",
			side,
			label: "+ DECK",
			zoneId: lower.id,
			zone: ghostZone({
				id: `__ghost-upper-${side}`,
				kind: "stand",
				side,
				layer: "upper",
				overhang: true,
				seats: 4000,
				product: "bench",
				designation: "general",
				price: 25,
				pressSeats: 0,
			}),
		});
	}

	for (const side of ["north", "south"] as const) {
		if (!openEnd(side)) {
			continue;
		}
		proposals.push({
			tool: "addStand",
			side,
			label: "+ STAND",
			zoneId: anchor.id,
			zone: ghostZone({
				id: `__ghost-stand-${side}`,
				kind: "stand",
				side,
				layer: "lower",
				overhang: false,
				seats: 5000,
				product: "bench",
				designation: "general",
				price: 25,
				pressSeats: 0,
			}),
		});
		if (!zones.some((zone) => zone.kind === "berm" && zone.side === side)) {
			proposals.push({
				tool: "addBerm",
				side,
				label: "+ BERM",
				zoneId: anchor.id,
				zone: ghostZone({
					id: `__ghost-berm-${side}`,
					kind: "berm",
					side,
					layer: "site",
					overhang: false,
					seats: 0,
					product: "none",
					designation: "none",
					price: 0,
					pressSeats: 0,
					acres: 2,
				}),
			});
		}
		if (
			!zones.some((zone) => zone.kind === "partyDeck" && zone.side === side)
		) {
			proposals.push({
				tool: "addParty",
				side,
				label: "+ PARTY",
				zoneId: anchor.id,
				zone: ghostZone({
					id: `__ghost-party-${side}`,
					kind: "partyDeck",
					side,
					layer: "lower",
					overhang: false,
					seats: 800,
					product: "club",
					designation: "none",
					price: 140,
					pressSeats: 0,
				}),
			});
		}
		if (
			!zones.some((zone) => zone.kind === "endComplex" && zone.side === side)
		) {
			proposals.push({
				tool: "addComplex",
				side,
				label: "+ CLUB",
				zoneId: anchor.id,
				zone: ghostZone({
					id: `__ghost-complex-${side}`,
					kind: "endComplex",
					side,
					layer: "lower",
					overhang: false,
					seats: 1200,
					product: "club",
					designation: "none",
					price: 90,
					pressSeats: 0,
				}),
			});
		}
	}

	if (!input.track) {
		for (const side of ["west", "east"] as const) {
			const host = standsOn(side).find((zone) => zone.layer !== "upper");
			if (!host || host.product === "onFieldSuite") {
				continue;
			}
			proposals.push({
				tool: "onFieldSuite",
				side,
				label: side === "west" ? "+ W SUITE" : "+ E SUITE",
				zoneId: host.id,
				zone: ghostZone({
					id: `__ghost-suite-${side}`,
					kind: "stand",
					side,
					layer: "lower",
					overhang: false,
					seats: 420,
					product: "onFieldSuite",
					designation: "none",
					price: 240,
					pressSeats: 0,
				}),
			});
		}
	}

	if (!zones.some((zone) => zone.kind === "tower")) {
		const press = requiredPressSeats(Math.max(capacity, 8000));
		const seats = capacity >= PRESS_PREMIUM_CUTOFF ? 400 : 0;
		proposals.push({
			tool: "addTower",
			side: "west",
			label: "+ TOWER",
			zoneId: anchor.id,
			zone: ghostZone({
				id: "__ghost-tower-west",
				kind: "tower",
				side: "west",
				layer: "tower",
				overhang: false,
				seats,
				product: seats > 0 ? "box" : "none",
				designation: "none",
				price: seats > 0 ? 180 : 0,
				pressSeats: press,
			}),
		});
	}

	const slots: GhostSlot[] = [];
	for (const proposal of proposals) {
		const plan = layoutBlueprint({
			zones: [...zones, proposal.zone],
			track: input.track,
			region: input.region,
			nickname: input.nickname,
		});
		const pieces = plan.sectors.filter(
			(sector) => sector.zoneId === proposal.zone.id,
		);
		if (pieces.length === 0) {
			continue;
		}
		const bounds = unionBounds(pieces);
		if (slots.some((slot) => sameBox(slot.bounds, bounds))) {
			continue;
		}
		slots.push({
			id: `${proposal.tool}-${proposal.side}`,
			tool: proposal.tool,
			zoneId: proposal.zoneId,
			side: proposal.side,
			label: proposal.label,
			d: pieces.map((sector) => sector.d).join(" "),
			lx: bounds.x + bounds.w / 2,
			ly: bounds.y + bounds.h / 2,
			bounds,
		});
	}
	return slots;
};

const GHOST_FONT = 11;
const GHOST_PLATE_HEIGHT = 16;
const GHOST_CHAR_WIDTH = 0.62;
const GHOST_PLATE_PAD = 14;

export type GhostBadge = {
	x: number;
	y: number;
	plateX: number;
	plateY: number;
	plateWidth: number;
	plateHeight: number;
};

const boxesOverlap = (
	left: { x: number; y: number; w: number; h: number },
	right: { x: number; y: number; w: number; h: number },
) => {
	return (
		left.x < right.x + right.w &&
		left.x + left.w > right.x &&
		left.y < right.y + right.h &&
		left.y + left.h > right.y
	);
};

const inwardStep = (side: StadiumPlace) => {
	if (side === "south") {
		return { x: 0, y: -4 };
	}
	if (side === "east") {
		return { x: -4, y: 0 };
	}
	if (side === "west") {
		return { x: 4, y: 0 };
	}
	return { x: 0, y: 4 };
};

export const ghostBadgePlace = (
	slot: Pick<GhostSlot, "label" | "lx" | "ly" | "side">,
	obstacles: readonly {
		kind: string;
		bounds: { x: number; y: number; w: number; h: number };
	}[],
): GhostBadge => {
	const plateWidth =
		slot.label.length * GHOST_FONT * GHOST_CHAR_WIDTH + GHOST_PLATE_PAD;
	const plateHeight = GHOST_PLATE_HEIGHT;
	let x = slot.lx;
	let y = slot.ly;
	const videos = obstacles.filter((sector) => sector.kind === "videoBoard");
	const step = inwardStep(slot.side);
	for (let attempt = 0; attempt < 80; attempt += 1) {
		const plate = {
			x: x - plateWidth / 2,
			y: y - plateHeight / 2,
			w: plateWidth,
			h: plateHeight,
		};
		const blocked = videos.some((sector) => boxesOverlap(plate, sector.bounds));
		if (!blocked) {
			break;
		}
		x += step.x;
		y += step.y;
	}
	return {
		x,
		y,
		plateX: x - plateWidth / 2,
		plateY: y - plateHeight / 2,
		plateWidth,
		plateHeight,
	};
};
