import { assert, describe, test } from "vitest";
import {
	type CollegiateProgramProfile,
	COLLEGIATE_ROSTER_THRESHOLDS,
	collegiatePlayerFitsProgramBucket,
	getCollegiateProgramProfiles,
	getCollegiateRosterOrder,
} from "./collegiateProgramProfile.ts";
import type { Team } from "./types.ts";

type TestTeam = Pick<Team, "tid" | "region" | "collegiateTier">;

const getProfile = (
	profiles: Map<number, CollegiateProgramProfile>,
	tid: number,
) => {
	const profile = profiles.get(tid);
	assert(profile !== undefined);
	return profile;
};

describe("getCollegiateProgramProfiles", () => {
	test("assigns P4 buckets and prestige from sport-specific budget rank", () => {
		const profiles = getCollegiateProgramProfiles(
			[
				{ tid: 0, region: "Texas", collegiateTier: "P4" },
				{ tid: 1, region: "Alabama", collegiateTier: "P4" },
				{ tid: 2, region: "Vanderbilt", collegiateTier: "P4" },
			],
			"football",
		);

		const texas = getProfile(profiles, 0);
		const alabama = getProfile(profiles, 1);
		const vanderbilt = getProfile(profiles, 2);

		assert.strictEqual(texas.programBucket, "highP4");
		assert.strictEqual(alabama.programBucket, "highP4");
		assert.strictEqual(vanderbilt.programBucket, "lowP4");
		assert.strictEqual(texas.initialPrestige, 95);
		assert.strictEqual(alabama.initialPrestige, 82);
		assert.strictEqual(vanderbilt.initialPrestige, 69);
		assert.deepStrictEqual(
			texas.rosterThresholds,
			COLLEGIATE_ROSTER_THRESHOLDS.highP4,
		);
	});

	test("keeps budget thirds when the sport is not football", () => {
		const profiles = getCollegiateProgramProfiles(
			[
				{ tid: 0, region: "Texas", collegiateTier: "P4" },
				{ tid: 1, region: "Alabama", collegiateTier: "P4" },
				{ tid: 2, region: "Vanderbilt", collegiateTier: "P4" },
			],
			"basketball",
		);

		assert.strictEqual(getProfile(profiles, 0).programBucket, "highP4");
		assert.strictEqual(getProfile(profiles, 1).programBucket, "midP4");
		assert.strictEqual(getProfile(profiles, 2).programBucket, "lowP4");
	});

	test("assigns G6 buckets from football budget rank", () => {
		const profiles = getCollegiateProgramProfiles(
			[
				{ tid: 0, region: "Boise State", collegiateTier: "G6" },
				{ tid: 1, region: "Memphis", collegiateTier: "G6" },
				{ tid: 2, region: "New Mexico State", collegiateTier: "G6" },
			],
			"football",
		);

		assert.strictEqual(getProfile(profiles, 0).programBucket, "highG6");
		assert.strictEqual(getProfile(profiles, 1).programBucket, "highG6");
		assert.strictEqual(getProfile(profiles, 2).programBucket, "midG6");
		assert.deepStrictEqual(
			getProfile(profiles, 2).rosterThresholds,
			COLLEGIATE_ROSTER_THRESHOLDS.midG6,
		);
	});

	test("lets FCS contenders rank high within FCS including Ivy League programs", () => {
		const profiles = getCollegiateProgramProfiles(
			[
				{ tid: 0, region: "North Dakota State", collegiateTier: "FCS" },
				{ tid: 1, region: "Montana", collegiateTier: "FCS" },
				{ tid: 2, region: "North Dakota", collegiateTier: "FCS" },
				{ tid: 3, region: "Unmatched Ivy", collegiateTier: "FCS" },
			],
			"football",
		);

		assert.strictEqual(getProfile(profiles, 0).programBucket, "highFCS");
		assert.strictEqual(getProfile(profiles, 1).programBucket, "highFCS");
		assert.strictEqual(getProfile(profiles, 2).programBucket, "lowFCS");
		assert.strictEqual(getProfile(profiles, 3).programBucket, "lowFCS");
		assert.deepStrictEqual(
			getProfile(profiles, 0).rosterThresholds,
			COLLEGIATE_ROSTER_THRESHOLDS.highFCS,
		);
	});

	test("orders roster picks by roster tier before lower-budget programs", () => {
		const teams: TestTeam[] = [
			{ tid: 0, region: "Texas", collegiateTier: "P4" },
			{ tid: 1, region: "Alabama", collegiateTier: "P4" },
			{ tid: 2, region: "Vanderbilt", collegiateTier: "P4" },
			{ tid: 3, region: "Boise State", collegiateTier: "G6" },
			{ tid: 4, region: "Memphis", collegiateTier: "G6" },
			{ tid: 5, region: "New Mexico State", collegiateTier: "G6" },
			{ tid: 6, region: "North Dakota State", collegiateTier: "FCS" },
			{ tid: 7, region: "Montana", collegiateTier: "FCS" },
			{ tid: 8, region: "North Dakota", collegiateTier: "FCS" },
		];
		const profiles = getCollegiateProgramProfiles(teams, "football");
		const order = getCollegiateRosterOrder(
			teams.map((t) => t.tid),
			profiles,
			0,
		);

		assert.strictEqual(order[0], 0);
		assert(order.indexOf(3) < order.indexOf(6));
		assert(order.indexOf(6) < order.indexOf(8));
		assert.strictEqual(order.at(-1), 8);
	});
});

describe("collegiatePlayerFitsProgramBucket", () => {
	test("a player is at a program's level at or under its all-time great", () => {
		assert.strictEqual(collegiatePlayerFitsProgramBucket(61, "highFCS"), true);
		assert.strictEqual(collegiatePlayerFitsProgramBucket(62, "highFCS"), false);
		assert.strictEqual(collegiatePlayerFitsProgramBucket(49, "lowFCS"), true);
		assert.strictEqual(collegiatePlayerFitsProgramBucket(50, "lowFCS"), false);
		assert.strictEqual(collegiatePlayerFitsProgramBucket(73, "highG6"), true);
		assert.strictEqual(collegiatePlayerFitsProgramBucket(74, "highG6"), false);
		assert.strictEqual(collegiatePlayerFitsProgramBucket(76, "lowP4"), false);
		assert.strictEqual(collegiatePlayerFitsProgramBucket(90, "highP4"), true);
		assert.strictEqual(collegiatePlayerFitsProgramBucket(40, "lowFCS"), true);
	});
});
