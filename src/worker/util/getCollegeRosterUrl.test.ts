import { assert, test } from "vitest";
import type { TeamBasic } from "../../common/types.ts";
import { matchCollegeTeamTid } from "./getCollegeRosterUrl.ts";

const teamInfoCache: Record<number, TeamBasic> = {
	112: {
		tid: 112,
		cid: 0,
		did: 0,
		pop: 0,
		colors: ["", "", ""],
		region: "Western Michigan",
		name: "Broncos",
		abbrev: "WMU",
	},
	113: {
		tid: 113,
		cid: 0,
		did: 0,
		pop: 0,
		colors: ["", "", ""],
		region: "Central Michigan",
		name: "Chippewas",
		abbrev: "CMU",
	},
};

test("matchCollegeTeamTid matches region-only and full school names", () => {
	assert.equal(matchCollegeTeamTid("Western Michigan", teamInfoCache), 112);
	assert.equal(
		matchCollegeTeamTid("Western Michigan Broncos", teamInfoCache),
		112,
	);
	assert.equal(
		matchCollegeTeamTid("Central Michigan Chippewas", teamInfoCache),
		113,
	);
	assert.equal(
		matchCollegeTeamTid("Unknown University", teamInfoCache),
		undefined,
	);
});
