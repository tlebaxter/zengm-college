import fs from "node:fs";
import path from "node:path";
import { assert, test } from "vitest";
import geographicCoordinates from "./geographicCoordinates.ts";
import { helpers } from "./helpers.ts";
import {
	FICTIONAL_PRO_FOOTBALL_NAMES,
	PRO_FOOTBALL_TEAMS,
	proFootballTeamForFictionalName,
} from "./proFootballDefaultData.ts";

test("football pro defaults are the 32 real teams", () => {
	assert.deepEqual(helpers.getTeamsDefault(), PRO_FOOTBALL_TEAMS);
	assert.equal(PRO_FOOTBALL_TEAMS.length, 32);
	assert.equal(FICTIONAL_PRO_FOOTBALL_NAMES.length, 32);

	const abbrevs = new Set<string>();
	for (const [tid, team] of PRO_FOOTBALL_TEAMS.entries()) {
		assert.equal(team.tid, tid);
		assert.equal(abbrevs.has(team.abbrev), false, team.abbrev);
		abbrevs.add(team.abbrev);
		assert.equal(team.imgURL, `/img/nfl-logos/${team.abbrev}.png`);
		assert.ok(geographicCoordinates[team.region], team.region);
		assert.equal(team.colors.length, 3);
		assert.ok(
			fs.existsSync(
				path.join(process.cwd(), "data/nfl_logos", `${team.abbrev}.png`),
			),
			team.abbrev,
		);
		assert.equal(
			proFootballTeamForFictionalName(tid, FICTIONAL_PRO_FOOTBALL_NAMES[tid]!),
			team,
		);
	}

	assert.equal(proFootballTeamForFictionalName(0, "Custom"), undefined);

	const byAbbrev = Object.fromEntries(
		PRO_FOOTBALL_TEAMS.map((team) => [team.abbrev, team]),
	);
	assert.equal(byAbbrev.NE?.region, "New England");
	assert.equal(byAbbrev.NE?.name, "Patriots");
	assert.equal(byAbbrev.NE?.cid, 0);
	assert.equal(byAbbrev.NE?.did, 0);
	assert.equal(byAbbrev.NYJ?.did, 0);
	assert.equal(byAbbrev.TEN?.did, 2);
	assert.equal(byAbbrev.LAC?.did, 3);
	assert.equal(byAbbrev.NYG?.cid, 1);
	assert.equal(byAbbrev.NYG?.did, 4);
	assert.equal(byAbbrev.GB?.did, 5);
	assert.equal(byAbbrev.CAR?.did, 6);
	assert.equal(byAbbrev.ARI?.did, 7);
	assert.equal(byAbbrev.KC?.name, "Chiefs");
	assert.equal(byAbbrev.DAL?.name, "Cowboys");
	assert.equal(byAbbrev.LAR?.name, "Rams");
	assert.equal(byAbbrev.NO?.name, "Saints");
	assert.equal(byAbbrev.TB?.name, "Buccaneers");
});
