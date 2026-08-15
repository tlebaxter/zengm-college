import { assert, test } from "vitest";
import { COLLEGIATE_TEAMS } from "./collegeDefaultData.ts";
import { COLLEGE_SKIP_SCHOOLS } from "./collegeNameAliases.ts";
import { COLLEGIATE_PROGRAM_CLASS_MAP } from "./collegeProgramClasses.ts";

test("every FBS team has a program class and FCS teams do not", () => {
	const fbsTeams = COLLEGIATE_TEAMS.filter(
		(team) => team.collegiateTier !== "FCS",
	);
	const fcsTeams = COLLEGIATE_TEAMS.filter(
		(team) => team.collegiateTier === "FCS",
	);

	assert.equal(
		Object.keys(COLLEGIATE_PROGRAM_CLASS_MAP).length,
		fbsTeams.length,
	);
	for (const team of fbsTeams) {
		assert.ok(
			COLLEGIATE_PROGRAM_CLASS_MAP[team.region],
			`missing program class for ${team.region}`,
		);
	}
	for (const team of fcsTeams) {
		assert.equal(
			COLLEGIATE_PROGRAM_CLASS_MAP[team.region],
			undefined,
			team.region,
		);
	}
	for (const skipped of COLLEGE_SKIP_SCHOOLS) {
		assert.equal(COLLEGIATE_PROGRAM_CLASS_MAP[skipped], undefined);
	}
});

test("rival regions resolve to existing teams", () => {
	const regions = new Set(COLLEGIATE_TEAMS.map((team) => team.region));
	for (const [region, entry] of Object.entries(COLLEGIATE_PROGRAM_CLASS_MAP)) {
		assert.ok(entry.rivals.length > 0, region);
		for (const rival of entry.rivals) {
			assert.ok(regions.has(rival.region), `${region} rival ${rival.region}`);
			assert.ok(rival.intensity === 90 || rival.intensity === 60, rival.region);
		}
	}
});

test("Alabama and Notre Dame are blue-blood elite factories", () => {
	assert.equal(
		COLLEGIATE_PROGRAM_CLASS_MAP.Alabama?.programClass,
		"BLUE_BLOOD",
	);
	assert.equal(
		COLLEGIATE_PROGRAM_CLASS_MAP.Alabama?.pipelineClass,
		"ELITE_FACTORY",
	);
	assert.equal(
		COLLEGIATE_PROGRAM_CLASS_MAP["Notre Dame"]?.programClass,
		"BLUE_BLOOD",
	);
	assert.equal(
		COLLEGIATE_PROGRAM_CLASS_MAP["Notre Dame"]?.pipelineClass,
		"ELITE_FACTORY",
	);
});
