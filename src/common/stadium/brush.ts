import {
	DEFAULT_FIELD_LAYOUT,
	PRESS_PREMIUM_CUTOFF,
	type FieldLayout,
	type SeatDesignation,
	type SeatProduct,
	type Stadium,
	type StadiumDraft,
	type StadiumPlace,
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

export const clampFieldLayout = (
	layout: Partial<FieldLayout>,
	zones: readonly StadiumZone[],
	track: boolean,
): FieldLayout => {
	if (track) {
		return { ...DEFAULT_FIELD_LAYOUT };
	}
	const hasWestSuite = zones.some(
		(z) => z.product === "onFieldSuite" && z.side === "west",
	);
	const hasEastSuite = zones.some(
		(z) => z.product === "onFieldSuite" && z.side === "east",
	);
	const minX = hasWestSuite ? -12 : -54;
	const maxX = hasEastSuite ? 12 : 54;
	const rawX = Number.isFinite(layout.offsetX)
		? Math.round(layout.offsetX!)
		: 0;
	const rawY = Number.isFinite(layout.offsetY)
		? Math.round(layout.offsetY!)
		: 0;
	return {
		offsetX: Math.max(minX, Math.min(maxX, rawX)),
		offsetY: Math.max(-40, Math.min(40, rawY)),
		snapEastTight: Boolean(layout.snapEastTight),
	};
};

export const draftOf = (stadium: Stadium): StadiumDraft => {
	if (stadium.draft) {
		return {
			...stadium.draft,
			fieldLayout: clampFieldLayout(
				stadium.draft.fieldLayout ??
					stadium.fieldLayout ??
					DEFAULT_FIELD_LAYOUT,
				stadium.draft.zones,
				stadium.draft.track,
			),
		};
	}
	return {
		zones: clone(stadium.zones),
		track: stadium.track,
		site: clone(stadium.site),
		fieldLayout: clampFieldLayout(
			stadium.fieldLayout ?? DEFAULT_FIELD_LAYOUT,
			stadium.zones,
			stadium.track,
		),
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

const placedSide = (place: StadiumPlace | undefined) => {
	if (
		place === "west" ||
		place === "east" ||
		place === "north" ||
		place === "south"
	) {
		return place;
	}
	return null;
};

export const applyBrush = (
	stadium: Stadium,
	tool: BrushTool,
	zoneId: string | null,
	season: number,
	place?: StadiumPlace,
) => {
	const draft = clone(draftOf(stadium));
	const zone = zoneId
		? draft.zones.find((item) => item.id === zoneId)
		: undefined;
	const capacity = draft.zones.reduce((sum, item) => sum + item.seats, 0);
	const chosen = placedSide(place);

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
		const side = chosen ?? zone?.side ?? "west";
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
		const side =
			chosen ?? (zone?.side && zone.side !== "none" ? zone.side : "north");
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
		const side =
			chosen === "east" || chosen === "west"
				? chosen
				: zone?.side === "east"
					? "east"
					: "west";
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
		const amenitySide =
			kind === "endComplex" || kind === "partyDeck" || kind === "berm"
				? (chosen ?? (kind === "berm" ? "none" : "south"))
				: "none";
		draft.zones.push(
			blank(
				{
					id: nextId(draft.zones, kind),
					kind,
					side: amenitySide,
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

const PAINT_TOOLS = [
	"bench",
	"chair",
	"club",
	"box",
	"onFieldSuite",
	"student",
	"visitor",
	"band",
	"general",
] as const;

export type PaintTool = (typeof PAINT_TOOLS)[number];

export const isPaintTool = (value: string): value is PaintTool => {
	return PAINT_TOOLS.some((tool) => tool === value);
};

const emptySite = (): Stadium["site"] => ({
	parcelId: "",
	orientation: 0,
	campusLat: 0,
	campusLon: 0,
	parcels: [],
});

export const previewStadium = (
	zones: readonly StadiumZone[],
	track: boolean,
): Stadium => ({
	track,
	builtSeason: 0,
	zones: [...zones],
	site: emptySite(),
	debt: null,
	project: null,
	drive: null,
	draft: null,
	cohorts: [],
	distressSeasons: 0,
	concessionTier: "standard",
	concessionInHouse: true,
	parkingPrice: 0,
	upkeep: "full",
	fatigueUntilSeason: 0,
	studentAttendanceTotal: 0,
	studentGames: 0,
});

export const paintTargets = (
	stadium: Stadium,
	tool: PaintTool,
	zoneId: string,
	season: number,
	fill: boolean,
) => {
	if (!fill) {
		const result = applyBrush(stadium, tool, zoneId, season);
		if (!result.ok) {
			return result;
		}
		return { ok: true as const, zoneIds: [zoneId] };
	}
	const source = draftOf(stadium);
	const zone = source.zones.find((item) => item.id === zoneId);
	if (!zone || zone.kind !== "stand") {
		return refuse("Fill a stand.");
	}
	const stands = source.zones.filter(
		(item) => item.kind === "stand" && item.side === zone.side,
	);
	const working = clone(stadium);
	const zoneIds: string[] = [];
	let error = "That side has nothing to paint.";
	for (const stand of stands) {
		const result = applyBrush(working, tool, stand.id, season);
		if (result.ok) {
			working.draft = result.draft;
			zoneIds.push(stand.id);
		} else {
			error = result.error;
		}
	}
	if (zoneIds.length === 0) {
		return refuse(error);
	}
	return { ok: true as const, zoneIds };
};

const UNDO_LIMIT = 15;

export const pushUndo = (stadium: Stadium): StadiumDraft[] => {
	const stack = stadium.undo ?? [];
	return [...stack, clone(draftOf(stadium))].slice(-UNDO_LIMIT);
};

export const undoDraft = (stadium: Stadium) => {
	const stack = stadium.undo ?? [];
	const previous = stack.at(-1);
	if (!previous) {
		return refuse("Nothing to undo.");
	}
	return {
		ok: true as const,
		draft: clone(previous),
		undo: stack.slice(0, -1),
	};
};

export const fillSide = (
	stadium: Stadium,
	tool: BrushTool,
	zoneId: string,
	season: number,
) => {
	if (!isPaintTool(tool)) {
		return refuse("Pick a seating swatch to fill.");
	}
	const source = draftOf(stadium);
	const zone = source.zones.find((item) => item.id === zoneId);
	if (!zone || zone.kind !== "stand") {
		return refuse("Fill a stand.");
	}
	const stands = source.zones.filter(
		(item) => item.kind === "stand" && item.side === zone.side,
	);
	const working = clone(stadium);
	let draft = clone(source);
	let applied = 0;
	let error = "That side has nothing to paint.";
	for (const stand of stands) {
		working.draft = draft;
		const result = applyBrush(working, tool, stand.id, season);
		if (result.ok) {
			draft = result.draft;
			applied += 1;
		} else {
			error = result.error;
		}
	}
	if (applied === 0) {
		return refuse(error);
	}
	return { ok: true as const, draft };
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

export const setFieldLayout = (
	stadium: Stadium,
	next: Partial<FieldLayout>,
) => {
	const draft = clone(draftOf(stadium));
	if (draft.track) {
		return refuse("Remove the running track before shifting the field.");
	}
	const current = draft.fieldLayout ?? DEFAULT_FIELD_LAYOUT;
	draft.fieldLayout = clampFieldLayout(
		{
			offsetX: next.offsetX ?? current.offsetX,
			offsetY: next.offsetY ?? current.offsetY,
			snapEastTight: next.snapEastTight ?? current.snapEastTight,
		},
		draft.zones,
		draft.track,
	);
	return { ok: true as const, draft };
};
