import { assert, test } from "vitest";
import { COLLEGIATE_CONFS, COLLEGIATE_TEAMS } from "./collegeDefaultData.ts";
import { COLLEGIATE_CONFERENCE_LOGOS } from "./collegeNameAliases.ts";
import { COLLEGIATE_LOGO_MAP } from "./collegeTeamLogos.ts";

test("matched FBS teams have logo URLs and unmatched FCS teams do not", () => {
	for (const team of COLLEGIATE_TEAMS) {
		if (COLLEGIATE_LOGO_MAP[team.region]) {
			assert.equal(team.imgURL, COLLEGIATE_LOGO_MAP[team.region], team.region);
			assert.match(team.imgURL ?? "", /^\/img\/cfb-logos\/[a-z0-9-]+\.png$/);
		} else {
			assert.equal(team.imgURL, undefined, team.region);
			assert.equal(team.collegiateTier, "FCS", team.region);
		}
	}
});

test("alias logo files resolve to Team.region keys", () => {
	assert.equal(
		COLLEGIATE_LOGO_MAP["South Florida"],
		"/img/cfb-logos/south-florida.png",
	);
	assert.equal(
		COLLEGIATE_LOGO_MAP["Miami (OH)"],
		"/img/cfb-logos/miami-oh.png",
	);
	assert.equal(
		COLLEGIATE_LOGO_MAP["Western Kentucky"],
		"/img/cfb-logos/western-kentucky.png",
	);
	assert.equal(COLLEGIATE_LOGO_MAP.FIU, "/img/cfb-logos/fiu.png");
	assert.equal(COLLEGIATE_LOGO_MAP["Texas A&M"], "/img/cfb-logos/texas-am.png");
	assert.equal(
		COLLEGIATE_LOGO_MAP["Louisiana-Monroe"],
		"/img/cfb-logos/louisiana-monroe.png",
	);
});

test("FBS conferences have logo URLs", () => {
	for (const [name, imgURL] of Object.entries(COLLEGIATE_CONFERENCE_LOGOS)) {
		const conf = COLLEGIATE_CONFS.find((c) => c.name === name);
		assert.ok(conf, name);
		assert.equal(conf?.imgURL, imgURL);
	}
});
