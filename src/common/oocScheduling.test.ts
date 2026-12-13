import { assert, describe, test } from "vitest";
import { makeSeededRandom } from "./random.ts";
import {
	assignWeeks,
	buyoutDue,
	buyoutFees,
	campusConferenceHomes,
	countableBowlWins,
	appearanceFeeForInvite,
	brandedWeekZero,
	evaluateOffer,
	fiveConferenceHomeYear,
	guaranteeForVisit,
	pickHawaiiVisitor,
	pickInternationalInvites,
	postGuarantee,
	schoolAcceptsWeekZero,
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

const openYear = (season: number): SeasonAvailability => ({
	season,
	signedOoc: 0,
	fcsOpponents: 0,
	roadOoc: 0,
	playsAtHawaii: false,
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

	test("a road power game is refused in a four-home year", () => {
		const left = school({ tid: 1, abbrev: "OSU", tier: "P4" });
		const right = school({ tid: 2, abbrev: "MICH", tier: "P4" });
		const roadSeason = [2026, 2027, 2028, 2029].find(
			(season) => !fiveConferenceHomeYear(right.abbrev, season, 9),
		)!;
		const result = evaluateOffer({
			user: left,
			opponent: right,
			kind: "homeAndHome",
			firstSeason: roadSeason,
			currentSeason: roadSeason,
			userHomeFirst: true,
			cpu: true,
			availability: (_tid, season) => openYear(season),
		});
		assert.strictEqual(result.ok, false);
		if (!result.ok) {
			assert.match(result.reason, /road game/);
		}
	});

	test("a richer host pays more for the same visit", () => {
		assert.strictEqual(guaranteeForVisit("P4", "G6", 95), 2100);
		assert.strictEqual(guaranteeForVisit("P4", "G6", 78), 1450);
		assert.strictEqual(guaranteeForVisit("P4", "FCS", 95), 700);
		assert.strictEqual(guaranteeForVisit("P4", "FCS", 62), 250);
		assert.strictEqual(guaranteeForVisit("G6", "FCS", 72), 450);
		assert.strictEqual(guaranteeForVisit("G6", "FCS", 50), 250);
		assert.strictEqual(guaranteeForVisit("P4", "P4", 95), 0);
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
});
