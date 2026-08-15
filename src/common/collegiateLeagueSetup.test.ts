import { assert, test } from "vitest";
import {
	COLLEGIATE_CONFS,
	COLLEGIATE_DIVS,
	COLLEGIATE_TEAMS,
} from "./collegeDefaultData.ts";
import {
	FCS_CONF_CIDS,
	applyCollegiateFcsLeagueSetup,
	applyCollegiateFcsToTeams,
	countActiveCollegiateTeams,
	filterCollegiateConfs,
	isFcsTeam,
} from "./collegiateLeagueSetup.ts";

test("FCS_CONF_CIDS includes Ivy League conference", () => {
	assert.equal(FCS_CONF_CIDS.length, 13);
	assert.ok(FCS_CONF_CIDS.includes(13));
	assert.deepEqual(
		FCS_CONF_CIDS.sort((a, b) => a - b),
		COLLEGIATE_CONFS.filter((c) => c.collegiateTier === "FCS")
			.map((c) => c.cid)
			.sort((a, b) => a - b),
	);
});

test("applyCollegiateFcsToTeams disables all FCS-tier teams including Ivy League", () => {
	const teams = applyCollegiateFcsToTeams(COLLEGIATE_TEAMS, false);

	const fcs = teams.filter((t) => isFcsTeam(t));
	const ivyLeague = teams.filter(
		(t) => t.cid === 13 && t.collegiateTier === "FCS",
	);
	const active = teams.filter((t) => !t.disabled);

	assert.equal(fcs.length, 121);
	assert.equal(ivyLeague.length, 8);
	assert.ok(fcs.every((t) => t.disabled));
	assert.ok(ivyLeague.every((t) => t.collegiateTier === "FCS" && t.disabled));
	assert.equal(active.length, 138);
	assert.equal(countActiveCollegiateTeams(teams), 138);
});

test("applyCollegiateFcsLeagueSetup filters confs and divs when FCS is off", () => {
	const { confs, divs } = applyCollegiateFcsLeagueSetup({
		teams: COLLEGIATE_TEAMS,
		confs: COLLEGIATE_CONFS,
		divs: COLLEGIATE_DIVS,
		includeFcs: false,
	});

	assert.equal(confs.length, COLLEGIATE_CONFS.length - 13);
	assert.equal(divs.length, COLLEGIATE_DIVS.length - 13);
	assert.ok(filterCollegiateConfs(COLLEGIATE_CONFS, true).length === 24);
});

const getConfRegions = (name: string) => {
	const conf = COLLEGIATE_CONFS.find((c) => c.name === name);
	assert.ok(conf, `missing conference: ${name}`);
	return COLLEGIATE_TEAMS.filter((t) => t.cid === conf.cid)
		.map((t) => t.region)
		.sort();
};

test("conference membership matches the 2026 realignment", () => {
	assert.deepEqual(getConfRegions("Pac-12"), [
		"Boise State",
		"Colorado State",
		"Fresno State",
		"Oregon State",
		"San Diego State",
		"Texas State",
		"Utah State",
		"Washington State",
	]);

	assert.deepEqual(getConfRegions("Mountain West"), [
		"Air Force",
		"Hawaii",
		"Nevada",
		"New Mexico",
		"North Dakota State",
		"Northern Illinois",
		"San Jose State",
		"UNLV",
		"UTEP",
		"Wyoming",
	]);

	assert.deepEqual(getConfRegions("FBS Independents"), ["Notre Dame", "UConn"]);

	// Promoted to FBS, so they no longer belong to an FCS conference
	for (const region of [
		"Delaware",
		"Missouri State",
		"North Dakota State",
		"Sacramento State",
	]) {
		const team = COLLEGIATE_TEAMS.find((t) => t.region === region);
		assert.ok(team, region);
		assert.notEqual(team.collegiateTier, "FCS", region);
	}

	assert.ok(getConfRegions("C-USA").includes("Delaware"));
	assert.ok(getConfRegions("C-USA").includes("Missouri State"));
	assert.ok(getConfRegions("MAC").includes("Sacramento State"));
	assert.ok(getConfRegions("MAC").includes("UMass"));
	assert.ok(getConfRegions("Sun Belt").includes("Louisiana Tech"));
	assert.ok(getConfRegions("Patriot League").includes("Villanova"));
	assert.ok(getConfRegions("Patriot League").includes("William & Mary"));
	assert.ok(getConfRegions("SoCon").includes("Tennessee Tech"));
	assert.ok(getConfRegions("Big Sky").includes("Southern Utah"));
	assert.ok(getConfRegions("Big Sky").includes("Utah Tech"));

	// Dropped to Division III
	assert.equal(
		COLLEGIATE_TEAMS.find((t) => t.region === "Saint Francis"),
		undefined,
	);
});

test("every collegiate team has a unique tid matching its array index", () => {
	for (const [i, team] of COLLEGIATE_TEAMS.entries()) {
		assert.equal(team.tid, i, team.region);
	}

	assert.equal(
		new Set(COLLEGIATE_TEAMS.map((t) => t.did)).size,
		COLLEGIATE_DIVS.length,
	);
});

test("applyCollegiateFcsToTeams re-enables FCS when includeFcs is true", () => {
	const disabled = applyCollegiateFcsToTeams(COLLEGIATE_TEAMS, false);
	const restored = applyCollegiateFcsToTeams(disabled, true);

	assert.equal(countActiveCollegiateTeams(restored), COLLEGIATE_TEAMS.length);
});
