import { assert, test } from "vitest";
import { COLLEGIATE_TEAMS } from "./collegeDefaultData.ts";
import { COLLEGIATE_GEO_MAP } from "./collegeTeamGeo.ts";

test("every collegiate team region has campus coordinates", () => {
	for (const team of COLLEGIATE_TEAMS) {
		const geo = COLLEGIATE_GEO_MAP[team.region];
		assert.ok(geo, `missing geo for ${team.region}`);
		assert.equal(typeof geo.lat, "number", team.region);
		assert.equal(typeof geo.lon, "number", team.region);
		assert.ok(geo.city, team.region);
		assert.ok(geo.state, team.region);
	}

	assert.equal(Object.keys(COLLEGIATE_GEO_MAP).length, COLLEGIATE_TEAMS.length);
});

test("alias regions resolve to the correct campuses", () => {
	assert.equal(COLLEGIATE_GEO_MAP["Miami (OH)"]?.state, "OH");
	assert.equal(COLLEGIATE_GEO_MAP["Louisiana-Monroe"]?.state, "LA");
	assert.equal(COLLEGIATE_GEO_MAP["Western Kentucky"]?.state, "KY");
	assert.equal(COLLEGIATE_GEO_MAP["South Florida"]?.state, "FL");
	assert.equal(COLLEGIATE_GEO_MAP.Alabama?.city, "Tuscaloosa");
	assert.equal(COLLEGIATE_GEO_MAP["Texas A&M"]?.city, "College Station");
});
