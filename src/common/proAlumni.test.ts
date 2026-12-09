import { assert, test } from "vitest";
import {
	careerCountingLine,
	proAlumniDraftText,
	proPlayerUrl,
} from "./proAlumni.ts";

test("draft text distinguishes a pick from an undrafted player", () => {
	assert.equal(proAlumniDraftText(1, 4), "Round 1, Pick 4");
	assert.equal(proAlumniDraftText(0, 0), "UDFA");
});

test("pro profile url points at the linked league player", () => {
	assert.equal(proPlayerUrl(4, 88), "/l/4/player/88");
});

test("career line keeps the main counting stats", () => {
	const line = careerCountingLine([
		{ playoffs: false, pssYds: 3200, rusYds: 400, recYds: 0, defTck: 0 },
		{ playoffs: true, pssYds: 300 },
	]);
	assert.equal(line, "3200 pass yds, 400 rush yds");
});
