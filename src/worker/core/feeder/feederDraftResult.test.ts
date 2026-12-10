import { assert, test } from "vitest";
import { feederDraftResultForExport } from "./runFeederProOffseason.ts";

test("an undrafted export still writes the pro pid", () => {
	const result = feederDraftResultForExport(
		2026,
		{ collegePid: 12, crossLeagueKey: "college-12" },
		[
			{
				crossLeagueKey: "college-12",
				draft: { pick: 0, round: 0, tid: -1, year: 2026 },
				pid: 440,
				tid: -1,
			},
		],
	);

	assert.ok(result);
	assert.equal(result.proPid, 440);
	assert.equal(result.round, 0);
	assert.equal(result.collegePid, 12);
});

test("a drafted export keeps the signing team and the pick", () => {
	const result = feederDraftResultForExport(
		2026,
		{ collegePid: 8, crossLeagueKey: "college-8" },
		[
			{
				crossLeagueKey: "college-8",
				draft: { pick: 14, round: 1, tid: 3, year: 2026 },
				pid: 90,
				tid: 3,
			},
		],
	);

	assert.ok(result);
	assert.equal(result.proPid, 90);
	assert.equal(result.proTid, 3);
	assert.equal(result.round, 1);
	assert.equal(result.pick, 14);
});
