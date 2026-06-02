import { assert, describe, test } from "vitest";
import {
	computeNilPoolLimit,
	getTeamNilPoolBase,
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
