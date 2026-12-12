import { assert, describe, test } from "vitest";
import {
	BOWL_WEEK_ORDER,
	CFP_FIRST_ROUND_DATE,
	CFP_SECOND_ROUND_DATE,
	CELEBRATION_BOWL,
	FBS_BOWLS_2026,
	PAC12_LEGACY_REGIONS,
	getCfpRotation,
	postseasonOrder,
} from "./collegiateBowls2026.ts";
import {
	FIRST_ROUND_PAIRS,
	SECOND_ROUND_HOME_SEEDS,
	applyCfpUserPick,
	assignCelebrationBowl,
	assignCfpBowlPaths,
	assignCollegiateBowls,
	bracketBoardOutcome,
	buildCfpField,
	buildFcsFirstRound,
	buildFcsSecondRound,
	buildFirstRound,
	buildQuarterfinals,
	buildSecondRound,
	buildSemifinals,
	buildSelectionCards,
	choosePostseasonDay,
	fcsSeedsFromTeams,
	type AssignableBowlTeam,
	type CfpCandidate,
	type CfpSeed,
} from "./collegiateCfp.ts";
import type { BowlDefinition } from "./collegiateBowls2026.ts";
import {
	beatWinningFbsTeam,
	rankCommittee,
	resumeScore,
	type CommitteeTeam,
	type ResumeGame,
	type ResumeResult,
	type ResumeTier,
} from "./collegiateResume.ts";

const candidate = (
	overrides: Partial<CfpCandidate> & Pick<CfpCandidate, "tid" | "conference">,
): CfpCandidate => ({
	cid: 0,
	region: overrides.conference,
	won: 10,
	lost: 2,
	tied: 0,
	rank: overrides.tid,
	confChampion: false,
	lat: 0,
	lon: 0,
	...overrides,
});

const bowlTeam = (
	overrides: Partial<AssignableBowlTeam> &
		Pick<AssignableBowlTeam, "tid" | "conference" | "region">,
): AssignableBowlTeam => ({
	cid: overrides.tid,
	won: 8,
	lost: 4,
	tied: 0,
	rank: overrides.tid,
	tier: "P4",
	...overrides,
});

describe("2026-27 bowl catalog", () => {
	test("lists 36 non-playoff FBS bowls and keeps the New Year's Six as playoff sites", () => {
		assert.strictEqual(FBS_BOWLS_2026.length, 36);
		const names = FBS_BOWLS_2026.map((definition) => definition.name).join(" ");
		for (const playoffName of [
			"Rose Bowl",
			"Sugar Bowl",
			"Orange Bowl",
			"Cotton Bowl",
			"Fiesta Bowl",
			"Peach Bowl",
		]) {
			assert.strictEqual(names.includes(playoffName), false);
		}
		assert.strictEqual(PAC12_LEGACY_REGIONS.length, 10);
		assert.strictEqual(
			FBS_BOWLS_2026.find((definition) => definition.id === "alamo")?.payout,
			8250,
		);
	});

	test("plays the first round after the Celebration Bowl and before December 15", () => {
		assert.ok(
			postseasonOrder(CELEBRATION_BOWL.month, CELEBRATION_BOWL.day) <
				CFP_FIRST_ROUND_DATE.order,
		);
		assert.ok(CFP_FIRST_ROUND_DATE.order < postseasonOrder(12, 15));
	});
});

describe("CFP rotation", () => {
	test("uses the 2027-28 quarterfinal bowls, then a different set the next season", () => {
		const thisSeason = getCfpRotation(2027).quarterfinals.map(
			(site) => site.id,
		);
		const nextSeason = getCfpRotation(2028).quarterfinals.map(
			(site) => site.id,
		);
		assert.deepEqual(thisSeason, ["sugar", "fiesta", "peach", "rose"]);
		assert.notDeepEqual(nextSeason, thisSeason);
		assert.deepEqual(
			getCfpRotation(2033).quarterfinals.map((site) => site.id),
			thisSeason,
		);
	});
});

describe("24-team field", () => {
	const powerChampionTids = new Set([1, 3, 4, 5]);
	const teams = [
		candidate({ tid: 1, conference: "SEC", region: "Georgia", rank: 0 }),
		candidate({ tid: 2, conference: "SEC", region: "Alabama", rank: 3 }),
		candidate({ tid: 3, conference: "Big Ten", region: "Ohio State", rank: 1 }),
		candidate({ tid: 4, conference: "ACC", region: "Clemson", rank: 4 }),
		candidate({ tid: 5, conference: "Big 12", region: "Texas Tech", rank: 6 }),
		candidate({
			tid: 6,
			conference: "MAC",
			region: "Toledo",
			rank: 2,
			confChampion: false,
		}),
		candidate({
			tid: 7,
			conference: "American",
			region: "Tulane",
			rank: 20,
			confChampion: true,
		}),
		candidate({
			tid: 8,
			conference: "FBS Independents",
			region: "Notre Dame",
			rank: 8,
		}),
		candidate({
			tid: 9,
			conference: "FBS Independents",
			region: "Notre Dame",
			rank: 40,
		}),
		...Array.from({ length: 20 }, (_, index) =>
			candidate({
				tid: 100 + index,
				conference: "Sun Belt",
				region: `Sun Belt ${index}`,
				rank: 10 + index,
			}),
		),
	];

	test("takes power champions from the regular-season leader and fills 24 teams", () => {
		const field = buildCfpField(teams, powerChampionTids);
		assert.strictEqual(field.length, 24);
		const georgia = field.find((team) => team.tid === 1);
		assert.strictEqual(georgia?.autoBid, "p4");
		assert.strictEqual(georgia?.seed, 1);
		assert.strictEqual(
			field.find((team) => team.tid === 2)?.autoBid,
			"atLarge",
		);
	});

	test("gives the Group of Six bid to the highest-ranked team, champion or not", () => {
		const field = buildCfpField(teams, powerChampionTids);
		assert.strictEqual(field.find((team) => team.tid === 6)?.autoBid, "g6");
		assert.strictEqual(
			field.find((team) => team.tid === 7)?.autoBid,
			"atLarge",
		);
	});

	test("lets Notre Dame in only by rank", () => {
		const field = buildCfpField(teams, powerChampionTids);
		const rankedIn = field.find((team) => team.tid === 8);
		assert.strictEqual(rankedIn?.autoBid, "atLarge");
		assert.strictEqual(
			field.some((team) => team.tid === 9),
			false,
		);
	});

	test("gives the power bid to the standings champion when a teammate ranks higher", () => {
		const field = buildCfpField(teams, new Set([2, 3, 4, 5]));
		assert.strictEqual(field.find((team) => team.tid === 2)?.autoBid, "p4");
		assert.strictEqual(
			field.find((team) => team.tid === 1)?.autoBid,
			"atLarge",
		);
		assert.strictEqual(field.find((team) => team.tid === 1)?.seed, 1);
	});
});

const resumeGame = (
	opponentTid: number,
	opponentTier: ResumeTier,
	opponentWinPct: number,
	result: ResumeResult,
): ResumeGame => ({
	opponentTid,
	opponentTier,
	opponentWinPct,
	result,
	margin: 0,
});

const resumeSlate = (
	count: number,
	result: ResumeResult,
	tier: ResumeTier,
	winPct: number,
	opponentTidStart: number,
): ResumeGame[] =>
	Array.from({ length: count }, (_, index) =>
		resumeGame(opponentTidStart + index, tier, winPct, result),
	);

describe("FCS at-large", () => {
	const fcsOnly = resumeSlate(12, "win", "FCS", 0.6, 1);
	const beatLosingPower = [
		...resumeSlate(11, "win", "FCS", 0.6, 1),
		resumeGame(80, "P4", 0.4, "win"),
	];
	const beatWinningPower = [
		...resumeSlate(11, "win", "FCS", 0.6, 1),
		resumeGame(81, "P4", 0.75, "win"),
	];
	const eightAndFour = [
		...resumeSlate(8, "win", "P4", 0.5, 400),
		...resumeSlate(4, "loss", "P4", 0.5, 420),
	];
	const nineAndThree = [
		...resumeSlate(9, "win", "P4", 0.5, 500),
		...resumeSlate(3, "loss", "P4", 0.5, 520),
	];

	const committees: CommitteeTeam[] = [
		{ tid: 1, games: resumeSlate(12, "win", "P4", 0.8, 1000) },
		{ tid: 2, games: resumeSlate(12, "win", "P4", 0.8, 1100) },
		{ tid: 3, games: resumeSlate(12, "win", "P4", 0.8, 1200) },
		{ tid: 4, games: resumeSlate(12, "win", "P4", 0.8, 1300) },
		...Array.from({ length: 17 }, (_, index) => ({
			tid: 10 + index,
			games: resumeSlate(12, "win", "P4", 0.7, 2000 + index * 20),
		})),
		{ tid: 30, games: resumeSlate(12, "win", "G6", 0.45, 3000) },
		{ tid: 40, games: nineAndThree },
		{ tid: 50, games: beatWinningPower },
		{ tid: 51, games: fcsOnly },
		{ tid: 52, games: beatLosingPower },
		{ tid: 60, games: eightAndFour },
	];

	const conferenceOf = (tid: number) => {
		if (tid === 1) {
			return "SEC";
		}
		if (tid === 2) {
			return "Big Ten";
		}
		if (tid === 3) {
			return "ACC";
		}
		if (tid === 4) {
			return "Big 12";
		}
		if (tid === 30) {
			return "MAC";
		}
		if (tid === 50 || tid === 51 || tid === 52) {
			return "Big Sky";
		}
		return "SEC";
	};

	const fieldFrom = (includeQualityFcs: boolean) => {
		const ranked = rankCommittee(committees);
		const rankByTid = new Map(ranked.map((row, index) => [row.tid, index]));
		const selected = committees.filter((row) => {
			if (row.tid === 51 || row.tid === 52) {
				return false;
			}
			if (row.tid === 50) {
				return includeQualityFcs && beatWinningFbsTeam(row.games);
			}
			return true;
		});
		return buildCfpField(
			selected.map((row) =>
				candidate({
					tid: row.tid,
					conference: conferenceOf(row.tid),
					rank: rankByTid.get(row.tid) ?? 999,
				}),
			),
			new Set([1, 2, 3, 4]),
		);
	};

	test("an undefeated FCS team needs a win over a winning Power team to take the last spot", () => {
		assert.ok(resumeScore(beatLosingPower) > resumeScore(eightAndFour));
		assert.ok(resumeScore(nineAndThree) > resumeScore(beatWinningPower));
		assert.ok(resumeScore(beatWinningPower) > resumeScore(eightAndFour));
		assert.ok(resumeScore(eightAndFour) > resumeScore(fcsOnly));
		assert.strictEqual(beatWinningFbsTeam(fcsOnly), false);
		assert.strictEqual(beatWinningFbsTeam(beatLosingPower), false);

		const withoutFcs = fieldFrom(false);
		assert.strictEqual(withoutFcs.at(-1)?.tid, 60);
		assert.strictEqual(
			withoutFcs.some(
				(team) => team.tid === 50 || team.tid === 51 || team.tid === 52,
			),
			false,
		);

		const withFcs = fieldFrom(true);
		const fcs = withFcs.find((team) => team.tid === 50);
		const power = withFcs.find((team) => team.tid === 40);
		assert.strictEqual(fcs?.autoBid, "atLarge");
		assert.strictEqual(withFcs.at(-1)?.tid, 50);
		assert.ok(power && fcs && power.seed < fcs.seed);
		assert.strictEqual(
			withFcs.some(
				(team) => team.tid === 60 || team.tid === 51 || team.tid === 52,
			),
			false,
		);
	});
});

describe("fixed bracket", () => {
	const field: CfpSeed[] = Array.from({ length: 24 }, (_, index) => ({
		tid: index + 1,
		cid: 0,
		region: `Team ${index + 1}`,
		conference: "SEC",
		won: 12,
		lost: 0,
		tied: 0,
		seed: index + 1,
		autoBid: "atLarge",
		lat: 0,
		lon: 0,
	}));

	test("pairs 9 vs 24 and sends the 16/17 winner to the No. 1 seed", () => {
		const firstRound = buildFirstRound(field);
		assert.deepEqual(
			firstRound.map((game) => [game.home.seed, game.away.seed]),
			FIRST_ROUND_PAIRS.map((pair) => [...pair]),
		);
		const winners = firstRound.map((game) => game.away);
		const secondRound = buildSecondRound(field, winners);
		assert.deepEqual(
			secondRound.map((game) => game.home.seed),
			[...SECOND_ROUND_HOME_SEEDS],
		);
		assert.strictEqual(secondRound[0]?.home.seed, 1);
		assert.strictEqual(secondRound[0]?.away.seed, 17);
		assert.strictEqual(secondRound[0]?.neutralSite, false);
		assert.strictEqual(firstRound[1]?.home.seed, 9);
		assert.strictEqual(firstRound[1]?.away.seed, 24);
	});
});

describe("bowl path picks", () => {
	const newOrleans = { lat: 29.9511, lon: -90.0812 };
	const field: CfpSeed[] = [1, 2, 3, 4].map((seed) => ({
		tid: seed,
		cid: 0,
		region: `Seed ${seed}`,
		conference: "SEC",
		won: 12,
		lost: 0,
		tied: 0,
		seed,
		autoBid: "atLarge" as const,
		...newOrleans,
	}));

	test("does not let the No. 2 seed take the bowl the No. 1 seed already took", () => {
		const paths = assignCfpBowlPaths(field, 2027);
		assert.strictEqual(paths.quarterfinalBySeed[0], "sugar");
		assert.notStrictEqual(paths.quarterfinalBySeed[1], "sugar");
		assert.strictEqual(paths.awaitingSeed, undefined);
		assert.ok(paths.quarterfinalBySeed.every((id) => id !== ""));
	});

	test("assigns the No. 4 seed the last quarterfinal with no choice", () => {
		const paths = assignCfpBowlPaths(field, 2027, 4);
		assert.strictEqual(paths.awaitingSeed, undefined);
		assert.ok(paths.quarterfinalBySeed[3] !== "");
		const chosen = new Set(paths.quarterfinalBySeed);
		assert.strictEqual(chosen.size, 4);
	});

	test("stops when the user is on the clock and then keeps that bowl from later seeds", () => {
		const waiting = assignCfpBowlPaths(field, 2027, 1);
		assert.strictEqual(waiting.awaitingSeed, 1);
		assert.strictEqual(waiting.quarterfinalBySeed[0], "");
		const picked = applyCfpUserPick(field, 2027, waiting, {
			seed: 1,
			quarterfinalId: "rose",
			semifinalId: "cotton",
		});
		assert.strictEqual(picked.quarterfinalBySeed[0], "rose");
		assert.strictEqual(picked.semifinalForSeed1, "cotton");
		assert.notStrictEqual(picked.semifinalOther, "cotton");
		assert.strictEqual(
			picked.quarterfinalBySeed.slice(1).includes("rose"),
			false,
		);
	});
});

describe("bowl assignment", () => {
	const bowls: BowlDefinition[] = [
		{
			id: "big-ten-bowl",
			name: "Big Ten Bowl",
			city: "Orlando",
			month: 1,
			day: 2,
			dateLabel: "Jan 2",
			payout: 8000,
			tieIn: "SEC vs Big Ten",
			sides: [
				{ primary: [{ conferences: ["SEC"] }] },
				{ primary: [{ conferences: ["Big Ten"] }] },
			],
		},
		{
			id: "legacy-bowl",
			name: "Legacy Bowl",
			city: "San Antonio",
			month: 12,
			day: 29,
			dateLabel: "Dec 29",
			payout: 2000,
			tieIn: "Big 12 vs Pac-12 Legacy",
			sides: [
				{ primary: [{ conferences: ["Big 12"] }] },
				{ primary: [{ legacy: true }] },
			],
		},
	];

	test("holds Pac-12 Legacy teams out of a primary conference slot while a legacy bowl is open", () => {
		const result = assignCollegiateBowls({
			season: 2027,
			playoffTids: new Set(),
			bowls,
			teams: [
				bowlTeam({
					tid: 1,
					conference: "Big Ten",
					region: "Oregon",
					rank: 0,
				}),
				bowlTeam({
					tid: 2,
					conference: "Big Ten",
					region: "Wisconsin",
					rank: 1,
				}),
				bowlTeam({ tid: 3, conference: "SEC", region: "Georgia", rank: 2 }),
				bowlTeam({
					tid: 4,
					conference: "Big 12",
					region: "Kansas State",
					rank: 3,
				}),
			],
		});
		const bigTen = result.bowls.find((game) => game.id === "big-ten-bowl");
		const legacy = result.bowls.find((game) => game.id === "legacy-bowl");
		assert.strictEqual(bigTen?.awayTid, 2);
		assert.strictEqual(legacy?.awayTid, 1);
	});

	test("keeps playoff teams out of bowls", () => {
		const result = assignCollegiateBowls({
			season: 2027,
			playoffTids: new Set([1]),
			bowls: [bowls[0]!],
			teams: [
				bowlTeam({ tid: 1, conference: "Big Ten", region: "Oregon", rank: 0 }),
				bowlTeam({
					tid: 2,
					conference: "Big Ten",
					region: "Wisconsin",
					rank: 1,
				}),
				bowlTeam({ tid: 3, conference: "SEC", region: "Georgia", rank: 2 }),
			],
		});
		assert.strictEqual(result.bowls[0]?.awayTid, 2);
		assert.strictEqual(
			result.bowls.some((game) => game.homeTid === 1 || game.awayTid === 1),
			false,
		);
	});

	test("uses a 5-win team only when a slot would otherwise be empty", () => {
		const oneBowl = [bowls[0]!];
		const withSixWin = assignCollegiateBowls({
			season: 2027,
			playoffTids: new Set(),
			bowls: oneBowl,
			teams: [
				bowlTeam({
					tid: 1,
					conference: "SEC",
					region: "Georgia",
					won: 6,
					rank: 1,
				}),
				bowlTeam({
					tid: 2,
					conference: "MAC",
					region: "Toledo",
					won: 9,
					rank: 0,
					tier: "G6",
				}),
				bowlTeam({
					tid: 3,
					conference: "Big Ten",
					region: "Wisconsin",
					won: 5,
					rank: 2,
				}),
			],
		});
		assert.deepEqual(
			[withSixWin.bowls[0]?.homeTid, withSixWin.bowls[0]?.awayTid].sort(),
			[1, 2],
		);

		const onlyFiveWins = assignCollegiateBowls({
			season: 2027,
			playoffTids: new Set(),
			bowls: oneBowl,
			teams: [
				bowlTeam({
					tid: 3,
					conference: "Big Ten",
					region: "Wisconsin",
					won: 5,
					rank: 0,
				}),
				bowlTeam({
					tid: 4,
					conference: "SEC",
					region: "Georgia",
					won: 5,
					rank: 1,
				}),
			],
		});
		assert.strictEqual(onlyFiveWins.bowls.length, 1);
		assert.deepEqual(
			[onlyFiveWins.bowls[0]?.homeTid, onlyFiveWins.bowls[0]?.awayTid].sort(),
			[3, 4],
		);
	});

	test("fills the Idaho Potato Bowl from Pac-12 or Sun Belt ahead of ACC and Big Ten", () => {
		const potato = FBS_BOWLS_2026.find(
			(definition) => definition.id === "idaho-potato",
		);
		assert.ok(potato);
		const result = assignCollegiateBowls({
			season: 2026,
			playoffTids: new Set(),
			bowls: [potato],
			teams: [
				bowlTeam({ tid: 1, conference: "ACC", region: "NC State", rank: 0 }),
				bowlTeam({
					tid: 2,
					conference: "Big Ten",
					region: "Northwestern",
					rank: 1,
				}),
				bowlTeam({
					tid: 3,
					conference: "Pac-12",
					region: "Texas State",
					rank: 5,
					tier: "G6",
				}),
				bowlTeam({
					tid: 4,
					conference: "Sun Belt",
					region: "James Madison",
					rank: 6,
					tier: "G6",
				}),
			],
		});
		const game = result.bowls.find(
			(assigned) => assigned.id === "idaho-potato",
		);
		assert.ok(game);
		assert.deepEqual([game.homeTid, game.awayTid].sort(), [3, 4]);
	});

	test("pairs the top MEAC team with the top SWAC team", () => {
		const celebration = assignCelebrationBowl([
			bowlTeam({
				tid: 1,
				conference: "MEAC",
				region: "Howard",
				rank: 1,
				tier: "FCS",
			}),
			bowlTeam({
				tid: 2,
				conference: "MEAC",
				region: "Norfolk State",
				rank: 4,
				tier: "FCS",
			}),
			bowlTeam({
				tid: 3,
				conference: "SWAC",
				region: "Jackson State",
				rank: 0,
				tier: "FCS",
			}),
		]);
		assert.strictEqual(celebration?.homeTid, 1);
		assert.strictEqual(celebration?.awayTid, 3);
		assert.strictEqual(celebration?.postseasonOrder, BOWL_WEEK_ORDER);
	});
});

describe("selection order and dates", () => {
	test("reveals seed 24 before seed 1", () => {
		const cards = buildSelectionCards({
			seedCount: 24,
			bowlCount: 2,
			hasLeftOut: true,
		});
		assert.deepEqual(cards[0], { kind: "seed", seed: 24 });
		assert.deepEqual(cards[23], { kind: "seed", seed: 1 });
		assert.deepEqual(cards[24], { kind: "path", seed: 1 });
	});

	test("plays the first and second rounds before the single bowl week", () => {
		const beforeSecondRound = choosePostseasonDay({
			currentRoundComplete: true,
			isLastRound: false,
			nextRoundOrder: CFP_SECOND_ROUND_DATE.order,
			pendingOrders: [BOWL_WEEK_ORDER],
		});
		assert.deepEqual(beforeSecondRound, {
			action: "advance",
			order: CFP_SECOND_ROUND_DATE.order,
		});

		const firstRound = choosePostseasonDay({
			currentRoundComplete: false,
			isLastRound: false,
			nextRoundOrder: CFP_SECOND_ROUND_DATE.order,
			pendingOrders: [CFP_FIRST_ROUND_DATE.order, BOWL_WEEK_ORDER],
		});
		assert.deepEqual(firstRound, {
			action: "schedule",
			order: CFP_FIRST_ROUND_DATE.order,
		});

		const bowlWeek = choosePostseasonDay({
			currentRoundComplete: true,
			isLastRound: false,
			nextRoundOrder: postseasonOrder(12, 30),
			pendingOrders: [BOWL_WEEK_ORDER],
		});
		assert.deepEqual(bowlWeek, {
			action: "schedule",
			order: BOWL_WEEK_ORDER,
		});
		assert.ok(BOWL_WEEK_ORDER > CFP_SECOND_ROUND_DATE.order);
		assert.ok(BOWL_WEEK_ORDER < postseasonOrder(12, 30));
	});
});

describe("FCS bracket", () => {
	test("uses the same pairings as the FBS playoff and stays on campus", () => {
		const teams = Array.from({ length: 24 }, (_, index) => ({
			tid: index + 1,
			cid: 3,
		}));
		const first = buildFcsFirstRound(teams);
		assert.deepEqual(
			first.map((game) => [game.home.seed, game.away.seed]),
			FIRST_ROUND_PAIRS.map((pair) => [pair[0], pair[1]]),
		);
		assert.ok(first.every((game) => game.neutralSite === false));
		const second = buildFcsSecondRound(
			fcsSeedsFromTeams(teams),
			first.map((game) => game.away),
		);
		assert.deepEqual(
			second.map((game) => [game.home.seed, game.away.seed]),
			SECOND_ROUND_HOME_SEEDS.map((seed, index) => [
				seed,
				first[index]!.away.seed,
			]),
		);
		assert.ok(second.every((game) => game.neutralSite === false));
	});

	test("keeps the champion on a finished bracket", () => {
		const outcome = bracketBoardOutcome([
			[
				{
					home: { seed: 16, tid: 16, won: 1 },
					away: { seed: 17, tid: 17, won: 0 },
				},
			],
			[],
			[],
			[],
			[
				{
					home: { seed: 1, tid: 1, won: 1 },
					away: { seed: 2, tid: 2, won: 0 },
				},
			],
		]);
		assert.strictEqual(outcome.championSeed, 1);
		assert.deepEqual(outcome.roundWinners, [
			{ round: 0, index: 0, seed: 16 },
			{ round: 4, index: 0, seed: 1 },
		]);
		assert.ok(outcome.eliminatedSeeds.includes(17));
		assert.ok(outcome.eliminatedSeeds.includes(2));
		assert.ok(!outcome.eliminatedSeeds.includes(1));
	});
});

describe("quarterfinal sites follow the paths", () => {
	test("puts the No. 1 seed's bowl on the 1-vs-8 side", () => {
		const winners = SECOND_ROUND_HOME_SEEDS.map((seed) => ({
			tid: seed,
			cid: 0,
			seed,
		}));
		const games = buildQuarterfinals(
			2027,
			{
				quarterfinalBySeed: ["sugar", "fiesta", "peach", "rose"],
				semifinalForSeed1: "orange",
				semifinalOther: "cotton",
			},
			winners,
		);
		assert.strictEqual(games[0]?.name, "Allstate Sugar Bowl");
		assert.strictEqual(games[0]?.neutralSite, true);
		assert.strictEqual(games[3]?.name, "Vrbo Fiesta Bowl");
	});

	test("plays a round on one sim week and keeps each site's date", () => {
		const winners = SECOND_ROUND_HOME_SEEDS.map((seed) => ({
			tid: seed,
			cid: 0,
			seed,
		}));
		const paths = {
			quarterfinalBySeed: ["fiesta", "cotton", "peach", "rose"] as [
				string,
				string,
				string,
				string,
			],
			semifinalForSeed1: "orange",
			semifinalOther: "sugar",
		};
		const quarterfinals = buildQuarterfinals(2026, paths, winners);
		assert.strictEqual(quarterfinals.length, 4);
		assert.deepEqual(
			[...new Set(quarterfinals.map((game) => game.postseasonOrder))],
			[postseasonOrder(12, 30)],
		);
		assert.ok(quarterfinals.some((game) => game.dateLabel === "Dec 30"));
		assert.ok(quarterfinals.some((game) => game.dateLabel === "Jan 1"));
		assert.strictEqual(quarterfinals[0]?.bowlId, "fiesta");
		assert.strictEqual(quarterfinals[3]?.bowlId, "cotton");

		const semifinals = buildSemifinals(2026, paths, winners.slice(0, 4));
		assert.strictEqual(semifinals.length, 2);
		assert.deepEqual(
			[...new Set(semifinals.map((game) => game.postseasonOrder))],
			[postseasonOrder(1, 14)],
		);
		assert.deepEqual(semifinals.map((game) => game.dateLabel).sort(), [
			"Jan 14",
			"Jan 15",
		]);
	});
});
