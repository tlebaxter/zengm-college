import { haversineMiles } from "./haversine.ts";

// 2026-27 non-playoff bowls. Payouts are per team, in thousands of dollars
// (the same unit as team cash). A figure without a published 2026 number uses
// the last reported per-team payout and is marked payoutSource: "last-reported".

export const PAC12_LEGACY_REGIONS = [
	"Arizona",
	"Arizona State",
	"California",
	"Colorado",
	"Oregon",
	"Stanford",
	"UCLA",
	"USC",
	"Utah",
	"Washington",
] as const;

const LEGACY_REGION_SET = new Set<string>(PAC12_LEGACY_REGIONS);

export const isPac12LegacyRegion = (region: string) =>
	LEGACY_REGION_SET.has(region);

export type BowlConference =
	| "SEC"
	| "Big Ten"
	| "ACC"
	| "Big 12"
	| "American"
	| "C-USA"
	| "MAC"
	| "Mountain West"
	| "Pac-12"
	| "Sun Belt"
	| "MEAC"
	| "SWAC";

export type BowlPool = {
	conferences?: BowlConference[];
	legacy?: boolean;
	/** Notre Dame may fill this pool (ACC slots). */
	notreDame?: boolean;
	/** Any Group of Six team, plus UConn. */
	anyGroupOfSix?: boolean;
};

export type BowlSideSpec = {
	primary: BowlPool[];
	backup?: BowlPool[];
	/** Replaces primary. Even league seasons use even; odd seasons use odd. */
	alternateBySeason?: {
		even: BowlPool[];
		odd: BowlPool[];
	};
};

export type BowlDefinition = {
	id: string;
	name: string;
	city: string;
	month: number;
	day: number;
	dateLabel: string;
	/** Per-team payout in thousands of dollars. */
	payout: number;
	payoutSource?: "published" | "last-reported";
	tieIn: string;
	sides: [BowlSideSpec, BowlSideSpec];
	celebration?: boolean;
};

const bowl = (
	definition: BowlDefinition & { payoutSource?: "published" | "last-reported" },
): BowlDefinition => definition;

const conference = (
	conferences: BowlConference[],
	extra?: Omit<BowlPool, "conferences">,
): BowlPool => ({
	conferences,
	...extra,
});

const acc = (): BowlPool => conference(["ACC"], { notreDame: true });

const g6 = (): BowlPool => ({ anyGroupOfSix: true });

const legacy = (): BowlPool => ({ legacy: true });

export const FBS_BOWLS_2026: BowlDefinition[] = [
	bowl({
		id: "alamo",
		name: "Valero Alamo Bowl",
		city: "San Antonio",
		month: 12,
		day: 29,
		dateLabel: "Dec 29",
		payout: 8250,
		payoutSource: "published",
		tieIn: "Big 12 vs Pac-12 Legacy",
		sides: [{ primary: [conference(["Big 12"])] }, { primary: [legacy()] }],
	}),
	bowl({
		id: "citrus",
		name: "Ethos Citrus Bowl",
		city: "Orlando",
		month: 1,
		day: 2,
		dateLabel: "Jan 2",
		payout: 8220,
		payoutSource: "published",
		tieIn: "SEC vs Big Ten",
		sides: [
			{ primary: [conference(["SEC"])] },
			{ primary: [conference(["Big Ten"])] },
		],
	}),
	bowl({
		id: "holiday",
		name: "The Onion Holiday Bowl",
		city: "San Diego",
		month: 12,
		day: 28,
		dateLabel: "Dec 28",
		payout: 6530,
		payoutSource: "published",
		tieIn: "ACC vs Pac-12 Legacy",
		sides: [{ primary: [acc()] }, { primary: [legacy()] }],
	}),
	bowl({
		id: "reliaquest",
		name: "ReliaQuest Bowl",
		city: "Tampa",
		month: 12,
		day: 31,
		dateLabel: "Dec 31",
		payout: 6500,
		payoutSource: "published",
		tieIn: "SEC vs Big Ten (ACC backup)",
		sides: [
			{ primary: [conference(["SEC"])] },
			{ primary: [conference(["Big Ten"])], backup: [acc()] },
		],
	}),
	bowl({
		id: "texas",
		name: "Kinder's Texas Bowl",
		city: "Houston",
		month: 12,
		day: 31,
		dateLabel: "Dec 31",
		payout: 6400,
		payoutSource: "published",
		tieIn: "Big 12 vs SEC",
		sides: [
			{ primary: [conference(["Big 12"])] },
			{ primary: [conference(["SEC"])] },
		],
	}),
	bowl({
		id: "pop-tarts",
		name: "Pop-Tarts Bowl",
		city: "Orlando",
		month: 12,
		day: 27,
		dateLabel: "Dec 27",
		payout: 6000,
		payoutSource: "last-reported",
		tieIn: "ACC vs Big 12",
		sides: [{ primary: [acc()] }, { primary: [conference(["Big 12"])] }],
	}),
	bowl({
		id: "music-city",
		name: "Liberty Mutual Music City Bowl",
		city: "Nashville",
		month: 12,
		day: 30,
		dateLabel: "Dec 30",
		payout: 5700,
		payoutSource: "published",
		tieIn: "SEC vs Big Ten",
		sides: [
			{ primary: [conference(["SEC"])] },
			{ primary: [conference(["Big Ten"])] },
		],
	}),
	bowl({
		id: "dukes-mayo",
		name: "Duke's Mayo Bowl",
		city: "Charlotte",
		month: 12,
		day: 26,
		dateLabel: "Dec 26",
		payout: 5500,
		payoutSource: "last-reported",
		tieIn: "ACC vs SEC (even seasons) or Big Ten (odd seasons)",
		sides: [
			{ primary: [acc()] },
			{
				primary: [conference(["SEC"])],
				alternateBySeason: {
					even: [conference(["SEC"])],
					odd: [conference(["Big Ten"])],
				},
			},
		],
	}),
	bowl({
		id: "gator",
		name: "TaxSlayer Gator Bowl",
		city: "Jacksonville",
		month: 12,
		day: 30,
		dateLabel: "Dec 30",
		payout: 5350,
		payoutSource: "published",
		tieIn: "SEC vs ACC",
		sides: [{ primary: [conference(["SEC"])] }, { primary: [acc()] }],
	}),
	bowl({
		id: "liberty",
		name: "AutoZone Liberty Bowl",
		city: "Memphis",
		month: 1,
		day: 2,
		dateLabel: "Jan 2",
		payout: 4700,
		payoutSource: "published",
		tieIn: "SEC vs Big 12",
		sides: [
			{ primary: [conference(["SEC"])] },
			{ primary: [conference(["Big 12"])] },
		],
	}),
	bowl({
		id: "sun",
		name: "Old El Paso Sun Bowl",
		city: "El Paso",
		month: 12,
		day: 31,
		dateLabel: "Dec 31",
		payout: 4550,
		payoutSource: "published",
		tieIn: "ACC vs Pac-12 Legacy",
		sides: [{ primary: [acc()] }, { primary: [legacy()] }],
	}),
	bowl({
		id: "pinstripe",
		name: "Bad Boy Mowers Pinstripe Bowl",
		city: "Bronx",
		month: 12,
		day: 26,
		dateLabel: "Dec 26",
		payout: 4400,
		payoutSource: "published",
		tieIn: "ACC vs Big Ten",
		sides: [{ primary: [acc()] }, { primary: [conference(["Big Ten"])] }],
	}),
	bowl({
		id: "las-vegas",
		name: "Las Vegas Bowl",
		city: "Las Vegas",
		month: 12,
		day: 31,
		dateLabel: "Dec 31",
		payout: 2900,
		payoutSource: "published",
		tieIn: "Big Ten vs Pac-12 Legacy",
		sides: [{ primary: [conference(["Big Ten"])] }, { primary: [legacy()] }],
	}),
	bowl({
		id: "independence",
		name: "Radiance Technologies Independence Bowl",
		city: "Shreveport",
		month: 12,
		day: 22,
		dateLabel: "Dec 22",
		payout: 2200,
		payoutSource: "published",
		tieIn: "Big 12 vs Pac-12 Legacy or American",
		sides: [
			{ primary: [conference(["Big 12"])] },
			{
				primary: [legacy(), conference(["American"])],
			},
		],
	}),
	bowl({
		id: "military",
		name: "Freedom Mortgage Military Bowl",
		city: "Annapolis",
		month: 12,
		day: 28,
		dateLabel: "Dec 28",
		payout: 2067,
		payoutSource: "published",
		tieIn: "ACC vs American",
		sides: [{ primary: [acc()] }, { primary: [conference(["American"])] }],
	}),
	bowl({
		id: "birmingham",
		name: "JLab Birmingham Bowl",
		city: "Birmingham",
		month: 12,
		day: 29,
		dateLabel: "Dec 29",
		payout: 1750,
		payoutSource: "last-reported",
		tieIn: "SEC or ACC vs American",
		sides: [
			{ primary: [conference(["SEC", "ACC"], { notreDame: true })] },
			{ primary: [conference(["American"])] },
		],
	}),
	bowl({
		id: "cactus",
		name: "Cactus Bowl",
		city: "Tempe",
		month: 12,
		day: 26,
		dateLabel: "Dec 26",
		payout: 1600,
		payoutSource: "published",
		tieIn: "Big Ten vs Big 12",
		sides: [
			{ primary: [conference(["Big Ten"])] },
			{ primary: [conference(["Big 12"])] },
		],
	}),
	bowl({
		id: "68-ventures",
		name: "68 Ventures Bowl",
		city: "Mobile",
		month: 12,
		day: 26,
		dateLabel: "Dec 26",
		payout: 1500,
		payoutSource: "published",
		tieIn: "Group of Six vs Group of Six",
		sides: [
			{ primary: [conference(["C-USA", "MAC", "Sun Belt"])] },
			{ primary: [conference(["C-USA", "MAC", "Sun Belt"])] },
		],
	}),
	bowl({
		id: "fenway",
		name: "Wasabi Fenway Bowl",
		city: "Boston",
		month: 12,
		day: 26,
		dateLabel: "Dec 26",
		payout: 1400,
		payoutSource: "published",
		tieIn: "ACC vs American",
		sides: [{ primary: [acc()] }, { primary: [conference(["American"])] }],
	}),
	bowl({
		id: "armed-forces",
		name: "Lockheed Martin Armed Forces Bowl",
		city: "Fort Worth",
		month: 12,
		day: 23,
		dateLabel: "Dec 23",
		payout: 1350,
		payoutSource: "published",
		tieIn: "American vs Mountain West",
		sides: [
			{ primary: [conference(["American"])] },
			{
				primary: [conference(["Mountain West"])],
				backup: [conference(["C-USA", "Sun Belt"])],
			},
		],
	}),
	bowl({
		id: "gasparilla",
		name: "Union Home Mortgage Gasparilla Bowl",
		city: "Tampa",
		month: 12,
		day: 18,
		dateLabel: "Dec 18",
		payout: 1200,
		payoutSource: "published",
		tieIn: "SEC or ACC vs American",
		sides: [
			{ primary: [conference(["SEC", "ACC"], { notreDame: true })] },
			{ primary: [conference(["American"])] },
		],
	}),
	bowl({
		id: "hawaii",
		name: "Sheraton Hawai'i Bowl",
		city: "Honolulu",
		month: 12,
		day: 24,
		dateLabel: "Dec 24",
		payout: 1200,
		payoutSource: "published",
		tieIn: "Mountain West vs American (Pac-12 backup)",
		sides: [
			{ primary: [conference(["Mountain West"])] },
			{
				primary: [conference(["American"])],
				backup: [conference(["Pac-12"])],
			},
		],
	}),
	bowl({
		id: "new-orleans",
		name: "AWM New Orleans Bowl",
		city: "New Orleans",
		month: 12,
		day: 23,
		dateLabel: "Dec 23",
		payout: 1100,
		payoutSource: "published",
		tieIn: "C-USA vs Sun Belt",
		sides: [
			{ primary: [conference(["C-USA"])] },
			{ primary: [conference(["Sun Belt"])] },
		],
	}),
	bowl({
		id: "new-mexico",
		name: "Isleta New Mexico Bowl",
		city: "Albuquerque",
		month: 12,
		day: 24,
		dateLabel: "Dec 24",
		payout: 1050,
		payoutSource: "published",
		tieIn: "Mountain West vs C-USA",
		sides: [
			{ primary: [conference(["Mountain West"])] },
			{
				primary: [conference(["C-USA"])],
				backup: [conference(["American", "Sun Belt", "MAC"])],
			},
		],
	}),
	bowl({
		id: "poinsettia",
		name: "SDCCU Poinsettia Bowl",
		city: "San Diego",
		month: 12,
		day: 23,
		dateLabel: "Dec 23",
		payout: 1000,
		payoutSource: "last-reported",
		tieIn: "Pac-12 vs Pac-12 Legacy",
		sides: [
			{ primary: [conference(["Pac-12"])] },
			{
				primary: [legacy()],
				backup: [conference(["ACC", "Big Ten", "Big 12"], { notreDame: true })],
			},
		],
	}),
	bowl({
		id: "boca-raton",
		name: "CURE Auto Insurance Boca Raton Bowl",
		city: "Boca Raton",
		month: 12,
		day: 18,
		dateLabel: "Dec 18",
		payout: 900,
		payoutSource: "published",
		tieIn: "Group of Six vs Group of Six",
		sides: [{ primary: [g6()] }, { primary: [g6()] }],
	}),
	bowl({
		id: "arizona",
		name: "Snoop Dogg Arizona Bowl",
		city: "Tucson",
		month: 1,
		day: 2,
		dateLabel: "Jan 2",
		payout: 850,
		payoutSource: "last-reported",
		tieIn: "MAC vs Mountain West",
		sides: [
			{ primary: [conference(["MAC"])] },
			{ primary: [conference(["Mountain West"])] },
		],
	}),
	bowl({
		id: "idaho-potato",
		name: "Famous Idaho Potato Bowl",
		city: "Boise",
		month: 12,
		day: 21,
		dateLabel: "Dec 21",
		payout: 800,
		payoutSource: "published",
		tieIn: "Mountain West vs Pac-12",
		sides: [
			{
				primary: [conference(["Mountain West"])],
				backup: [conference(["MAC", "Sun Belt"])],
			},
			{
				primary: [conference(["Pac-12"])],
				backup: [conference(["MAC", "Sun Belt"])],
			},
		],
	}),
	bowl({
		id: "first-responder",
		name: "SERVPRO First Responder Bowl",
		city: "Dallas",
		month: 1,
		day: 2,
		dateLabel: "Jan 2",
		payout: 800,
		payoutSource: "published",
		tieIn: "American, ACC, or Big 12 vs Group of Six",
		sides: [
			{
				primary: [
					conference(["American", "ACC", "Big 12"], { notreDame: true }),
				],
			},
			{ primary: [g6()] },
		],
	}),
	bowl({
		id: "frisco-classic",
		name: "Frisco Football Classic Presented by Kinder's",
		city: "Frisco",
		month: 12,
		day: 15,
		dateLabel: "Dec 15",
		payout: 750,
		payoutSource: "last-reported",
		tieIn: "MAC vs American",
		sides: [
			{ primary: [conference(["MAC"])], backup: [g6()] },
			{ primary: [conference(["American"])], backup: [g6()] },
		],
	}),
	bowl({
		id: "san-juan",
		name: "TransPerfect San Juan Bowl",
		city: "San Juan",
		month: 12,
		day: 16,
		dateLabel: "Dec 16",
		payout: 750,
		payoutSource: "last-reported",
		tieIn: "ACC vs Sun Belt",
		sides: [{ primary: [acc()] }, { primary: [conference(["Sun Belt"])] }],
	}),
	bowl({
		id: "frisco",
		name: "Frisco Bowl",
		city: "Frisco",
		month: 12,
		day: 23,
		dateLabel: "Dec 23",
		payout: 650,
		payoutSource: "published",
		tieIn: "Group of Six vs Group of Six",
		sides: [{ primary: [g6()] }, { primary: [g6()] }],
	}),
	bowl({
		id: "cure",
		name: "StaffDNA Cure Bowl",
		city: "Orlando",
		month: 12,
		day: 22,
		dateLabel: "Dec 22",
		payout: 573,
		payoutSource: "published",
		tieIn: "Group of Six vs Group of Six",
		sides: [
			{ primary: [conference(["American", "C-USA", "MAC", "Sun Belt"])] },
			{ primary: [conference(["American", "C-USA", "MAC", "Sun Belt"])] },
		],
	}),
	bowl({
		id: "puerto-rico",
		name: "Sanders Grossman Law Puerto Rico Bowl",
		city: "Bayamón",
		month: 12,
		day: 22,
		dateLabel: "Dec 22",
		payout: 500,
		payoutSource: "last-reported",
		tieIn: "MAC vs C-USA",
		sides: [
			{ primary: [conference(["MAC"])] },
			{ primary: [conference(["C-USA"])] },
		],
	}),
	bowl({
		id: "myrtle-beach",
		name: "Myrtle Beach Bowl",
		city: "Conway",
		month: 12,
		day: 21,
		dateLabel: "Dec 21",
		payout: 400,
		payoutSource: "last-reported",
		tieIn: "Group of Six vs Group of Six",
		sides: [
			{ primary: [conference(["C-USA", "MAC", "Sun Belt"])] },
			{ primary: [conference(["C-USA", "MAC", "Sun Belt"])] },
		],
	}),
	bowl({
		id: "salute",
		name: "IS4S Salute to Veterans Bowl",
		city: "Montgomery",
		month: 12,
		day: 15,
		dateLabel: "Dec 15",
		payout: 300,
		payoutSource: "published",
		tieIn: "Sun Belt vs MAC",
		sides: [
			{
				primary: [conference(["Sun Belt"])],
				backup: [conference(["C-USA", "American"])],
			},
			{
				primary: [conference(["MAC"])],
				backup: [conference(["C-USA", "American"])],
			},
		],
	}),
];

export const CELEBRATION_BOWL: BowlDefinition = bowl({
	id: "celebration",
	name: "Cricket Celebration Bowl Presented by Toyota",
	city: "Atlanta",
	month: 12,
	day: 12,
	dateLabel: "Dec 12",
	payout: 1000,
	payoutSource: "last-reported",
	tieIn: "MEAC vs SWAC",
	celebration: true,
	sides: [
		{ primary: [conference(["MEAC"])] },
		{ primary: [conference(["SWAC"])] },
	],
});

/** January sorts after December so one season's postseason stays in order. */
export const postseasonOrder = (month: number, day: number) =>
	(month === 1 ? 13 : month) * 100 + day;

export const bowlPostseasonOrder = (bowlDefinition: BowlDefinition) =>
	postseasonOrder(bowlDefinition.month, bowlDefinition.day);

// Every non-CFP bowl, including the Celebration Bowl, shares this sim week.
// It is after the second round (Dec 18) and before the earliest quarterfinal (Dec 30).
export const BOWL_WEEK_ORDER = postseasonOrder(12, 20);

// First-round weekend is Dec 13. Second-round weekend is Dec 18. Bowls wait for bowl week.
export const CFP_FIRST_ROUND_DATE = {
	month: 12,
	day: 13,
	dateLabel: "Dec 13",
	order: postseasonOrder(12, 13),
};

export const CFP_SECOND_ROUND_DATE = {
	month: 12,
	day: 18,
	dateLabel: "Dec 18",
	order: postseasonOrder(12, 18),
};

export type CfpBowlId =
	| "sugar"
	| "fiesta"
	| "peach"
	| "rose"
	| "orange"
	| "cotton";

export type CfpSite = {
	id: CfpBowlId;
	name: string;
	city: string;
	lat: number;
	lon: number;
};

export const CFP_SITES: Record<CfpBowlId, CfpSite> = {
	sugar: {
		id: "sugar",
		name: "Allstate Sugar Bowl",
		city: "New Orleans",
		lat: 29.9511,
		lon: -90.0812,
	},
	fiesta: {
		id: "fiesta",
		name: "Vrbo Fiesta Bowl",
		city: "Glendale",
		lat: 33.5276,
		lon: -112.2626,
	},
	peach: {
		id: "peach",
		name: "Chick-fil-A Peach Bowl",
		city: "Atlanta",
		lat: 33.7553,
		lon: -84.4006,
	},
	rose: {
		id: "rose",
		name: "Rose Bowl Game presented by Prudential",
		city: "Pasadena",
		lat: 34.1613,
		lon: -118.1676,
	},
	orange: {
		id: "orange",
		name: "Capital One Orange Bowl",
		city: "Miami Gardens",
		lat: 25.958,
		lon: -80.2389,
	},
	cotton: {
		id: "cotton",
		name: "Goodyear Cotton Bowl Classic",
		city: "Arlington",
		lat: 32.7473,
		lon: -97.0945,
	},
};

// Names already written into leagues before the 2026 title sponsors.
const LEGACY_BOWL_NAMES: Record<string, string> = {
	"Citrus Bowl": "Ethos Citrus Bowl",
	"Trust and Will Holiday Bowl": "The Onion Holiday Bowl",
	"Tony the Tiger Sun Bowl": "Old El Paso Sun Bowl",
	"R+L Carriers New Orleans Bowl": "AWM New Orleans Bowl",
	"Poinsettia Bowl": "SDCCU Poinsettia Bowl",
	"Scooter's Coffee Frisco Bowl": "Frisco Bowl",
	"Puerto Rico Bowl": "Sanders Grossman Law Puerto Rico Bowl",
};

const BOWL_NAME_BY_ID = new Map<string, string>([
	...FBS_BOWLS_2026.map(
		(definition) => [definition.id, definition.name] as const,
	),
	[CELEBRATION_BOWL.id, CELEBRATION_BOWL.name],
	...Object.values(CFP_SITES).map((site) => [site.id, site.name] as const),
]);

/** Current 2026 title, for a bowl id or a name saved under the previous sponsor. */
export const officialBowlName = (
	bowlId: string | undefined,
	storedName: string,
) => {
	if (bowlId) {
		const current = BOWL_NAME_BY_ID.get(bowlId);
		if (current) {
			return current;
		}
	}
	return LEGACY_BOWL_NAMES[storedName] ?? storedName;
};

export const legacyBowlNames = LEGACY_BOWL_NAMES;

export type DatedCfpSite = CfpSite & {
	month: number;
	day: number;
	dateLabel: string;
	order: number;
};

export type CfpChampionshipSite = {
	name: string;
	city: string;
	month: number;
	day: number;
	dateLabel: string;
	order: number;
	lat: number;
	lon: number;
};

export type CfpRotationYear = {
	quarterfinals: DatedCfpSite[];
	semifinals: DatedCfpSite[];
	championship: CfpChampionshipSite;
};

const dateLabel = (month: number, day: number) => {
	const monthName = month === 1 ? "Jan" : "Dec";
	return `${monthName} ${day}`;
};

const dated = (id: CfpBowlId, month: number, day: number): DatedCfpSite => ({
	...CFP_SITES[id],
	month,
	day,
	dateLabel: dateLabel(month, day),
	order: postseasonOrder(month, day),
});

const championship = (
	city: string,
	lat: number,
	lon: number,
	month: number,
	day: number,
): CfpChampionshipSite => ({
	name: "CFP National Championship",
	city,
	lat,
	lon,
	month,
	day,
	dateLabel: dateLabel(month, day),
	order: postseasonOrder(month, day),
});

const LAS_VEGAS = { city: "Las Vegas", lat: 36.0908, lon: -115.1839 };
const NEW_ORLEANS = { city: "New Orleans", lat: 29.9511, lon: -90.0812 };
const TAMPA = { city: "Tampa", lat: 27.9759, lon: -82.5033 };

// Six-year bowl-site cycle announced for 2026-27 through 2031-32. Championship
// cities that were not announced keep Las Vegas, New Orleans, and Tampa in order.
const CFP_ROTATION: CfpRotationYear[] = [
	{
		quarterfinals: [
			dated("fiesta", 12, 30),
			dated("cotton", 1, 1),
			dated("peach", 1, 1),
			dated("rose", 1, 1),
		],
		semifinals: [dated("orange", 1, 14), dated("sugar", 1, 15)],
		championship: championship(
			LAS_VEGAS.city,
			LAS_VEGAS.lat,
			LAS_VEGAS.lon,
			1,
			25,
		),
	},
	{
		quarterfinals: [
			dated("sugar", 12, 31),
			dated("fiesta", 1, 1),
			dated("peach", 1, 1),
			dated("rose", 1, 1),
		],
		semifinals: [dated("orange", 1, 13), dated("cotton", 1, 14)],
		championship: championship(
			NEW_ORLEANS.city,
			NEW_ORLEANS.lat,
			NEW_ORLEANS.lon,
			1,
			24,
		),
	},
	{
		quarterfinals: [
			dated("orange", 12, 30),
			dated("cotton", 1, 1),
			dated("rose", 1, 1),
			dated("sugar", 1, 1),
		],
		semifinals: [dated("fiesta", 1, 11), dated("peach", 1, 12)],
		championship: championship(TAMPA.city, TAMPA.lat, TAMPA.lon, 1, 22),
	},
	{
		quarterfinals: [
			dated("peach", 1, 1),
			dated("orange", 1, 1),
			dated("rose", 1, 1),
			dated("fiesta", 1, 2),
		],
		semifinals: [dated("sugar", 1, 10), dated("cotton", 1, 11)],
		championship: championship(
			LAS_VEGAS.city,
			LAS_VEGAS.lat,
			LAS_VEGAS.lon,
			1,
			20,
		),
	},
	{
		quarterfinals: [
			dated("peach", 12, 31),
			dated("cotton", 1, 1),
			dated("fiesta", 1, 1),
			dated("rose", 1, 1),
		],
		semifinals: [dated("orange", 1, 9), dated("sugar", 1, 10)],
		championship: championship(
			NEW_ORLEANS.city,
			NEW_ORLEANS.lat,
			NEW_ORLEANS.lon,
			1,
			19,
		),
	},
	{
		quarterfinals: [
			dated("cotton", 12, 31),
			dated("orange", 1, 1),
			dated("rose", 1, 1),
			dated("sugar", 1, 1),
		],
		semifinals: [dated("fiesta", 1, 8), dated("peach", 1, 9)],
		championship: championship(TAMPA.city, TAMPA.lat, TAMPA.lon, 1, 18),
	},
];

const CFP_CYCLE_START = 2026;

export const getCfpRotation = (season: number): CfpRotationYear => {
	const index =
		(((season - CFP_CYCLE_START) % CFP_ROTATION.length) + CFP_ROTATION.length) %
		CFP_ROTATION.length;
	return CFP_ROTATION[index]!;
};

export const closestCfpSite = <T extends { lat: number; lon: number }>(
	from: { lat: number; lon: number },
	sites: readonly T[],
): T => {
	let best = sites[0]!;
	let bestDistance = Number.POSITIVE_INFINITY;
	for (const site of sites) {
		const distance = haversineMiles(from, site);
		if (distance < bestDistance) {
			best = site;
			bestDistance = distance;
		}
	}
	return best;
};

export const CFP_FIELD_PAYOUT = 4000;
export const CFP_QUARTERFINAL_PAYOUT = 4000;
export const CFP_SEMIFINAL_PAYOUT = 6000;
export const CFP_CHAMPIONSHIP_PAYOUT = 6000;

export const BOWL_BID_HYPE = 0.02;
export const BOWL_WIN_HYPE = 0.03;

export const sidePools = (side: BowlSideSpec, season: number): BowlPool[] => {
	if (side.alternateBySeason) {
		return season % 2 === 0
			? side.alternateBySeason.even
			: side.alternateBySeason.odd;
	}
	return side.primary;
};

export const bowlClaimsLegacy = (definition: BowlDefinition) =>
	definition.sides.some((side) =>
		[...side.primary, ...(side.backup ?? [])].some((pool) => pool.legacy),
	);
