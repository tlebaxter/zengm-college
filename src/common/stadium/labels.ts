const CHAR_WIDTH = 0.62;
const PLATE_PAD = 14;

const SHORT_LABELS: Record<string, string> = {
	"BENCH SEATING": "BENCH",
	"STUDENT SEATING": "STUDENTS",
	"VISITOR SECTION": "VISITOR",
	"STADIUM CLUB": "CLUB",
	"UPPER DECK": "UPPER",
	"CANTILEVERED UPPER DECK": "UPPER",
	"PRESS AND SKYBOXES": "PRESS",
};

export type SectorLabelFit = {
	label: string;
	count: string;
	rotate: number;
	kind: string;
	bounds: { w: number; h: number };
};

export type FittedSectorLabel = {
	lines: string[];
	fontSize: number;
	lineGap: number;
	plateW: number;
	plateH: number;
	plated: boolean;
};

const textWidth = (line: string, fontSize: number) => {
	return line.length * fontSize * CHAR_WIDTH;
};

const plateWidth = (lines: readonly string[], fontSize: number) => {
	const widest = lines.reduce(
		(width, line) => Math.max(width, textWidth(line, fontSize)),
		0,
	);
	return widest + PLATE_PAD;
};

const nameThatFits = (title: string, fontSize: number, along: number) => {
	if (textWidth(title, fontSize) + PLATE_PAD <= along) {
		return title;
	}
	return SHORT_LABELS[title] ?? title;
};

export const fitSectorLabel = (sector: SectorLabelFit): FittedSectorLabel => {
	const vertical = sector.rotate === 90 || sector.rotate === -90;
	const along = vertical ? sector.bounds.h : sector.bounds.w;
	const across = vertical ? sector.bounds.w : sector.bounds.h;
	const fontSize = Math.min(12, Math.max(8, across * 0.42));
	const lineGap = fontSize + 2;
	const parts = sector.label.split(" (");
	const title = parts[0] ?? sector.label;
	const detail = parts[1];
	const name = nameThatFits(title, fontSize, along);
	const twoLineHeight = 2 * lineGap + 8;
	const stack = !vertical && across >= twoLineHeight;
	const lines: string[] = [];
	if (stack) {
		lines.push(name);
		if (detail) {
			lines.push(`(${detail}`);
		}
		if (sector.count) {
			lines.push(sector.count);
		}
	} else {
		const withCount = sector.count ? `${name} ${sector.count}` : name;
		const counted =
			textWidth(withCount, fontSize) + PLATE_PAD <= along ? withCount : name;
		lines.push(counted);
	}
	const longSide = Math.max(sector.bounds.w, sector.bounds.h);
	const plated =
		sector.kind !== "bench" && sector.kind !== "field" && longSide >= 48;
	return {
		lines,
		fontSize,
		lineGap,
		plateW: Math.min(plateWidth(lines, fontSize), Math.max(along, 0)),
		plateH: Math.min(lines.length * lineGap + 8, Math.max(across, 0)),
		plated,
	};
};
