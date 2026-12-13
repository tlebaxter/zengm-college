// Original marks for the bowl slate. Each bowl has its own color and icon so
// the reveal and the bowl cards can show a logo without using a sponsor's art.

export type BowlGlyph =
	| "alamo"
	| "citrus"
	| "sun"
	| "rose"
	| "gator"
	| "star"
	| "music"
	| "shield"
	| "liberty"
	| "stripe"
	| "palm"
	| "cactus"
	| "potato"
	| "anchor"
	| "flower"
	| "helmet"
	| "bowl"
	| "peach"
	| "fiesta"
	| "orange"
	| "cotton"
	| "trophy"
	| "wave"
	| "mountain"
	| "flag"
	| "football";

export type BowlMark = {
	id: string;
	label: string;
	color: string;
	accent: string;
	glyph: BowlGlyph;
	names: readonly string[];
};

const mark = (
	id: string,
	label: string,
	color: string,
	accent: string,
	glyph: BowlGlyph,
	names: readonly string[],
): BowlMark => ({ id, label, color, accent, glyph, names });

export const BOWL_MARKS: Record<string, BowlMark> = {
	alamo: mark("alamo", "Alamo", "#8C1D40", "#FFC72C", "alamo", [
		"Valero Alamo Bowl",
	]),
	citrus: mark("citrus", "Citrus", "#F28C28", "#1B4D3E", "citrus", [
		"Ethos Citrus Bowl",
		"Citrus Bowl",
	]),
	holiday: mark("holiday", "Holiday", "#C8102E", "#F4E8C1", "flower", [
		"The Onion Holiday Bowl",
		"Trust and Will Holiday Bowl",
	]),
	reliaquest: mark("reliaquest", "ReliaQuest", "#0C2340", "#4C9BE8", "shield", [
		"ReliaQuest Bowl",
	]),
	texas: mark("texas", "Texas", "#BF5700", "#FFFFFF", "star", [
		"Kinder's Texas Bowl",
	]),
	"pop-tarts": mark("pop-tarts", "Pop-Tarts", "#6B2D8B", "#F4A7C5", "star", [
		"Pop-Tarts Bowl",
	]),
	"music-city": mark(
		"music-city",
		"Music City",
		"#1C1C1C",
		"#E10600",
		"music",
		["Liberty Mutual Music City Bowl"],
	),
	"dukes-mayo": mark("dukes-mayo", "Mayo", "#F2C200", "#1A1A1A", "bowl", [
		"Duke's Mayo Bowl",
	]),
	gator: mark("gator", "Gator", "#0021A5", "#FA4616", "gator", [
		"TaxSlayer Gator Bowl",
	]),
	liberty: mark("liberty", "Liberty", "#002868", "#BF0A30", "liberty", [
		"AutoZone Liberty Bowl",
	]),
	sun: mark("sun", "Sun", "#F9A602", "#7A1F1F", "sun", [
		"Old El Paso Sun Bowl",
		"Tony the Tiger Sun Bowl",
	]),
	pinstripe: mark("pinstripe", "Pinstripe", "#0C2340", "#C4CED4", "stripe", [
		"Bad Boy Mowers Pinstripe Bowl",
	]),
	"las-vegas": mark("las-vegas", "Las Vegas", "#111111", "#C5A572", "star", [
		"Las Vegas Bowl",
	]),
	independence: mark(
		"independence",
		"Independence",
		"#B22234",
		"#FFFFFF",
		"flag",
		["Radiance Technologies Independence Bowl"],
	),
	military: mark("military", "Military", "#4B5320", "#C5B358", "helmet", [
		"Freedom Mortgage Military Bowl",
	]),
	birmingham: mark("birmingham", "Birmingham", "#1D4E89", "#F0C808", "helmet", [
		"JLab Birmingham Bowl",
	]),
	cactus: mark("cactus", "Cactus", "#2E7D32", "#F4D35E", "cactus", [
		"Cactus Bowl",
	]),
	"68-ventures": mark(
		"68-ventures",
		"68 Ventures",
		"#0B3D2E",
		"#D4AF37",
		"wave",
		["68 Ventures Bowl"],
	),
	fenway: mark("fenway", "Fenway", "#BD3039", "#0C2340", "flag", [
		"Wasabi Fenway Bowl",
	]),
	"armed-forces": mark(
		"armed-forces",
		"Armed Forces",
		"#1B3A4B",
		"#C5A572",
		"star",
		["Lockheed Martin Armed Forces Bowl"],
	),
	gasparilla: mark("gasparilla", "Gasparilla", "#8B1E3F", "#E8D5A3", "anchor", [
		"Union Home Mortgage Gasparilla Bowl",
	]),
	hawaii: mark("hawaii", "Hawai'i", "#0077B6", "#F4A261", "palm", [
		"Sheraton Hawai'i Bowl",
	]),
	"new-orleans": mark(
		"new-orleans",
		"New Orleans",
		"#512888",
		"#F7C948",
		"flower",
		["AWM New Orleans Bowl", "R+L Carriers New Orleans Bowl"],
	),
	"new-mexico": mark("new-mexico", "New Mexico", "#BA0C2F", "#FFD100", "sun", [
		"Isleta New Mexico Bowl",
	]),
	poinsettia: mark("poinsettia", "Poinsettia", "#9B2335", "#1B7A3A", "flower", [
		"SDCCU Poinsettia Bowl",
		"Poinsettia Bowl",
	]),
	"boca-raton": mark("boca-raton", "Boca", "#00A3E0", "#F15A22", "palm", [
		"CURE Auto Insurance Boca Raton Bowl",
	]),
	arizona: mark("arizona", "Arizona", "#AB0520", "#0C2340", "cactus", [
		"Snoop Dogg Arizona Bowl",
	]),
	"idaho-potato": mark(
		"idaho-potato",
		"Potato",
		"#6B3E26",
		"#F4E04D",
		"potato",
		["Famous Idaho Potato Bowl"],
	),
	"first-responder": mark(
		"first-responder",
		"First Responder",
		"#B01E23",
		"#F2F2F2",
		"shield",
		["SERVPRO First Responder Bowl"],
	),
	"frisco-classic": mark(
		"frisco-classic",
		"Frisco Classic",
		"#0033A0",
		"#C8102E",
		"football",
		["Frisco Football Classic Presented by Kinder's"],
	),
	"san-juan": mark("san-juan", "San Juan", "#0057B8", "#FCD116", "palm", [
		"TransPerfect San Juan Bowl",
	]),
	frisco: mark("frisco", "Frisco", "#6F2C3F", "#E8C547", "football", [
		"Frisco Bowl",
		"Scooter's Coffee Frisco Bowl",
	]),
	cure: mark("cure", "Cure", "#00843D", "#FFFFFF", "shield", [
		"StaffDNA Cure Bowl",
	]),
	"puerto-rico": mark(
		"puerto-rico",
		"Puerto Rico",
		"#E4002B",
		"#00205B",
		"palm",
		["Sanders Grossman Law Puerto Rico Bowl", "Puerto Rico Bowl"],
	),
	"myrtle-beach": mark("myrtle-beach", "Myrtle", "#1A6B7A", "#F2D16B", "wave", [
		"Myrtle Beach Bowl",
	]),
	salute: mark("salute", "Salute", "#2F3E2E", "#C4A35A", "flag", [
		"IS4S Salute to Veterans Bowl",
	]),
	celebration: mark(
		"celebration",
		"Celebration",
		"#111111",
		"#F5C518",
		"trophy",
		["Cricket Celebration Bowl Presented by Toyota"],
	),
	sugar: mark("sugar", "Sugar", "#F4C7D8", "#7A1F3D", "bowl", [
		"Allstate Sugar Bowl",
	]),
	fiesta: mark("fiesta", "Fiesta", "#E03C31", "#FFD100", "fiesta", [
		"Vrbo Fiesta Bowl",
	]),
	peach: mark("peach", "Peach", "#F4A261", "#6B2D5B", "peach", [
		"Chick-fil-A Peach Bowl",
	]),
	rose: mark("rose", "Rose", "#8B1538", "#F2D7D5", "rose", [
		"Rose Bowl Game presented by Prudential",
	]),
	orange: mark("orange", "Orange", "#FF6A00", "#003087", "orange", [
		"Capital One Orange Bowl",
	]),
	cotton: mark("cotton", "Cotton", "#F7F3E9", "#1F4B3A", "cotton", [
		"Goodyear Cotton Bowl Classic",
	]),
	"national-championship": mark(
		"national-championship",
		"National Championship",
		"#0B1F3A",
		"#F5C518",
		"trophy",
		["CFP National Championship", "National Championship"],
	),
};

const MARKS_BY_NAME = new Map<string, BowlMark>();
for (const bowlMark of Object.values(BOWL_MARKS)) {
	MARKS_BY_NAME.set(bowlMark.id, bowlMark);
	for (const name of bowlMark.names) {
		MARKS_BY_NAME.set(name.toLowerCase(), bowlMark);
	}
}

export const bowlMarkFor = (idOrName: string | undefined) => {
	if (!idOrName) {
		return undefined;
	}
	return BOWL_MARKS[idOrName] ?? MARKS_BY_NAME.get(idOrName.toLowerCase());
};
