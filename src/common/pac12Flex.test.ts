import { assert, test } from "vitest";
import {
	countsTowardConferenceRecord,
	seedPac12FlexGames,
	selectPac12FlexGames,
} from "./pac12Flex.ts";

test("a flex game does not count in the conference record", () => {
	assert.strictEqual(countsTowardConferenceRecord(true, true), false);
	assert.strictEqual(countsTowardConferenceRecord(true, undefined), true);
	assert.strictEqual(countsTowardConferenceRecord(false, undefined), false);
});

test("the published flex week starts at four host stadiums", () => {
	const abbrevToTid = new Map([
		["USU", 1],
		["BOISE", 2],
		["CSU", 3],
		["TXST", 4],
		["FRES", 5],
		["SDSU", 6],
		["WSU", 7],
		["ORST", 8],
	]);
	assert.deepStrictEqual(seedPac12FlexGames(abbrevToTid), [
		[1, 2],
		[3, 4],
		[5, 6],
		[7, 8],
	]);
});

test("a clear contender gets the most winnable opponent that is not a second trip", () => {
	const homes = [1, 2, 3, 4];
	const roads = [5, 6, 7, 8];
	const resume = new Map([
		[1, 0],
		[2, 5],
		[3, 0],
		[4, 0],
		[5, 1],
		[6, 1],
		[7, 1],
		[8, 30],
	]);
	const visitedHome = new Map<number, ReadonlySet<number>>([[8, new Set([1])]]);
	const games = selectPac12FlexGames({ homes, roads, visitedHome, resume });
	const opponent = games
		.find(([home, away]) => home === 8 || away === 8)
		?.find((tid) => tid !== 8);
	assert.ok(opponent === 3 || opponent === 4);
});

test("reselection will not send a team back to a stadium it already visited", () => {
	const homes = [1, 2, 3, 4];
	const roads = [5, 6, 7, 8];
	const resume = new Map(homes.concat(roads).map((tid) => [tid, 1]));
	const visitedHome = new Map<number, ReadonlySet<number>>([[5, new Set([1])]]);
	const games = selectPac12FlexGames({ homes, roads, visitedHome, resume });
	assert.ok(!games.some(([home, away]) => home === 1 && away === 5));
});

test("a team that still needs a quality win gets the strongest legal opponent", () => {
	const homes = [1, 2, 3, 4];
	const roads = [5, 6, 7, 8];
	const resume = new Map([
		[1, 9.2],
		[2, 8.5],
		[3, 3],
		[4, 4],
		[5, 9],
		[6, 8.9],
		[7, 8.8],
		[8, 10],
	]);
	const games = selectPac12FlexGames({
		homes,
		roads,
		visitedHome: new Map(),
		resume,
	});
	assert.ok(games.some(([home, away]) => home === 2 && away === 8));
});
