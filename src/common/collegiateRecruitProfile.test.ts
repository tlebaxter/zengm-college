import { assert, test } from "vitest";
import {
	getDisplayedPotFromStars,
	getStateAbbrevFromLoc,
	rollCollegeGrowthArchetype,
	rollCollegiateRecruitProfile,
	rollProCeiling,
	rollRecruitStars,
} from "./collegiateRecruitProfile.ts";

const sequence = (values: number[]) => {
	let i = 0;
	return () => {
		const value = values[i] ?? 0.5;
		i += 1;
		return value;
	};
};

test("rolls the CFB star mix from a deterministic stream", () => {
	assert.equal(rollRecruitStars(sequence([0.005])), 5);
	assert.equal(rollRecruitStars(sequence([0.05])), 4);
	assert.equal(rollRecruitStars(sequence([0.3])), 3);
	assert.equal(rollRecruitStars(sequence([0.8])), 2);
});

test("pro ceiling can diverge from stars", () => {
	const fiveStarBust = rollProCeiling(5, "Houston, TX", sequence([0.05, 0.5]));
	const threeStarBoom = rollProCeiling(3, "Houston, TX", sequence([0.01, 0.5]));
	assert.ok(fiveStarBust <= 72);
	assert.ok(threeStarBoom >= 80);
});

test("Texas hometowns nudge ceiling above a low-production state", () => {
	const random = () => 0.5;
	const texas = rollProCeiling(3, "Houston, TX", random);
	const alaska = rollProCeiling(3, "Anchorage, AK", random);
	assert.ok(texas > alaska);
});

test("displayed pot comes from stars, not current ovr", () => {
	assert.equal(
		getDisplayedPotFromStars(5, () => 0),
		82,
	);
	assert.equal(
		getDisplayedPotFromStars(2, () => 1),
		64,
	);
});

test("archetype is biased by stars", () => {
	assert.equal(
		rollCollegeGrowthArchetype(5, () => 0.3),
		"earlyStar",
	);
	assert.equal(
		rollCollegeGrowthArchetype(2, () => 0.1),
		"bust",
	);
});

test("parses a city-state hometown", () => {
	assert.equal(getStateAbbrevFromLoc("Houston, TX"), "TX");
	assert.equal(getStateAbbrevFromLoc("USA"), undefined);
});

test("a poor frame rarely becomes a high star and a good frame can", () => {
	assert.equal(
		rollRecruitStars(() => 0.05),
		4,
	);
	assert.equal(
		rollRecruitStars(() => 0.05, 0.3),
		3,
	);
	assert.equal(
		rollRecruitStars(() => 0.015),
		4,
	);
	assert.equal(
		rollRecruitStars(() => 0.015, 0.95),
		5,
	);
});

test("frame fit shifts potential, and an outlier skips the penalty", () => {
	const rolls = [0.2, 0.5, 0.5, 0.4, 0.3];
	const low = rollCollegiateRecruitProfile({
		bornLoc: "Houston, TX",
		random: sequence(rolls),
		frameFit: 0.2,
	});
	const high = rollCollegiateRecruitProfile({
		bornLoc: "Houston, TX",
		random: sequence(rolls),
		frameFit: 0.95,
	});
	const outlier = rollCollegiateRecruitProfile({
		bornLoc: "Houston, TX",
		random: sequence(rolls),
		frameFit: 0.2,
		physicalOutlier: true,
	});
	assert.ok(high.displayedPot > low.displayedPot);
	assert.ok(high.proCeiling > low.proCeiling);
	assert.ok(high.recruitStars >= low.recruitStars);
	assert.ok(outlier.displayedPot > low.displayedPot);
	assert.ok(outlier.proCeiling > low.proCeiling);
	assert.ok(outlier.recruitStars >= low.recruitStars);
});

test("full profile is self-contained", () => {
	const profile = rollCollegiateRecruitProfile({
		bornLoc: "Dallas, TX",
		random: sequence([0.005, 0.5, 0.5, 0.3, 0.2]),
	});
	assert.equal(profile.recruitStars, 5);
	assert.ok(profile.proCeiling >= 40 && profile.proCeiling <= 88);
	assert.ok(profile.displayedPot >= 82 && profile.displayedPot <= 92);
});
