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

	assert.equal(fcs.length, 126);
	assert.equal(ivyLeague.length, 8);
	assert.ok(fcs.every((t) => t.disabled));
	assert.ok(ivyLeague.every((t) => t.collegiateTier === "FCS" && t.disabled));
	assert.equal(active.length, 131);
	assert.equal(countActiveCollegiateTeams(teams), 131);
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
	assert.ok(filterCollegiateConfs(COLLEGIATE_CONFS, true).length === 23);
});

test("applyCollegiateFcsToTeams re-enables FCS when includeFcs is true", () => {
	const disabled = applyCollegiateFcsToTeams(COLLEGIATE_TEAMS, false);
	const restored = applyCollegiateFcsToTeams(disabled, true);

	assert.equal(countActiveCollegiateTeams(restored), COLLEGIATE_TEAMS.length);
});
