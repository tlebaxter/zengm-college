import { assert, describe, test } from "vitest";
import {
	applyProRataExpansion,
	cfpForSchool,
	computeExitBuyout,
	conferenceTravelExpense,
	estimateConferenceMarketValue,
	estimateIndependentMediaValue,
	generateMediaContractOffers,
	mediaForSchool,
	type CfpDeal,
	type MediaDeal,
} from "./collegiateFinance.ts";
import {
	evaluateCharterConference,
	evaluateConferenceStability,
	evaluateExpansionVote,
	evaluateFbsStepDown,
	evaluateFcsPromotion,
	evaluatePolicyVote,
	evaluateSchoolDrift,
	isProtectedFromInvoluntaryRealignment,
	runOffseasonRealignmentWave,
	type RealignmentConfState,
	type RealignmentSchoolState,
} from "./collegiateRealignment.ts";
import {
	getEffectiveCollegiateProgramBucket,
	getInitialAlumniWealth,
} from "./collegiateProgramProfile.ts";
import { buildCfpField, type CfpCandidate } from "./collegiateCfp.ts";
import { getCollegiateConferenceScheduleSpec } from "./collegiateScheduleConventions.ts";

const makeSchool = (
	overrides: Partial<RealignmentSchoolState> & {
		tid: number;
		cid: number;
		region: string;
	},
): RealignmentSchoolState => ({
	name: "Tigers",
	abbrev: `T${overrides.tid}`,
	tier: "P4",
	prestige: 75,
	initialPrestige: 75,
	rollingPrestige: 75,
	alumniWealth: 72,
	pop: 2.0,
	stadiumCapacity: 60_000,
	cash: 25_000,
	profit: 2_000,
	conferenceJoinedSeason: 2026,
	...overrides,
});

describe("anchored collegiate signals", () => {
	test("getInitialAlumniWealth is deterministic and honors program class and Ivy wealth", () => {
		const texas1 = getInitialAlumniWealth({
			region: "Texas",
			collegiateTier: "P4",
		});
		const texas2 = getInitialAlumniWealth({
			region: "Texas",
			collegiateTier: "P4",
		});
		assert.strictEqual(texas1, texas2);
		assert.ok(texas1 >= 80);

		const harvard = getInitialAlumniWealth({
			region: "Harvard",
			collegiateTier: "FCS",
		});
		const g6 = getInitialAlumniWealth({
			region: "Boise State",
			collegiateTier: "G6",
		});
		assert.strictEqual(harvard, 78);
		assert.ok(texas1 > g6);
	});

	test("gradual portal bucket transitions follow prestige rather than snapping to highP4", () => {
		const promoted = { region: "Boise State", collegiateTier: "P4" as const };
		assert.strictEqual(
			getEffectiveCollegiateProgramBucket(promoted, 68),
			"lowP4",
		);
		assert.strictEqual(
			getEffectiveCollegiateProgramBucket(promoted, 76),
			"midP4",
		);
		assert.strictEqual(
			getEffectiveCollegiateProgramBucket(promoted, 85),
			"highP4",
		);
	});
});

describe("conference media valuation, parity, TV windows, SMU waivers, and buyouts", () => {
	test("balanced multi-timezone conference out-earns a top-heavy single-timezone conference", () => {
		const balanced = estimateConferenceMarketValue(
			[
				{
					tid: 1,
					region: "Ohio State",
					prestige: 80,
					initialPrestige: 80,
					alumniWealth: 75,
					pop: 2,
					tier: "P4",
				},
				{
					tid: 2,
					region: "Texas",
					prestige: 79,
					initialPrestige: 79,
					alumniWealth: 75,
					pop: 2,
					tier: "P4",
				},
				{
					tid: 3,
					region: "Utah",
					prestige: 77,
					initialPrestige: 77,
					alumniWealth: 75,
					pop: 2,
					tier: "P4",
				},
				{
					tid: 4,
					region: "USC",
					prestige: 78,
					initialPrestige: 78,
					alumniWealth: 75,
					pop: 2,
					tier: "P4",
				},
			],
			"P4",
		);
		const topHeavy = estimateConferenceMarketValue(
			[
				{
					tid: 5,
					region: "Georgia",
					prestige: 95,
					initialPrestige: 95,
					alumniWealth: 75,
					pop: 2,
					tier: "P4",
				},
				{
					tid: 6,
					region: "Georgia Tech",
					prestige: 60,
					initialPrestige: 60,
					alumniWealth: 75,
					pop: 2,
					tier: "P4",
				},
				{
					tid: 7,
					region: "Clemson",
					prestige: 94,
					initialPrestige: 94,
					alumniWealth: 75,
					pop: 2,
					tier: "P4",
				},
				{
					tid: 8,
					region: "South Carolina",
					prestige: 65,
					initialPrestige: 65,
					alumniWealth: 75,
					pop: 2,
					tier: "P4",
				},
			],
			"P4",
		);
		assert.ok(balanced.tvWindowMultiplier > topHeavy.tvWindowMultiplier);
		assert.ok(balanced.parityMultiplier > topHeavy.parityMultiplier);
		assert.ok(balanced.perSchoolPayout > topHeavy.perSchoolPayout);
	});

	test("SMU 0%-share waiver zeroes TV and CFP payouts during waiver window and lifts incumbent vote", () => {
		const baseDeal: MediaDeal = {
			id: "conf:0",
			annualPayout: 400_000,
			startSeason: 2026,
			endSeason: 2034,
			kind: "conference",
			tier: "P4",
			gorStrength: "standard",
			revenueSplit: "equal",
			proRata: false,
		};
		const expanded = applyProRataExpansion(baseDeal, 10, false, {
			tid: 99,
			shareFactor: 0,
			startSeason: 2028,
			untilSeason: 2032,
		});
		const cfp: CfpDeal = {
			startSeason: 2026,
			endSeason: 2031,
			pot: 100_000,
			shares: [{ id: "conf:0", annualPayout: 100_000 }],
		};
		const memberTids = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 99];
		assert.strictEqual(
			mediaForSchool([expanded], 0, "SMU", 11, {
				tid: 99,
				season: 2029,
				memberTids,
			}),
			0,
		);
		assert.strictEqual(
			cfpForSchool(cfp, 0, "SMU", 11, {
				tid: 99,
				season: 2029,
				memberTids,
				confMediaDeal: expanded,
			}),
			0,
		);
		// Full share kicks in after the waiver expires.
		assert.ok(
			mediaForSchool([expanded], 0, "SMU", 11, {
				tid: 99,
				season: 2033,
				memberTids,
			}) > 30_000,
		);
	});

	test("exit buyout scales with Grant of Rights strength and remaining term", () => {
		const lowGor: MediaDeal = {
			id: "conf:0",
			annualPayout: 400_000,
			startSeason: 2026,
			endSeason: 2030,
			kind: "conference",
			tier: "P4",
			gorStrength: "low",
		};
		const ironclad: MediaDeal = { ...lowGor, gorStrength: "ironclad" };
		const lowBuyout = computeExitBuyout(lowGor, 10, 2028);
		const highBuyout = computeExitBuyout(ironclad, 10, 2028);
		assert.ok(highBuyout > lowBuyout * 2);
		assert.strictEqual(computeExitBuyout(ironclad, 10, 2031), 0);
	});

	test("coast-to-coast travel costs more than regional conference travel", () => {
		const regional = conferenceTravelExpense(
			"Alabama",
			["Alabama", "Auburn", "Georgia", "LSU", "Mississippi State"],
			"P4",
		);
		const coastToCoast = conferenceTravelExpense(
			"USC",
			["USC", "Ohio State", "Penn State", "Rutgers", "Maryland"],
			"P4",
		);
		assert.ok(coastToCoast > regional + 2_000);
	});

	test("TV contract offers trade term length and GoR for annual payout", () => {
		const val = estimateConferenceMarketValue(
			[
				{
					tid: 1,
					region: "Texas",
					prestige: 88,
					initialPrestige: 90,
					alumniWealth: 85,
					pop: 3,
					tier: "P4",
				},
			],
			"P4",
		);
		const offers = generateMediaContractOffers(val, "P4", "equal");
		assert.strictEqual(offers.length, 3);
		assert.ok(offers[0]!.annualPayout < offers[1]!.annualPayout);
		assert.ok(offers[1]!.annualPayout < offers[2]!.annualPayout);
		assert.ok(offers[0]!.termYears < offers[2]!.termYears);
	});

	test("independent solo media valuation produces non-zero deal for any FBS school", () => {
		const solo = estimateIndependentMediaValue({
			tid: 1,
			region: "Florida State",
			prestige: 84,
			initialPrestige: 84,
			alumniWealth: 76,
			pop: 1.2,
			tier: "P4",
		});
		assert.ok(solo > 15_000);
	});
});

describe("realignment governance, waves, FCS/FBS mobility, and downstream rules", () => {
	test("service academies, Ivy League, and Notre Dame are protected from involuntary moves", () => {
		assert.strictEqual(
			isProtectedFromInvoluntaryRealignment("Army", "American"),
			true,
		);
		assert.strictEqual(
			isProtectedFromInvoluntaryRealignment("Harvard", "Ivy League"),
			true,
		);
		assert.strictEqual(
			isProtectedFromInvoluntaryRealignment("Notre Dame", "FBS Independents"),
			true,
		);
		assert.strictEqual(
			isProtectedFromInvoluntaryRealignment("Boise State", "Pac-12"),
			false,
		);
	});

	test("policy voting reflects member self-interest and supermajority thresholds", () => {
		const members = [
			makeSchool({ tid: 1, cid: 0, region: "Texas", prestige: 92 }),
			makeSchool({ tid: 2, cid: 0, region: "Georgia", prestige: 90 }),
			makeSchool({ tid: 3, cid: 0, region: "Vanderbilt", prestige: 58 }),
			makeSchool({ tid: 4, cid: 0, region: "Mississippi State", prestige: 60 }),
			makeSchool({ tid: 5, cid: 0, region: "Kentucky", prestige: 62 }),
			makeSchool({ tid: 6, cid: 0, region: "Arkansas", prestige: 64 }),
		];
		const current = {
			cid: 0,
			conferenceGames: 8 as const,
			playChampionshipGame: false,
			minimumPowerGames: 10,
			revenueSplit: "equal" as const,
			useDivisions: false,
		};
		// Bottom-heavy league rejects switching from equal split to brand-weighted split.
		const splitVote = evaluatePolicyVote({
			members,
			currentPolicy: current,
			proposedPolicy: { ...current, revenueSplit: "brand" },
			userTid: 1,
		});
		assert.strictEqual(splitVote.approved, false);
	});

	test("SMU revenue waiver increases expansion approval odds", () => {
		const conf: RealignmentConfState = { cid: 0, name: "ACC", tier: "P4" };
		const incumbents = [
			makeSchool({ tid: 1, cid: 0, region: "Clemson", prestige: 84 }),
			makeSchool({ tid: 2, cid: 0, region: "Florida State", prestige: 82 }),
			makeSchool({ tid: 3, cid: 0, region: "Miami (FL)", prestige: 80 }),
			makeSchool({ tid: 4, cid: 0, region: "North Carolina", prestige: 75 }),
			makeSchool({ tid: 5, cid: 0, region: "Virginia Tech", prestige: 74 }),
			makeSchool({ tid: 6, cid: 0, region: "Louisville", prestige: 74 }),
			makeSchool({ tid: 7, cid: 0, region: "NC State", prestige: 73 }),
		];
		const applicant = makeSchool({
			tid: 50,
			cid: 4,
			region: "SMU",
			tier: "G6",
			prestige: 66,
			initialPrestige: 58,
			alumniWealth: 86,
		});
		const deals: MediaDeal[] = [
			{
				id: "conf:0",
				annualPayout: 315_000,
				startSeason: 2026,
				endSeason: 2035,
				kind: "conference",
				tier: "P4",
				proRata: false,
			},
		];
		const noWaiver = evaluateExpansionVote({
			conf,
			incumbents,
			candidates: [applicant],
			deals,
			season: 2028,
			smuWaiverYears: 0,
		});
		const withWaiver = evaluateExpansionVote({
			conf,
			incumbents,
			candidates: [applicant],
			deals,
			season: 2028,
			smuWaiverYears: 5,
		});
		assert.ok(withWaiver.yesVotes >= noWaiver.yesVotes);
		assert.strictEqual(withWaiver.approved, true);
	});

	test("two-way FCS <-> FBS gates and chartering a new conference work deterministically", () => {
		const fcsPower = makeSchool({
			tid: 10,
			cid: 10,
			region: "Montana",
			tier: "FCS",
			prestige: 48,
			initialPrestige: 38,
			rollingPrestige: 47,
			alumniWealth: 44,
			stadiumCapacity: 25_000,
		});
		assert.strictEqual(evaluateFcsPromotion(fcsPower).eligible, true);
		assert.strictEqual(evaluateSchoolDrift(fcsPower).risingUp, true);

		const strugglingFbs = makeSchool({
			tid: 11,
			cid: 7,
			region: "ULM",
			tier: "G6",
			prestige: 30,
			initialPrestige: 42,
			rollingPrestige: 32,
			profit: -4_500,
		});
		assert.strictEqual(evaluateFbsStepDown(strugglingFbs).recommended, true);

		const founder = makeSchool({
			tid: 20,
			cid: 4,
			region: "Boise State",
			tier: "G6",
			prestige: 72,
		});
		const invitees = [
			makeSchool({
				tid: 21,
				cid: 4,
				region: "San Diego State",
				tier: "G6",
				prestige: 68,
			}),
			makeSchool({
				tid: 22,
				cid: 4,
				region: "Fresno State",
				tier: "G6",
				prestige: 66,
			}),
			makeSchool({ tid: 23, cid: 4, region: "UNLV", tier: "G6", prestige: 64 }),
			makeSchool({
				tid: 24,
				cid: 5,
				region: "Oregon State",
				tier: "G6",
				prestige: 67,
			}),
			makeSchool({
				tid: 25,
				cid: 5,
				region: "Washington State",
				tier: "G6",
				prestige: 67,
			}),
		];
		const deals: MediaDeal[] = [
			{
				id: "conf:4",
				annualPayout: 24_000,
				startSeason: 2026,
				endSeason: 2027,
				kind: "conference",
				tier: "G6",
			},
			{
				id: "conf:5",
				annualPayout: 24_000,
				startSeason: 2026,
				endSeason: 2027,
				kind: "conference",
				tier: "G6",
			},
		];
		const charter = evaluateCharterConference({
			founder,
			invitees,
			deals,
			memberCounts: new Map([
				[4, 8],
				[5, 8],
			]),
			season: 2027,
			tier: "G6",
		});
		assert.strictEqual(charter.viable, true);
		assert.ok(charter.acceptedTids.length >= 6);
	});

	test("conference collapse moves stranded teams to FBS Independents and respects off pace", () => {
		const confs: RealignmentConfState[] = [
			{ cid: 5, name: "Pac-12", tier: "G6" },
			{ cid: 23, name: "FBS Independents", tier: "G6" },
		];
		const schools = [
			makeSchool({
				tid: 1,
				cid: 5,
				region: "Oregon State",
				tier: "G6",
				prestige: 64,
			}),
			makeSchool({
				tid: 2,
				cid: 5,
				region: "Washington State",
				tier: "G6",
				prestige: 63,
			}),
		];
		const offRes = runOffseasonRealignmentWave({
			season: 2028,
			pace: "off",
			confs,
			schools,
			deals: [],
			existingPending: [],
		});
		assert.strictEqual(offRes.pendingMoves.length, 0);

		const res = runOffseasonRealignmentWave({
			season: 2028,
			pace: "realistic",
			confs,
			schools,
			deals: [],
			existingPending: [],
		});
		assert.deepStrictEqual(res.collapsedCids, [5]);
		assert.strictEqual(res.pendingMoves.length, 2);
		assert.ok(res.pendingMoves.every((m) => m.toCid === 23));

		const report = evaluateConferenceStability(
			confs[0]!,
			schools,
			undefined,
			2028,
		);
		assert.strictEqual(report.belowFloor, true);
	});

	test("dynamic CFP autobids and schedule policy overrides follow conference changes", () => {
		const candidates: CfpCandidate[] = [
			{
				tid: 1,
				cid: 99,
				region: "Boise State",
				conference: "Metro Super",
				won: 12,
				lost: 0,
				tied: 0,
				rank: 10,
				confChampion: true,
				lat: 43,
				lon: -116,
			},
			{
				tid: 2,
				cid: 0,
				region: "Alabama",
				conference: "SEC",
				won: 11,
				lost: 1,
				tied: 0,
				rank: 1,
				confChampion: true,
				lat: 33,
				lon: -87,
			},
		];
		const field = buildCfpField(
			candidates,
			new Set([1, 2]),
			new Map([
				["Metro Super", "P4"],
				["SEC", "P4"],
			]),
		);
		assert.strictEqual(field.find((s) => s.tid === 1)?.autoBid, "p4");

		const spec = getCollegiateConferenceScheduleSpec("Sun Belt", {
			conferenceGames: 9,
			minimumPowerGames: 10,
			useDivisions: false,
		});
		assert.strictEqual(spec.games, 9);
		assert.strictEqual(spec.minimumPowerGames, 10);
		assert.strictEqual(spec.pods, undefined);
	});
});
