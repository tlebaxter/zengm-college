import { assert, describe, test } from "vitest";
import {
	averageOpponentQuality,
	beatWinningFbsTeam,
	rankAp,
	rankCommittee,
	resumeScore,
	type ApTeam,
	type CommitteeTeam,
	type ResumeGame,
	type ResumeResult,
	type ResumeTier,
} from "./collegiateResume.ts";

const game = (
	opponentTid: number,
	opponentTier: ResumeTier,
	opponentWinPct: number,
	result: ResumeResult,
	margin = 0,
): ResumeGame => ({
	opponentTid,
	opponentTier,
	opponentWinPct,
	result,
	margin,
});

const slate = (
	count: number,
	result: ResumeResult,
	tier: ResumeTier,
	winPct: number,
	opponentTidStart: number,
	margin = 0,
): ResumeGame[] =>
	Array.from({ length: count }, (_, index) =>
		game(opponentTidStart + index, tier, winPct, result, margin),
	);

const team = (
	tid: number,
	games: ResumeGame[],
	quarterbackUnavailable = false,
): CommitteeTeam => ({
	tid,
	games,
	quarterbackUnavailable,
});

const orderOf = (teams: CommitteeTeam[]) =>
	rankCommittee(teams).map((row) => row.tid);

const finishedAp = (
	tid: number,
	games: ResumeGame[],
	overrides: Partial<ApTeam> = {},
): ApTeam => ({
	tid,
	games,
	ovr: 70,
	gamesPlayed: 12,
	scheduledGames: 12,
	lastTenMargin: 0,
	...overrides,
});

const apOrder = (teams: ApTeam[]) => rankAp(teams).map((row) => row.tid);

describe("committee tiebreakers", () => {
	test("head-to-head swaps neighbors inside the band and not across it", () => {
		const closeWinner = team(1, [
			game(2, "G6", 0.8, "loss"),
			...slate(4, "win", "P4", 0.5, 10),
		]);
		const closeLoser = team(2, [
			game(1, "P4", 0.7, "win"),
			...slate(3, "win", "G6", 0.5, 20),
		]);
		assert.deepEqual(orderOf([closeWinner, closeLoser]), [2, 1]);

		const clear = team(3, [
			game(4, "G6", 0.5, "loss"),
			...slate(5, "win", "P4", 0.5, 30),
		]);
		const upset = team(4, [
			game(3, "P4", 0.8, "win"),
			game(40, "G6", 0.5, "win"),
		]);
		assert.deepEqual(orderOf([clear, upset]), [3, 4]);
	});

	test("common opponents split a remaining tie", () => {
		const betterCommon = team(1, [
			game(10, "P4", 0.58, "win"),
			game(11, "P4", 0.18, "win"),
			game(12, "P4", 0.18, "loss"),
		]);
		const worseCommon = team(2, [
			game(10, "P4", 0.58, "loss"),
			game(11, "P4", 0.18, "win"),
			game(13, "P4", 0.18, "win"),
		]);
		assert.ok(
			Math.abs(
				resumeScore(betterCommon.games) - resumeScore(worseCommon.games),
			) < 0.05,
		);
		assert.strictEqual(
			averageOpponentQuality(betterCommon.games),
			averageOpponentQuality(worseCommon.games),
		);
		assert.deepEqual(orderOf([worseCommon, betterCommon]), [1, 2]);
	});

	test("an unavailable quarterback sorts last inside a tie", () => {
		const games = [game(10, "P4", 0.5, "win")];
		assert.deepEqual(
			orderOf([team(1, games, true), team(2, games, false)]),
			[2, 1],
		);
	});

	test("team id is the final tiebreak", () => {
		const games = [game(10, "P4", 0.5, "win")];
		assert.deepEqual(orderOf([team(8, games), team(3, games)]), [3, 8]);
	});

	test("a head-to-head cycle keeps the schedule order", () => {
		const quality = (winPct: number) => game(0, "P4", winPct, "win");
		const cycle = [
			team(1, [quality(0.9), game(2, "P4", 0.5, "win")]),
			team(2, [quality(0.6), game(3, "P4", 0.5, "win")]),
			team(3, [quality(0.3), game(1, "P4", 0.5, "win")]),
		];
		const resumes = cycle.map((row) => resumeScore(row.games));
		const maxGap = Math.max(...resumes) - Math.min(...resumes);
		assert.ok(maxGap < 2);
		assert.deepEqual(orderOf(cycle), [1, 2, 3]);
	});
});

describe("FCS at-large gate", () => {
	test("only a win over a winning FBS team opens the door", () => {
		assert.strictEqual(
			beatWinningFbsTeam(slate(12, "win", "FCS", 0.6, 1)),
			false,
		);
		assert.strictEqual(
			beatWinningFbsTeam([
				...slate(11, "win", "FCS", 0.6, 1),
				game(50, "P4", 0.4, "win"),
			]),
			false,
		);
		assert.strictEqual(
			beatWinningFbsTeam([
				...slate(11, "win", "FCS", 0.6, 1),
				game(50, "P4", 0.75, "win"),
			]),
			true,
		);
		assert.strictEqual(
			beatWinningFbsTeam([
				...slate(11, "win", "FCS", 0.6, 1),
				game(50, "G6", 0.5, "win"),
			]),
			true,
		);
	});
});

describe("AP ballot", () => {
	const powerTenAndTwo = [
		...slate(10, "win", "P4", 0.55, 300),
		...slate(2, "loss", "P4", 0.55, 320),
	];
	const groupOfSix = slate(12, "win", "G6", 0.45, 1);

	test("a 10-2 Power slate stays ahead of a 12-0 Group of Six slate", () => {
		assert.deepEqual(
			apOrder([finishedAp(1, groupOfSix), finishedAp(2, powerTenAndTwo)]),
			[2, 1],
		);
	});

	test("a capped margin separates resumes the committee leaves tied", () => {
		const close = [game(10, "P4", 0.5, "win", 0)];
		const blowout = [game(11, "P4", 0.5, "win", 30)];
		assert.deepEqual(orderOf([team(1, close), team(2, blowout)]), [1, 2]);
		assert.deepEqual(
			apOrder([finishedAp(1, close), finishedAp(2, blowout)]),
			[2, 1],
		);
	});

	test("a previous No. 1 with a modestly worse resume stays nearby", () => {
		const base = slate(8, "win", "P4", 0.55, 1);
		const order = apOrder([
			finishedAp(1, base, { previousRank: 1 }),
			finishedAp(2, [...base, game(90, "G6", 0.3, "win")]),
			finishedAp(3, [...base, game(91, "G6", 0.25, "win")]),
			finishedAp(4, base),
		]);
		assert.ok(order.indexOf(1) <= 1);
	});

	test("a loss to an FCS opponent drops a previous No. 1", () => {
		const base = slate(8, "win", "P4", 0.55, 1);
		assert.deepEqual(
			apOrder([
				finishedAp(1, [...base, game(50, "FCS", 0.5, "loss")], {
					previousRank: 1,
				}),
				finishedAp(2, [...base, game(60, "P4", 0.55, "win")]),
			]),
			[2, 1],
		);
	});
});
