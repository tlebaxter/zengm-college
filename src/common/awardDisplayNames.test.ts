import { assert, describe, test } from "vitest";
import {
	awardTypeMatchesStored,
	formatAllConferenceAwardType,
	getCollegiateAwardName,
	getHonorTeamSectionTitle,
	isAllConferenceAwardType,
} from "./awardDisplayNames.ts";

describe("awardDisplayNames", () => {
	test("getCollegiateAwardName maps All-Rookie Team to All-Freshman Team", () => {
		assert.equal(
			getCollegiateAwardName("All-Rookie Team"),
			"All-Freshman Team",
		);
		assert.equal(
			getCollegiateAwardName("First Team All-League"),
			"First Team All-American",
		);
	});

	test("getHonorTeamSectionTitle uses collegiate labels", () => {
		assert.equal(
			getHonorTeamSectionTitle("allLeague", true),
			"All-American Teams",
		);
		assert.equal(
			getHonorTeamSectionTitle("allRookie", true),
			"All-Freshman Team",
		);
		assert.equal(
			getHonorTeamSectionTitle("allLeague", false),
			"All-League Teams",
		);
	});

	test("isAllConferenceAwardType identifies conference honors", () => {
		assert.equal(isAllConferenceAwardType("First Team All-SEC"), true);
		assert.equal(isAllConferenceAwardType("First Team All-American"), false);
		assert.equal(isAllConferenceAwardType("First Team All-League"), false);
	});

	test("formatAllConferenceAwardType builds player award strings", () => {
		assert.equal(
			formatAllConferenceAwardType("First Team", "SEC"),
			"First Team All-SEC",
		);
	});

	test("awardTypeMatchesStored matches collegiate renames and legacy names", () => {
		assert.equal(
			awardTypeMatchesStored(
				"First Team All-American",
				"First Team All-League",
			),
			true,
		);
		assert.equal(
			awardTypeMatchesStored("Freshman All-American Team", "All-Rookie Team"),
			true,
		);
		assert.equal(
			awardTypeMatchesStored("All-Rookie Team", "All-Rookie Team"),
			true,
		);
	});
});
