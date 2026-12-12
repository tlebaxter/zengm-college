import { assert, test } from "vitest";
import {
	NFL_CAMP_STOCK_FLOOR,
	PRO_FOOTBALL_DRAFT_PICKS,
	clearsNflCamp,
	compressCampusOvr,
	declareProbability,
	getCollegiateDraftStock,
	getProductionScore,
	proFootballRookieDeal,
	projectCollegiateDraftSlots,
	translateCollegeToPro,
} from "./collegeToProRatings.ts";

const ratings = (overrides: Record<string, number | string> = {}) => ({
	ovr: 90,
	pot: 92,
	pos: "QB",
	hgt: 60,
	spd: 60,
	stre: 60,
	endu: 60,
	thv: 80,
	thp: 60,
	tha: 80,
	...overrides,
});

test("campus 90 compresses well below NFL 90", () => {
	const compressed = compressCampusOvr(90);
	assert.ok(compressed < 80);
	assert.ok(compressed > 60);
});

test("no production keeps a campus 90 well under 55", () => {
	const translated = translateCollegeToPro(
		{
			born: { year: 2004 },
			collegiateClass: "Sr",
			pid: 1,
			proCeiling: 80,
			ratings: [ratings()],
		},
		{ season: 2025, tier: "P4" },
	);
	assert.ok(translated.proOvr < 55);
});

test("a peak season and a high ceiling raise the grade without reaching 90", () => {
	const player = {
		born: { year: 2004 },
		collegiateClass: "Sr" as const,
		pid: 1,
		proCeiling: 82,
		ratings: [ratings()],
	};
	const bare = translateCollegeToPro(player, { season: 2025, tier: "P4" });
	const produced = translateCollegeToPro(
		{
			...player,
			stats: [{ season: 2025, gp: 12, pssTD: 40, pssYds: 4500 }],
		},
		{ season: 2025, tier: "P4" },
	);
	assert.ok(produced.proOvr > bare.proOvr + 10);
	assert.ok(produced.proOvr < 90);
	assert.ok((produced.ratings.tha as number) > (bare.ratings.tha as number));
});

test("the same pid and season always get the same luck", () => {
	const player = {
		born: { year: 2004 },
		collegiateClass: "Jr" as const,
		pid: 7,
		proCeiling: 78,
		ratings: [ratings()],
		stats: [{ season: 2025, gp: 12, pssTD: 30, pssYds: 3500 }],
	};
	const first = translateCollegeToPro(player, { season: 2025, tier: "P4" });
	const second = translateCollegeToPro(player, { season: 2025, tier: "P4" });
	assert.equal(first.proOvr, second.proOvr);
	assert.equal(first.ratings.tha, second.ratings.tha);
});

test("P4 production scores higher than the same box score in the G6", () => {
	const stats = [{ season: 2025, gp: 12, rusYds: 1800, rusTD: 20 }];
	const p4 = getProductionScore("RB", stats, "P4");
	const g6 = getProductionScore("RB", stats, "G6");
	assert.ok(p4 > g6);
});

test("ordinary seasons stay under the best year", () => {
	const season = { gp: 12, rusYds: 700, rusTD: 4 };
	const oneYear = getProductionScore("RB", [{ ...season, season: 2025 }], "P4");
	const career = getProductionScore(
		"RB",
		[
			{ ...season, season: 2023 },
			{ ...season, season: 2024 },
			{ ...season, season: 2025 },
		],
		"P4",
	);
	assert.ok(career > oneYear);
	assert.ok(career <= oneYear / 0.75 + 1e-6);
});

test("a career of peak seasons outscores one peak year", () => {
	const season = { gp: 12, rusYds: 1800, rusTD: 20 };
	const oneYear = getProductionScore("RB", [{ ...season, season: 2025 }], "P4");
	const career = getProductionScore(
		"RB",
		[
			{ ...season, season: 2023 },
			{ ...season, season: 2024 },
			{ ...season, season: 2025 },
		],
		"P4",
	);
	assert.ok(career > oneYear);
	assert.ok(career <= 100);
});

test("a down recent year scores below a player whose best year is the current one", () => {
	const peak = { gp: 12, rusYds: 1800, rusTD: 20 };
	const quiet = { gp: 8, rusYds: 200, rusTD: 1 };
	const peakedNow = getProductionScore(
		"RB",
		[
			{ ...quiet, season: 2024 },
			{ ...peak, season: 2025 },
		],
		"P4",
	);
	const peakedEarlier = getProductionScore(
		"RB",
		[
			{ ...peak, season: 2024 },
			{ ...quiet, season: 2025 },
		],
		"P4",
	);
	assert.ok(peakedNow > peakedEarlier);
});

test("Heisman adds to the production grade", () => {
	const base = {
		born: { year: 2004 },
		collegiateClass: "Sr" as const,
		pid: 3,
		proCeiling: 80,
		ratings: [ratings({ ovr: 88, pos: "RB", spd: 70 })],
		stats: [{ season: 2025, gp: 12, rusYds: 1800, rusTD: 20 }],
	};
	const without = translateCollegeToPro(base, { season: 2025, tier: "P4" });
	const withAward = translateCollegeToPro(
		{ ...base, awards: [{ type: "Heisman" }] },
		{ season: 2025, tier: "P4" },
	);
	assert.ok(withAward.proOvr > without.proOvr);
	assert.ok(withAward.proOvr < 90);
});

const campAge = (bornYear: number, season: number) => season - bornYear;

test("a low-ceiling backup with no production does not clear an NFL camp", () => {
	const season = 2025;
	const player = {
		born: { year: 2001 },
		collegiateClass: "Grad" as const,
		pid: 11,
		proCeiling: 42,
		ratings: [ratings({ ovr: 52, pos: "WR", hgt: 40, spd: 40, stre: 40 })],
	};
	const translated = translateCollegeToPro(player, { season, tier: "P4" });
	assert.equal(
		clearsNflCamp(translated, campAge(player.born.year, season)),
		false,
	);
});

test("a high ceiling with no production still clears an NFL camp", () => {
	const season = 2025;
	const player = {
		born: { year: 2001 },
		collegiateClass: "Sr" as const,
		pid: 12,
		proCeiling: 80,
		ratings: [ratings({ ovr: 55, pos: "WR", hgt: 48, spd: 48, stre: 48 })],
	};
	const translated = translateCollegeToPro(player, { season, tier: "P4" });
	const age = campAge(player.born.year, season);
	assert.ok(
		getCollegiateDraftStock(translated.proOvr, translated.proPot, age) <
			NFL_CAMP_STOCK_FLOOR,
	);
	assert.equal(clearsNflCamp(translated, age), true);
});

test("ordinary traits and a high production score still clear an NFL camp", () => {
	const season = 2025;
	const player = {
		born: { year: 2002 },
		collegiateClass: "Sr" as const,
		pid: 13,
		proCeiling: 64,
		ratings: [ratings({ ovr: 70, pos: "RB", hgt: 45, spd: 45, stre: 45 })],
		stats: [{ season: 2025, gp: 12, rusYds: 1600, rusTD: 16 }],
	};
	const translated = translateCollegeToPro(player, { season, tier: "P4" });
	assert.ok(translated.production >= 60);
	assert.equal(
		clearsNflCamp(translated, campAge(player.born.year, season)),
		true,
	);
});

test("a bottom-ceiling stat compiler does not clear an NFL camp", () => {
	const season = 2025;
	const player = {
		born: { year: 2001 },
		collegiateClass: "Grad" as const,
		pid: 14,
		proCeiling: 40,
		ratings: [ratings({ ovr: 60, pos: "RB", hgt: 35, spd: 35, stre: 35 })],
		stats: [{ season: 2025, gp: 12, rusYds: 1800, rusTD: 20 }],
	};
	const translated = translateCollegeToPro(player, { season, tier: "P4" });
	assert.equal(
		clearsNflCamp(translated, campAge(player.born.year, season)),
		false,
	);
});

test("a quiet campus 90 with a high ceiling still clears an NFL camp", () => {
	const season = 2025;
	const player = {
		born: { year: 2004 },
		collegiateClass: "Sr" as const,
		pid: 1,
		proCeiling: 80,
		ratings: [ratings()],
	};
	const translated = translateCollegeToPro(player, { season, tier: "P4" });
	assert.equal(
		clearsNflCamp(translated, campAge(player.born.year, season)),
		true,
	);
});

test("a first-round deal usually beats NIL and a minimum deal does not", () => {
	assert.ok(declareProbability(proFootballRookieDeal(1), 6000) >= 0.9);
	assert.equal(declareProbability(proFootballRookieDeal(200), 9000), 0);
	assert.equal(declareProbability(0, 100), 0);
});

test("the same grade is a top pick in a short class and undrafted behind a full class", () => {
	const prospect = {
		mustLeave: false,
		nilAsk: 1000,
		pid: 500,
		stock: 70,
	};
	const shortClass = projectCollegiateDraftSlots([prospect]);
	assert.equal(shortClass[0]!.pick, 1);

	const fullClass = projectCollegiateDraftSlots([
		...Array.from({ length: PRO_FOOTBALL_DRAFT_PICKS }, (_, index) => ({
			mustLeave: true,
			nilAsk: 0,
			pid: index + 1,
			stock: 90,
		})),
		prospect,
	]);
	const buried = fullClass.find((row) => row.pid === 500);
	assert.ok(buried);
	assert.ok(buried.pick > PRO_FOOTBALL_DRAFT_PICKS);
	assert.equal(proFootballRookieDeal(buried.pick), 0);
});

test("two juniors can project different picks when other declarants are uncertain", () => {
	const crowd = Array.from({ length: 12 }, (_, index) => ({
		mustLeave: false,
		nilAsk: 100,
		pid: index + 1,
		stock: 85,
	}));
	const first = projectCollegiateDraftSlots([
		...crowd,
		{ mustLeave: false, nilAsk: 1000, pid: 500, stock: 40 },
		{ mustLeave: false, nilAsk: 1000, pid: 900, stock: 40 },
	]);
	const again = projectCollegiateDraftSlots([
		...crowd,
		{ mustLeave: false, nilAsk: 1000, pid: 500, stock: 40 },
		{ mustLeave: false, nilAsk: 1000, pid: 900, stock: 40 },
	]);
	assert.deepEqual(
		first.map((row) => row.pick),
		again.map((row) => row.pick),
	);
	const a = first.find((row) => row.pid === 500);
	const b = first.find((row) => row.pid === 900);
	assert.ok(a && b);
	assert.notEqual(a.pick, b.pick);
});
