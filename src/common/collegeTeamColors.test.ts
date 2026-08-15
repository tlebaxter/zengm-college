import { assert, test } from "vitest";
import { COLLEGIATE_TEAMS } from "./collegeDefaultData.ts";
import { COLLEGIATE_COLOR_MAP } from "./collegeTeamColors.ts";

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
		"#CC0000",
		"#000000",
		"#FFFFFF",
	]);
	assert.notDeepEqual(
		getTeamColors("Northern Illinois"),
		getTeamColors("Georgia"),
	);
	assert.deepEqual(getTeamColors("Ball State"), [
		"#BA0C2F",
		"#000000",
		"#BA0C2F",
	]);
});

test("P4 schools use ESPN primary brand colors", () => {
	const espnPrimaryByRegion: Record<string, string> = {
		Alabama: "#9E1B32",
		Georgia: "#BA0C2F",
		Texas: "#BF5700",
		Oklahoma: "#841617",
		LSU: "#461D7C",
		"Ole Miss": "#CE1126",
		Tennessee: "#FF8200",
		Missouri: "#000000",
		"Texas A&M": "#500000",
		Auburn: "#0C2340",
		Florida: "#0021A5",
		Kentucky: "#0033A0",
		"South Carolina": "#73000A",
		Arkansas: "#9D2235",
		"Mississippi State": "#660000",
		Vanderbilt: "#000000",
		"Ohio State": "#BB0000",
		Michigan: "#00274C",
		"Penn State": "#093162",
		Oregon: "#154733",
		USC: "#FFC72C",
		Washington: "#4B2E83",
		UCLA: "#2D68C4",
		Wisconsin: "#C5050C",
		Iowa: "#FFCD00",
		Nebraska: "#E41C38",
		"Michigan State": "#18453B",
		Minnesota: "#7A0019",
		Maryland: "#E03A3E",
		Rutgers: "#CC0033",
		Indiana: "#990000",
		Purdue: "#CEB888",
		Illinois: "#13294B",
		Northwestern: "#4E2A84",
		Clemson: "#F56600",
		"Florida State": "#782F40",
		Miami: "#F47321",
		"North Carolina": "#7BAFD4",
		"NC State": "#CC0000",
		"Virginia Tech": "#630031",
		Louisville: "#AD0000",
		Pittsburgh: "#1C2957",
		Duke: "#001A57",
		"Georgia Tech": "#B3A369",
		"Wake Forest": "#A67F31",
		Syracuse: "#D44500",
		"Boston College": "#98002E",
		Virginia: "#232D4B",
		SMU: "#CC0035",
		California: "#003262",
		Stanford: "#8C1515",
		Utah: "#CC0000",
		"Kansas State": "#512888",
		"Oklahoma State": "#FF7300",
		Arizona: "#CC0033",
		Kansas: "#0051BA",
		"West Virginia": "#002855",
		"Iowa State": "#C8102E",
		"Texas Tech": "#CC0000",
		TCU: "#4D1979",
		UCF: "#BA9B37",
		Houston: "#C8102E",
		BYU: "#002255",
		Baylor: "#003015",
		Cincinnati: "#E00122",
		"Arizona State": "#8C1D40",
		Colorado: "#CFB87C",
		"Notre Dame": "#0C2340",
	};

	for (const team of COLLEGIATE_TEAMS.filter(
		(t) => t.collegiateTier === "P4",
	)) {
		const expectedPrimary = espnPrimaryByRegion[team.region];
		assert.ok(expectedPrimary, `missing ESPN primary for ${team.region}`);
		assert.equal(
			team.colors[0].toUpperCase(),
			expectedPrimary,
			`${team.region} primary color`,
		);
	}
});
