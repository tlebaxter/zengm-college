import { assert, test } from "vitest";
import { COLLEGIATE_TEAMS } from "../../common/collegeDefaultData.ts";
import {
	apScore,
	rankCommittee,
	resumeScore,
	type ResumeGame,
	type ResumeResult,
	type ResumeTier,
} from "../../common/collegiateResume.ts";
import type { HeadToHead } from "../../common/types.ts";
import {
	getCollegiateSos,
	getOpponentTiersFromHeadToHead,
	getPowerRankingScore,
} from "./powerRankingScore.ts";

const slate = (
	count: number,
	result: ResumeResult,
	tier: ResumeTier,
	winPct: number,
	opponentTidStart: number,
	margin = 0,
): ResumeGame[] =>
	Array.from({ length: count }, (_, index) => ({
		opponentTid: opponentTidStart + index,
		opponentTier: tier,
		opponentWinPct: winPct,
		result,
		margin,
	}));

const findTeam = (region: string) => {
	const team = COLLEGIATE_TEAMS.find((t) => t.region === region);
	if (!team || team.collegiateTier === undefined) {
		throw new Error(`Missing collegiate team ${region}`);
	}
	return team;
};

test("Pac-12, Mountain West, and Sun Belt opponents contribute G6 (0), not P4", () => {
	const fresnoState = findTeam("Fresno State");
	const sanDiegoState = findTeam("San Diego State");
	const unlv = findTeam("UNLV");
	const marshall = findTeam("Marshall");

	assert.strictEqual(fresnoState.collegiateTier, "G6");
	assert.strictEqual(sanDiegoState.collegiateTier, "G6");
	assert.strictEqual(unlv.collegiateTier, "G6");
	assert.strictEqual(marshall.collegiateTier, "G6");

	assert.strictEqual(
		getCollegiateSos([
			fresnoState.collegiateTier,
			sanDiegoState.collegiateTier,
			unlv.collegiateTier,
			marshall.collegiateTier,
		]),
		0,
	);
});

test("FCS cupcakes pull SOS down", () => {
	const sos = getCollegiateSos([
		"G6",
		"G6",
		"G6",
		"G6",
		"G6",
		"G6",
		"G6",
		"FCS",
	]);
	assert.strictEqual(sos, -1 / 8);
});

test("P4-heavy schedules have high SOS", () => {
	const sos = getCollegiateSos([
		"P4",
		"P4",
		"P4",
		"P4",
		"P4",
		"P4",
		"P4",
		"P4",
		"P4",
		"G6",
		"G6",
		"FCS",
	]);
	assert.strictEqual(sos, (9 - 1) / 12);
});

test("head-to-head opponent tiers use each game and keep Pac-12 as G6", () => {
	const fresnoState = findTeam("Fresno State");
	const pennState = findTeam("Penn State");
	const montana = COLLEGIATE_TEAMS.find((t) => t.collegiateTier === "FCS");
	if (!montana) {
		throw new Error("Missing FCS team");
	}

	const regularSeason: HeadToHead["regularSeason"] = {};
	const addMatchup = (tid0: number, tid1: number) => {
		const firstTid = Math.min(tid0, tid1);
		const secondTid = Math.max(tid0, tid1);
		regularSeason[firstTid] ??= {};
		regularSeason[firstTid]![secondTid] = {
			won: 1,
			lost: 0,
			tied: 0,
			otl: 0,
			otw: 0,
			pts: 31,
			oppPts: 17,
		};
	};
	addMatchup(fresnoState.tid, pennState.tid);
	addMatchup(fresnoState.tid, montana.tid);

	const headToHead: HeadToHead = {
		season: 2036,
		regularSeason,
		playoffs: {},
	};

	const tierByTid = new Map([
		[fresnoState.tid, fresnoState.collegiateTier],
		[pennState.tid, pennState.collegiateTier],
		[montana.tid, montana.collegiateTier],
	]);

	const fresnoTiers = getOpponentTiersFromHeadToHead(
		fresnoState.tid,
		headToHead,
		tierByTid,
	);
	assert.deepEqual(
		fresnoTiers.toSorted(),
		(["FCS", "P4"] as const).toSorted() as unknown as typeof fresnoTiers,
	);
	assert.strictEqual(getCollegiateSos(fresnoTiers), 0);
});

test("same ovr: 10-3 G6 with high MOV ranks below 8-4 P4 with SOS", () => {
	const ovr = -50;
	const numGames = 12;

	const g6Score = getPowerRankingScore({
		mov: 137 / 13,
		gp: 13,
		numGames,
		ovr,
		winsLastTen: 8,
		collegiateSos: 0,
	});
	const p4Score = getPowerRankingScore({
		mov: 30 / 12,
		gp: 12,
		numGames,
		ovr,
		winsLastTen: 7,
		collegiateSos: 1,
	});

	assert(p4Score > g6Score);
});

test("omitting SOS matches the non-collegiate formula", () => {
	const mov = 6.5;
	const gp = 12;
	const numGames = 12;
	const ovr = 48;
	const winsLastTen = 7;
	const legacy =
		(mov * gp) / numGames + ovr * 0.6 - 30 + (-10 + 2 * winsLastTen);

	assert.strictEqual(
		getPowerRankingScore({
			mov,
			gp,
			numGames,
			ovr,
			winsLastTen,
		}),
		legacy,
	);
});

test("a finished 12-0 Group of Six season stays behind a 10-2 Power season", () => {
	const groupOfSix = slate(12, "win", "G6", 0.45, 1);
	const tenAndTwo = [
		...slate(10, "win", "P4", 0.55, 300),
		...slate(2, "loss", "P4", 0.55, 320),
	];
	const finished = { ovr: 70, gamesPlayed: 12, scheduledGames: 12 };
	assert.ok(
		apScore({ games: tenAndTwo, ...finished }) >
			apScore({ games: groupOfSix, ...finished }),
	);
	assert.ok(resumeScore(tenAndTwo) > resumeScore(groupOfSix));
});

test("one win over a winning Power team moves a Group of Six season ahead of a 9-3 only", () => {
	const groupOfSix = slate(12, "win", "G6", 0.45, 1);
	const marquee = [
		...slate(11, "win", "G6", 0.45, 1),
		{
			opponentTid: 100,
			opponentTier: "P4" as const,
			opponentWinPct: 0.67,
			result: "win" as const,
			margin: 0,
		},
	];
	const nineAndThree = [
		...slate(9, "win", "P4", 0.55, 200),
		...slate(3, "loss", "P4", 0.55, 220),
	];
	const tenAndTwo = [
		...slate(10, "win", "P4", 0.55, 300),
		...slate(2, "loss", "P4", 0.55, 320),
	];
	const finished = { ovr: 70, gamesPlayed: 12, scheduledGames: 12 };
	assert.ok(
		apScore({ games: nineAndThree, ...finished }) >
			apScore({ games: groupOfSix, ...finished }),
	);
	assert.ok(
		apScore({ games: marquee, ...finished }) >
			apScore({ games: nineAndThree, ...finished }),
	);
	assert.ok(
		apScore({ games: tenAndTwo, ...finished }) >
			apScore({ games: marquee, ...finished }),
	);
});

test("a 30-point margin does not flip the committee", () => {
	const groupOfSix = slate(12, "win", "G6", 0.45, 1);
	const blowout = groupOfSix.map((row) => ({ ...row, margin: 30 }));
	const tenAndTwo = [
		...slate(10, "win", "P4", 0.55, 300),
		...slate(2, "loss", "P4", 0.55, 320),
	];
	const order = (games: ResumeGame[]) =>
		rankCommittee([
			{ tid: 1, games },
			{ tid: 2, games: tenAndTwo },
		]).map((row) => row.tid);
	assert.deepEqual(order(blowout), order(groupOfSix));
	assert.deepEqual(order(groupOfSix), [2, 1]);
});
