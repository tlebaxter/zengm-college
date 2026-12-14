// Out-of-conference contracts for college football.
// Amounts are thousands of dollars, the same unit as team cash.

export type CollegiateTier = "P4" | "G6" | "FCS";

export type OocSite = "campus" | "neutral";

export type OocContract = {
	id?: number;
	seriesId: string;
	season: number;
	homeTid: number;
	awayTid: number;
	site: OocSite;
	designatedHomeTid: number;
	guarantee: number;
	buyoutWithinTwoYears: number;
	buyoutWithinOneYear: number;
	rivalry: boolean;
	// A bought-out leg stays so it is not signed again. It is not a game.
	cancelled?: boolean;
	// 0 is the Hawaii home game or a neutral-site international invite.
	// Unset means the week layout may place it.
	week?: number;
	// Paid to both schools when a Week 0 international game is played, in thousands.
	appearanceFee?: number;
	internationalSite?: string;
	// Branded classic, such as the Aer Lingus College Football Classic.
	eventName?: string;
	// The user's school has not answered yet. Unset means the game is on.
	inviteResponse?: "offered" | "accepted";
};

export type OocSchool = {
	tid: number;
	abbrev: string;
	region: string;
	conference: string;
	tier: CollegiateTier;
	prestige: number;
	stadiumCapacity: number;
	conferenceGames: number;
	neutralConference: boolean;
	// Cash on hand plus the season-start media, CFP, donation, and federal checks,
	// minus guarantees already promised this season. Tickets are not included.
	availableCash: number;
};

export type SeasonAvailability = {
	season: number;
	signedOoc: number;
	fcsOpponents: number;
	roadOoc: number;
	neutralOoc: number;
	playsAtHawaii: boolean;
};

export type OfferKind = "homeAndHome" | "twoForOne" | "buy" | "neutral";

// Seasons shown on the scheduling board, including the current season.
export const OOC_BOARD_YEARS = 8;

export const boardSeasons = (currentSeason: number): number[] =>
	Array.from(
		{ length: OOC_BOARD_YEARS },
		(_, offset) => currentSeason + offset,
	);

// `count` seasons beginning at `anchor`. Near the end of the board, use the
// last seasons that still fit so a series never books a year the board hides.
export const defaultSeriesSeasons = (
	anchor: number,
	count: number,
	seasons: readonly number[],
): number[] => {
	if (count <= 0) {
		return [];
	}
	const start = seasons.indexOf(anchor);
	if (start < 0) {
		return seasons.slice(0, count);
	}
	if (start + count <= seasons.length) {
		return seasons.slice(start, start + count);
	}
	return seasons.slice(Math.max(0, seasons.length - count));
};

export const seriesSeasonError = (
	kind: "homeAndHome" | "twoForOne",
	seasons: readonly number[],
	currentSeason: number,
): string | undefined => {
	const expected = kind === "homeAndHome" ? 2 : 3;
	if (
		seasons.length !== expected ||
		seasons.some((season) => !Number.isInteger(season))
	) {
		return "That series needs a season for each game";
	}
	const allowed = new Set(boardSeasons(currentSeason));
	if (seasons.some((season) => !allowed.has(season))) {
		return "That season is outside the scheduling window";
	}
	if (new Set(seasons).size !== seasons.length) {
		return "Each game in the series needs its own season";
	}
	return undefined;
};

// Picking a season another game already uses exchanges the two games.
export const moveSeriesSeason = (
	seasons: readonly number[],
	index: number,
	next: number,
): number[] => {
	const updated = [...seasons];
	if (!Number.isInteger(index) || index < 0 || index >= updated.length) {
		return updated;
	}
	const other = updated.findIndex(
		(season, slot) => slot !== index && season === next,
	);
	if (other >= 0) {
		const previous = updated[index];
		if (previous === undefined) {
			return updated;
		}
		updated[other] = previous;
	}
	updated[index] = next;
	return updated;
};

// Prestige and stadium capacity spans of each tier.
const TIER_PRESTIGE: Record<CollegiateTier, readonly [number, number]> = {
	P4: [55, 96],
	G6: [32, 74],
	FCS: [15, 50],
};

const HOST_STADIUM: Record<CollegiateTier, readonly [number, number]> = {
	P4: [30000, 105000],
	G6: [18000, 55000],
	FCS: [4000, 25000],
};

// Base guarantee range (in thousands) for hostTier-visitorTier before visitor prestige scaling.
const GUARANTEE_RANGE: Record<
	`${CollegiateTier}-${CollegiateTier}`,
	readonly [number, number]
> = {
	"P4-P4": [800, 2400],
	"P4-G6": [600, 2200],
	"P4-FCS": [200, 800],
	"G6-P4": [700, 2000],
	"G6-G6": [250, 900],
	"G6-FCS": [100, 500],
	"FCS-P4": [350, 1300],
	"FCS-G6": [100, 350],
	"FCS-FCS": [50, 250],
};

export const STANDING_RIVALRIES: readonly (readonly [string, string])[] = [
	["UF", "FSU"],
	["UGA", "GT"],
	["CLEM", "SCAR"],
	["UK", "LOU"],
	["IOWA", "ISU"],
	["ND", "NAVY"],
];

export const NEUTRAL_CONFERENCE_PAIRS: readonly (readonly [string, string])[] =
	[
		["UF", "UGA"],
		["OU", "UT"],
	];

const NON_SCHOLARSHIP_CONFERENCES = new Set(["Ivy League", "Pioneer League"]);

export const HAWAII_ABBREV = "HAW";

// The international games that are actually on the calendar.
export const INTERNATIONAL_EVENTS = [
	{
		id: "aer-lingus",
		name: "Aer Lingus College Football Classic",
		city: "Dublin",
		stadium: "Aviva Stadium",
	},
	{
		id: "union-jack",
		name: "Union Jack Classic",
		city: "London",
		stadium: "Wembley Stadium",
	},
] as const;

export type InternationalEvent = (typeof INTERNATIONAL_EVENTS)[number];

export const internationalEventByName = (name: string) =>
	INTERNATIONAL_EVENTS.find((event) => event.name === name);

export const internationalEventByCity = (city: string) =>
	INTERNATIONAL_EVENTS.find((event) => event.city === city);

export const brandedWeekZero = (contract: {
	eventName?: string;
	internationalSite?: string;
}) => {
	const event = contract.eventName
		? internationalEventByName(contract.eventName)
		: contract.internationalSite
			? internationalEventByCity(contract.internationalSite)
			: undefined;
	if (event) {
		return {
			name: event.name,
			place: `${event.stadium}, ${event.city}`,
		};
	}
	if (contract.internationalSite) {
		return {
			name: contract.internationalSite,
			place: contract.internationalSite,
		};
	}
	return undefined;
};

export const eventNamePlace = (name: string) => {
	const event = internationalEventByName(name);
	if (!event) {
		return name;
	}
	return `${event.name} · ${event.stadium}, ${event.city}`;
};

// Most schools take the paycheck. A few pass on the trip.
export const schoolAcceptsWeekZero = (
	prestige: number,
	random: () => number,
) => {
	const clamped = Math.min(100, Math.max(0, prestige));
	const chance = 0.62 + 0.28 * (clamped / 100);
	return random() < chance;
};

// Same band as a large campus guarantee: $800k at the bottom, $2.1M at the top.
export const appearanceFeeForInvite = (
	leftPrestige: number,
	rightPrestige: number,
) => {
	const prestige = (leftPrestige + rightPrestige) / 2;
	const t = Math.min(1, Math.max(0, (prestige - 40) / 50));
	return Math.round((800 + 1300 * t) / 50) * 50;
};

export const weekZeroContractAllowed = (
	contract: Pick<
		OocContract,
		| "week"
		| "site"
		| "internationalSite"
		| "appearanceFee"
		| "buyoutWithinOneYear"
		| "buyoutWithinTwoYears"
	>,
	homeAbbrev: string | undefined,
) => {
	if (contract.week !== 0) {
		return true;
	}
	if (contract.site === "campus" && homeAbbrev === HAWAII_ABBREV) {
		return true;
	}
	return (
		contract.site === "neutral" &&
		contract.internationalSite !== undefined &&
		(contract.appearanceFee ?? 0) > 0 &&
		contract.buyoutWithinOneYear === 0 &&
		contract.buyoutWithinTwoYears === 0
	);
};

export type InviteSchool = {
	tid: number;
	conference: string;
	tier: CollegiateTier;
	prestige: number;
};

const drawIndex = (length: number, random: () => number) => {
	if (length <= 0) {
		return undefined;
	}
	return Math.floor(random() * length);
};

export type InternationalInvite = {
	homeTid: number;
	awayTid: number;
	event: InternationalEvent;
	appearanceFee: number;
	offeredToUser: boolean;
};

const sideTakesInvite = (
	school: InviteSchool,
	userTid: number | undefined,
	autoDecideUser: boolean,
	random: () => number,
) => {
	if (school.tid === userTid && !autoDecideUser) {
		return "offer" as const;
	}
	if (schoolAcceptsWeekZero(school.prestige, random)) {
		return "yes" as const;
	}
	return "no" as const;
};

// One branded Week 0 classic, plus a second when the season seed says so.
// A school can pass. The user's school is left an offer unless the season is being simmed through.
export const pickInternationalInvites = (
	schools: readonly InviteSchool[],
	excludedTids: ReadonlySet<number>,
	options: {
		userTid?: number;
		autoDecideUser: boolean;
		random: () => number;
		count?: number;
		events?: readonly InternationalEvent[];
	},
): InternationalInvite[] => {
	const { random } = options;
	const pool = schools.filter(
		(school) => school.tier !== "FCS" && !excludedTids.has(school.tid),
	);
	const count =
		options.count ??
		Math.min(INTERNATIONAL_EVENTS.length, 1 + (random() < 0.5 ? 1 : 0));
	const events: InternationalEvent[] = [
		...(options.events ?? INTERNATIONAL_EVENTS),
	];
	const invites: InternationalInvite[] = [];
	for (let i = 0; i < count; i++) {
		const eventAt = drawIndex(events.length, random);
		if (eventAt === undefined) {
			break;
		}
		const event = events.splice(eventAt, 1)[0];
		if (!event) {
			break;
		}
		for (let attempt = 0; attempt < 16 && pool.length >= 2; attempt++) {
			const homeAt = drawIndex(pool.length, random);
			if (homeAt === undefined) {
				break;
			}
			const home = pool[homeAt];
			if (!home) {
				break;
			}
			const awayChoices = pool
				.map((school, index) => ({ school, index }))
				.filter(
					(choice) =>
						choice.school.tid !== home.tid &&
						choice.school.conference !== home.conference,
				);
			const awayAt = drawIndex(awayChoices.length, random);
			if (awayAt === undefined) {
				break;
			}
			const awayChoice = awayChoices[awayAt];
			if (!awayChoice) {
				break;
			}
			const away = awayChoice.school;
			const homeAnswer = sideTakesInvite(
				home,
				options.userTid,
				options.autoDecideUser,
				random,
			);
			const awayAnswer = sideTakesInvite(
				away,
				options.userTid,
				options.autoDecideUser,
				random,
			);
			if (homeAnswer === "no" || awayAnswer === "no") {
				continue;
			}
			const awayIndex = awayChoice.index;
			pool.splice(Math.max(homeAt, awayIndex), 1);
			pool.splice(Math.min(homeAt, awayIndex), 1);
			invites.push({
				homeTid: home.tid,
				awayTid: away.tid,
				event,
				appearanceFee: appearanceFeeForInvite(home.prestige, away.prestige),
				offeredToUser: homeAnswer === "offer" || awayAnswer === "offer",
			});
			break;
		}
	}
	return invites;
};

export const pickHawaiiVisitor = <
	T extends {
		tid: number;
		abbrev: string;
		conference: string;
		tier: CollegiateTier;
	},
>(
	schools: readonly T[],
	excluded: ReadonlySet<number>,
) =>
	schools
		.filter(
			(school) =>
				school.tier === "FCS" &&
				!nonScholarshipFcs(school.conference, school.abbrev) &&
				!excluded.has(school.tid),
		)
		.sort((left, right) => left.abbrev.localeCompare(right.abbrev))[0];

export const GEORGETOWN_ABBREV = "GTWN";
export const NOTRE_DAME_ACC_GAMES = 5;
export const G6_HOST_PRESTIGE = 60;
export const G6_HOST_STADIUM = 25000;
export const CAMPUS_HOME_FLOOR = 6;

export const campusHomeFloor = (hasNeutral: boolean) =>
	hasNeutral ? CAMPUS_HOME_FLOOR - 1 : CAMPUS_HOME_FLOOR;

export const pairKey = (a: number, b: number) =>
	a < b ? `${a}-${b}` : `${b}-${a}`;

export const cohortBit = (abbrev: string) => {
	let hash = 0;
	for (const char of abbrev) {
		hash = (hash * 33 + char.charCodeAt(0)) >>> 0;
	}
	return hash % 2;
};

// Nine-game leagues alternate five and four conference home games.
// Eight-game leagues split four and four, which is the same as a five-home year
// for the purpose of affording one road non-conference game.
export const fiveConferenceHomeYear = (
	abbrev: string,
	season: number,
	conferenceGames: number,
) => {
	if (conferenceGames !== 9) {
		return true;
	}
	const evenSeason = Math.abs(season) % 2 === 0;
	return cohortBit(abbrev) === 0 ? evenSeason : !evenSeason;
};

export const campusConferenceHomes = (
	abbrev: string,
	season: number,
	conferenceGames: number,
	neutralConference: boolean,
) => {
	if (conferenceGames <= 0) {
		return 0;
	}
	const raw =
		conferenceGames === 9
			? fiveConferenceHomeYear(abbrev, season, conferenceGames)
				? 5
				: 4
			: Math.floor(conferenceGames / 2);
	if (neutralConference) {
		return Math.max(0, raw - 1);
	}
	return raw;
};

export const oocSlots = (conferenceGames: number) =>
	Math.max(0, 12 - conferenceGames);

export const roadOocAllowed = (
	school: Pick<OocSchool, "abbrev" | "conferenceGames" | "neutralConference">,
	season: number,
	playsAtHawaii: boolean,
	neutralOoc = 0,
) => {
	const campus = campusConferenceHomes(
		school.abbrev,
		season,
		school.conferenceGames,
		school.neutralConference,
	);
	const slots = oocSlots(school.conferenceGames);
	const floor = campusHomeFloor(school.neutralConference || neutralOoc > 0);
	const allowed = Math.max(0, campus + slots - floor - neutralOoc);
	return allowed + (playsAtHawaii ? 1 : 0);
};

export const isNeutralConferencePair = (left: string, right: string) =>
	NEUTRAL_CONFERENCE_PAIRS.some(
		([a, b]) => (a === left && b === right) || (a === right && b === left),
	);

export const isStandingRivalry = (left: string, right: string) =>
	STANDING_RIVALRIES.some(
		([a, b]) => (a === left && b === right) || (a === right && b === left),
	);

export const nonScholarshipFcs = (conference: string, abbrev: string) =>
	NON_SCHOLARSHIP_CONFERENCES.has(conference) || abbrev === GEORGETOWN_ABBREV;

export const buyoutFees = (guarantee: number) => {
	if (guarantee <= 0) {
		return { withinTwoYears: 500, withinOneYear: 1000 };
	}
	return {
		withinTwoYears: Math.round(guarantee / 2),
		withinOneYear: guarantee,
	};
};

export const buyoutDue = (
	contract: Pick<
		OocContract,
		"season" | "buyoutWithinOneYear" | "buyoutWithinTwoYears"
	>,
	currentSeason: number,
) => {
	const yearsOut = contract.season - currentSeason;
	if (yearsOut <= 1) {
		return contract.buyoutWithinOneYear;
	}
	return contract.buyoutWithinTwoYears;
};

const clampUnit = (value: number) => Math.min(1, Math.max(0, value));

export type GuaranteeSchool = Pick<
	OocSchool,
	"tier" | "prestige" | "stadiumCapacity"
>;

export const guaranteeForVisit = (
	host: GuaranteeSchool,
	visitor: GuaranteeSchool,
) => {
	const [floor, ceiling] = GUARANTEE_RANGE[`${host.tier}-${visitor.tier}`];
	const [hostPLow, hostPHigh] = TIER_PRESTIGE[host.tier];
	const [hostSLow, hostSHigh] = HOST_STADIUM[host.tier];
	const hostPrestige = clampUnit(
		(host.prestige - hostPLow) / (hostPHigh - hostPLow),
	);
	const hostStadium = clampUnit(
		(host.stadiumCapacity - hostSLow) / (hostSHigh - hostSLow),
	);
	const hostCurve = (hostPrestige * 0.55 + hostStadium * 0.45) ** 1.45;
	const hostAmount = floor + (ceiling - floor) * hostCurve;

	const [visPLow, visPHigh] = TIER_PRESTIGE[visitor.tier];
	const visitorPrestige = clampUnit(
		(visitor.prestige - visPLow) / (visPHigh - visPLow),
	);
	const visitorMult = 0.75 + 0.6 * visitorPrestige;

	return Math.max(50, Math.round((hostAmount * visitorMult) / 50) * 50);
};

export const twoForOneGuarantee = (
	strong: GuaranteeSchool,
	weak: GuaranteeSchool,
) =>
	Math.max(50, Math.round((guaranteeForVisit(strong, weak) * 0.75) / 50) * 50);

const hostableG6 = (school: OocSchool) =>
	school.tier === "G6" &&
	school.prestige >= G6_HOST_PRESTIGE &&
	school.stadiumCapacity >= G6_HOST_STADIUM;

// A power school will not spend a road date at a stadium this far below it.
export const refusesToVisit = (traveler: OocSchool, host: OocSchool) => {
	if (traveler.tier === "P4" && host.tier === "FCS") {
		return `${traveler.abbrev} will not play at an FCS stadium`;
	}
	if (traveler.tier === "P4" && host.tier === "G6" && !hostableG6(host)) {
		return `${traveler.abbrev} will not give up a home date for ${host.abbrev}`;
	}
	if (traveler.tier === "G6" && host.tier === "FCS") {
		return `${traveler.abbrev} will not play at an FCS stadium`;
	}
	return undefined;
};

const peerHomeAndHome = (left: OocSchool, right: OocSchool) => {
	if (left.tier === "P4" && right.tier === "P4") {
		return true;
	}
	if (left.tier !== right.tier) {
		return false;
	}
	return Math.abs(left.prestige - right.prestige) <= 30;
};

const canTravelForSeries = (
	traveler: OocSchool,
	host: OocSchool,
	season: number,
	availability: SeasonAvailability,
	kind: OfferKind,
) => {
	const visit = refusesToVisit(traveler, host);
	if (visit) {
		return visit;
	}
	if (traveler.tier === "P4" && host.tier === "G6" && kind === "buy") {
		return `${traveler.abbrev} will not sell a single road game to ${host.abbrev}`;
	}
	const allowed = roadOocAllowed(
		traveler,
		season,
		availability.playsAtHawaii || traveler.abbrev === HAWAII_ABBREV,
		availability.neutralOoc,
	);
	if (allowed <= 0) {
		return `${traveler.abbrev} has no road date in ${season}`;
	}
	if (availability.roadOoc >= allowed) {
		return `${traveler.abbrev} already has its road game in ${season}`;
	}
	return undefined;
};

const slotsLeft = (school: OocSchool, availability: SeasonAvailability) =>
	oocSlots(school.conferenceGames) - availability.signedOoc;

export type BuiltLeg = {
	season: number;
	home: OocSchool;
	away: OocSchool;
	site: OocSite;
	guarantee: number;
	rivalry: boolean;
	week?: number;
};

const legRefusal = (
	home: OocSchool,
	away: OocSchool,
	season: number,
	currentSeason: number,
	availabilityFor: (school: OocSchool, season: number) => SeasonAvailability,
	guarantee: number,
	site: OocSite,
	kind: OfferKind,
	cpu: boolean,
) => {
	const homeAvailability = availabilityFor(home, season);
	const awayAvailability = availabilityFor(away, season);
	if (slotsLeft(home, homeAvailability) <= 0) {
		return `${home.abbrev} has no open date in ${season}`;
	}
	if (slotsLeft(away, awayAvailability) <= 0) {
		return `${away.abbrev} has no open date in ${season}`;
	}
	if (site === "campus") {
		const road = canTravelForSeries(away, home, season, awayAvailability, kind);
		if (road) {
			return road;
		}
	} else {
		for (const [school, avail] of [
			[home, homeAvailability],
			[away, awayAvailability],
		] as const) {
			const nextAllowed = roadOocAllowed(
				school,
				season,
				avail.playsAtHawaii || school.abbrev === HAWAII_ABBREV,
				avail.neutralOoc + 1,
			);
			if (avail.roadOoc > nextAllowed) {
				return `${school.abbrev} needs a campus home date in ${season}`;
			}
		}
	}
	if (guarantee > 0 && season === currentSeason) {
		if (home.availableCash < guarantee) {
			return `${home.abbrev} cannot cover the $${guarantee * 1000} guarantee`;
		}
	}
	if (cpu && away.tier === "FCS" && homeAvailability.fcsOpponents >= 1) {
		return `${home.abbrev} already has an FCS opponent in ${season}`;
	}
	if (cpu && home.tier === "FCS" && awayAvailability.fcsOpponents >= 1) {
		return `${away.abbrev} already has an FCS opponent in ${season}`;
	}
	return undefined;
};

const twoForOneSides = (user: OocSchool, opponent: OocSchool) => {
	const strong =
		user.tier === opponent.tier
			? user.prestige >= opponent.prestige
				? user
				: opponent
			: user.tier === "P4"
				? user
				: opponent.tier === "P4"
					? opponent
					: user.prestige >= opponent.prestige
						? user
						: opponent;
	const weak = strong.tid === user.tid ? opponent : user;
	return { strong, weak };
};

export const buildOfferLegs = (
	user: OocSchool,
	opponent: OocSchool,
	kind: OfferKind,
	firstSeason: number,
	options: {
		userHomeFirst?: boolean;
		designatedHomeTid?: number;
		twoForOneReturnOffset?: 0 | 1 | 2;
		// Home-and-home: [user home, opponent home] when userHomeFirst is not false.
		// Two-for-one: one season per game. The return game is twoForOneReturnIndex.
		seasons?: readonly number[];
		twoForOneReturnIndex?: 0 | 1 | 2;
	},
): BuiltLeg[] => {
	if (kind === "buy") {
		const home = options.userHomeFirst === false ? opponent : user;
		const away = home.tid === user.tid ? opponent : user;
		return [
			{
				season: firstSeason,
				home,
				away,
				site: "campus",
				guarantee: guaranteeForVisit(home, away),
				rivalry: false,
			},
		];
	}
	if (kind === "neutral") {
		const designated =
			options.designatedHomeTid === opponent.tid ? opponent : user;
		const other = designated.tid === user.tid ? opponent : user;
		return [
			{
				season: firstSeason,
				home: designated,
				away: other,
				site: "neutral",
				guarantee: guaranteeForVisit(designated, other),
				rivalry: false,
			},
		];
	}
	if (kind === "homeAndHome") {
		const userHomeFirst = options.userHomeFirst !== false;
		const firstHome = userHomeFirst ? user : opponent;
		const firstAway = userHomeFirst ? opponent : user;
		const opening = options.seasons?.[0] ?? firstSeason;
		const returning = options.seasons?.[1] ?? firstSeason + 1;
		return [
			{
				season: opening,
				home: firstHome,
				away: firstAway,
				site: "campus",
				guarantee: 0,
				rivalry: false,
			},
			{
				season: returning,
				home: firstAway,
				away: firstHome,
				site: "campus",
				guarantee: 0,
				rivalry: false,
			},
		];
	}
	const { strong, weak } = twoForOneSides(user, opponent);
	const paid = twoForOneGuarantee(strong, weak);
	if (options.seasons && options.seasons.length === 3) {
		const returnIndex = options.twoForOneReturnIndex ?? 1;
		return options.seasons.map((season, index) =>
			index === returnIndex
				? {
						season,
						home: weak,
						away: strong,
						site: "campus" as const,
						guarantee: 0,
						rivalry: false,
					}
				: {
						season,
						home: strong,
						away: weak,
						site: "campus" as const,
						guarantee: paid,
						rivalry: false,
					},
		);
	}
	const returnOffset = options.twoForOneReturnOffset ?? 1;
	return ([0, 1, 2] as const).map((offset) =>
		offset === returnOffset
			? {
					season: firstSeason + offset,
					home: weak,
					away: strong,
					site: "campus",
					guarantee: 0,
					rivalry: false,
				}
			: {
					season: firstSeason + offset,
					home: strong,
					away: weak,
					site: "campus",
					guarantee: paid,
					rivalry: false,
				},
	);
};

export const evaluateOffer = (input: {
	user: OocSchool;
	opponent: OocSchool;
	kind: OfferKind;
	firstSeason: number;
	currentSeason: number;
	userHomeFirst?: boolean;
	designatedHomeTid?: number;
	// Explicit seasons for a home-and-home or two-for-one. Omitted seasons stay
	// consecutive from firstSeason. The years do not have to be consecutive.
	seasons?: readonly number[];
	twoForOneReturnIndex?: number;
	cpu: boolean;
	availability: (tid: number, season: number) => SeasonAvailability;
}): { ok: true; legs: BuiltLeg[] } | { ok: false; reason: string } => {
	if (
		input.kind === "homeAndHome" &&
		!peerHomeAndHome(input.user, input.opponent)
	) {
		const p4ToHostableG6 =
			(input.user.tier === "P4" && hostableG6(input.opponent)) ||
			(input.opponent.tier === "P4" && hostableG6(input.user));
		if (!p4ToHostableG6) {
			return {
				ok: false,
				reason: `${input.user.abbrev} and ${input.opponent.abbrev} will not trade home games`,
			};
		}
	}
	if (input.kind === "twoForOne") {
		const { strong, weak } = twoForOneSides(input.user, input.opponent);
		const refusal = refusesToVisit(strong, weak);
		if (refusal) {
			return { ok: false, reason: refusal };
		}
	}
	if (input.kind === "neutral") {
		const visit = refusesToVisit(input.user, input.opponent);
		const back = refusesToVisit(input.opponent, input.user);
		if (visit && back) {
			return { ok: false, reason: visit };
		}
	}

	const validateLegs = (
		legs: BuiltLeg[],
	): { ok: true; legs: BuiltLeg[] } | { ok: false; reason: string } => {
		const spentCash = new Map<number, number>();
		for (let i = 0; i < legs.length; i++) {
			const leg = legs[i]!;
			const prior = legs.slice(0, i);
			const reason = legRefusal(
				leg.home,
				leg.away,
				leg.season,
				input.currentSeason,
				(school, season) => {
					const base = input.availability(school.tid, season);
					const sameSeasonPrior = prior.filter(
						(earlier) =>
							earlier.season === season &&
							(earlier.home.tid === school.tid ||
								earlier.away.tid === school.tid),
					);
					return {
						...base,
						signedOoc: base.signedOoc + sameSeasonPrior.length,
						roadOoc:
							base.roadOoc +
							sameSeasonPrior.filter(
								(earlier) =>
									earlier.away.tid === school.tid && earlier.site === "campus",
							).length,
						neutralOoc:
							base.neutralOoc +
							sameSeasonPrior.filter((earlier) => earlier.site === "neutral")
								.length,
					};
				},
				leg.guarantee,
				leg.site,
				input.kind,
				input.cpu,
			);
			if (reason) {
				return { ok: false, reason };
			}
			if (
				leg.guarantee > 0 &&
				leg.season === input.currentSeason &&
				leg.home.availableCash - (spentCash.get(leg.home.tid) ?? 0) <
					leg.guarantee
			) {
				return {
					ok: false,
					reason: `${leg.home.abbrev} cannot cover the $${leg.guarantee * 1000} guarantee`,
				};
			}
			if (leg.season === input.currentSeason && leg.guarantee > 0) {
				spentCash.set(
					leg.home.tid,
					(spentCash.get(leg.home.tid) ?? 0) + leg.guarantee,
				);
			}
		}
		return { ok: true, legs };
	};

	if (input.kind === "twoForOne" && input.seasons) {
		const seasonError = seriesSeasonError(
			"twoForOne",
			input.seasons,
			input.currentSeason,
		);
		if (seasonError) {
			return { ok: false, reason: seasonError };
		}
		const returnIndex = input.twoForOneReturnIndex;
		const indexes: readonly (0 | 1 | 2)[] =
			returnIndex === undefined
				? [1, 0, 2]
				: returnIndex === 0 || returnIndex === 1 || returnIndex === 2
					? [returnIndex]
					: [];
		if (indexes.length === 0) {
			return { ok: false, reason: "Pick which season is the return game" };
		}
		let preferredFailure: { ok: false; reason: string } | undefined;
		for (const index of indexes) {
			const legs = buildOfferLegs(
				input.user,
				input.opponent,
				input.kind,
				input.firstSeason,
				{
					userHomeFirst: input.userHomeFirst,
					designatedHomeTid: input.designatedHomeTid,
					seasons: input.seasons,
					twoForOneReturnIndex: index,
				},
			);
			const result = validateLegs(legs);
			if (result.ok) {
				return result;
			}
			if (preferredFailure === undefined) {
				preferredFailure = result;
			}
		}
		return preferredFailure!;
	}

	if (input.kind === "twoForOne") {
		let preferredFailure: { ok: false; reason: string } | undefined;
		for (const returnOffset of [1, 0, 2] as const) {
			const legs = buildOfferLegs(
				input.user,
				input.opponent,
				input.kind,
				input.firstSeason,
				{
					userHomeFirst: input.userHomeFirst,
					designatedHomeTid: input.designatedHomeTid,
					twoForOneReturnOffset: returnOffset,
				},
			);
			const result = validateLegs(legs);
			if (result.ok) {
				return result;
			}
			if (preferredFailure === undefined) {
				preferredFailure = result;
			}
		}
		return preferredFailure!;
	}

	if (input.kind === "homeAndHome" && input.seasons) {
		const seasonError = seriesSeasonError(
			"homeAndHome",
			input.seasons,
			input.currentSeason,
		);
		if (seasonError) {
			return { ok: false, reason: seasonError };
		}
	}

	const legs = buildOfferLegs(
		input.user,
		input.opponent,
		input.kind,
		input.firstSeason,
		{
			userHomeFirst: input.userHomeFirst,
			designatedHomeTid: input.designatedHomeTid,
			...(input.seasons ? { seasons: input.seasons } : {}),
		},
	);
	return validateLegs(legs);
};

export type SeriesDraft = {
	homeAndHome: {
		userSeason: number;
		opponentSeason: number;
	};
	twoForOne: {
		paid: [number, number];
		returnSeason: number;
	};
};

// The board year the user opened is their home game when it fits. The two-for-one
// return starts in the middle year and moves when that year cannot host it.
export const seedSeriesDraft = (input: {
	user: OocSchool;
	opponent: OocSchool;
	anchor: number;
	currentSeason: number;
	availability: (tid: number, season: number) => SeasonAvailability;
}): SeriesDraft => {
	const seasons = boardSeasons(input.currentSeason);
	const homeYears = defaultSeriesSeasons(input.anchor, 2, seasons);
	const userSeason = homeYears.includes(input.anchor)
		? input.anchor
		: (homeYears[0] ?? input.anchor);
	const opponentSeason =
		homeYears.find((season) => season !== userSeason) ?? userSeason + 1;
	const twoForOneYears = defaultSeriesSeasons(input.anchor, 3, seasons);
	const offered = evaluateOffer({
		user: input.user,
		opponent: input.opponent,
		kind: "twoForOne",
		firstSeason: twoForOneYears[0] ?? input.anchor,
		currentSeason: input.currentSeason,
		seasons: twoForOneYears,
		cpu: false,
		availability: input.availability,
	});
	const { strong, weak } = twoForOneSides(input.user, input.opponent);
	let paid: [number, number] = [
		twoForOneYears[0] ?? input.anchor,
		twoForOneYears[2] ?? input.anchor + 2,
	];
	let returnSeason = twoForOneYears[1] ?? input.anchor + 1;
	if (offered.ok) {
		const returnLeg = offered.legs.find((leg) => leg.home.tid === weak.tid);
		const paidLegs = offered.legs.filter((leg) => leg.home.tid === strong.tid);
		if (returnLeg && paidLegs[0] && paidLegs[1]) {
			returnSeason = returnLeg.season;
			paid = [paidLegs[0].season, paidLegs[1].season];
		}
	}
	return {
		homeAndHome: { userSeason, opponentSeason },
		twoForOne: { paid, returnSeason },
	};
};

// The same sides the scheduling board offers: buy and home-and-home home or
// away, a two-for-one, and a neutral date designated to either school.
export const hasSignableOffer = (input: {
	user: OocSchool;
	opponent: OocSchool;
	firstSeason: number;
	currentSeason: number;
	availability: (tid: number, season: number) => SeasonAvailability;
}): boolean => {
	const attempts: {
		kind: OfferKind;
		userHomeFirst?: boolean;
		designatedHomeTid?: number;
	}[] = [
		{ kind: "buy", userHomeFirst: true },
		{ kind: "buy", userHomeFirst: false },
		{ kind: "homeAndHome", userHomeFirst: true },
		{ kind: "homeAndHome", userHomeFirst: false },
		{ kind: "twoForOne" },
		{ kind: "neutral", designatedHomeTid: input.user.tid },
		{ kind: "neutral", designatedHomeTid: input.opponent.tid },
	];
	return attempts.some(
		(attempt) =>
			evaluateOffer({
				user: input.user,
				opponent: input.opponent,
				kind: attempt.kind,
				firstSeason: input.firstSeason,
				currentSeason: input.currentSeason,
				userHomeFirst: attempt.userHomeFirst,
				designatedHomeTid: attempt.designatedHomeTid,
				cpu: false,
				availability: input.availability,
			}).ok,
	);
};

export const contractsFromLegs = (
	seriesId: string,
	legs: BuiltLeg[],
): OocContract[] =>
	legs.map((leg) => {
		const fees = buyoutFees(leg.guarantee);
		return {
			seriesId,
			season: leg.season,
			homeTid: leg.home.tid,
			awayTid: leg.away.tid,
			site: leg.site,
			designatedHomeTid: leg.home.tid,
			guarantee: leg.guarantee,
			buyoutWithinTwoYears: fees.withinTwoYears,
			buyoutWithinOneYear: fees.withinOneYear,
			rivalry: leg.rivalry,
			...(leg.week !== undefined ? { week: leg.week } : {}),
		};
	});

export const rivalryHomeAbbrev = (
	pair: readonly [string, string],
	season: number,
) => (Math.abs(season) % 2 === 0 ? pair[0] : pair[1]);

export const notreDameAccSlice = (
	accAbbrevs: readonly string[],
	season: number,
) => {
	const sorted = [...accAbbrevs].sort();
	if (sorted.length === 0) {
		return [];
	}
	const start = Math.abs(season) % sorted.length;
	const picked: string[] = [];
	for (
		let i = 0;
		i < sorted.length && picked.length < NOTRE_DAME_ACC_GAMES;
		i++
	) {
		picked.push(sorted[(start + i) % sorted.length]!);
	}
	return picked;
};

export type CountableWin = {
	won: boolean;
	opponentTier: CollegiateTier;
	opponentConference: string;
	opponentAbbrev: string;
};

// Bowl math: every FBS win counts, one scholarship FCS win counts, and a
// second FCS win or a non-scholarship FCS win does not.
export const countableBowlWins = (games: readonly CountableWin[]) => {
	let wins = 0;
	let countedFcs = false;
	for (const game of games) {
		if (!game.won) {
			continue;
		}
		if (game.opponentTier === "FCS") {
			if (
				nonScholarshipFcs(game.opponentConference, game.opponentAbbrev) ||
				countedFcs
			) {
				continue;
			}
			countedFcs = true;
		}
		wins += 1;
	}
	return wins;
};

export const postGuarantee = (
	home: { cash: number; expenses: { guarantee?: number } },
	away: { cash: number; revenues: { guarantee?: number } },
	amount: number,
) => {
	if (amount <= 0) {
		return;
	}
	home.cash -= amount;
	home.expenses.guarantee = (home.expenses.guarantee ?? 0) + amount;
	away.cash += amount;
	away.revenues.guarantee = (away.revenues.guarantee ?? 0) + amount;
};

export const postBuyout = (
	payer: { cash: number; expenses: { guarantee?: number } },
	payee: { cash: number; revenues: { guarantee?: number } },
	amount: number,
) => {
	postGuarantee(payer, payee, amount);
};

export type HomeSchool = {
	tid: number;
	abbrev: string;
	cid: number;
	conferenceGames: number;
	neutralConference: boolean;
};

export type DirectedGame = {
	homeTid: number;
	awayTid: number;
	neutral: boolean;
};

const deficit = (target: number, homes: number) => target - homes;

// Conference games hit the 5/4 campus split. A neutral conference game is a
// home date for neither school. Non-conference games then fill toward the home floor.
export const assignCollegiateHomes = (
	edges: readonly { a: number; b: number }[],
	schools: readonly HomeSchool[],
	season: number,
	locked: readonly {
		homeTid: number;
		awayTid: number;
		neutral: boolean;
	}[] = [],
	initialCampus: ReadonlyMap<number, number> = new Map(),
): DirectedGame[] => {
	const byTid = new Map(schools.map((school) => [school.tid, school]));
	const campus = new Map<number, number>(
		schools.map((school) => [school.tid, initialCampus.get(school.tid) ?? 0]),
	);
	const neutrals = new Map<number, number>(
		schools.map((school) => [school.tid, 0]),
	);
	const directed: DirectedGame[] = [];
	const used = new Set<string>();
	const lockedPairs = new Set<string>();

	const place = (homeTid: number, awayTid: number, neutral: boolean) => {
		directed.push({ homeTid, awayTid, neutral });
		used.add(pairKey(homeTid, awayTid));
		if (neutral) {
			neutrals.set(homeTid, (neutrals.get(homeTid) ?? 0) + 1);
			neutrals.set(awayTid, (neutrals.get(awayTid) ?? 0) + 1);
		} else {
			campus.set(homeTid, (campus.get(homeTid) ?? 0) + 1);
		}
	};

	for (const game of locked) {
		const key = pairKey(game.homeTid, game.awayTid);
		if (used.has(key)) {
			continue;
		}
		lockedPairs.add(key);
		place(game.homeTid, game.awayTid, game.neutral);
	}

	const open = edges.filter((edge) => !used.has(pairKey(edge.a, edge.b)));
	const sameConference = (edge: { a: number; b: number }) =>
		byTid.get(edge.a)?.cid === byTid.get(edge.b)?.cid;
	const conferenceTarget = (tid: number) => {
		const school = byTid.get(tid);
		if (!school) {
			return 0;
		}
		return campusConferenceHomes(
			school.abbrev,
			season,
			school.conferenceGames,
			school.neutralConference,
		);
	};
	const seasonTarget = (tid: number) => {
		const school = byTid.get(tid);
		if (!school) {
			return 0;
		}
		return campusHomeFloor(
			school.neutralConference || (neutrals.get(tid) ?? 0) > 0,
		);
	};

	const opponentsLeft = new Map<number, Set<number>>();
	const rememberEdge = (edge: { a: number; b: number }) => {
		const left = opponentsLeft.get(edge.a) ?? new Set<number>();
		const right = opponentsLeft.get(edge.b) ?? new Set<number>();
		left.add(edge.b);
		right.add(edge.a);
		opponentsLeft.set(edge.a, left);
		opponentsLeft.set(edge.b, right);
	};
	const dropEdge = (left: number, right: number) => {
		opponentsLeft.get(left)?.delete(right);
		opponentsLeft.get(right)?.delete(left);
	};
	const isNeutralEdge = (left: number, right: number) => {
		const a = byTid.get(left);
		const b = byTid.get(right);
		return (
			!!a &&
			!!b &&
			a.cid === b.cid &&
			isNeutralConferencePair(a.abbrev, b.abbrev)
		);
	};

	for (const edge of open.filter(sameConference)) {
		if (isNeutralEdge(edge.a, edge.b)) {
			const home =
				Math.abs(season) % 2 === 0
					? Math.min(edge.a, edge.b)
					: Math.max(edge.a, edge.b);
			place(home, home === edge.a ? edge.b : edge.a, true);
			continue;
		}
		rememberEdge(edge);
	}

	const claimHomes = (targetOf: (tid: number) => number) => {
		const pending = () =>
			[...opponentsLeft.values()].reduce(
				(sum, opponents) => sum + opponents.size,
				0,
			) / 2;
		let guard = pending() + 5;
		while (pending() > 0 && guard > 0) {
			guard -= 1;
			const hosts = [...opponentsLeft.keys()]
				.filter((tid) => (opponentsLeft.get(tid)?.size ?? 0) > 0)
				.sort((left, right) => {
					const deficitGap =
						deficit(targetOf(right), campus.get(right) ?? 0) -
						deficit(targetOf(left), campus.get(left) ?? 0);
					return deficitGap || left - right;
				});
			let placedOne = false;
			for (const host of hosts) {
				const opponents = [...(opponentsLeft.get(host) ?? [])].sort(
					(left, right) => {
						const gap =
							deficit(targetOf(left), campus.get(left) ?? 0) -
							deficit(targetOf(right), campus.get(right) ?? 0);
						return gap || left - right;
					},
				);
				const visitor = opponents.find(
					(tid) =>
						deficit(targetOf(tid), campus.get(tid) ?? 0) <=
						deficit(targetOf(host), campus.get(host) ?? 0),
				);
				if (!visitor) {
					continue;
				}
				place(host, visitor, false);
				dropEdge(host, visitor);
				placedOne = true;
				break;
			}
			if (!placedOne) {
				const host = hosts[0];
				const visitor = host
					? [...(opponentsLeft.get(host) ?? [])][0]
					: undefined;
				if (host === undefined || visitor === undefined) {
					break;
				}
				const home =
					deficit(targetOf(host), campus.get(host) ?? 0) >=
					deficit(targetOf(visitor), campus.get(visitor) ?? 0)
						? host
						: visitor;
				place(home, home === host ? visitor : host, false);
				dropEdge(host, visitor);
			}
		}
	};

	const flipGame = (game: DirectedGame) => {
		campus.set(game.homeTid, (campus.get(game.homeTid) ?? 0) - 1);
		campus.set(game.awayTid, (campus.get(game.awayTid) ?? 0) + 1);
		const previousHome = game.homeTid;
		game.homeTid = game.awayTid;
		game.awayTid = previousHome;
	};
	const repairFloor = (
		pool: readonly DirectedGame[],
		targetOf: (tid: number) => number,
	) => {
		let repaired = true;
		while (repaired) {
			repaired = false;
			const shortTids = schools
				.map((school) => school.tid)
				.filter((tid) => (campus.get(tid) ?? 0) < targetOf(tid));
			for (const start of shortTids) {
				const parent = new Map<number, { prev: number; game: DirectedGame }>();
				const queue: number[] = [start];
				const visited = new Set<number>([start]);
				let donor: number | undefined;
				while (queue.length > 0 && donor === undefined) {
					const current = queue.shift()!;
					for (const game of pool) {
						if (game.awayTid !== current || visited.has(game.homeTid)) {
							continue;
						}
						visited.add(game.homeTid);
						parent.set(game.homeTid, { prev: current, game });
						if ((campus.get(game.homeTid) ?? 0) > targetOf(game.homeTid)) {
							donor = game.homeTid;
							break;
						}
						queue.push(game.homeTid);
					}
				}
				if (donor !== undefined) {
					let node = donor;
					while (node !== start) {
						const step = parent.get(node)!;
						flipGame(step.game);
						node = step.prev;
					}
					repaired = true;
					break;
				}
			}
		}
	};

	claimHomes(conferenceTarget);
	const conferenceCampus = directed.filter(
		(game) =>
			!game.neutral &&
			sameConference({ a: game.homeTid, b: game.awayTid }) &&
			!lockedPairs.has(pairKey(game.homeTid, game.awayTid)),
	);
	repairFloor(conferenceCampus, conferenceTarget);
	for (const edge of open.filter((edge) => !sameConference(edge))) {
		rememberEdge(edge);
	}
	claimHomes(seasonTarget);

	const oocCampus = directed.filter(
		(game) =>
			!game.neutral &&
			!sameConference({ a: game.homeTid, b: game.awayTid }) &&
			!lockedPairs.has(pairKey(game.homeTid, game.awayTid)),
	);
	repairFloor(oocCampus, seasonTarget);
	const allUnlockedCampus = directed.filter(
		(game) =>
			!game.neutral && !lockedPairs.has(pairKey(game.homeTid, game.awayTid)),
	);
	repairFloor(allUnlockedCampus, seasonTarget);
	return directed;
};

export type WeekGame = {
	homeTid: number;
	awayTid: number;
	neutral?: boolean;
	pinnedWeek?: number;
};

// Place games onto Saturdays so a team never plays twice in one week.
// Pinned games go first. A game that does not fit steals a week by moving one
// already placed game that has somewhere else to go.
export const assignWeeks = (
	games: readonly WeekGame[],
	weekCount = 13,
):
	| { homeTid: number; awayTid: number; neutral: boolean; week: number }[]
	| undefined => {
	const ordered = [...games].sort((left, right) => {
		const pin =
			Number(right.pinnedWeek !== undefined) -
			Number(left.pinnedWeek !== undefined);
		if (pin !== 0) {
			return pin;
		}
		return pairKey(left.homeTid, left.awayTid).localeCompare(
			pairKey(right.homeTid, right.awayTid),
		);
	});
	const busy = new Map<number, Set<number>>();
	const placed: {
		homeTid: number;
		awayTid: number;
		neutral: boolean;
		week: number;
		pinned?: number;
	}[] = [];

	const mark = (tid: number, week: number, on: boolean) => {
		const weeks = busy.get(tid) ?? new Set<number>();
		if (on) {
			weeks.add(week);
		} else {
			weeks.delete(week);
		}
		busy.set(tid, weeks);
	};
	const free = (tid: number, week: number) => !busy.get(tid)?.has(week);

	const firstSharedWeek = (
		homeTid: number,
		awayTid: number,
		prefer?: number,
		avoidWeek?: number,
	) => {
		const order: number[] = [];
		if (prefer !== undefined) {
			order.push(prefer);
		}
		for (let week = 1; week <= weekCount; week++) {
			if (week !== prefer) {
				order.push(week);
			}
		}
		return order.find(
			(week) =>
				week !== avoidWeek && free(homeTid, week) && free(awayTid, week),
		);
	};

	for (const game of ordered) {
		let week = firstSharedWeek(game.homeTid, game.awayTid, game.pinnedWeek);
		if (week === undefined) {
			let repaired = false;
			for (
				let candidate = 1;
				candidate <= weekCount && !repaired;
				candidate++
			) {
				if (game.pinnedWeek !== undefined && candidate !== game.pinnedWeek) {
					continue;
				}
				const blockers = placed.filter(
					(existing) =>
						existing.week === candidate &&
						existing.pinned === undefined &&
						(existing.homeTid === game.homeTid ||
							existing.awayTid === game.homeTid ||
							existing.homeTid === game.awayTid ||
							existing.awayTid === game.awayTid),
				);
				if (blockers.length === 0 || blockers.length > 2) {
					continue;
				}
				const moves: { game: (typeof placed)[number]; next: number }[] = [];
				let ok = true;
				for (const blocker of blockers) {
					mark(blocker.homeTid, blocker.week, false);
					mark(blocker.awayTid, blocker.week, false);
				}
				for (const blocker of blockers) {
					const next = firstSharedWeek(
						blocker.homeTid,
						blocker.awayTid,
						undefined,
						candidate,
					);
					if (next === undefined) {
						ok = false;
						break;
					}
					moves.push({ game: blocker, next });
					mark(blocker.homeTid, next, true);
					mark(blocker.awayTid, next, true);
				}
				if (
					!ok ||
					!free(game.homeTid, candidate) ||
					!free(game.awayTid, candidate)
				) {
					for (const move of moves) {
						mark(move.game.homeTid, move.next, false);
						mark(move.game.awayTid, move.next, false);
					}
					for (const blocker of blockers) {
						mark(blocker.homeTid, blocker.week, true);
						mark(blocker.awayTid, blocker.week, true);
					}
					continue;
				}
				for (const move of moves) {
					move.game.week = move.next;
				}
				week = candidate;
				repaired = true;
			}
		}
		if (week === undefined) {
			return undefined;
		}
		mark(game.homeTid, week, true);
		mark(game.awayTid, week, true);
		placed.push({
			homeTid: game.homeTid,
			awayTid: game.awayTid,
			neutral: game.neutral === true,
			week,
			pinned: game.pinnedWeek,
		});
	}

	return placed.map(({ homeTid, awayTid, neutral, week }) => ({
		homeTid,
		awayTid,
		neutral,
		week,
	}));
};
