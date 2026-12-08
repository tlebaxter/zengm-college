import { assert, test } from "vitest";
import {
	getCollegiateGeoFactor,
	getCollegiateProximityAskMultiplier,
	getHometownCampusMiles,
	proximityScore,
} from "./collegiateProximity.ts";

const houston = {
	loc: "Houston, TX",
	lat: 29.785743,
	lon: -95.388806,
};

test("a nearby campus discounts the ask, and wanting to leave does not", () => {
	const neutral = getCollegiateProximityAskMultiplier({
		miles: 0,
		isHsRecruit: true,
		pot: 50,
		proximityWeight: 0,
	});
	const attached = getCollegiateProximityAskMultiplier({
		miles: 0,
		isHsRecruit: true,
		pot: 50,
		proximityWeight: 2,
	});
	const leaving = getCollegiateProximityAskMultiplier({
		miles: 0,
		isHsRecruit: true,
		pot: 50,
		proximityWeight: -1,
	});
	const far = getCollegiateProximityAskMultiplier({
		miles: 2000,
		isHsRecruit: true,
		pot: 50,
		proximityWeight: 2,
	});
	const unknown = getCollegiateProximityAskMultiplier({
		miles: undefined,
		isHsRecruit: true,
		pot: 50,
		proximityWeight: 2,
	});
	const hometownTrait = getCollegiateProximityAskMultiplier({
		miles: 0,
		isHsRecruit: true,
		pot: 50,
		proximityWeight: 2,
		hometownTrait: true,
	});

	assert.ok(Math.abs(neutral - 0.9) < 1e-9);
	assert.ok(Math.abs(attached - 0.7) < 1e-9);
	assert.strictEqual(leaving, 1);
	assert.strictEqual(far, 1);
	assert.strictEqual(unknown, 1);
	assert.ok(hometownTrait < attached);
	assert.ok(hometownTrait >= 0.65);
});

test("Houston is much closer to Texas A&M than Washington", () => {
	const toTexasAm = getHometownCampusMiles(houston, "Texas A&M");
	const toWashington = getHometownCampusMiles(houston, "Washington");
	assert.ok(toTexasAm !== undefined);
	assert.ok(toWashington !== undefined);
	assert.ok(toTexasAm < 120);
	assert.ok(toWashington > 1500);
});

test("typical HS hometown score is stronger than transfer at the same distance", () => {
	const miles = 80;
	const hs = proximityScore({
		miles,
		isHsRecruit: true,
		pot: 50,
		proximityWeight: 1,
	});
	const transfer = proximityScore({
		miles,
		isHsRecruit: false,
		pot: 50,
		proximityWeight: 1,
	});
	assert.ok(hs > transfer);
});

test("elite HS hometown score is weaker than typical HS at the same close distance", () => {
	const miles = 50;
	const typical = proximityScore({
		miles,
		isHsRecruit: true,
		pot: 50,
		proximityWeight: 1,
	});
	const elite = proximityScore({
		miles,
		isHsRecruit: true,
		pot: 80,
		proximityWeight: 1,
	});
	assert.ok(typical > elite);
});

test("elite HS still has hometown pull farther away than typical HS", () => {
	const miles = 400;
	const typical = proximityScore({
		miles,
		isHsRecruit: true,
		pot: 50,
		proximityWeight: 1,
	});
	const elite = proximityScore({
		miles,
		isHsRecruit: true,
		pot: 80,
		proximityWeight: 1,
	});
	assert.equal(typical, 0);
	assert.ok(elite > 0);
});

test("AI geo factor prefers a Houston recruit at Texas A&M over Washington", () => {
	const p = {
		born: houston,
		draft: { year: 2026 },
		highSchoolClassYear: 2026,
		collegiateSeasonsUsed: 0,
		ratings: [{ pot: 55 }],
	};
	const local = getCollegiateGeoFactor(p, "Texas A&M", 2026);
	const distant = getCollegiateGeoFactor(p, "Washington", 2026);
	assert.ok(local > distant);
	assert.ok(local > 1);
	assert.equal(distant, 1);
});

test("in-region factory school outranks a distant LIMITED school", () => {
	const p = {
		born: houston,
		draft: { year: 2026 },
		highSchoolClassYear: 2026,
		collegiateSeasonsUsed: 0,
		ratings: [{ pot: 55 }],
	};
	const factory = getCollegiateGeoFactor(p, "Texas", 2026);
	const limited = getCollegiateGeoFactor(p, "UMass", 2026);
	assert.ok(factory > limited);
	assert.ok(factory > 1);
	assert.equal(limited, 1);
});
