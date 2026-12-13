import { assert, describe, test } from "vitest";
import { makeSeededRandom } from "./random.ts";
import {
	assignCollegiateHomes,
	assignWeeks,
	buyoutDue,
	buyoutFees,
	campusConferenceHomes,
	countableBowlWins,
	appearanceFeeForInvite,
	brandedWeekZero,
	boardSeasons,
	defaultSeriesSeasons,
	evaluateOffer,
	hasSignableOffer,
	fiveConferenceHomeYear,
	guaranteeForVisit,
	moveSeriesSeason,
	seedSeriesDraft,
	pickHawaiiVisitor,
	pickInternationalInvites,
	postGuarantee,
	roadOocAllowed,
	schoolAcceptsWeekZero,
	twoForOneGuarantee,
	weekZeroContractAllowed,
	type OocSchool,
	type SeasonAvailability,
} from "./oocScheduling.ts";

const school = (
	overrides: Partial<OocSchool> & Pick<OocSchool, "tid" | "abbrev" | "tier">,
): OocSchool => ({
	region: overrides.abbrev,
	conference:
		overrides.tier === "P4"
			? "Big Ten"
			: overrides.tier === "G6"
				? "MAC"
				: "CAA",
	prestige: overrides.tier === "P4" ? 80 : overrides.tier === "G6" ? 70 : 20,
	stadiumCapacity: overrides.tier === "FCS" ? 4000 : 40000,
	conferenceGames: overrides.tier === "P4" ? 9 : 8,
	neutralConference: false,
	availableCash: 20000,
	...overrides,
});

const openYear = (
	season: number,
	overrides: Partial<SeasonAvailability> = {},
): SeasonAvailability => ({
	season,
	signedOoc: 0,
	fcsOpponents: 0,
	roadOoc: 0,
	neutralOoc: 0,
	playsAtHawaii: false,
	...overrides,
});

describe("oocScheduling", () => {
	test("conference homes flip between five and four", () => {
		const abbrev = "MICH";
		const even = fiveConferenceHomeYear(abbrev, 2026, 9);
		assert.strictEqual(fiveConferenceHomeYear(abbrev, 2027, 9), !even);
		assert.strictEqual(
			campusConferenceHomes("UF", 2026, 9, true),
			campusConferenceHomes("UF", 2026, 9, false) - 1,
		);
	});

	test("a power school will not visit an FCS stadium at any price", () => {
		const michigan = school({
			tid: 1,
			abbrev: "MICH",
			tier: "P4",
			availableCash: 80000,
		});
		const monmouth = school({
			tid: 2,
			abbrev: "MONM",
			tier: "FCS",
			availableCash: 5000,
		});
		const result = evaluateOffer({
			user: monmouth,
			opponent: michigan,
			kind: "twoForOne",
			firstSeason: 2026,
			currentSeason: 2026,
			cpu: false,
			availability: (_tid, season) => openYear(season),
		});
		assert.strictEqual(result.ok, false);
		if (!result.ok) {
			assert.match(result.reason, /FCS stadium/);
		}
	});

	test("road cap allows two road games for MAC and one in a P4 four-home year", () => {
		const osu = school({
			tid: 1,
			abbrev: "OSU",
			tier: "P4",
			prestige: 95,
			stadiumCapacity: 102780,
		});
		const toledo = school({
			tid: 2,
			abbrev: "TOL",
			tier: "G6",
			prestige: 65,
			stadiumCapacity: 26000,
			conferenceGames: 8,
		});
		assert.strictEqual(roadOocAllowed(toledo, 2027, false, 0), 2);
		assert.strictEqual(roadOocAllowed(toledo, 2027, false, 1), 2);

		// A MAC school with one road game already signed can still sign a two-for-one.
		const macOffer = evaluateOffer({
			user: toledo,
			opponent: osu,
			kind: "twoForOne",
			firstSeason: 2027,
			currentSeason: 2027,
			cpu: false,
			availability: (tid, season) =>
				tid === toledo.tid && season === 2027
					? openYear(season, { signedOoc: 1, roadOoc: 1 })
					: openYear(season),
		});
		assert.strictEqual(macOffer.ok, true);

		// In a four-home P4 year, a single road game is allowed and a second is refused.
		const mich = school({ tid: 3, abbrev: "MICH", tier: "P4" });
		const fourHomeSeason = [2026, 2027, 2028, 2029].find(
			(season) => !fiveConferenceHomeYear(mich.abbrev, season, 9),
		)!;
		assert.strictEqual(roadOocAllowed(mich, fourHomeSeason, false, 0), 1);

		const refused = evaluateOffer({
			user: osu,
			opponent: mich,
			kind: "homeAndHome",
			firstSeason: fourHomeSeason,
			currentSeason: fourHomeSeason,
			userHomeFirst: true,
			cpu: true,
			availability: (tid, season) =>
				tid === mich.tid && season === fourHomeSeason
					? openYear(season, { signedOoc: 1, roadOoc: 1 })
					: openYear(season),
		});
		assert.strictEqual(refused.ok, false);
		if (!refused.ok) {
			assert.match(refused.reason, /already has its road game/);
		}

		// When the cap is literally 0, the refusal says there is no road date that year.
		const noRoadDate = evaluateOffer({
			user: osu,
			opponent: mich,
			kind: "homeAndHome",
			firstSeason: fourHomeSeason,
			currentSeason: fourHomeSeason,
			userHomeFirst: true,
			cpu: false,
			availability: (tid, season) =>
				tid === mich.tid && season === fourHomeSeason
					? openYear(season, { signedOoc: 2, neutralOoc: 2 })
					: openYear(season),
		});
		assert.strictEqual(noRoadDate.ok, false);
		if (!noRoadDate.ok) {
			assert.match(noRoadDate.reason, /no road date/);
		}
	});

	test("guarantees vary by host prestige, host stadium, visitor prestige, and tier pair", () => {
		const bigHost = school({
			tid: 1,
			abbrev: "OSU",
			tier: "P4",
			prestige: 90,
			stadiumCapacity: 102000,
		});
		const smallHost = school({
			tid: 2,
			abbrev: "WAKE",
			tier: "P4",
			prestige: 90,
			stadiumCapacity: 31500,
		});
		const strongG6 = school({
			tid: 3,
			abbrev: "BSU",
			tier: "G6",
			prestige: 70,
			stadiumCapacity: 36000,
		});
		const weakG6 = school({
			tid: 4,
			abbrev: "AKR",
			tier: "G6",
			prestige: 35,
			stadiumCapacity: 25000,
		});
		const peerP4 = school({
			tid: 5,
			abbrev: "MICH",
			tier: "P4",
			prestige: 88,
			stadiumCapacity: 107000,
		});
		const fcs = school({
			tid: 6,
			abbrev: "MONM",
			tier: "FCS",
			prestige: 30,
			stadiumCapacity: 5000,
		});

		// Bigger stadium pays more than a smaller stadium at the same prestige.
		assert.isAbove(
			guaranteeForVisit(bigHost, strongG6),
			guaranteeForVisit(smallHost, strongG6),
		);
		// Same host pays a stronger visitor more than a weaker visitor.
		assert.isAbove(
			guaranteeForVisit(bigHost, strongG6),
			guaranteeForVisit(bigHost, weakG6),
		);
		// Same-tier one-offs are paid, not $0.
		assert.isAbove(guaranteeForVisit(bigHost, peerP4), 0);
		assert.isAbove(guaranteeForVisit(strongG6, weakG6), 0);
		assert.isAbove(guaranteeForVisit(fcs, fcs), 0);
	});

	test("two-for-one discounts the two big-school legs, keeps return at 0, and shifts return year", () => {
		const osu = school({
			tid: 1,
			abbrev: "OSU",
			tier: "P4",
			prestige: 94,
			stadiumCapacity: 102780,
		});
		const toledo = school({
			tid: 2,
			abbrev: "TOL",
			tier: "G6",
			prestige: 66,
			stadiumCapacity: 26000,
			conferenceGames: 8,
		});

		const standard = evaluateOffer({
			user: toledo,
			opponent: osu,
			kind: "twoForOne",
			firstSeason: 2027,
			currentSeason: 2027,
			cpu: false,
			availability: (_tid, season) => openYear(season),
		});
		assert.strictEqual(standard.ok, true);
		if (standard.ok) {
			const buy = guaranteeForVisit(osu, toledo);
			const expected = twoForOneGuarantee(osu, toledo);
			assert.isBelow(expected, buy);
			assert.strictEqual(standard.legs[0]!.home.tid, osu.tid);
			assert.strictEqual(standard.legs[0]!.guarantee, expected);
			assert.strictEqual(standard.legs[1]!.home.tid, toledo.tid);
			assert.strictEqual(standard.legs[1]!.guarantee, 0);
			assert.strictEqual(standard.legs[2]!.home.tid, osu.tid);
			assert.strictEqual(standard.legs[2]!.guarantee, expected);
		}

		// When Toledo already used both 2027 road dates, the return shifts to 2027.
		const shifted = evaluateOffer({
			user: toledo,
			opponent: osu,
			kind: "twoForOne",
			firstSeason: 2027,
			currentSeason: 2027,
			cpu: false,
			availability: (tid, season) =>
				tid === toledo.tid && season === 2027
					? openYear(season, { signedOoc: 2, roadOoc: 2 })
					: openYear(season),
		});
		assert.strictEqual(shifted.ok, true);
		if (shifted.ok) {
			assert.strictEqual(shifted.legs[0]!.home.tid, toledo.tid);
			assert.strictEqual(shifted.legs[0]!.guarantee, 0);
			assert.strictEqual(shifted.legs[1]!.home.tid, osu.tid);
			assert.strictEqual(shifted.legs[2]!.home.tid, osu.tid);
		}

		// Home-and-home stays $0 on both legs.
		const hah = evaluateOffer({
			user: toledo,
			opponent: osu,
			kind: "homeAndHome",
			firstSeason: 2027,
			currentSeason: 2027,
			userHomeFirst: true,
			cpu: false,
			availability: (_tid, season) => openYear(season),
		});
		assert.strictEqual(hah.ok, true);
		if (hah.ok) {
			assert.strictEqual(hah.legs[0]!.guarantee, 0);
			assert.strictEqual(hah.legs[0]!.season, 2027);
			assert.strictEqual(hah.legs[1]!.guarantee, 0);
			assert.strictEqual(hah.legs[1]!.season, 2028);
		}
	});

	test("home-and-home and two-for-one years can skip seasons", () => {
		const osu = school({
			tid: 1,
			abbrev: "OSU",
			tier: "P4",
			prestige: 94,
			stadiumCapacity: 102780,
		});
		const toledo = school({
			tid: 2,
			abbrev: "TOL",
			tier: "G6",
			prestige: 66,
			stadiumCapacity: 26000,
			conferenceGames: 8,
		});
		const open = (_tid: number, season: number) => openYear(season);

		const hah = evaluateOffer({
			user: toledo,
			opponent: osu,
			kind: "homeAndHome",
			firstSeason: 2027,
			currentSeason: 2027,
			userHomeFirst: true,
			seasons: [2030, 2027],
			cpu: false,
			availability: open,
		});
		assert.strictEqual(hah.ok, true);
		if (hah.ok) {
			assert.deepStrictEqual(
				hah.legs.map((leg) => [leg.season, leg.home.abbrev, leg.guarantee]),
				[
					[2030, "TOL", 0],
					[2027, "OSU", 0],
				],
			);
		}

		const series = evaluateOffer({
			user: toledo,
			opponent: osu,
			kind: "twoForOne",
			firstSeason: 2027,
			currentSeason: 2027,
			seasons: [2027, 2031, 2029],
			twoForOneReturnIndex: 1,
			cpu: false,
			availability: open,
		});
		assert.strictEqual(series.ok, true);
		if (series.ok) {
			assert.deepStrictEqual(
				series.legs.map((leg) => [
					leg.season,
					leg.home.abbrev,
					leg.guarantee > 0,
				]),
				[
					[2027, "OSU", true],
					[2031, "TOL", false],
					[2029, "OSU", true],
				],
			);
		}

		const duplicate = evaluateOffer({
			user: toledo,
			opponent: osu,
			kind: "homeAndHome",
			firstSeason: 2027,
			currentSeason: 2027,
			seasons: [2028, 2028],
			cpu: false,
			availability: open,
		});
		assert.strictEqual(duplicate.ok, false);
		if (!duplicate.ok) {
			assert.match(duplicate.reason, /own season/);
		}

		const outside = evaluateOffer({
			user: toledo,
			opponent: osu,
			kind: "twoForOne",
			firstSeason: 2027,
			currentSeason: 2027,
			seasons: [2027, 2029, 2040],
			twoForOneReturnIndex: 1,
			cpu: false,
			availability: open,
		});
		assert.strictEqual(outside.ok, false);
		if (!outside.ok) {
			assert.match(outside.reason, /scheduling window/);
		}

		// A locked return stays put when Toledo cannot travel in 2027.
		const locked = evaluateOffer({
			user: toledo,
			opponent: osu,
			kind: "twoForOne",
			firstSeason: 2027,
			currentSeason: 2027,
			seasons: [2027, 2028, 2029],
			twoForOneReturnIndex: 1,
			cpu: false,
			availability: (tid, season) =>
				tid === toledo.tid && season === 2027
					? openYear(season, { signedOoc: 2, roadOoc: 2 })
					: openYear(season),
		});
		assert.strictEqual(locked.ok, false);

		const flexible = evaluateOffer({
			user: toledo,
			opponent: osu,
			kind: "twoForOne",
			firstSeason: 2027,
			currentSeason: 2027,
			seasons: [2027, 2028, 2029],
			cpu: false,
			availability: (tid, season) =>
				tid === toledo.tid && season === 2027
					? openYear(season, { signedOoc: 2, roadOoc: 2 })
					: openYear(season),
		});
		assert.strictEqual(flexible.ok, true);
		if (flexible.ok) {
			const returnLeg = flexible.legs.find(
				(leg) => leg.home.tid === toledo.tid,
			);
			assert.strictEqual(returnLeg?.season, 2027);
		}
	});

	test("series years start at the opened season and stay on the board", () => {
		const board = boardSeasons(2026);
		assert.deepStrictEqual(
			board,
			[2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033],
		);
		assert.deepStrictEqual(defaultSeriesSeasons(2026, 2, board), [2026, 2027]);
		assert.deepStrictEqual(
			defaultSeriesSeasons(2032, 3, board),
			[2031, 2032, 2033],
		);
		assert.deepStrictEqual(
			moveSeriesSeason([2026, 2028, 2030], 2, 2026),
			[2030, 2028, 2026],
		);

		const toledo = school({
			tid: 2,
			abbrev: "TOL",
			tier: "G6",
			prestige: 66,
			stadiumCapacity: 26000,
			conferenceGames: 8,
		});
		const osu = school({
			tid: 1,
			abbrev: "OSU",
			tier: "P4",
			prestige: 94,
			stadiumCapacity: 102780,
		});
		const draft = seedSeriesDraft({
			user: toledo,
			opponent: osu,
			anchor: 2033,
			currentSeason: 2026,
			availability: (_tid, season) => openYear(season),
		});
		assert.strictEqual(draft.homeAndHome.userSeason, 2033);
		assert.strictEqual(draft.homeAndHome.opponentSeason, 2032);
		assert.deepStrictEqual(
			[...draft.twoForOne.paid, draft.twoForOne.returnSeason].sort(),
			[2031, 2032, 2033],
		);
	});

	test("neutral site uses guaranteeForVisit for the designated home", () => {
		const osu = school({
			tid: 1,
			abbrev: "OSU",
			tier: "P4",
			prestige: 94,
			stadiumCapacity: 102780,
		});
		const toledo = school({
			tid: 2,
			abbrev: "TOL",
			tier: "G6",
			prestige: 64,
			stadiumCapacity: 26000,
			conferenceGames: 8,
		});

		const yourDate = evaluateOffer({
			user: toledo,
			opponent: osu,
			kind: "neutral",
			firstSeason: 2027,
			currentSeason: 2027,
			designatedHomeTid: toledo.tid,
			cpu: false,
			availability: (_tid, season) => openYear(season),
		});
		const theirDate = evaluateOffer({
			user: toledo,
			opponent: osu,
			kind: "neutral",
			firstSeason: 2027,
			currentSeason: 2027,
			designatedHomeTid: osu.tid,
			cpu: false,
			availability: (_tid, season) => openYear(season),
		});
		assert.strictEqual(yourDate.ok, true);
		assert.strictEqual(theirDate.ok, true);
		if (yourDate.ok && theirDate.ok) {
			assert.strictEqual(
				yourDate.legs[0]!.guarantee,
				guaranteeForVisit(toledo, osu),
			);
			assert.strictEqual(
				theirDate.legs[0]!.guarantee,
				guaranteeForVisit(osu, toledo),
			);
			assert.isAbove(yourDate.legs[0]!.guarantee, 0);
			assert.isAbove(theirDate.legs[0]!.guarantee, 0);
		}
	});

	test("assignCollegiateHomes repairs a team under the 6-home floor by flipping an OOC road game", () => {
		const schools = [
			{
				tid: 1,
				abbrev: "A",
				cid: 0,
				conferenceGames: 0,
				neutralConference: false,
			},
			{
				tid: 2,
				abbrev: "B",
				cid: 1,
				conferenceGames: 0,
				neutralConference: false,
			},
			{
				tid: 3,
				abbrev: "C",
				cid: 2,
				conferenceGames: 0,
				neutralConference: false,
			},
			{
				tid: 4,
				abbrev: "D",
				cid: 3,
				conferenceGames: 0,
				neutralConference: false,
			},
		];
		// Lock 5 campus homes for team 2 and 1 campus home for team 1, leaving an unlocked edge 1-2.
		// Team 1 has 5 locked homes (via synthetic extra locked opponents 10..14) and team 2 has 7.
		const extra = [10, 11, 12, 13, 14, 15, 16].map((tid) => ({
			tid,
			abbrev: `X${tid}`,
			cid: tid,
			conferenceGames: 0,
			neutralConference: false,
		}));
		const locked = [
			// Team 1 gets 5 locked homes (under floor of 6)
			{ homeTid: 1, awayTid: 10, neutral: false },
			{ homeTid: 1, awayTid: 11, neutral: false },
			{ homeTid: 1, awayTid: 12, neutral: false },
			{ homeTid: 1, awayTid: 13, neutral: false },
			{ homeTid: 1, awayTid: 14, neutral: false },
			// Team 2 gets 7 locked homes (over floor of 6)
			{ homeTid: 2, awayTid: 10, neutral: false },
			{ homeTid: 2, awayTid: 11, neutral: false },
			{ homeTid: 2, awayTid: 12, neutral: false },
			{ homeTid: 2, awayTid: 13, neutral: false },
			{ homeTid: 2, awayTid: 14, neutral: false },
			{ homeTid: 2, awayTid: 15, neutral: false },
			{ homeTid: 2, awayTid: 16, neutral: false },
		];
		const edges = [
			...locked.map((g) => ({ a: g.homeTid, b: g.awayTid })),
			{ a: 1, b: 2 },
		];
		const directed = assignCollegiateHomes(
			edges,
			[...schools, ...extra],
			2027,
			locked,
		);
		const game12 = directed.find(
			(g) =>
				(g.homeTid === 1 && g.awayTid === 2) ||
				(g.homeTid === 2 && g.awayTid === 1),
		);
		assert.ok(game12);
		assert.strictEqual(game12!.homeTid, 1);
	});

	test("a short guarantee is refused", () => {
		const host = school({
			tid: 1,
			abbrev: "MICH",
			tier: "P4",
			availableCash: 100,
		});
		const guest = school({ tid: 2, abbrev: "TOL", tier: "G6", prestige: 40 });
		const result = evaluateOffer({
			user: host,
			opponent: guest,
			kind: "buy",
			firstSeason: 2026,
			currentSeason: 2026,
			userHomeFirst: true,
			cpu: false,
			availability: (_tid, season) => openYear(season),
		});
		assert.strictEqual(result.ok, false);
		if (!result.ok) {
			assert.match(result.reason, /guarantee/);
		}
	});

	test("one scholarship FCS win counts and a second one does not", () => {
		const wins = countableBowlWins([
			...Array.from({ length: 5 }, () => ({
				won: true,
				opponentTier: "P4" as const,
				opponentConference: "Big Ten",
				opponentAbbrev: "OSU",
			})),
			{
				won: true,
				opponentTier: "FCS" as const,
				opponentConference: "CAA",
				opponentAbbrev: "MONM",
			},
			{
				won: true,
				opponentTier: "FCS" as const,
				opponentConference: "CAA",
				opponentAbbrev: "DEL",
			},
			{
				won: true,
				opponentTier: "FCS" as const,
				opponentConference: "Ivy League",
				opponentAbbrev: "YALE",
			},
			{
				won: true,
				opponentTier: "FCS" as const,
				opponentConference: "Patriot",
				opponentAbbrev: "GTWN",
			},
		]);
		assert.strictEqual(wins, 6);
	});

	test("buyout fees and cash lines", () => {
		assert.deepStrictEqual(buyoutFees(0), {
			withinTwoYears: 500,
			withinOneYear: 1000,
		});
		assert.deepStrictEqual(buyoutFees(1500), {
			withinTwoYears: 750,
			withinOneYear: 1500,
		});
		const contract = {
			season: 2027,
			buyoutWithinOneYear: 1000,
			buyoutWithinTwoYears: 500,
		};
		assert.strictEqual(buyoutDue(contract, 2026), 1000);
		assert.strictEqual(buyoutDue(contract, 2025), 500);
		const home = { cash: 2000, expenses: { guarantee: 0 } };
		const away = { cash: 100, revenues: { guarantee: 0 } };
		postGuarantee(home, away, 1500);
		assert.strictEqual(home.cash, 500);
		assert.strictEqual(home.expenses.guarantee, 1500);
		assert.strictEqual(away.cash, 1600);
		assert.strictEqual(away.revenues.guarantee, 1500);
	});

	test("weeks never double-book a team", () => {
		const placed = assignWeeks([
			{ homeTid: 1, awayTid: 2, pinnedWeek: 13 },
			{ homeTid: 1, awayTid: 3 },
			{ homeTid: 2, awayTid: 3 },
		]);
		assert.ok(placed);
		const seen = new Map<number, Set<number>>();
		for (const game of placed ?? []) {
			for (const tid of [game.homeTid, game.awayTid]) {
				const weeks = seen.get(tid) ?? new Set<number>();
				assert.strictEqual(weeks.has(game.week), false);
				weeks.add(game.week);
				seen.set(tid, weeks);
			}
		}
		assert.strictEqual(
			placed?.find((game) => game.homeTid === 1 && game.awayTid === 2)?.week,
			13,
		);
	});

	test("appearance fee stays in the large-guarantee band", () => {
		assert.strictEqual(appearanceFeeForInvite(40, 40), 800);
		assert.strictEqual(appearanceFeeForInvite(90, 90), 2100);
		const mid = appearanceFeeForInvite(70, 60);
		assert.ok(mid >= 800 && mid <= 2100);
		assert.strictEqual(mid % 50, 0);
	});

	test("week 0 allows Hawaii at home and a neutral international invite", () => {
		assert.strictEqual(
			weekZeroContractAllowed(
				{
					week: 0,
					site: "campus",
					buyoutWithinOneYear: 1000,
					buyoutWithinTwoYears: 500,
				},
				"HAW",
			),
			true,
		);
		assert.strictEqual(
			weekZeroContractAllowed(
				{
					week: 0,
					site: "campus",
					buyoutWithinOneYear: 0,
					buyoutWithinTwoYears: 0,
				},
				"OSU",
			),
			false,
		);
		assert.strictEqual(
			weekZeroContractAllowed(
				{
					week: 0,
					site: "neutral",
					internationalSite: "Dublin",
					appearanceFee: 1500,
					buyoutWithinOneYear: 0,
					buyoutWithinTwoYears: 0,
				},
				"OSU",
			),
			true,
		);
		assert.strictEqual(
			weekZeroContractAllowed(
				{
					week: 0,
					site: "neutral",
					buyoutWithinOneYear: 0,
					buyoutWithinTwoYears: 0,
				},
				"OSU",
			),
			false,
		);
	});

	test("a school can pass on a week 0 invite", () => {
		assert.strictEqual(
			schoolAcceptsWeekZero(90, () => 0),
			true,
		);
		assert.strictEqual(
			schoolAcceptsWeekZero(40, () => 0.99),
			false,
		);
	});

	test("dublin and london keep the current classic names", () => {
		assert.deepStrictEqual(brandedWeekZero({ internationalSite: "Dublin" }), {
			name: "Aer Lingus College Football Classic",
			place: "Aviva Stadium, Dublin",
		});
		assert.deepStrictEqual(
			brandedWeekZero({ eventName: "Union Jack Classic" }),
			{
				name: "Union Jack Classic",
				place: "Wembley Stadium, London",
			},
		);
	});

	test("the hawaii visitor is the first school that did not pass", () => {
		const schools = [
			{
				tid: 1,
				abbrev: "YALE",
				conference: "Ivy League",
				tier: "FCS" as const,
			},
			{ tid: 2, abbrev: "NDSU", conference: "MVFC", tier: "FCS" as const },
			{ tid: 3, abbrev: "MONT", conference: "Big Sky", tier: "FCS" as const },
		];
		assert.strictEqual(pickHawaiiVisitor(schools, new Set())?.abbrev, "MONT");
		assert.strictEqual(
			pickHawaiiVisitor(schools, new Set([3]))?.abbrev,
			"NDSU",
		);
	});

	test("international invites are branded classics the user can still answer", () => {
		const schools = [
			{ tid: 1, conference: "SEC", tier: "P4" as const, prestige: 90 },
			{ tid: 2, conference: "Big Ten", tier: "P4" as const, prestige: 85 },
			{ tid: 3, conference: "MAC", tier: "G6" as const, prestige: 50 },
			{ tid: 4, conference: "MAC", tier: "G6" as const, prestige: 48 },
			{ tid: 5, conference: "CAA", tier: "FCS" as const, prestige: 20 },
			{ tid: 6, conference: "Big 12", tier: "P4" as const, prestige: 80 },
		];
		const excluded = new Set([4]);
		const options = {
			userTid: 2,
			autoDecideUser: false,
			random: makeSeededRandom(2026),
		};
		const first = pickInternationalInvites(schools, excluded, options);
		const again = pickInternationalInvites(schools, excluded, {
			...options,
			random: makeSeededRandom(2026),
		});
		assert.deepStrictEqual(first, again);
		assert.ok(first.length === 1 || first.length === 2);
		const used = new Set<number>();
		const events = new Set<string>();
		for (const invite of first) {
			assert.ok(!excluded.has(invite.homeTid));
			assert.ok(!excluded.has(invite.awayTid));
			assert.notStrictEqual(invite.homeTid, 5);
			assert.notStrictEqual(invite.awayTid, 5);
			assert.ok(!used.has(invite.homeTid));
			assert.ok(!used.has(invite.awayTid));
			used.add(invite.homeTid);
			used.add(invite.awayTid);
			const home = schools.find((school) => school.tid === invite.homeTid);
			const away = schools.find((school) => school.tid === invite.awayTid);
			assert.notStrictEqual(home?.conference, away?.conference);
			assert.ok(
				invite.event.name === "Aer Lingus College Football Classic" ||
					invite.event.name === "Union Jack Classic",
			);
			assert.ok(!events.has(invite.event.id));
			events.add(invite.event.id);
			assert.ok(invite.appearanceFee >= 800 && invite.appearanceFee <= 2100);
			if (invite.homeTid === 2 || invite.awayTid === 2) {
				assert.strictEqual(invite.offeredToUser, true);
			}
		}
		const passed = pickInternationalInvites(schools, excluded, {
			autoDecideUser: true,
			random: () => 0.99,
		});
		assert.deepStrictEqual(passed, []);
		const locked = pickInternationalInvites(
			[
				{ tid: 1, conference: "SEC", tier: "P4" as const, prestige: 90 },
				{ tid: 2, conference: "Big Ten", tier: "P4" as const, prestige: 85 },
				{ tid: 3, conference: "Big 12", tier: "P4" as const, prestige: 80 },
				{ tid: 4, conference: "MAC", tier: "G6" as const, prestige: 40 },
			],
			new Set(),
			{
				userTid: 2,
				autoDecideUser: false,
				random: () => 0,
			},
		);
		assert.strictEqual(locked.length, 2);
		assert.strictEqual(locked[0]?.event.id, "aer-lingus");
		assert.strictEqual(locked[0]?.homeTid, 1);
		assert.strictEqual(locked[0]?.awayTid, 2);
		assert.strictEqual(locked[0]?.offeredToUser, true);
		assert.strictEqual(locked[1]?.event.id, "union-jack");
		assert.strictEqual(locked[1]?.offeredToUser, false);
	});

	test("available opponents are schools with a series you can sign", () => {
		const user = school({ tid: 1, abbrev: "TOL", tier: "G6" });
		const open = school({ tid: 2, abbrev: "USU", tier: "G6" });
		const full = school({ tid: 3, abbrev: "UTEP", tier: "G6" });
		const availability = (tid: number, season: number) =>
			openYear(season, tid === full.tid ? { signedOoc: 4 } : {});
		assert.strictEqual(
			hasSignableOffer({
				user,
				opponent: open,
				firstSeason: 2028,
				currentSeason: 2028,
				availability,
			}),
			true,
		);
		assert.strictEqual(
			hasSignableOffer({
				user,
				opponent: full,
				firstSeason: 2028,
				currentSeason: 2028,
				availability,
			}),
			false,
		);
	});
});
