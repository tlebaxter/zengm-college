import { assert, describe, test } from "vitest";
import {
	getCollegiateNilPaidSlotCount,
	getCollegiateNilTinyPoolPaidLimit,
	getCollegiateSchoolPaidSlotCount,
	isCollegiateNilProspect,
} from "./collegiateNilPaidDepth.ts";

describe("getCollegiateNilPaidSlotCount", () => {
	test("pays a P4 two-deep at the $15M band", () => {
		assert.strictEqual(getCollegiateNilPaidSlotCount("QB", 15000), 2);
		assert.strictEqual(getCollegiateNilPaidSlotCount("OL", 15000), 9);
		assert.strictEqual(getCollegiateNilPaidSlotCount("K", 15000), 0);
	});

	test("pays past the two-deep at Texas-level pools", () => {
		assert.strictEqual(getCollegiateNilPaidSlotCount("QB", 40000), 4);
		assert.strictEqual(getCollegiateNilPaidSlotCount("OL", 40000), 13);
		assert.strictEqual(getCollegiateNilPaidSlotCount("WR", 40000), 10);
		assert.strictEqual(getCollegiateNilPaidSlotCount("K", 40000), 1);
	});

	test("interpolates mid-P4 pools between two-deep and rich depth", () => {
		const indianaOl = getCollegiateNilPaidSlotCount("OL", 21000);
		assert(indianaOl > 9);
		assert(indianaOl < 13);
	});

	test("shrinks toward starters as the pool drops", () => {
		assert.strictEqual(getCollegiateNilPaidSlotCount("OL", 5000), 5);
		assert.strictEqual(getCollegiateNilPaidSlotCount("QB", 1000), 1);
		assert.strictEqual(getCollegiateNilPaidSlotCount("WR", 10000), 5);
	});
});

describe("getCollegiateSchoolPaidSlotCount", () => {
	test("a Power 4 school pays at least one spot past the two-deep", () => {
		assert.strictEqual(
			getCollegiateSchoolPaidSlotCount("WR", 10000, "P4", false),
			7,
		);
		assert.strictEqual(
			getCollegiateSchoolPaidSlotCount("WR", 40000, "P4", false),
			10,
		);
		assert.strictEqual(
			getCollegiateSchoolPaidSlotCount("K", 1000, "P4", false),
			1,
		);
	});

	test("a high Group of 6 school pays past the two-deep, a spot short of Power 4", () => {
		assert.strictEqual(
			getCollegiateSchoolPaidSlotCount("WR", 10000, "G6", true),
			7,
		);
		assert.strictEqual(
			getCollegiateSchoolPaidSlotCount("WR", 40000, "G6", true),
			9,
		);
	});

	test("the rest of the Group of 6 and FCS stop at the two-deep", () => {
		assert.strictEqual(
			getCollegiateSchoolPaidSlotCount("WR", 40000, "G6", false),
			6,
		);
		const mid = getCollegiateSchoolPaidSlotCount("WR", 10000, "G6", false);
		assert(mid > 3);
		assert(mid <= 6);
		assert.strictEqual(
			getCollegiateSchoolPaidSlotCount("QB", 1000, "FCS", false),
			1,
		);
		assert.strictEqual(
			getCollegiateSchoolPaidSlotCount("QB", 40000, "FCS", false),
			2,
		);
	});
});

describe("getCollegiateNilTinyPoolPaidLimit", () => {
	test("caps tiny pools to a handful of asks", () => {
		assert.strictEqual(getCollegiateNilTinyPoolPaidLimit(500), 4);
		assert.strictEqual(
			getCollegiateNilTinyPoolPaidLimit(1000),
			Number.POSITIVE_INFINITY,
		);
	});
});

describe("isCollegiateNilProspect", () => {
	test("treats high pot or 4-star recruits as prospects", () => {
		assert.strictEqual(isCollegiateNilProspect({ pot: 72 }), true);
		assert.strictEqual(isCollegiateNilProspect({ recruitStars: 4 }), true);
		assert.strictEqual(
			isCollegiateNilProspect({ pot: 71, recruitStars: 3 }),
			false,
		);
	});
});
