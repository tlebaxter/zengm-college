import { assert, describe, test } from "vitest";
import { updateAlumniWealth } from "./updateAlumniWealth.ts";

describe("updateAlumniWealth", () => {
	test("does not jump alumni wealth after one title-level season", () => {
		const result = updateAlumniWealth({
			alumniWealth: 50,
			alumniWealthBaseline: 50,
			historyAlumniSuccess: [],
			initialAlumniWealth: 50,
			seasonScore: 100,
		});

		assert(result.alumniWealth <= 51);
	});

	test("moves gradually over a decade of success", () => {
		let result = updateAlumniWealth({
			alumniWealth: 50,
			alumniWealthBaseline: 50,
			historyAlumniSuccess: [],
			initialAlumniWealth: 50,
			seasonScore: 100,
		});

		for (let i = 0; i < 9; i++) {
			result = updateAlumniWealth({
				alumniWealth: result.alumniWealth,
				alumniWealthBaseline: result.alumniWealthBaseline,
				historyAlumniSuccess: result.historyAlumniSuccess,
				initialAlumniWealth: 50,
				seasonScore: 100,
			});
		}

		assert(result.alumniWealth > 50);
		assert(result.alumniWealth <= 60);
	});
});
