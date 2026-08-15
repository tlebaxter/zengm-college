import { assert, test } from "vitest";
import {
	collegiateDevelopSeason,
	getCollegeRole,
	getTargetOvrDelta,
	isInLeapWindow,
	isPhysicalOnlyFreshman,
	updateCollegeDisplayedPot,
} from "./collegiateDevelopSeason.ts";

const sequence = (values: number[]) => {
	let i = 0;
	return () => {
		const value = values[i] ?? 0.5;
		i += 1;
		return value;
	};
};

test("role bands match CFB playing time", () => {
	assert.equal(getCollegeRole(undefined), "unknown");
	assert.equal(getCollegeRole(2), "buried");
	assert.equal(getCollegeRole(6), "rotation");
	assert.equal(getCollegeRole(10), "starter");
});

test("OL and QB leap later than WR", () => {
	assert.equal(isInLeapWindow("WR", "Fr"), true);
	assert.equal(isInLeapWindow("OL", "Fr"), false);
	assert.equal(isInLeapWindow("OL", "So"), true);
	assert.equal(isInLeapWindow("QB", "Jr"), true);
	assert.equal(isPhysicalOnlyFreshman("OL", "Fr"), true);
	assert.equal(isPhysicalOnlyFreshman("WR", "Fr"), false);
});

test("a leap year is followed by a stall, not a crash", () => {
	const afterLeap = getTargetOvrDelta({
		pos: "WR",
		collegiateClass: "Jr",
		archetype: "boom",
		role: "starter",
		lastCollegeOvrDelta: 12,
		canBoomAsFreshman: false,
		random: () => 0.99,
	});
	assert.ok(afterLeap >= 0 && afterLeap <= 3);
});

test("buried players do not leap", () => {
	const delta = getTargetOvrDelta({
		pos: "WR",
		collegiateClass: "So",
		archetype: "boom",
		role: "buried",
		canBoomAsFreshman: true,
		random: () => 0,
	});
	assert.ok(delta <= 2);
});

test("OL freshman development stays physical", () => {
	const ratings = {
		hgt: 70,
		ovr: 50,
		pot: 80,
		pos: "OL",
		stre: 60,
		endu: 50,
		rbk: 40,
		pbk: 40,
		hnd: 30,
		spd: 30,
	};
	const before = { rbk: ratings.rbk, pbk: ratings.pbk };
	const result = collegiateDevelopSeason({
		ratings,
		age: 18,
		collegiateClass: "Fr",
		archetype: "normal",
		role: "unknown",
		random: sequence([0.5, 0.5, 0.5, 0.5, 0.5, 0.5]),
	});
	assert.equal(result.physicalOnly, true);
	assert.ok(Math.abs(ratings.rbk - before.rbk) <= 1);
	assert.ok(Math.abs(ratings.pbk - before.pbk) <= 1);
});

test("WR can take a freshman leap when athletic", () => {
	const ratings = {
		hgt: 75,
		ovr: 55,
		pot: 80,
		pos: "WR",
		spd: 80,
		stre: 50,
		endu: 50,
		elu: 50,
		rtr: 50,
		hnd: 50,
	};
	const result = collegiateDevelopSeason({
		ratings,
		age: 18,
		collegiateClass: "Fr",
		archetype: "boom",
		role: "starter",
		random: sequence([0.5, 0.1, 0.1, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]),
	});
	assert.equal(result.physicalOnly, false);
	assert.ok(result.targetDelta >= 5);
});

test("displayed pot crashes when a recruit is buried", () => {
	const pot = updateCollegeDisplayedPot({
		currentPot: 88,
		ovr: 60,
		targetDelta: 0,
		role: "buried",
		random: () => 0,
	});
	assert.ok(pot <= 80);
	assert.ok(pot >= 60);
});

test("displayed pot catches up after a leap", () => {
	const pot = updateCollegeDisplayedPot({
		currentPot: 70,
		ovr: 82,
		targetDelta: 12,
		role: "starter",
		random: () => 0,
	});
	assert.ok(pot >= 82);
});
