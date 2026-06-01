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

const makePlayer = ({
	pid,
	preserveEligibility,
	score,
}: {
	pid: number;
	preserveEligibility?: boolean;
	score: number;
}) => ({
	pid,
	preserveEligibility,
	ratings: {
		ovrs: makeOvrs(score),
		pos: "WR",
	},
});

describe("comparePlayersForFootballDepth", () => {
	test("moves comparable protected players behind non-protected players", () => {
		const protectedPlayer = makePlayer({
			pid: 1,
			preserveEligibility: true,
			score: 75,
		});
		const availablePlayer = makePlayer({
			pid: 2,
			score: 70,
		});

		assert.strictEqual(
			comparePlayersForFootballDepth(
				protectedPlayer,
				availablePlayer,
				"QB",
				true,
			),
			1,
		);
		assert.strictEqual(
			comparePlayersForFootballDepth(
				availablePlayer,
				protectedPlayer,
				"QB",
				true,
			),
			-1,
		);
	});

	test("still plays protected players when they are clearly better", () => {
		const protectedPlayer = makePlayer({
			pid: 1,
			preserveEligibility: true,
			score: 90,
		});
		const availablePlayer = makePlayer({
			pid: 2,
			score: 70,
		});

		assert(
			comparePlayersForFootballDepth(
				protectedPlayer,
				availablePlayer,
				"QB",
				true,
			) < 0,
		);
	});

	test("uses ratings order when eligibility preservation is disabled", () => {
		const protectedPlayer = makePlayer({
			pid: 1,
			preserveEligibility: true,
			score: 75,
		});
		const availablePlayer = makePlayer({
			pid: 2,
			score: 70,
		});

		assert(
			comparePlayersForFootballDepth(
				protectedPlayer,
				availablePlayer,
				"QB",
				false,
			) < 0,
		);
	});
});
