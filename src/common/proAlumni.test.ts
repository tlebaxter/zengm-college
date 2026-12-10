import { assert, test } from "vitest";
import {
	careerCountingLine,
	hasPlayedProGame,
	isProAlum,
	proAlumniDraftText,
	proCareerStats,
	proPlayerUrl,
} from "./proAlumni.ts";

test("draft text distinguishes a pick from an undrafted player", () => {
	assert.equal(proAlumniDraftText(1, 4), "Round 1, Pick 4");
	assert.equal(proAlumniDraftText(0, 0), "UDFA");
});

test("pro profile url points at the linked league player", () => {
	assert.equal(proPlayerUrl(4, 88), "/l/4/player/88");
});

test("pro career ignores seasons through the draft year", () => {
	const college = {
		playoffs: false,
		season: 2026,
		gp: 12,
		rusYds: 18,
		recYds: 457,
	};
	const pro = { playoffs: false, season: 2027, gp: 8, rusYds: 40 };
	const stats = [college, pro];
	const proStats = proCareerStats(stats, 2026);

	assert.deepEqual(proStats, [pro]);
	assert.equal(careerCountingLine(proStats), "40 rush yds");
	assert.equal(hasPlayedProGame(proStats), true);
	assert.equal(isProAlum(-1, stats, 2026), true);
	assert.equal(isProAlum(-1, [college], 2026), false);
	assert.equal(isProAlum(3, [college], 2026), true);
	assert.equal(
		isProAlum(-1, [{ playoffs: true, season: 2027, gp: 2 }], 2026),
		false,
	);
});

test("career line keeps the main counting stats", () => {
	const line = careerCountingLine([
		{ playoffs: false, pssYds: 3200, rusYds: 400, recYds: 0, defTck: 0 },
		{ playoffs: true, pssYds: 300 },
	]);
	assert.equal(line, "3200 pass yds, 400 rush yds");
});
