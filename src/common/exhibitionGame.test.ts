import { assert, describe, test } from "vitest";
import { COLLEGIATE_GEO_MAP } from "./collegeTeamGeo.ts";
import {
	getExhibitionTeamAbbrev,
	getExhibitionTeamNamesDefault,
	splitSchoolsEastWest,
} from "./exhibitionGame.ts";

describe("collegiate exhibition team names", () => {
	test("names the Senior Bowl teams East and West", () => {
		assert.deepStrictEqual(getExhibitionTeamNamesDefault(true), [
			"East",
			"West",
		]);
		assert.equal(getExhibitionTeamAbbrev("East"), "EAST");
		assert.equal(getExhibitionTeamAbbrev("West"), "WEST");
	});

	test("keeps pro All-Star team names", () => {
		assert.deepStrictEqual(getExhibitionTeamNamesDefault(false), [
			"All-Stars 1",
			"All-Stars 2",
		]);
	});
});

describe("splitSchoolsEastWest", () => {
	test("puts Alabama east of Arizona", () => {
		const alabama = COLLEGIATE_GEO_MAP.Alabama!;
		const arizona = COLLEGIATE_GEO_MAP.Arizona!;
		assert.ok(alabama.lon > arizona.lon);

		const sides = splitSchoolsEastWest([
			{ tid: 1, lon: alabama.lon },
			{ tid: 2, lon: arizona.lon },
		]);

		assert.equal(sides?.get(1), "east");
		assert.equal(sides?.get(2), "west");
	});

	test("cuts at the median longitude and keeps the median school in the East", () => {
		const sides = splitSchoolsEastWest([
			{ tid: 1, lon: -120 },
			{ tid: 2, lon: -70 },
			{ tid: 3, lon: -60 },
		]);

		assert.equal(sides?.get(1), "west");
		assert.equal(sides?.get(2), "east");
		assert.equal(sides?.get(3), "east");
	});

	test("sends a school with no coordinates to the smaller side", () => {
		const sides = splitSchoolsEastWest([
			{ tid: 1, lon: -120 },
			{ tid: 2, lon: -70 },
			{ tid: 3, lon: -60 },
			{ tid: 4, lon: undefined },
		]);

		assert.equal(sides?.get(4), "west");
	});

	test("sends an unlocated school East when both sides are the same size", () => {
		const sides = splitSchoolsEastWest([
			{ tid: 1, lon: -100 },
			{ tid: 2, lon: -80 },
			{ tid: 3, lon: undefined },
		]);

		assert.equal(sides?.get(1), "west");
		assert.equal(sides?.get(2), "east");
		assert.equal(sides?.get(3), "east");
	});

	test("returns undefined when no school has a longitude", () => {
		assert.equal(
			splitSchoolsEastWest([
				{ tid: 1, lon: undefined },
				{ tid: 2, lon: undefined },
			]),
			undefined,
		);
		assert.equal(splitSchoolsEastWest([]), undefined);
	});
});
