import { assert, test } from "vitest";
import {
	compressCampusOvr,
	getCollegiateDraftStock,
	getProductionScore,
	shouldDeclareEarly,
	translateCollegeToPro,
} from "./collegeToProRatings.ts";

const ratings = (overrides: Record<string, number | string> = {}) => ({
	ovr: 90,
	pot: 92,
	pos: "QB",
	hgt: 70,
	spd: 50,
	stre: 50,
	endu: 60,
	thv: 85,
	thp: 80,
	tha: 85,
	...overrides,
});

test("campus 90 compresses well below NFL 90", () => {
	const compressed = compressCampusOvr(90);
	assert.ok(compressed < 80);
	assert.ok(compressed > 60);
});

test("P4 90 is a better pro prospect than G6 90", () => {
	const player = {
		born: { year: 2004 },
		proCeiling: 78,
		ratings: [ratings()],
		stats: [{ season: 2025, gp: 12, pssTD: 30, pssYds: 3500 }],
	};
	const p4 = translateCollegeToPro(player, { season: 2025, tier: "P4" });
	const g6 = translateCollegeToPro(player, { season: 2025, tier: "G6" });
	assert.ok(p4.proOvr > g6.proOvr);
	assert.ok(p4.proOvr < 90);
});

test("trait-loud EDGE keeps more than a compiler QB", () => {
	const edge = translateCollegeToPro(
		{
			born: { year: 2004 },
			proCeiling: 82,
			ratings: [
				ratings({
					pos: "DL",
					ovr: 88,
					hgt: 85,
					spd: 80,
					stre: 85,
					prs: 70,
				}),
			],
			stats: [{ season: 2025, gp: 12, defSk: 10, defTck: 40 }],
		},
		{ season: 2025, tier: "P4" },
	);
	const compiler = translateCollegeToPro(
		{
			born: { year: 2003 },
			proCeiling: 62,
			ratings: [
				ratings({
					pos: "QB",
					ovr: 88,
					hgt: 55,
					spd: 40,
					stre: 45,
					thp: 55,
					thv: 90,
					tha: 88,
				}),
			],
			stats: [{ season: 2025, gp: 12, pssTD: 40, pssYds: 4500 }],
		},
		{ season: 2025, tier: "G6" },
	);
	assert.ok(edge.proOvr > compiler.proOvr);
});

test("Heisman is a bonus, not a new ceiling", () => {
	const base = {
		born: { year: 2004 },
		proCeiling: 70,
		ratings: [ratings({ ovr: 92, pos: "RB", spd: 80 })],
		stats: [{ season: 2025, gp: 12, rusYds: 1800, rusTD: 20 }],
	};
	const without = translateCollegeToPro(base, { season: 2025, tier: "G6" });
	const withAward = translateCollegeToPro(
		{
			...base,
			awards: [{ type: "Heisman" }],
		},
		{ season: 2025, tier: "G6" },
	);
	assert.ok(withAward.proOvr > without.proOvr);
	assert.ok(withAward.proOvr - without.proOvr <= 6);
	assert.ok(withAward.proPot <= 76);
});

test("G6 production scores lower than the same box score in the P4", () => {
	const stats = [{ season: 2025, gp: 12, rusYds: 1800, rusTD: 20 }];
	const p4 = getProductionScore("RB", stats, "P4");
	const g6 = getProductionScore("RB", stats, "G6");
	assert.ok(p4 > g6);
});

test("declare helpers use the pro grade", () => {
	assert.ok(getCollegiateDraftStock(72, 80, 21) >= 70);
	assert.ok(shouldDeclareEarly(75, () => 0));
	assert.equal(
		shouldDeclareEarly(50, () => 0),
		false,
	);
});
