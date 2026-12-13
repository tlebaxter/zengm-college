import type {
	FieldLayout,
	SeatDesignation,
	SeatProduct,
	StadiumLayer,
	StadiumPlace,
	ZoneKind,
} from "./types.ts";

export type ColorMode = "seatType" | "occupant";

export const BLUEPRINT_WIDTH = 1000;
export const BLUEPRINT_HEIGHT = 820;

export const BENCH_ORANGE = "#f0a04b";
export const STUDENT_ORANGE = "#d86a22";
export const UPPER_ORANGE = "#e25b32";
export const CLUB_PURPLE = "#7b4ea2";
export const BOX_GOLD = "#f2c94c";
export const PRESS_NAVY = "#1b2a4a";
export const CORNER_TEAL = "#7dcdc6";
export const CONCOURSE = "#d9dde3";
export const BERM_GREEN = "#8fce6b";
export const COMPLEX_PINK = "#c75b9a";
export const TRACK_BLUE = "#3b82f6";
export const TRACK_BRICK = "#d04a3a";
export const APRON = "#e6d3a3";
export const FIELD_GREEN = "#2f9a4a";
export const GENERAL_SLATE = "#607086";

const TITLES: Record<string, string> = {
	"William & Mary": "Zable Stadium (William & Mary)",
	Michigan: "Michigan Stadium (The Big House)",
	"Colorado State": "Canvas Stadium (Colorado State)",
	"Texas Tech": "Jones AT&T Stadium (Texas Tech)",
	SMU: "Gerald J. Ford Stadium",
	"NC A&T": "Truist Stadium (NC A&T)",
	"North Carolina A&T": "Truist Stadium (NC A&T)",
	BYU: "LaVell Edwards Stadium (BYU)",
	"Boise State": "Albertsons Stadium (Boise State)",
};

export type BlueprintZone = {
	id: string;
	kind: ZoneKind;
	side: StadiumPlace;
	layer: StadiumLayer;
	overhang: boolean;
	product: SeatProduct | "none";
	designation: SeatDesignation | "none";
	pressSeats: number;
	closed: boolean;
	seats: number;
};

export type Silhouette = "bowl" | "horseshoe" | "track";

export type BlueprintSector = {
	key: string;
	zoneId: string | null;
	kind: string;
	side: string;
	layer: string;
	product: string;
	designation: string;
	overhang: boolean;
	closed: boolean;
	fill: string;
	stroke: string;
	dashed: boolean;
	evenOdd: boolean;
	d: string;
	label: string;
	lx: number;
	ly: number;
	rotate: number;
	ink: "white" | "dark";
	rows: "horizontal" | "vertical" | "none";
	bounds: { x: number; y: number; w: number; h: number };
	count: string;
};

export type LegendEntry = {
	id: string;
	label: string;
	fill: string;
	swatch:
		| "bench"
		| "chair"
		| "club"
		| "box"
		| "onFieldSuite"
		| "student"
		| "visitor"
		| "band"
		| "general"
		| null;
	dashed: boolean;
};

export type Blueprint = {
	silhouette: Silhouette;
	title: string;
	width: number;
	height: number;
	sectors: BlueprintSector[];
	legend: LegendEntry[];
};

type Box = { x: number; y: number; w: number; h: number; r: number };

const rect = (x: number, y: number, w: number, h: number) =>
	`M ${x} ${y} H ${x + w} V ${y + h} H ${x} Z`;

const roundRect = (box: Box) => {
	const r = Math.min(box.r, box.w / 2, box.h / 2);
	const x = box.x;
	const y = box.y;
	const right = x + box.w;
	const bottom = y + box.h;
	return `M ${x + r} ${y} H ${right - r} A ${r} ${r} 0 0 1 ${right} ${y + r} V ${bottom - r} A ${r} ${r} 0 0 1 ${right - r} ${bottom} H ${x + r} A ${r} ${r} 0 0 1 ${x} ${bottom - r} V ${y + r} A ${r} ${r} 0 0 1 ${x + r} ${y} Z`;
};

const capsule = (x: number, y: number, w: number, h: number) => {
	const r = w / 2;
	const top = y + r;
	const bot = y + h - r;
	return `M ${x} ${top} A ${r} ${r} 0 0 1 ${x + w} ${top} L ${x + w} ${bot} A ${r} ${r} 0 0 1 ${x} ${bot} Z`;
};

const boundsOf = (x: number, y: number, w: number, h: number) => ({
	x,
	y,
	w,
	h,
});

const inkFor = (fill: string): "white" | "dark" => {
	if (
		fill === BOX_GOLD ||
		fill === CORNER_TEAL ||
		fill === CONCOURSE ||
		fill === BERM_GREEN ||
		fill === APRON ||
		fill === BENCH_ORANGE
	) {
		return "dark";
	}
	return "white";
};

export const stadiumTitle = (region: string) => {
	return TITLES[region] ?? `${region || "Stadium"} Stadium`;
};

export const stadiumSilhouette = (
	zones: readonly BlueprintZone[],
	track: boolean,
): Silhouette => {
	if (track) {
		return "track";
	}
	const sides = new Set(
		zones.filter((zone) => zone.kind === "stand").map((zone) => zone.side),
	);
	if (!sides.has("north") || !sides.has("south")) {
		return "horseshoe";
	}
	return "bowl";
};

const occupantFill = (zone: BlueprintZone) => {
	if (zone.designation === "student") {
		return STUDENT_ORANGE;
	}
	if (zone.designation === "visitor") {
		return "#c84b4b";
	}
	if (zone.designation === "band") {
		return "#6d4ca8";
	}
	if (zone.designation === "general") {
		return GENERAL_SLATE;
	}
	return null;
};

const productFill = (zone: BlueprintZone) => {
	if (zone.kind === "berm") {
		return BERM_GREEN;
	}
	if (zone.kind === "partyDeck" || zone.kind === "endComplex") {
		return COMPLEX_PINK;
	}
	if (zone.kind === "tower") {
		if (zone.product === "club") {
			return CLUB_PURPLE;
		}
		if (zone.product === "box" || zone.product === "onFieldSuite") {
			return BOX_GOLD;
		}
		return PRESS_NAVY;
	}
	if (zone.product === "club") {
		return CLUB_PURPLE;
	}
	if (zone.product === "box" || zone.product === "onFieldSuite") {
		return BOX_GOLD;
	}
	if (zone.product === "chair") {
		return "#f6b56a";
	}
	if (zone.layer === "upper" || zone.overhang) {
		return UPPER_ORANGE;
	}
	if (zone.product === "bench") {
		return BENCH_ORANGE;
	}
	return BENCH_ORANGE;
};

const zoneFill = (zone: BlueprintZone, colorMode: ColorMode = "seatType") => {
	if (colorMode === "occupant") {
		return occupantFill(zone) ?? productFill(zone);
	}
	return productFill(zone);
};

const standName = (zone: BlueprintZone) => {
	if (zone.designation === "student") {
		return "STUDENT SEATING";
	}
	if (zone.designation === "visitor") {
		return "VISITOR SECTION";
	}
	if (zone.designation === "band") {
		return "BAND";
	}
	if (zone.product === "club") {
		return "STADIUM CLUB";
	}
	if (zone.product === "box" || zone.product === "onFieldSuite") {
		return "SKYBOXES";
	}
	if (zone.layer === "upper") {
		return zone.overhang ? "CANTILEVERED UPPER DECK" : "UPPER DECK";
	}
	return "BENCH SEATING";
};

type DraftSector = Omit<BlueprintSector, "key" | "count"> & {
	key?: string;
	count?: string;
};

const compactSeats = (seats: number) => {
	if (seats < 1000) {
		return String(seats);
	}
	const thousands = Math.round(seats / 100) / 10;
	return `${Number.isInteger(thousands) ? String(thousands) : thousands.toFixed(1)}k`;
};

const sector = (partial: DraftSector, sectors: BlueprintSector[]) => {
	sectors.push({
		count: "",
		...partial,
		key: partial.key ?? `${partial.kind}-${partial.side}-${sectors.length}`,
	});
};

const FIELD = { x: 410, y: 195, w: 180, h: 420 };

const fieldBox = (layout: FieldLayout | undefined, track: boolean) => {
	const dx = track ? 0 : (layout?.offsetX ?? 0);
	const dy = track ? 0 : (layout?.offsetY ?? 0);
	return { x: FIELD.x + dx, y: FIELD.y + dy, w: FIELD.w, h: FIELD.h };
};

const addField = (
	sectors: BlueprintSector[],
	layout: FieldLayout | undefined,
	track: boolean,
) => {
	const box = fieldBox(layout, track);
	sector(
		{
			zoneId: null,
			kind: "field",
			side: "none",
			layer: "lower",
			product: "none",
			designation: "none",
			overhang: false,
			closed: false,
			fill: FIELD_GREEN,
			stroke: "#145c28",
			dashed: false,
			evenOdd: false,
			d: rect(box.x, box.y, box.w, box.h),
			label: "",
			lx: box.x + box.w / 2,
			ly: box.y + box.h / 2,
			rotate: 0,
			ink: "white",
			rows: "none",
			bounds: boundsOf(box.x, box.y, box.w, box.h),
		},
		sectors,
	);
	sector(
		{
			zoneId: null,
			kind: "bench",
			side: "west",
			layer: "lower",
			product: "none",
			designation: "none",
			overhang: false,
			closed: false,
			fill: "#2f6bff",
			stroke: "#1e3a8a",
			dashed: false,
			evenOdd: false,
			d: rect(box.x + 8, box.y + 130, 16, 140),
			label: "HOME",
			lx: box.x + 16,
			ly: box.y + 200,
			rotate: -90,
			ink: "white",
			rows: "none",
			bounds: boundsOf(box.x + 8, box.y + 130, 16, 140),
		},
		sectors,
	);
	sector(
		{
			zoneId: null,
			kind: "bench",
			side: "east",
			layer: "lower",
			product: "none",
			designation: "none",
			overhang: false,
			closed: false,
			fill: "#e23b3b",
			stroke: "#7f1d1d",
			dashed: false,
			evenOdd: false,
			d: rect(box.x + box.w - 24, box.y + 130, 16, 140),
			label: "VISITOR",
			lx: box.x + box.w - 16,
			ly: box.y + 200,
			rotate: 90,
			ink: "white",
			rows: "none",
			bounds: boundsOf(box.x + box.w - 24, box.y + 130, 16, 140),
		},
		sectors,
	);
};

const addCorners = (
	sectors: BlueprintSector[],
	boxes: { side: string; x: number; y: number; w: number; h: number }[],
	skip: Set<string>,
) => {
	for (const box of boxes) {
		if (skip.has(box.side)) {
			continue;
		}
		sector(
			{
				zoneId: null,
				kind: "corner",
				side: box.side,
				layer: "lower",
				product: "none",
				designation: "none",
				overhang: false,
				closed: false,
				fill: CORNER_TEAL,
				stroke: "#3d8f8a",
				dashed: false,
				evenOdd: false,
				d: roundRect({ ...box, r: 16 }),
				label: "CORNER",
				lx: box.x + box.w / 2,
				ly: box.y + box.h / 2,
				rotate: 0,
				ink: "dark",
				rows: "none",
				bounds: boundsOf(box.x, box.y, box.w, box.h),
			},
			sectors,
		);
	}
};

const addVideo = (
	sectors: BlueprintSector[],
	x: number,
	y: number,
	label: string,
) => {
	sector(
		{
			zoneId: null,
			kind: "videoBoard",
			side: "none",
			layer: "lower",
			product: "none",
			designation: "none",
			overhang: false,
			closed: false,
			fill: "#4b5563",
			stroke: "#1f2937",
			dashed: false,
			evenOdd: false,
			d: rect(x, y, 120, 22),
			label,
			lx: x + 60,
			ly: y + 11,
			rotate: 0,
			ink: "white",
			rows: "none",
			bounds: boundsOf(x, y, 120, 22),
		},
		sectors,
	);
};

const paintZone = (
	sectors: BlueprintSector[],
	zone: BlueprintZone,
	d: string,
	bounds: { x: number; y: number; w: number; h: number },
	label: string,
	rotate: number,
	rows: BlueprintSector["rows"],
	dashed = false,
) => {
	const fill = zoneFill(zone);
	const span = Math.max(bounds.w, bounds.h);
	const count =
		(zone.kind === "stand" ||
			zone.kind === "tower" ||
			zone.kind === "partyDeck") &&
		zone.seats > 0 &&
		span >= 90
			? compactSeats(zone.seats)
			: "";
	sector(
		{
			zoneId: zone.id,
			count,
			kind: zone.kind,
			side: zone.side,
			layer: zone.layer,
			product: zone.product,
			designation: zone.designation,
			overhang: zone.overhang,
			closed: zone.closed,
			fill,
			stroke: dashed ? "#7c2d12" : "#1f2937",
			dashed,
			evenOdd: false,
			d,
			label,
			lx: bounds.x + bounds.w / 2,
			ly: bounds.y + bounds.h / 2,
			rotate,
			ink: inkFor(fill),
			rows,
			bounds,
		},
		sectors,
	);
};

const splitBands = (zones: BlueprintZone[]) => {
	const rank = (zone: BlueprintZone) =>
		zone.product === "club" || zone.product === "box" ? 1 : 0;
	return [...zones].sort((a, b) => rank(a) - rank(b));
};

const bandPath = (
	x0: number,
	y0: number,
	x1: number,
	y1: number,
	x2: number,
	y2: number,
	x3: number,
	y3: number,
) => `M ${x0} ${y0} L ${x1} ${y1} L ${x2} ${y2} L ${x3} ${y3} Z`;

const layoutRing = (
	zones: readonly BlueprintZone[],
	horseshoe: boolean,
	sectors: BlueprintSector[],
) => {
	const outer: Box = { x: 200, y: 40, w: 600, h: 690, r: 118 };
	const inner: Box = { x: 372, y: 168, w: 256, h: 474, r: 64 };
	sector(
		{
			zoneId: null,
			kind: "infield",
			side: "none",
			layer: "lower",
			product: "none",
			designation: "none",
			overhang: false,
			closed: false,
			fill: FIELD_GREEN,
			stroke: "none",
			dashed: false,
			evenOdd: false,
			d: roundRect(inner),
			label: "",
			lx: 0,
			ly: 0,
			rotate: 0,
			ink: "white",
			rows: "none",
			bounds: boundsOf(inner.x, inner.y, inner.w, inner.h),
		},
		sectors,
	);
	sector(
		{
			zoneId: null,
			kind: "concourse",
			side: "none",
			layer: "lower",
			product: "none",
			designation: "none",
			overhang: false,
			closed: false,
			fill: CONCOURSE,
			stroke: "none",
			dashed: false,
			evenOdd: true,
			d: `${roundRect(outer)} ${roundRect(inner)}`,
			label: "",
			lx: 0,
			ly: 0,
			rotate: 0,
			ink: "dark",
			rows: "none",
			bounds: boundsOf(outer.x, outer.y, outer.w, outer.h),
		},
		sectors,
	);
	const corner = (which: "nw" | "ne" | "sw" | "se") => {
		const or = outer.r;
		const ir = inner.r;
		if (which === "nw") {
			return `M ${outer.x} ${outer.y + or} A ${or} ${or} 0 0 1 ${outer.x + or} ${outer.y} L ${inner.x + ir} ${inner.y} A ${ir} ${ir} 0 0 0 ${inner.x} ${inner.y + ir} Z`;
		}
		if (which === "ne") {
			return `M ${outer.x + outer.w - or} ${outer.y} A ${or} ${or} 0 0 1 ${outer.x + outer.w} ${outer.y + or} L ${inner.x + inner.w} ${inner.y + ir} A ${ir} ${ir} 0 0 0 ${inner.x + inner.w - ir} ${inner.y} Z`;
		}
		if (which === "se") {
			return `M ${outer.x + outer.w} ${outer.y + outer.h - or} A ${or} ${or} 0 0 1 ${outer.x + outer.w - or} ${outer.y + outer.h} L ${inner.x + inner.w - ir} ${inner.y + inner.h} A ${ir} ${ir} 0 0 0 ${inner.x + inner.w} ${inner.y + inner.h - ir} Z`;
		}
		return `M ${outer.x + or} ${outer.y + outer.h} A ${or} ${or} 0 0 1 ${outer.x} ${outer.y + outer.h - or} L ${inner.x} ${inner.y + inner.h - ir} A ${ir} ${ir} 0 0 0 ${inner.x + ir} ${inner.y + inner.h} Z`;
	};
	for (const which of ["nw", "ne", "sw", "se"] as const) {
		const box =
			which === "nw"
				? { x: outer.x, y: outer.y, w: outer.r, h: outer.r }
				: which === "ne"
					? {
							x: outer.x + outer.w - outer.r,
							y: outer.y,
							w: outer.r,
							h: outer.r,
						}
					: which === "se"
						? {
								x: outer.x + outer.w - outer.r,
								y: outer.y + outer.h - outer.r,
								w: outer.r,
								h: outer.r,
							}
						: {
								x: outer.x,
								y: outer.y + outer.h - outer.r,
								w: outer.r,
								h: outer.r,
							};
		sector(
			{
				zoneId: null,
				kind: "corner",
				side: which,
				layer: "lower",
				product: "none",
				designation: "none",
				overhang: false,
				closed: false,
				fill: CORNER_TEAL,
				stroke: "#3d8f8a",
				dashed: false,
				evenOdd: false,
				d: corner(which),
				label: "CORNER",
				lx: box.x + box.w / 2,
				ly: box.y + box.h / 2,
				rotate: 0,
				ink: "dark",
				rows: "none",
				bounds: boundsOf(box.x, box.y, box.w, box.h),
			},
			sectors,
		);
	}

	const flare = horseshoe ? 26 : 0;
	const sideBand = (
		side: "west" | "east" | "north" | "south",
		at: (t: number) => { x0: number; y0: number; x1: number; y1: number },
	) => {
		const stands = zones.filter(
			(zone) => zone.kind === "stand" && zone.side === side,
		);
		const lower = splitBands(stands.filter((zone) => zone.layer !== "upper"));
		const upper = splitBands(stands.filter((zone) => zone.layer === "upper"));
		const place = (group: BlueprintZone[], from: number, to: number) => {
			group.forEach((zone, index) => {
				const start = from + ((to - from) * index) / group.length;
				const end = from + ((to - from) * (index + 1)) / group.length;
				const a = at(start);
				const b = at(end);
				const overhang = zone.overhang && zone.layer === "upper";
				const extra = overhang ? 34 : flare;
				const path = bandPath(
					a.x0,
					a.y0 - (side === "west" || side === "east" ? extra : 0),
					a.x1,
					a.y1 + (side === "west" || side === "east" ? extra : 0),
					b.x1,
					b.y1 + (side === "west" || side === "east" ? extra : 0),
					b.x0,
					b.y0 - (side === "west" || side === "east" ? extra : 0),
				);
				const xs = [a.x0, a.x1, b.x0, b.x1];
				const ys = [a.y0, a.y1, b.y0, b.y1];
				const minX = Math.min(...xs) - extra;
				const maxX = Math.max(...xs) + extra;
				const minY = Math.min(...ys) - extra;
				const maxY = Math.max(...ys) + extra;
				paintZone(
					sectors,
					zone,
					path,
					boundsOf(minX, minY, maxX - minX, maxY - minY),
					standName(zone),
					side === "west" ? -90 : side === "east" ? 90 : 0,
					side === "north" || side === "south" ? "vertical" : "horizontal",
					overhang,
				);
			});
		};
		if (lower.length > 0 && upper.length > 0) {
			place(lower, 0, 0.5);
			place(upper, 0.52, overhangOuter(upper) ? 1.12 : 1);
		} else if (upper.length > 0) {
			place(upper, 0.42, overhangOuter(upper) ? 1.12 : 1);
		} else {
			place(lower, 0, 1);
		}
	};
	const westAt = (t: number) => {
		const x = inner.x + (outer.x - inner.x) * t;
		const y0 =
			inner.y + inner.r + (outer.y + outer.r - (inner.y + inner.r)) * t;
		const y1 =
			inner.y +
			inner.h -
			inner.r +
			(outer.y + outer.h - outer.r - (inner.y + inner.h - inner.r)) * t;
		return { x0: x, y0, x1: x, y1 };
	};
	const eastAt = (t: number) => {
		const x = inner.x + inner.w + (outer.x + outer.w - (inner.x + inner.w)) * t;
		const y0 =
			inner.y + inner.r + (outer.y + outer.r - (inner.y + inner.r)) * t;
		const y1 =
			inner.y +
			inner.h -
			inner.r +
			(outer.y + outer.h - outer.r - (inner.y + inner.h - inner.r)) * t;
		return { x0: x, y0, x1: x, y1 };
	};
	const northAt = (t: number) => {
		const y = inner.y + (outer.y - inner.y) * t;
		const x0 =
			inner.x + inner.r + (outer.x + outer.r - (inner.x + inner.r)) * t;
		const x1 =
			inner.x +
			inner.w -
			inner.r +
			(outer.x + outer.w - outer.r - (inner.x + inner.w - inner.r)) * t;
		return { x0, y0: y, x1, y1: y };
	};
	const southAt = (t: number) => {
		const y = inner.y + inner.h + (outer.y + outer.h - (inner.y + inner.h)) * t;
		const x0 =
			inner.x + inner.r + (outer.x + outer.r - (inner.x + inner.r)) * t;
		const x1 =
			inner.x +
			inner.w -
			inner.r +
			(outer.x + outer.w - outer.r - (inner.x + inner.w - inner.r)) * t;
		return { x0, y0: y, x1, y1: y };
	};
	const openSide = (side: "north" | "south") =>
		horseshoe &&
		!zones.some((zone) => zone.kind === "stand" && zone.side === side);
	if (openSide("north")) {
		sector(
			{
				zoneId: null,
				kind: "opening",
				side: "north",
				layer: "lower",
				product: "none",
				designation: "none",
				overhang: false,
				closed: false,
				fill: "none",
				stroke: "none",
				dashed: false,
				evenOdd: false,
				d: rect(
					outer.x + outer.r,
					outer.y,
					outer.w - outer.r * 2,
					inner.y - outer.y,
				),
				label: "",
				lx: 0,
				ly: 0,
				rotate: 0,
				ink: "dark",
				rows: "none",
				bounds: boundsOf(
					outer.x + outer.r,
					outer.y,
					outer.w - outer.r * 2,
					inner.y - outer.y,
				),
			},
			sectors,
		);
	}
	if (openSide("south")) {
		sector(
			{
				zoneId: null,
				kind: "opening",
				side: "south",
				layer: "lower",
				product: "none",
				designation: "none",
				overhang: false,
				closed: false,
				fill: "none",
				stroke: "none",
				dashed: false,
				evenOdd: false,
				d: rect(
					outer.x + outer.r,
					inner.y + inner.h,
					outer.w - outer.r * 2,
					outer.y + outer.h - (inner.y + inner.h),
				),
				label: "",
				lx: 0,
				ly: 0,
				rotate: 0,
				ink: "dark",
				rows: "none",
				bounds: boundsOf(
					outer.x + outer.r,
					inner.y + inner.h,
					outer.w - outer.r * 2,
					outer.y + outer.h - (inner.y + inner.h),
				),
			},
			sectors,
		);
	}
	sideBand("west", westAt);
	sideBand("east", eastAt);
	sideBand("north", northAt);
	sideBand("south", southAt);

	const tower = zones.find((zone) => zone.kind === "tower");
	if (tower && (tower.side === "west" || tower.side === "east")) {
		const host = tower.side === "west" ? westAt(1.05) : eastAt(1.05);
		const width = 62;
		const x = tower.side === "west" ? host.x0 - width : host.x0;
		const y = host.y0 + 16;
		const h = Math.max(80, host.y1 - host.y0 - 32);
		const strips: { fill: string; label: string; from: number; to: number }[] =
			[];
		if (tower.pressSeats > 0) {
			strips.push({ fill: PRESS_NAVY, label: "PRESS", from: 0, to: 0.34 });
		}
		if (tower.product === "box" || tower.product === "onFieldSuite") {
			strips.push({
				fill: BOX_GOLD,
				label: "SKYBOXES",
				from: strips.length === 0 ? 0 : 0.34,
				to: 0.7,
			});
		}
		if (tower.product === "club" || strips.length === 0) {
			strips.push({
				fill: tower.product === "club" ? CLUB_PURPLE : PRESS_NAVY,
				label: tower.product === "club" ? "CLUB" : "PRESS",
				from: strips.length === 0 ? 0 : 0.7,
				to: 1,
			});
		} else if (tower.product === "none" && strips.length === 1) {
			strips[0] = { fill: PRESS_NAVY, label: "PRESS", from: 0, to: 1 };
		}
		if (
			tower.product === "box" &&
			tower.pressSeats > 0 &&
			strips.length === 2
		) {
			strips[1] = { fill: BOX_GOLD, label: "SKYBOXES", from: 0.34, to: 1 };
		}
		for (const strip of strips) {
			const stripX = x + width * strip.from;
			const stripW = width * (strip.to - strip.from);
			sector(
				{
					zoneId: tower.id,
					kind: "tower",
					side: tower.side,
					layer: "tower",
					product: tower.product,
					designation: tower.designation,
					overhang: false,
					closed: tower.closed,
					fill: strip.fill,
					stroke: "#1f2937",
					dashed: false,
					evenOdd: false,
					d: rect(stripX, y, stripW, h),
					label: strip.label,
					lx: stripX + stripW / 2,
					ly: y + h / 2,
					rotate: tower.side === "west" ? -90 : 90,
					ink: inkFor(strip.fill),
					rows: "horizontal",
					bounds: boundsOf(stripX, y, stripW, h),
				},
				sectors,
			);
		}
	}

	for (const zone of zones) {
		if (
			zone.kind !== "partyDeck" &&
			zone.kind !== "berm" &&
			zone.kind !== "endComplex"
		) {
			continue;
		}
		if (
			zone.kind === "endComplex" &&
			(zone.side === "ne" ||
				zone.side === "nw" ||
				zone.side === "se" ||
				zone.side === "sw")
		) {
			continue;
		}
		const north = zone.side === "north";
		const box =
			zone.kind === "endComplex"
				? { x: 300, y: outer.y + outer.h + 8, w: 400, h: 62 }
				: north
					? { x: 360, y: FIELD.y - 58, w: 280, h: 46 }
					: { x: 340, y: FIELD.y + FIELD.h + 16, w: 320, h: 48 };
		paintZone(
			sectors,
			zone,
			roundRect({ ...box, r: 12 }),
			boundsOf(box.x, box.y, box.w, box.h),
			zone.kind === "partyDeck"
				? "PARTY DECK"
				: zone.kind === "berm"
					? "OPEN BERM"
					: "END ZONE CLUB",
			0,
			"none",
		);
	}
	addVideo(sectors, 440, 28, "NORTH VIDEO");
	addVideo(sectors, 700, BLUEPRINT_HEIGHT - 52, "SOUTH VIDEO");
};

const overhangOuter = (zones: BlueprintZone[]) =>
	zones.some((zone) => zone.overhang);

const layoutTrack = (
	zones: readonly BlueprintZone[],
	sectors: BlueprintSector[],
) => {
	const outer = { x: 360, y: 108, w: 280, h: 590 };
	const inner = { x: 390, y: 138, w: 220, h: 530 };
	sector(
		{
			zoneId: null,
			kind: "infield",
			side: "none",
			layer: "lower",
			product: "none",
			designation: "none",
			overhang: false,
			closed: false,
			fill: FIELD_GREEN,
			stroke: "none",
			dashed: false,
			evenOdd: false,
			d: capsule(inner.x, inner.y, inner.w, inner.h),
			label: "",
			lx: 0,
			ly: 0,
			rotate: 0,
			ink: "white",
			rows: "none",
			bounds: boundsOf(inner.x, inner.y, inner.w, inner.h),
		},
		sectors,
	);
	sector(
		{
			zoneId: null,
			kind: "track",
			side: "none",
			layer: "lower",
			product: "none",
			designation: "none",
			overhang: false,
			closed: false,
			fill: TRACK_BLUE,
			stroke: "#1d4ed8",
			dashed: false,
			evenOdd: true,
			d: `${capsule(outer.x, outer.y, outer.w, outer.h)} ${capsule(inner.x, inner.y, inner.w, inner.h)}`,
			label: "TRACK",
			lx: outer.x + 16,
			ly: outer.y + outer.h / 2,
			rotate: -90,
			ink: "white",
			rows: "none",
			bounds: boundsOf(outer.x, outer.y, outer.w, outer.h),
		},
		sectors,
	);
	const lane = (inset: number) =>
		capsule(
			outer.x + inset,
			outer.y + inset,
			outer.w - inset * 2,
			outer.h - inset * 2,
		);
	for (const inset of [8, 16, 24]) {
		sector(
			{
				zoneId: null,
				kind: "lane",
				side: "none",
				layer: "lower",
				product: "none",
				designation: "none",
				overhang: false,
				closed: false,
				fill: "none",
				stroke: "#dbeafe",
				dashed: false,
				evenOdd: false,
				d: lane(inset),
				label: "",
				lx: 0,
				ly: 0,
				rotate: 0,
				ink: "white",
				rows: "none",
				bounds: boundsOf(outer.x, outer.y, outer.w, outer.h),
			},
			sectors,
		);
	}
	const radius = inner.w / 2;
	const northD = `M ${inner.x} ${inner.y + radius} A ${radius} ${radius} 0 0 1 ${inner.x + inner.w} ${inner.y + radius} Z`;
	const southD = `M ${inner.x + inner.w} ${inner.y + inner.h - radius} A ${radius} ${radius} 0 0 1 ${inner.x} ${inner.y + inner.h - radius} Z`;
	for (const [d, y, h, labelY] of [
		[northD, inner.y, radius, inner.y + 22],
		[southD, inner.y + inner.h - radius, radius, inner.y + inner.h - 22],
	] as const) {
		sector(
			{
				zoneId: null,
				kind: "apron",
				side: "none",
				layer: "lower",
				product: "none",
				designation: "none",
				overhang: false,
				closed: false,
				fill: APRON,
				stroke: "none",
				dashed: false,
				evenOdd: false,
				d,
				label: "D-ZONE",
				lx: inner.x + inner.w / 2,
				ly: labelY,
				rotate: 0,
				ink: "dark",
				rows: "none",
				bounds: boundsOf(inner.x, y, inner.w, h),
			},
			sectors,
		);
	}

	const straightTop = outer.y + outer.w / 2 + 8;
	const straightH = outer.h - outer.w - 16;
	const placeSideline = (side: "west" | "east") => {
		const stands = zones.filter(
			(zone) => zone.kind === "stand" && zone.side === side,
		);
		const lower = splitBands(stands.filter((zone) => zone.layer !== "upper"));
		const upper = splitBands(stands.filter((zone) => zone.layer === "upper"));
		const fullW = 96;
		const gap = 16;
		const innerEdge = side === "west" ? outer.x - gap : outer.x + outer.w + gap;
		const draw = (group: BlueprintZone[], from: number, to: number) => {
			group.forEach((zone, index) => {
				const start = from + ((to - from) * index) / group.length;
				const end = from + ((to - from) * (index + 1)) / group.length;
				const span = end - start;
				const w = fullW * span;
				const x =
					side === "west" ? innerEdge - fullW * end : innerEdge + fullW * start;
				paintZone(
					sectors,
					zone,
					rect(x, straightTop, w, straightH),
					boundsOf(x, straightTop, w, straightH),
					standName(zone),
					side === "west" ? -90 : 90,
					"horizontal",
					zone.overhang,
				);
			});
		};
		if (lower.length > 0 && upper.length > 0) {
			draw(lower, 0, 0.55);
			draw(upper, 0.55, 1);
		} else if (upper.length > 0) {
			draw(upper, 0.35, 1);
		} else {
			draw(lower, 0, 1);
		}
	};
	placeSideline("west");
	placeSideline("east");

	const placeEnd = (side: "north" | "south") => {
		const stands = zones.filter(
			(zone) => zone.kind === "stand" && zone.side === side,
		);
		if (stands.length === 0) {
			return;
		}
		const y = side === "south" ? outer.y + outer.h + 18 : outer.y - 78;
		const box = { x: 390, y, w: 220, h: 62 };
		stands.forEach((zone, index) => {
			const w = box.w / stands.length;
			const x = box.x + w * index;
			paintZone(
				sectors,
				zone,
				roundRect({ x, y: box.y, w: w - 4, h: box.h, r: 18 }),
				boundsOf(x, box.y, w - 4, box.h),
				standName(zone),
				0,
				"vertical",
			);
		});
	};
	placeEnd("south");
	placeEnd("north");

	const tower = zones.find((zone) => zone.kind === "tower");
	if (tower) {
		const side = tower.side === "east" ? "east" : "west";
		const x = side === "west" ? 168 : 780;
		const box = { x, y: straightTop + 36, w: 78, h: straightH - 72 };
		paintZone(
			sectors,
			tower,
			rect(box.x, box.y, box.w, box.h),
			boundsOf(box.x, box.y, box.w, box.h),
			tower.product === "box" ? "PRESS AND SKYBOXES" : "PRESS BOX",
			side === "west" ? -90 : 90,
			"horizontal",
		);
	}

	for (const zone of zones) {
		if (zone.kind === "berm") {
			const standOnSide = zones.some(
				(other) => other.kind === "stand" && other.side === zone.side,
			);
			const box = standOnSide
				? { x: 220, y: 36, w: 150, h: 52 }
				: { x: 400, y: 36, w: 200, h: 58 };
			paintZone(
				sectors,
				zone,
				roundRect({ ...box, r: 16 }),
				boundsOf(box.x, box.y, box.w, box.h),
				"OPEN BERM",
				0,
				"none",
			);
		}
		if (zone.kind === "endComplex") {
			const corner =
				zone.side === "sw" || zone.side === "se" || zone.side === "south";
			const box = corner
				? { x: 250, y: 700, w: 180, h: 80 }
				: { x: 690, y: 48, w: 210, h: 130 };
			paintZone(
				sectors,
				zone,
				`M ${box.x + 20} ${box.y} H ${box.x + box.w} V ${box.y + box.h - 24} L ${box.x + box.w - 36} ${box.y + box.h} H ${box.x} V ${box.y + 28} Z`,
				boundsOf(box.x, box.y, box.w, box.h),
				zone.side === "south" ? "END ZONE CLUB" : "ATHLETIC FACILITIES",
				0,
				"none",
			);
		}
		if (zone.kind === "partyDeck") {
			const box = { x: 400, y: FIELD.y - 52, w: 200, h: 40 };
			paintZone(
				sectors,
				zone,
				roundRect({ ...box, r: 10 }),
				boundsOf(box.x, box.y, box.w, box.h),
				"PARTY DECK",
				0,
				"none",
			);
		}
	}

	const skip = new Set(
		zones.filter((zone) => zone.kind === "endComplex").map((zone) => zone.side),
	);
	addCorners(
		sectors,
		[
			{ side: "nw", x: 250, y: 150, w: 90, h: 56 },
			{ side: "ne", x: 680, y: 200, w: 90, h: 56 },
			{ side: "sw", x: 250, y: 690, w: 90, h: 50 },
			{ side: "se", x: 690, y: 690, w: 90, h: 50 },
		],
		skip,
	);
	addVideo(sectors, 440, 96, "SCOREBOARD");
};

const legendFor = (
	zones: readonly BlueprintZone[],
	track: boolean,
	silhouette: Silhouette,
): LegendEntry[] => {
	const entries: LegendEntry[] = [];
	const has = (predicate: (zone: BlueprintZone) => boolean) =>
		zones.some(predicate);
	if (
		has((zone) => zone.product === "box" || zone.product === "onFieldSuite")
	) {
		entries.push({
			id: "box",
			label: "Skyboxes",
			fill: BOX_GOLD,
			swatch: "box",
			dashed: false,
		});
	}
	if (has((zone) => zone.product === "club" || zone.kind === "partyDeck")) {
		entries.push({
			id: "club",
			label: has((zone) => zone.kind === "partyDeck")
				? "Club and party deck"
				: "Stadium club",
			fill: CLUB_PURPLE,
			swatch: "club",
			dashed: false,
		});
	}
	if (
		has(
			(zone) =>
				zone.kind === "stand" &&
				zone.layer !== "upper" &&
				(zone.product === "bench" || zone.product === "chair") &&
				zone.designation !== "student",
		)
	) {
		entries.push({
			id: "bench",
			label: "Bench seating",
			fill: BENCH_ORANGE,
			swatch: "bench",
			dashed: false,
		});
	}
	if (has((zone) => zone.designation === "student")) {
		entries.push({
			id: "student",
			label: "Student seating",
			fill: STUDENT_ORANGE,
			swatch: "student",
			dashed: false,
		});
	}
	if (has((zone) => zone.kind === "stand" && zone.layer === "upper")) {
		const overhang = has((zone) => zone.overhang);
		entries.push({
			id: "upper",
			label: overhang ? "Cantilevered upper deck" : "Upper deck",
			fill: UPPER_ORANGE,
			swatch: "bench",
			dashed: overhang,
		});
	}
	if (track) {
		entries.push({
			id: "track",
			label: silhouette === "track" ? "Running track" : "Track",
			fill: silhouette === "track" ? TRACK_BLUE : TRACK_BRICK,
			swatch: null,
			dashed: false,
		});
	}
	if (has((zone) => zone.kind === "endComplex" || zone.kind === "partyDeck")) {
		entries.push({
			id: "complex",
			label: has((zone) => zone.kind === "endComplex" && zone.side !== "south")
				? "Athletic facilities"
				: "End zone club",
			fill: COMPLEX_PINK,
			swatch: null,
			dashed: false,
		});
	}
	if (has((zone) => zone.kind === "berm")) {
		entries.push({
			id: "berm",
			label: "Open berm",
			fill: BERM_GREEN,
			swatch: null,
			dashed: false,
		});
	}
	if (has((zone) => zone.pressSeats > 0 || zone.kind === "tower")) {
		entries.push({
			id: "press",
			label: "Press and operations",
			fill: PRESS_NAVY,
			swatch: null,
			dashed: false,
		});
	}
	entries.push(
		{
			id: "corner",
			label: "Corner plazas",
			fill: CORNER_TEAL,
			swatch: null,
			dashed: false,
		},
		{
			id: "concourse",
			label: "Concourse",
			fill: CONCOURSE,
			swatch: null,
			dashed: false,
		},
	);
	return entries;
};

const addParking = (
	sectors: BlueprintSector[],
	zones: readonly BlueprintZone[],
) => {
	const lots = zones.filter((zone) => zone.kind === "lot");
	const garages = zones.filter((zone) => zone.kind === "garage");
	let y = 150;
	lots.slice(0, 3).forEach((zone, index) => {
		sector(
			{
				zoneId: zone.id,
				kind: "lot",
				side: "east",
				layer: "site",
				product: "none",
				designation: "none",
				overhang: false,
				closed: false,
				fill: "rgba(56,189,248,0.12)",
				stroke: "#38bdf8",
				dashed: true,
				evenOdd: false,
				d: rect(820, y, 150, 28),
				label: `LOT ${index + 1}`,
				lx: 895,
				ly: y + 14,
				rotate: 0,
				ink: "dark",
				rows: "none",
				bounds: boundsOf(820, y, 150, 28),
			},
			sectors,
		);
		y += 36;
	});
	garages.slice(0, 2).forEach((zone, index) => {
		sector(
			{
				zoneId: zone.id,
				kind: "garage",
				side: "east",
				layer: "site",
				product: "none",
				designation: "none",
				overhang: false,
				closed: false,
				fill: PRESS_NAVY,
				stroke: "#38bdf8",
				dashed: false,
				evenOdd: false,
				d: rect(820, 520 + index * 70, 150, 56),
				label: `DECK ${index + 1}`,
				lx: 895,
				ly: 548 + index * 70,
				rotate: 0,
				ink: "white",
				rows: "none",
				bounds: boundsOf(820, 520 + index * 70, 150, 56),
			},
			sectors,
		);
	});
};

const legendForMode = (
	zones: readonly BlueprintZone[],
	track: boolean,
	silhouette: Silhouette,
	colorMode: ColorMode,
): LegendEntry[] => {
	if (colorMode === "occupant") {
		return [
			{
				id: "student",
				label: "Students",
				fill: STUDENT_ORANGE,
				swatch: "student",
				dashed: false,
			},
			{
				id: "visitor",
				label: "Visitors",
				fill: "#c84b4b",
				swatch: "visitor",
				dashed: false,
			},
			{
				id: "band",
				label: "Band",
				fill: "#6d4ca8",
				swatch: "band",
				dashed: false,
			},
			{
				id: "general",
				label: "Public",
				fill: GENERAL_SLATE,
				swatch: "general",
				dashed: false,
			},
		];
	}
	const entries = legendFor(zones, track, silhouette);
	if (!entries.some((entry) => entry.id === "bench")) {
		entries.unshift({
			id: "bench",
			label: "Benches",
			fill: BENCH_ORANGE,
			swatch: "bench",
			dashed: false,
		});
	}
	if (!entries.some((entry) => entry.swatch === "chair")) {
		entries.splice(1, 0, {
			id: "chair",
			label: "Chairs",
			fill: "#f6b56a",
			swatch: "chair",
			dashed: false,
		});
	}
	return entries;
};

export const layoutBlueprint = (input: {
	zones: readonly BlueprintZone[];
	track: boolean;
	region: string;
	nickname: string;
	colorMode?: ColorMode;
	fieldLayout?: FieldLayout;
}): Blueprint => {
	const silhouette = stadiumSilhouette(input.zones, input.track);
	const colorMode = input.colorMode ?? "seatType";
	const sectors: BlueprintSector[] = [];
	if (silhouette === "track") {
		layoutTrack(input.zones, sectors);
	} else {
		layoutRing(input.zones, silhouette === "horseshoe", sectors);
	}
	if (!input.track && input.fieldLayout?.snapEastTight) {
		for (const piece of sectors) {
			if (piece.side === "east" && piece.kind === "stand") {
				piece.lx -= 18;
			}
		}
	}
	addField(sectors, input.fieldLayout, input.track);
	addParking(sectors, input.zones);
	if (colorMode === "occupant") {
		for (const piece of sectors) {
			if (!piece.zoneId) {
				continue;
			}
			const zone = input.zones.find((item) => item.id === piece.zoneId);
			if (zone) {
				piece.fill = zoneFill(zone, "occupant");
			}
		}
	}
	return {
		silhouette,
		title: stadiumTitle(input.region),
		width: BLUEPRINT_WIDTH,
		height: BLUEPRINT_HEIGHT,
		sectors,
		legend: legendForMode(input.zones, input.track, silhouette, colorMode),
	};
};
