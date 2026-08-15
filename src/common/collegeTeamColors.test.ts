import { assert, test } from "vitest";
import teamColorsJson from "../../data/team_colors.json";
import { COLLEGIATE_TEAMS } from "./collegeDefaultData.ts";
import { resolveCollegeRegion } from "./collegeNameAliases.ts";
import { COLLEGIATE_COLOR_MAP } from "./collegeTeamColors.ts";

const teamColors = teamColorsJson as Record<
	string,
	{ primary: string; secondary: string }
>;

const HEX_COLOR = /^#[0-9A-F]{6}$/;

const getTeamColors = (region: string) => {
	const team = COLLEGIATE_TEAMS.find((t) => t.region === region);
	assert.ok(team, `missing team: ${region}`);
	return team.colors;
};

test("every collegiate team has three valid hex colors", () => {
	for (const team of COLLEGIATE_TEAMS) {
		assert.equal(team.colors.length, 3, team.region);
		for (const color of team.colors) {
			assert.match(color.toUpperCase(), HEX_COLOR, `${team.region}: ${color}`);
		}
	}
});

test("every collegiate team region has a generated color map entry", () => {
	for (const team of COLLEGIATE_TEAMS) {
		assert.ok(
			COLLEGIATE_COLOR_MAP[team.region],
			`missing color map entry for ${team.region}`,
		);
		assert.deepEqual(
			COLLEGIATE_TEAMS.find((t) => t.region === team.region)!.colors,
			COLLEGIATE_COLOR_MAP[team.region],
		);
	}

	assert.equal(
		Object.keys(COLLEGIATE_COLOR_MAP).length,
		COLLEGIATE_TEAMS.length,
	);
});

test("no team uses placeholder #1E1E1E color", () => {
	for (const team of COLLEGIATE_TEAMS) {
		for (const color of team.colors) {
			assert.notEqual(color.toUpperCase(), "#1E1E1E", team.region);
		}
	}
});

test("Northern Illinois is not confused with Georgia or Ball State red assignment", () => {
	assert.deepEqual(getTeamColors("Northern Illinois"), [
		"#C8102E",
		"#000000",
		"#C8102E",
	]);
	assert.notDeepEqual(
		getTeamColors("Northern Illinois"),
		getTeamColors("Georgia"),
	);
	assert.deepEqual(getTeamColors("Ball State"), [
		"#BA0C2F",
		"#FFFFFF",
		"#BA0C2F",
	]);
});

test("P4 schools use team_colors.json primary brand colors", () => {
	const primaryByRegion: Record<string, string> = {};
	for (const [name, colors] of Object.entries(teamColors)) {
		primaryByRegion[resolveCollegeRegion(name)] = colors.primary.toUpperCase();
	}

	for (const team of COLLEGIATE_TEAMS.filter(
		(t) => t.collegiateTier === "P4",
	)) {
		const expectedPrimary = primaryByRegion[team.region];
		assert.ok(
			expectedPrimary,
			`missing team_colors primary for ${team.region}`,
		);
		assert.equal(
			team.colors[0].toUpperCase(),
			expectedPrimary,
			`${team.region} primary color`,
		);
	}
});
