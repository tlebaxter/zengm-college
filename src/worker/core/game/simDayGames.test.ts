import { assert, test } from "vitest";
import {
	assembleDayResults,
	gameSimWorkerCount,
	runGameSlots,
	selectParallelIndexes,
	type SchedulableGame,
} from "./simDayGames.ts";

const game = (
	index: number,
	homeTid: number,
	awayTid: number,
	forceWin = false,
): SchedulableGame => ({
	index,
	homeTid,
	awayTid,
	forceWin,
});

test("results stay in schedule order when games finish out of order", async () => {
	const finished: number[] = [];
	const run = async (n: number) => {
		await new Promise((resolve) => {
			setTimeout(resolve, (3 - n) * 15);
		});
		finished.push(n);
		return n * 10;
	};
	const results = await runGameSlots([0, 1, 2], [run, run, run]);

	assert.deepEqual(finished, [2, 1, 0]);
	assert.deepEqual(results, [0, 10, 20]);
});

test("a repeated team id stays off the parallel runner", () => {
	const games = [game(0, 1, 2), game(1, 2, 3), game(2, 4, 5)];
	assert.deepEqual(
		selectParallelIndexes({ games, playByPlay: false, singleGame: false }),
		[],
	);
});

test("one game, play by play, and force win never enter the pool", () => {
	const games = [game(0, 1, 2), game(1, 3, 4), game(2, 5, 6, true)];

	assert.deepEqual(
		selectParallelIndexes({
			games: [game(0, 1, 2)],
			playByPlay: false,
			singleGame: false,
		}),
		[],
	);
	assert.deepEqual(
		selectParallelIndexes({ games, playByPlay: true, singleGame: false }),
		[],
	);
	assert.deepEqual(
		selectParallelIndexes({ games, playByPlay: false, singleGame: true }),
		[],
	);
	assert.deepEqual(
		selectParallelIndexes({ games, playByPlay: false, singleGame: false }),
		[0, 1],
	);
});

test("a force-win game can share a team without blocking the other games", () => {
	const games = [game(0, 1, 2), game(1, 1, 3, true), game(2, 4, 5)];
	assert.deepEqual(
		selectParallelIndexes({ games, playByPlay: false, singleGame: false }),
		[0, 2],
	);
});

test("the runner stays within the pool size and never overlaps a team", async () => {
	const games = [game(0, 1, 2), game(1, 3, 4), game(2, 5, 6), game(3, 7, 8)];
	const indexes = selectParallelIndexes({
		games,
		playByPlay: false,
		singleGame: false,
	});
	assert.deepEqual(indexes, [0, 1, 2, 3]);

	let inFlight = 0;
	let maxInFlight = 0;
	const inFlightTids = new Set<number>();
	let started = 0;
	let release: (() => void) | undefined;
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});

	const pending = runGameSlots(indexes, [
		async (index) => {
			started += 1;
			inFlight += 1;
			maxInFlight = Math.max(maxInFlight, inFlight);
			const matchup = games[index]!;
			assert.equal(inFlightTids.has(matchup.homeTid), false);
			assert.equal(inFlightTids.has(matchup.awayTid), false);
			inFlightTids.add(matchup.homeTid);
			inFlightTids.add(matchup.awayTid);
			await gate;
			inFlightTids.delete(matchup.homeTid);
			inFlightTids.delete(matchup.awayTid);
			inFlight -= 1;
			return index;
		},
		async (index) => {
			started += 1;
			inFlight += 1;
			maxInFlight = Math.max(maxInFlight, inFlight);
			const matchup = games[index]!;
			assert.equal(inFlightTids.has(matchup.homeTid), false);
			assert.equal(inFlightTids.has(matchup.awayTid), false);
			inFlightTids.add(matchup.homeTid);
			inFlightTids.add(matchup.awayTid);
			await gate;
			inFlightTids.delete(matchup.homeTid);
			inFlightTids.delete(matchup.awayTid);
			inFlight -= 1;
			return index;
		},
	]);

	await new Promise((resolve) => {
		setTimeout(resolve, 20);
	});
	assert.equal(started, 2);
	assert.equal(maxInFlight, 2);
	release!();
	assert.deepEqual(await pending, [0, 1, 2, 3]);
	assert.equal(maxInFlight, 2);
});

test("day results follow schedule order and skip a failed force win", () => {
	const results = assembleDayResults(
		4,
		new Map<number, string>([
			[0, "a"],
			[2, "c"],
			[1, "b"],
		]),
	);
	assert.deepEqual(results, ["a", "b", "c"]);
});

test("worker count leaves a core for the main worker and caps at 8", () => {
	assert.equal(gameSimWorkerCount(1, 8), 0);
	assert.equal(gameSimWorkerCount(10, 4), 3);
	assert.equal(gameSimWorkerCount(100, 16), 8);
	assert.equal(gameSimWorkerCount(4, 1), 1);
});
