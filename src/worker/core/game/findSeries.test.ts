import { assert, beforeEach, describe, test } from "vitest";
import { resetG } from "../../../test/helpers.ts";
import { g } from "../../util/index.ts";
import type { PlayoffSeries } from "../../../common/types.ts";
import { findSeries } from "./writeGameStats.ts";

const team = (tid: number) => ({
	tid,
	cid: 0,
	seed: tid,
	won: 0,
});

const matchup = (homeTid: number, awayTid: number) => ({
	home: team(homeTid),
	away: team(awayTid),
});

beforeEach(() => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
});

describe("findSeries", () => {
	test("records the CFP final when the user plays an FCS team and currentRound is their bracket", () => {
		const fcsTitle = matchup(20, 21);
		const cfpTitle = matchup(10, 11);
		const playoffSeries = {
			currentRound: 1,
			season: 2026,
			series: [[matchup(20, 22)], [fcsTitle]],
			extraSeries: [[matchup(10, 12)], [], [], [], [cfpTitle]],
		} as PlayoffSeries;

		assert.strictEqual(findSeries(playoffSeries, 11, 10), cfpTitle);
		assert.strictEqual(findSeries(playoffSeries, 20, 21), fcsTitle);
	});
});
