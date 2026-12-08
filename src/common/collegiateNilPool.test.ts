import { assert, describe, test } from "vitest";
import {
	computeNilPoolLimit,
	getTeamNilPoolBase,
	getTeamNilPoolLimit,
} from "./collegiateNilPool.ts";

describe("computeNilPoolLimit", () => {
	test("keeps Texas football in a high-budget range at default prestige", () => {
		const nilPoolLimit = computeNilPoolLimit({
			nilPoolBase: 40_000,
			prestige: 50,
			alumniWealth: 80,
			boosterStrength: 0,
		});

		assert(nilPoolLimit > 35_000);
		assert(nilPoolLimit < 50_000);
	});

	test("uses New Mexico State's Sideline football spend", () => {
		assert.strictEqual(
			getTeamNilPoolBase(
				{
					region: "New Mexico State",
					collegiateTier: "G6",
				},
				"football",
			),
			4_500,
		);
	});

	test("boosts next-season pool for a Boise-style breakout season", () => {
		const normal = computeNilPoolLimit({
			nilPoolBase: 5_000,
			prestige: 55,
			alumniWealth: 55,
			boosterStrength: 0,
		});
		const boosted = computeNilPoolLimit({
			nilPoolBase: 5_000,
			prestige: 55,
			alumniWealth: 55,
			boosterStrength: 40,
		});

		assert(boosted > normal);
	});

	test("keeps service academies at a $0 pool even when a season row says otherwise", () => {
		assert.strictEqual(
			getTeamNilPoolBase(
				{ region: "Air Force", collegiateTier: "G6" },
				"football",
			),
			0,
		);
		assert.strictEqual(
			getTeamNilPoolLimit(
				{ region: "Navy", collegiateTier: "G6" },
				{
					nilPoolBase: 20000,
					nilPoolLimit: 30000,
					prestige: 90,
					alumniWealth: 90,
					boosterStrength: 80,
				},
			),
			0,
		);
		assert.strictEqual(getTeamNilPoolLimit({ region: "Army" }), 0);
	});

	test("gives Ivy League schools FCS-tier NIL pool fallback", () => {
		assert.strictEqual(
			getTeamNilPoolBase({
				region: "Unmatched Ivy",
				collegiateTier: "FCS",
			}),
			1000,
		);
	});
});
