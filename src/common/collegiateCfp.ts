import {
	CELEBRATION_BOWL,
	CFP_FIRST_ROUND_DATE,
	CFP_SECOND_ROUND_DATE,
	FBS_BOWLS_2026,
	bowlClaimsLegacy,
	BOWL_WEEK_ORDER,
	closestCfpSite,
	getCfpRotation,
	isPac12LegacyRegion,
	sidePools,
	type BowlDefinition,
	type BowlPool,
	type CfpBowlId,
	type DatedCfpSite,
} from "./collegiateBowls2026.ts";

export const P4_CONFERENCES = ["SEC", "Big Ten", "ACC", "Big 12"] as const;

export const G6_BID_CONFERENCES = [
	"American",
	"C-USA",
	"MAC",
	"Mountain West",
	"Pac-12",
	"Sun Belt",
] as const;

const G6_CONFERENCE_SET = new Set<string>(G6_BID_CONFERENCES);
const P4_CONFERENCE_SET = new Set<string>(P4_CONFERENCES);

export type CfpAutoBid = "p4" | "g6" | "atLarge";

export type CfpCandidate = {
	tid: number;
	cid: number;
	region: string;
	conference: string;
	won: number;
	lost: number;
	tied: number;
	/** Lower is better. This is the selection-committee order. */
	rank: number;
	confChampion: boolean;
	lat: number;
	lon: number;
};

export type CfpSeed = {
	tid: number;
	cid: number;
	region: string;
	conference: string;
	won: number;
	lost: number;
	tied: number;
	seed: number;
	autoBid: CfpAutoBid;
	lat: number;
	lon: number;
};

export const buildCfpField = (
	teams: CfpCandidate[],
	powerChampionTids: ReadonlySet<number>,
	conferenceTiers?: ReadonlyMap<string, "P4" | "G6" | "FCS">,
): CfpSeed[] => {
	const ranked = [...teams].sort((a, b) => a.rank - b.rank || a.tid - b.tid);
	const chosen = new Set<number>();
	const autoBid = new Map<number, CfpAutoBid>();

	const powerConferences: string[] = conferenceTiers
		? [...conferenceTiers.entries()]
				.filter(([name, tier]) => tier === "P4" && name !== "FBS Independents")
				.map(([name]) => name)
		: [...P4_CONFERENCES];
	const g6Set = conferenceTiers
		? new Set(
				[...conferenceTiers.entries()]
					.filter(
						([name, tier]) => tier === "G6" && name !== "FBS Independents",
					)
					.map(([name]) => name),
			)
		: G6_CONFERENCE_SET;

	for (const conference of powerConferences) {
		const champ = ranked.find(
			(team) =>
				team.conference === conference && powerChampionTids.has(team.tid),
		);
		if (champ && !chosen.has(champ.tid)) {
			chosen.add(champ.tid);
			autoBid.set(champ.tid, "p4");
		}
	}

	const groupOfSix = ranked.find(
		(team) => g6Set.has(team.conference) && !chosen.has(team.tid),
	);
	if (groupOfSix) {
		chosen.add(groupOfSix.tid);
		autoBid.set(groupOfSix.tid, "g6");
	}

	for (const team of ranked) {
		if (chosen.size >= 24) {
			break;
		}
		if (!chosen.has(team.tid)) {
			chosen.add(team.tid);
			autoBid.set(team.tid, "atLarge");
		}
	}

	return ranked
		.filter((team) => chosen.has(team.tid))
		.slice(0, 24)
		.map((team, index) => ({
			tid: team.tid,
			cid: team.cid,
			region: team.region,
			conference: team.conference,
			won: team.won,
			lost: team.lost,
			tied: team.tied,
			seed: index + 1,
			autoBid: autoBid.get(team.tid) ?? "atLarge",
			lat: team.lat,
			lon: team.lon,
		}));
};

/** Higher seed hosts. Winner of pair i plays SECOND_ROUND_HOME_SEEDS[i]. */
export const FIRST_ROUND_PAIRS: readonly (readonly [number, number])[] = [
	[16, 17],
	[9, 24],
	[12, 21],
	[13, 20],
	[11, 22],
	[14, 19],
	[10, 23],
	[15, 18],
];

export const SECOND_ROUND_HOME_SEEDS: readonly number[] = [
	1, 8, 5, 4, 6, 3, 7, 2,
];

/** Second-round game indexes. Slot 0 is the No. 1 seed's side of the bracket. */
export const QUARTERFINAL_PAIRS: readonly (readonly [number, number])[] = [
	[0, 1],
	[3, 2],
	[4, 5],
	[6, 7],
];

/** Quarterfinal indexes. Game 0 is the No. 1 seed's semifinal. */
export const SEMIFINAL_PAIRS: readonly (readonly [number, number])[] = [
	[0, 1],
	[2, 3],
];

/** Which top-four seed's bowl is played in each quarterfinal slot. */
export const QUARTERFINAL_SLOT_SEED: readonly (1 | 2 | 3 | 4)[] = [1, 4, 3, 2];

export type BracketTeam = {
	tid: number;
	cid: number;
	seed: number;
};

export type BracketGame = {
	home: BracketTeam;
	away: BracketTeam;
	name: string;
	city?: string;
	dateLabel: string;
	postseasonOrder: number;
	neutralSite: boolean;
	bowlId?: string;
};

const teamBySeed = (field: CfpSeed[]) => {
	const bySeed = new Map<number, CfpSeed>();
	for (const team of field) {
		bySeed.set(team.seed, team);
	}
	return bySeed;
};

const toBracketTeam = (team: CfpSeed): BracketTeam => ({
	tid: team.tid,
	cid: team.cid,
	seed: team.seed,
});

export const buildFirstRound = (field: CfpSeed[]): BracketGame[] => {
	const bySeed = teamBySeed(field);
	const games: BracketGame[] = [];
	for (const [homeSeed, awaySeed] of FIRST_ROUND_PAIRS) {
		const home = bySeed.get(homeSeed);
		const away = bySeed.get(awaySeed);
		if (!home || !away) {
			continue;
		}
		games.push({
			home: toBracketTeam(home),
			away: toBracketTeam(away),
			name: "CFP first round",
			dateLabel: CFP_FIRST_ROUND_DATE.dateLabel,
			postseasonOrder: CFP_FIRST_ROUND_DATE.order,
			neutralSite: false,
		});
	}
	return games;
};

export const higherSeedHome = (
	first: BracketTeam,
	second: BracketTeam,
): [BracketTeam, BracketTeam] =>
	first.seed < second.seed ? [first, second] : [second, first];

export type QuarterfinalBySeed = [string, string, string, string];

export type CfpPathAssignment = {
	quarterfinalBySeed: QuarterfinalBySeed;
	semifinalForSeed1: string;
	semifinalOther: string;
	awaitingSeed?: 1 | 2 | 3;
};

const emptyPaths = (): CfpPathAssignment => ({
	quarterfinalBySeed: ["", "", "", ""],
	semifinalForSeed1: "",
	semifinalOther: "",
});

const seedTeam = (field: CfpSeed[], seed: number) =>
	field.find((team) => team.seed === seed);

export const assignCfpBowlPaths = (
	field: CfpSeed[],
	season: number,
	userSeed?: number,
): CfpPathAssignment => {
	const rotation = getCfpRotation(season);
	let remainingQuarterfinals = [...rotation.quarterfinals];
	let remainingSemifinals = [...rotation.semifinals];
	const assigned = emptyPaths();

	const takeQuarterfinal = (seed: number) => {
		const team = seedTeam(field, seed);
		const site = closestCfpSite(
			{ lat: team?.lat ?? 0, lon: team?.lon ?? 0 },
			remainingQuarterfinals,
		);
		remainingQuarterfinals = remainingQuarterfinals.filter(
			(candidate) => candidate.id !== site.id,
		);
		assigned.quarterfinalBySeed[seed - 1] = site.id;
	};

	for (const seed of [1, 2, 3] as const) {
		if (userSeed === seed) {
			assigned.awaitingSeed = seed;
			return assigned;
		}
		takeQuarterfinal(seed);
		if (seed === 1) {
			const team = seedTeam(field, 1);
			const site = closestCfpSite(
				{ lat: team?.lat ?? 0, lon: team?.lon ?? 0 },
				remainingSemifinals,
			);
			assigned.semifinalForSeed1 = site.id;
			assigned.semifinalOther =
				remainingSemifinals.find((candidate) => candidate.id !== site.id)?.id ??
				"";
			remainingSemifinals = [];
		}
	}

	const last = remainingQuarterfinals[0];
	if (last) {
		assigned.quarterfinalBySeed[3] = last.id;
	}
	return assigned;
};

export const applyCfpUserPick = (
	field: CfpSeed[],
	season: number,
	current: CfpPathAssignment,
	pick: { seed: 1 | 2 | 3; quarterfinalId: CfpBowlId; semifinalId?: CfpBowlId },
): CfpPathAssignment => {
	const rotation = getCfpRotation(season);
	const taken = new Set(current.quarterfinalBySeed.filter((id) => id !== ""));
	if (taken.has(pick.quarterfinalId)) {
		throw new Error("That quarterfinal bowl is already taken");
	}
	if (!rotation.quarterfinals.some((site) => site.id === pick.quarterfinalId)) {
		throw new Error("That bowl is not a quarterfinal site this season");
	}

	const next: CfpPathAssignment = {
		quarterfinalBySeed: [...current.quarterfinalBySeed] as QuarterfinalBySeed,
		semifinalForSeed1: current.semifinalForSeed1,
		semifinalOther: current.semifinalOther,
	};
	next.quarterfinalBySeed[pick.seed - 1] = pick.quarterfinalId;

	if (pick.seed === 1) {
		if (!pick.semifinalId) {
			throw new Error("The No. 1 seed picks a semifinal bowl");
		}
		const other = rotation.semifinals.find(
			(site) => site.id !== pick.semifinalId,
		);
		if (
			!rotation.semifinals.some((site) => site.id === pick.semifinalId) ||
			!other
		) {
			throw new Error("That bowl is not a semifinal site this season");
		}
		next.semifinalForSeed1 = pick.semifinalId;
		next.semifinalOther = other.id;
	}

	const userAlreadyPicked = pick.seed;
	const resume = assignCfpBowlPaths(field, season, undefined);
	// Computer picks for seeds the user did not take, using the bowls still open.
	const openQuarterfinals = rotation.quarterfinals.filter(
		(site) => !next.quarterfinalBySeed.includes(site.id),
	);
	for (const seed of [1, 2, 3] as const) {
		if (seed === userAlreadyPicked || next.quarterfinalBySeed[seed - 1]) {
			continue;
		}
		const team = seedTeam(field, seed);
		const site = closestCfpSite(
			{ lat: team?.lat ?? 0, lon: team?.lon ?? 0 },
			openQuarterfinals,
		);
		const index = openQuarterfinals.findIndex(
			(candidate) => candidate.id === site.id,
		);
		if (index >= 0) {
			openQuarterfinals.splice(index, 1);
		}
		next.quarterfinalBySeed[seed - 1] = site.id;
	}
	const last = openQuarterfinals[0];
	if (last && !next.quarterfinalBySeed[3]) {
		next.quarterfinalBySeed[3] = last.id;
	}
	if (!next.semifinalForSeed1) {
		next.semifinalForSeed1 = resume.semifinalForSeed1;
		next.semifinalOther = resume.semifinalOther;
	}
	return next;
};

export const cfpSiteById = (
	season: number,
	id: string,
	round: "quarterfinal" | "semifinal",
): DatedCfpSite | undefined => {
	const rotation = getCfpRotation(season);
	const sites =
		round === "quarterfinal" ? rotation.quarterfinals : rotation.semifinals;
	return sites.find((site) => site.id === id);
};

export const buildSecondRound = (
	field: CfpSeed[],
	firstRoundWinners: BracketTeam[],
): BracketGame[] => {
	const bySeed = teamBySeed(field);
	return SECOND_ROUND_HOME_SEEDS.flatMap((homeSeed, index) => {
		const home = bySeed.get(homeSeed);
		const away = firstRoundWinners[index];
		if (!home || !away) {
			return [];
		}
		return [
			{
				home: toBracketTeam(home),
				away,
				name: "CFP second round",
				dateLabel: CFP_SECOND_ROUND_DATE.dateLabel,
				postseasonOrder: CFP_SECOND_ROUND_DATE.order,
				neutralSite: false,
			},
		];
	});
};

const earliestKnownOrder = (
	orders: readonly (number | undefined)[],
	fallback: number,
) => {
	let earliest = fallback;
	let found = false;
	for (const order of orders) {
		if (order === undefined) {
			continue;
		}
		if (!found || order < earliest) {
			earliest = order;
			found = true;
		}
	}
	return earliest;
};

export const buildQuarterfinals = (
	season: number,
	paths: CfpPathAssignment,
	secondRoundWinners: BracketTeam[],
): BracketGame[] => {
	// One sim week for the round. Cards still show each site's own date.
	const postseasonOrder = earliestKnownOrder(
		paths.quarterfinalBySeed.map(
			(id) => cfpSiteById(season, id, "quarterfinal")?.order,
		),
		CFP_SECOND_ROUND_DATE.order + 1,
	);
	return QUARTERFINAL_PAIRS.flatMap(([firstIndex, secondIndex], slot) => {
		const first = secondRoundWinners[firstIndex];
		const second = secondRoundWinners[secondIndex];
		if (!first || !second) {
			return [];
		}
		const seed = QUARTERFINAL_SLOT_SEED[slot]!;
		const site = cfpSiteById(
			season,
			paths.quarterfinalBySeed[seed - 1] ?? "",
			"quarterfinal",
		);
		const [home, away] = higherSeedHome(first, second);
		return [
			{
				home,
				away,
				name: site?.name ?? "CFP quarterfinal",
				city: site?.city,
				dateLabel: site?.dateLabel ?? "TBD",
				postseasonOrder,
				neutralSite: true,
				...(site ? { bowlId: site.id } : {}),
			},
		];
	});
};

export const buildSemifinals = (
	season: number,
	paths: CfpPathAssignment,
	quarterfinalWinners: BracketTeam[],
): BracketGame[] => {
	const sites = [
		cfpSiteById(season, paths.semifinalForSeed1, "semifinal"),
		cfpSiteById(season, paths.semifinalOther, "semifinal"),
	];
	const postseasonOrder = earliestKnownOrder(
		sites.map((site) => site?.order),
		1400,
	);
	return SEMIFINAL_PAIRS.flatMap(([firstIndex, secondIndex], slot) => {
		const first = quarterfinalWinners[firstIndex];
		const second = quarterfinalWinners[secondIndex];
		if (!first || !second) {
			return [];
		}
		const site = sites[slot];
		const [home, away] = higherSeedHome(first, second);
		return [
			{
				home,
				away,
				name: site?.name ?? "CFP semifinal",
				city: site?.city,
				dateLabel: site?.dateLabel ?? "TBD",
				postseasonOrder,
				neutralSite: true,
				...(site ? { bowlId: site.id } : {}),
			},
		];
	});
};

export const buildChampionship = (
	season: number,
	semifinalWinners: BracketTeam[],
): BracketGame[] => {
	const first = semifinalWinners[0];
	const second = semifinalWinners[1];
	if (!first || !second) {
		return [];
	}
	const site = getCfpRotation(season).championship;
	const [home, away] = higherSeedHome(first, second);
	return [
		{
			home,
			away,
			name: site.name,
			city: site.city,
			dateLabel: site.dateLabel,
			postseasonOrder: site.order,
			neutralSite: true,
		},
	];
};

const campusRound = (games: BracketGame[], name: string): BracketGame[] =>
	games.map((game) => ({
		home: game.home,
		away: game.away,
		name,
		dateLabel: game.dateLabel,
		postseasonOrder: game.postseasonOrder,
		neutralSite: false,
	}));

const fcsField = (teams: readonly { tid: number; cid: number }[]): CfpSeed[] =>
	teams.slice(0, 24).map((team, index) => ({
		tid: team.tid,
		cid: team.cid,
		region: "",
		conference: "",
		won: 0,
		lost: 0,
		tied: 0,
		seed: index + 1,
		autoBid: "atLarge",
		lat: 0,
		lon: 0,
	}));

/** FCS uses the CFP pairings and plays every round on campus. */
export const buildFcsFirstRound = (
	teams: readonly { tid: number; cid: number }[],
): BracketGame[] =>
	campusRound(buildFirstRound(fcsField(teams)), "FCS first round");

export const buildFcsSecondRound = (
	field: CfpSeed[],
	firstRoundWinners: BracketTeam[],
): BracketGame[] =>
	campusRound(buildSecondRound(field, firstRoundWinners), "FCS second round");

const campusKnockout = (
	pairs: readonly (readonly [number, number])[],
	winners: BracketTeam[],
	name: string,
	postseasonOrder: number,
): BracketGame[] =>
	pairs.flatMap(([firstIndex, secondIndex]) => {
		const first = winners[firstIndex];
		const second = winners[secondIndex];
		if (!first || !second) {
			return [];
		}
		const [home, away] = higherSeedHome(first, second);
		return [
			{
				home,
				away,
				name,
				dateLabel: "",
				postseasonOrder,
				neutralSite: false,
			},
		];
	});

export const buildFcsQuarterfinals = (
	secondRoundWinners: BracketTeam[],
): BracketGame[] =>
	campusKnockout(
		QUARTERFINAL_PAIRS,
		secondRoundWinners,
		"FCS quarterfinal",
		CFP_SECOND_ROUND_DATE.order + 1,
	);

export const buildFcsSemifinals = (
	quarterfinalWinners: BracketTeam[],
): BracketGame[] =>
	campusKnockout(SEMIFINAL_PAIRS, quarterfinalWinners, "FCS semifinal", 1400);

export const buildFcsChampionship = (
	semifinalWinners: BracketTeam[],
): BracketGame[] => {
	const first = semifinalWinners[0];
	const second = semifinalWinners[1];
	if (!first || !second) {
		return [];
	}
	const [home, away] = higherSeedHome(first, second);
	const site = { order: 1500 };
	return [
		{
			home,
			away,
			name: "FCS championship",
			dateLabel: "",
			postseasonOrder: site.order,
			neutralSite: false,
		},
	];
};

export const fcsSeedsFromTeams = (
	teams: readonly { tid: number; cid: number }[],
): CfpSeed[] => fcsField(teams);

export type BracketBoardGame = {
	home: { seed: number; tid: number; won: number };
	away?: { seed: number; tid: number; won: number };
};

export const bracketBoardOutcome = (series: readonly BracketBoardGame[][]) => {
	const eliminated = new Set<number>();
	const roundWinners: { round: number; index: number; seed: number }[] = [];
	let championSeed: number | undefined;
	for (const [round, games] of series.entries()) {
		for (const [index, game] of games.entries()) {
			if (!game.away) {
				continue;
			}
			const homeWon = game.home.won >= 1;
			const awayWon = game.away.won >= 1;
			if (!homeWon && !awayWon) {
				continue;
			}
			const winner = homeWon ? game.home : game.away;
			const loser = homeWon ? game.away : game.home;
			eliminated.add(loser.seed);
			roundWinners.push({ round, index, seed: winner.seed });
			if (round === series.length - 1 && games.length === 1) {
				championSeed = winner.seed;
			}
		}
	}
	if (championSeed !== undefined) {
		eliminated.delete(championSeed);
	}
	return {
		eliminatedSeeds: [...eliminated],
		roundWinners,
		championSeed,
	};
};

export const earliestOrderForRound = (
	round: number,
	season: number,
	paths: CfpPathAssignment,
): number | undefined => {
	if (round === 0) {
		return CFP_FIRST_ROUND_DATE.order;
	}
	if (round === 1) {
		return CFP_SECOND_ROUND_DATE.order;
	}
	if (round === 2) {
		const orders = paths.quarterfinalBySeed
			.map((id) => cfpSiteById(season, id, "quarterfinal")?.order)
			.filter((order): order is number => order !== undefined);
		return orders.length > 0 ? Math.min(...orders) : undefined;
	}
	if (round === 3) {
		const orders = [paths.semifinalForSeed1, paths.semifinalOther]
			.map((id) => cfpSiteById(season, id, "semifinal")?.order)
			.filter((order): order is number => order !== undefined);
		return orders.length > 0 ? Math.min(...orders) : undefined;
	}
	if (round === 4) {
		return getCfpRotation(season).championship.order;
	}
	return undefined;
};

export type PostseasonDayChoice =
	| { action: "schedule"; order: number }
	| { action: "advance"; order: number }
	| { action: "done" };

export const choosePostseasonDay = (input: {
	currentRoundComplete: boolean;
	isLastRound: boolean;
	nextRoundOrder?: number;
	pendingOrders: number[];
}): PostseasonDayChoice => {
	const orders = [...input.pendingOrders];
	if (
		input.currentRoundComplete &&
		!input.isLastRound &&
		input.nextRoundOrder !== undefined
	) {
		orders.push(input.nextRoundOrder);
	}
	if (orders.length === 0) {
		return { action: "done" };
	}
	const order = Math.min(...orders);
	if (
		input.currentRoundComplete &&
		!input.isLastRound &&
		input.nextRoundOrder === order
	) {
		return { action: "advance", order };
	}
	return { action: "schedule", order };
};

export type AssignableBowlTeam = {
	tid: number;
	cid: number;
	region: string;
	conference: string;
	won: number;
	lost: number;
	tied: number;
	rank: number;
	tier: "P4" | "G6" | "FCS";
};

export type AssignedBowl = {
	id: string;
	name: string;
	city: string;
	dateLabel: string;
	postseasonOrder: number;
	payout: number;
	tieIn: string;
	homeTid: number;
	awayTid: number;
	homeCid: number;
	awayCid: number;
	celebration: boolean;
};

const BOWL_CONFERENCES = [
	"SEC",
	"Big Ten",
	"ACC",
	"Big 12",
	"American",
	"C-USA",
	"MAC",
	"Mountain West",
	"Pac-12",
	"Sun Belt",
	"MEAC",
	"SWAC",
] as const;

const isNotreDame = (team: AssignableBowlTeam) => team.region === "Notre Dame";
const isUConn = (team: AssignableBowlTeam) => team.region === "UConn";

const conferenceOf = (team: AssignableBowlTeam) =>
	BOWL_CONFERENCES.find((name) => name === team.conference);

export const PAC12_LEGACY_EXPIRY_SEASON = 2031;

const poolMatches = (
	team: AssignableBowlTeam,
	pool: BowlPool,
	season?: number,
) => {
	if (pool.legacy) {
		if (season !== undefined && season > PAC12_LEGACY_EXPIRY_SEASON) {
			return team.tier === "P4";
		}
		return isPac12LegacyRegion(team.region);
	}
	if (pool.anyGroupOfSix) {
		return team.tier === "G6" || isUConn(team);
	}
	const conference = conferenceOf(team);
	if (conference && pool.conferences?.includes(conference)) {
		return true;
	}
	if (
		pool.notreDame &&
		isNotreDame(team) &&
		pool.conferences?.includes("ACC")
	) {
		return true;
	}
	if (
		isUConn(team) &&
		pool.conferences?.some((name) => G6_CONFERENCE_SET.has(name))
	) {
		return true;
	}
	// Fallback for newly chartered or renamed conferences matching the bowl pool's tier.
	if (!conference && pool.conferences && pool.conferences.length > 0) {
		const poolIsP4 = pool.conferences.some((c) => P4_CONFERENCE_SET.has(c));
		const poolIsG6 = pool.conferences.some((c) => G6_CONFERENCE_SET.has(c));
		if (poolIsP4 && team.tier === "P4") {
			return true;
		}
		if (poolIsG6 && team.tier === "G6") {
			return true;
		}
	}
	return false;
};

const bestTeam = (
	teams: AssignableBowlTeam[],
	taken: Set<number>,
	predicate: (team: AssignableBowlTeam) => boolean,
	avoidConference?: string,
) => {
	const available = teams.filter(
		(team) => !taken.has(team.tid) && predicate(team),
	);
	if (avoidConference) {
		const different = available.filter(
			(team) => team.conference !== avoidConference,
		);
		if (different.length > 0) {
			return different[0];
		}
	}
	return available[0];
};

const legacySideStillOpen = (
	bowls: BowlDefinition[],
	filledBowlIds: Set<string>,
) =>
	bowls.some(
		(definition) =>
			!filledBowlIds.has(definition.id) && bowlClaimsLegacy(definition),
	);

const pickSide = (
	definition: BowlDefinition,
	sideIndex: 0 | 1,
	season: number,
	teams: AssignableBowlTeam[],
	taken: Set<number>,
	holdLegacy: boolean,
	avoidConference?: string,
	winsNeeded = 6,
) => {
	const side = definition.sides[sideIndex];
	const pools = [...sidePools(side, season), ...(side.backup ?? [])];
	const eligible = (pool: BowlPool) => (team: AssignableBowlTeam) =>
		team.won >= winsNeeded &&
		poolMatches(team, pool, season) &&
		!(
			holdLegacy &&
			season <= PAC12_LEGACY_EXPIRY_SEASON &&
			isPac12LegacyRegion(team.region) &&
			!pool.legacy
		);
	for (const pool of pools) {
		const team = bestTeam(teams, taken, eligible(pool), avoidConference);
		if (team) {
			return team;
		}
	}
	return undefined;
};

export const assignCollegiateBowls = (input: {
	teams: AssignableBowlTeam[];
	season: number;
	playoffTids: ReadonlySet<number>;
	bowls?: BowlDefinition[];
}): { bowls: AssignedBowl[]; leftOutTids: number[] } => {
	const catalog = [...(input.bowls ?? FBS_BOWLS_2026)].sort(
		(a, b) => b.payout - a.payout || a.name.localeCompare(b.name),
	);
	const available = [...input.teams]
		.filter((team) => team.tier !== "FCS" && !input.playoffTids.has(team.tid))
		.sort((a, b) => a.rank - b.rank || a.tid - b.tid);
	const taken = new Set<number>();
	const assigned: AssignedBowl[] = [];
	const filledBowlIds = new Set<string>();

	for (const definition of catalog) {
		const holdLegacy = legacySideStillOpen(catalog, filledBowlIds);
		const holdForSide = (sideIndex: 0 | 1) =>
			holdLegacy &&
			!definition.sides[sideIndex].primary.some((pool) => pool.legacy);
		const home = pickSide(
			definition,
			0,
			input.season,
			available,
			taken,
			holdForSide(0),
		);
		if (home) {
			taken.add(home.tid);
		}
		const away = pickSide(
			definition,
			1,
			input.season,
			available,
			taken,
			holdForSide(1),
			home?.conference,
		);
		if (home) {
			taken.delete(home.tid);
		}
		if (!home || !away) {
			continue;
		}
		taken.add(home.tid);
		taken.add(away.tid);
		filledBowlIds.add(definition.id);
		assigned.push({
			id: definition.id,
			name: definition.name,
			city: definition.city,
			dateLabel: definition.dateLabel,
			postseasonOrder: BOWL_WEEK_ORDER,
			payout: definition.payout,
			tieIn: definition.tieIn,
			homeTid: home.tid,
			awayTid: away.tid,
			homeCid: home.cid,
			awayCid: away.cid,
			celebration: false,
		});
	}

	// Second pass: a side that missed its pool takes the best remaining 6-win team,
	// then a 5-win team only when the slot would otherwise stay empty.
	for (const definition of catalog) {
		if (filledBowlIds.has(definition.id)) {
			continue;
		}
		const fill = (winsNeeded: number) => {
			const home = available.find(
				(team) => !taken.has(team.tid) && team.won >= winsNeeded,
			);
			if (!home) {
				return undefined;
			}
			taken.add(home.tid);
			const away =
				available.find(
					(team) =>
						!taken.has(team.tid) &&
						team.won >= winsNeeded &&
						team.conference !== home.conference,
				) ??
				available.find(
					(team) => !taken.has(team.tid) && team.won >= winsNeeded,
				);
			taken.delete(home.tid);
			if (!away) {
				return undefined;
			}
			return { home, away };
		};
		const pair = fill(6) ?? fill(5);
		if (!pair) {
			continue;
		}
		taken.add(pair.home.tid);
		taken.add(pair.away.tid);
		filledBowlIds.add(definition.id);
		assigned.push({
			id: definition.id,
			name: definition.name,
			city: definition.city,
			dateLabel: definition.dateLabel,
			postseasonOrder: BOWL_WEEK_ORDER,
			payout: definition.payout,
			tieIn: definition.tieIn,
			homeTid: pair.home.tid,
			awayTid: pair.away.tid,
			homeCid: pair.home.cid,
			awayCid: pair.away.cid,
			celebration: false,
		});
	}

	const leftOutTids = available
		.filter((team) => team.won >= 6 && !taken.has(team.tid))
		.map((team) => team.tid);

	return { bowls: assigned, leftOutTids };
};

export const assignCelebrationBowl = (
	teams: AssignableBowlTeam[],
): AssignedBowl | undefined => {
	const ranked = [...teams].sort((a, b) => a.rank - b.rank || a.tid - b.tid);
	const meac = ranked.find((team) => team.conference === "MEAC");
	const swac = ranked.find((team) => team.conference === "SWAC");
	if (!meac || !swac) {
		return undefined;
	}
	return {
		id: CELEBRATION_BOWL.id,
		name: CELEBRATION_BOWL.name,
		city: CELEBRATION_BOWL.city,
		dateLabel: CELEBRATION_BOWL.dateLabel,
		postseasonOrder: BOWL_WEEK_ORDER,
		payout: CELEBRATION_BOWL.payout,
		tieIn: CELEBRATION_BOWL.tieIn,
		homeTid: meac.tid,
		awayTid: swac.tid,
		homeCid: meac.cid,
		awayCid: swac.cid,
		celebration: true,
	};
};

export type SelectionCardRef =
	| { kind: "seed"; seed: number }
	| { kind: "path"; seed: 1 | 2 | 3 | 4 }
	| { kind: "bowl"; bowlIndex: number }
	| { kind: "leftOut" };

export const buildSelectionCards = (input: {
	seedCount: number;
	bowlCount: number;
	hasLeftOut: boolean;
}): SelectionCardRef[] => {
	const cards: SelectionCardRef[] = [];
	for (let seed = input.seedCount; seed >= 1; seed--) {
		cards.push({ kind: "seed", seed });
	}
	for (const seed of [1, 2, 3, 4] as const) {
		if (seed <= input.seedCount) {
			cards.push({ kind: "path", seed });
		}
	}
	for (let bowlIndex = 0; bowlIndex < input.bowlCount; bowlIndex++) {
		cards.push({ kind: "bowl", bowlIndex });
	}
	if (input.hasLeftOut) {
		cards.push({ kind: "leftOut" });
	}
	return cards;
};

export const firstRoundOpponentSeed = (seed: number) => {
	for (const [homeSeed, awaySeed] of FIRST_ROUND_PAIRS) {
		if (seed === homeSeed) {
			return { opponentSeed: awaySeed, hosts: true };
		}
		if (seed === awaySeed) {
			return { opponentSeed: homeSeed, hosts: false };
		}
	}
	return undefined;
};

export const isGroupOfSixConference = (conference: string) =>
	G6_CONFERENCE_SET.has(conference);

export const isPowerConference = (conference: string) =>
	P4_CONFERENCE_SET.has(conference);
