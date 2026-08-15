import { assert, describe, test } from "vitest";
import { POSITIONS } from "../../../common/constants.football.ts";
import type { Position } from "../../../common/types.football.ts";
import { comparePlayersForFootballDepth } from "./genDepth.football.ts";

const makeOvrs = (score: number): Record<Position, number> => {
	const ovrs = {} as Record<Position, number>;
	for (const pos of POSITIONS) {
		ovrs[pos] = score;
	}
	return ovrs;
};

const makePlayer = ({ pid, score }: { pid: number; score: number }) => ({
	pid,
	ratings: {
		ovrs: makeOvrs(score),
		pos: "WR",
	},
});

describe("comparePlayersForFootballDepth", () => {
	test("ranks the higher-rated player first", () => {
		const better = makePlayer({
			pid: 1,
			score: 75,
		});
		const worse = makePlayer({
			pid: 2,
			score: 70,
		});

		assert(comparePlayersForFootballDepth(better, worse, "QB") < 0);
		assert(comparePlayersForFootballDepth(worse, better, "QB") > 0);
	});

	test("breaks rating ties with a deterministic pid order", () => {
		const lowerPid = makePlayer({
			pid: 1,
			score: 70,
		});
		const higherPid = makePlayer({
			pid: 2,
			score: 70,
		});

		assert.strictEqual(
			comparePlayersForFootballDepth(lowerPid, higherPid, "QB"),
			1,
		);
		assert.strictEqual(
			comparePlayersForFootballDepth(higherPid, lowerPid, "QB"),
			-1,
		);
	});
});
