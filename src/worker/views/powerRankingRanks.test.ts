import { assert, test } from "vitest";
import { assignPowerRankingRanks } from "./powerRankings.ts";

const team = (subdivision: "fbs" | "fcs" | undefined, score: number) => ({
	subdivision,
	powerRankings: {
		score,
		rank: 0,
		other: { ovr: score },
		otherCurrent: { ovr: score },
	},
});

test("each subdivision ranks from 1 when the split is on", () => {
	const fbs = team("fbs", 90);
	const fcs = team("fcs", 40);
	assignPowerRankingRanks([fbs, fcs], true);

	assert.strictEqual(fbs.powerRankings.rank, 1);
	assert.strictEqual(fcs.powerRankings.rank, 1);
});

test("one list keeps a single ranking when the split is off", () => {
	const better = team(undefined, 90);
	const worse = team(undefined, 40);
	assignPowerRankingRanks([worse, better], false);

	assert.strictEqual(better.powerRankings.rank, 1);
	assert.strictEqual(worse.powerRankings.rank, 2);
});
