import { assert, test } from "vitest";
import { COLLEGIATE_CONFS, COLLEGIATE_TEAMS } from "./collegeDefaultData.ts";
import {
	conferenceGameTarget,
	conferenceGameTargetsByIndex,
	getCollegiateConferenceScheduleSpec,
	requiredAbbrevPairs,
	rivalryWeekAbbrevPairs,
} from "./collegiateScheduleConventions.ts";

const abbrevsIn = (confName: string) => {
	const conf = COLLEGIATE_CONFS.find((c) => c.name === confName);
	assert.ok(conf);
	return COLLEGIATE_TEAMS.filter((t) => t.cid === conf.cid).map(
		(t) => t.abbrev,
	);
};

test("every college conference has an explicit scheduling convention", () => {
	for (const conf of COLLEGIATE_CONFS) {
		const spec = getCollegiateConferenceScheduleSpec(conf.name);
		assert.notStrictEqual(spec.games, "default", conf.name);
		const teamCount = abbrevsIn(conf.name).length;
		const target = conferenceGameTarget(spec, teamCount);
		assert.ok(target <= teamCount - 1, conf.name);
		assert.ok(target >= 0, conf.name);
	}
});

test("SEC annual opponents are three distinct rivals per school", () => {
	const counts = new Map<string, number>();
	for (const [left, right] of requiredAbbrevPairs(
		getCollegiateConferenceScheduleSpec("SEC"),
	)) {
		counts.set(left, (counts.get(left) ?? 0) + 1);
		counts.set(right, (counts.get(right) ?? 0) + 1);
	}
	const sec = new Set(abbrevsIn("SEC"));
	assert.strictEqual(counts.size, sec.size);
	for (const [abbrev, count] of counts) {
		assert.ok(sec.has(abbrev), abbrev);
		assert.strictEqual(count, 3, abbrev);
	}
});

test("Big Ten protected games match the Flex Protect list", () => {
	const counts = new Map<string, number>();
	for (const [left, right] of requiredAbbrevPairs(
		getCollegiateConferenceScheduleSpec("Big Ten"),
	)) {
		counts.set(left, (counts.get(left) ?? 0) + 1);
		counts.set(right, (counts.get(right) ?? 0) + 1);
	}
	assert.strictEqual(counts.get("IOWA"), 3);
	assert.strictEqual(counts.get("PSU"), undefined);
	assert.strictEqual(counts.get("MICH"), 2);
	assert.strictEqual(counts.get("ORE"), 1);
	for (const abbrev of counts.keys()) {
		assert.ok(abbrevsIn("Big Ten").includes(abbrev), abbrev);
	}
});

test("Sun Belt pods are the East and West divisions", () => {
	const counts = new Map<string, number>();
	for (const [left, right] of requiredAbbrevPairs(
		getCollegiateConferenceScheduleSpec("Sun Belt"),
	)) {
		counts.set(left, (counts.get(left) ?? 0) + 1);
		counts.set(right, (counts.get(right) ?? 0) + 1);
	}
	const sunBelt = abbrevsIn("Sun Belt");
	assert.strictEqual(counts.size, sunBelt.length);
	for (const abbrev of sunBelt) {
		assert.strictEqual(counts.get(abbrev), 6, abbrev);
	}
});

test("ACC's 17-team nine-game slate shortens one school and rotates it", () => {
	const target = conferenceGameTarget(
		getCollegiateConferenceScheduleSpec("ACC"),
		17,
	);
	assert.strictEqual(target, 9);
	const first = conferenceGameTargetsByIndex(target, 17, 2026);
	const next = conferenceGameTargetsByIndex(target, 17, 2027);
	assert.strictEqual(first.filter((games) => games === 8).length, 1);
	assert.strictEqual(next.filter((games) => games === 8).length, 1);
	assert.notStrictEqual(first.indexOf(8), next.indexOf(8));
});

test("independents do not play a conference schedule", () => {
	const target = conferenceGameTarget(
		getCollegiateConferenceScheduleSpec("FBS Independents"),
		2,
	);
	assert.strictEqual(target, 0);
});

test("rivalry week games are disjoint protected opponents", () => {
	for (const conf of COLLEGIATE_CONFS) {
		const spec = getCollegiateConferenceScheduleSpec(conf.name);
		const protectedPairs = new Set(
			requiredAbbrevPairs(spec).map(([left, right]) =>
				left < right ? `${left}-${right}` : `${right}-${left}`,
			),
		);
		const seen = new Set<string>();
		for (const [left, right] of rivalryWeekAbbrevPairs(spec)) {
			assert.ok(
				protectedPairs.has(
					left < right ? `${left}-${right}` : `${right}-${left}`,
				),
				`${conf.name} ${left}-${right}`,
			);
			assert.ok(!seen.has(left), `${conf.name} ${left}`);
			assert.ok(!seen.has(right), `${conf.name} ${right}`);
			seen.add(left);
			seen.add(right);
		}
	}
});

test("an eight-team conference plays a round robin", () => {
	const target = conferenceGameTarget(
		getCollegiateConferenceScheduleSpec("Pac-12"),
		8,
	);
	assert.strictEqual(target, 7);
	assert.strictEqual(
		conferenceGameTarget(getCollegiateConferenceScheduleSpec("Ivy League"), 8),
		7,
	);
});

test("conference games stop at 9, and a large round robin uses 8 or 9", () => {
	const pac12 = getCollegiateConferenceScheduleSpec("Pac-12");
	assert.strictEqual(conferenceGameTarget(pac12, 10), 9);
	assert.strictEqual(conferenceGameTarget(pac12, 11), 8);
	assert.strictEqual(conferenceGameTarget(pac12, 13), 8);
	assert.strictEqual(conferenceGameTarget(pac12, 16), 8);
	const powerRoundRobin = getCollegiateConferenceScheduleSpec("SEC", {
		conferenceGames: "roundRobin",
	});
	assert.strictEqual(conferenceGameTarget(powerRoundRobin, 16), 9);
	assert.strictEqual(
		conferenceGameTarget(
			getCollegiateConferenceScheduleSpec("MAC", { conferenceGames: 12 }),
			16,
		),
		9,
	);
});
