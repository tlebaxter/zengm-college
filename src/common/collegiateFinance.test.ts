import { assert, describe, test } from "vitest";
import { COLLEGIATE_BUDGET_MAP } from "./collegeBudgets.ts";
import { getCollegeMarket } from "./collegeMarkets.ts";
import {
	buildCfpDeal,
	buildMediaDeals,
	buildSchoolMediaDeals,
	allocateByWeight,
	bowlRetainage,
	cfpForSchool,
	clawbackFromPosted,
	collegiateFill,
	defaultCharterDistribution,
	participationKeep,
	playoffHostRevenue,
	postseasonDistributionForConference,
	settleConferenceReceipt,
	collegiateMoneyDelta,
	collegiateTicketPrice,
	cpuNilBudget,
	earnedOperatingRevenue,
	effectivePop,
	hypeTargetFromRank,
	ledgerProfit,
	initialHype,
	mediaForSchool,
	projectedTicketRevenue,
	renewAmount,
	reweightPot,
	scholarshipExpense,
	sliderAnnualCost,
	stepHype,
	subsidyFor,
} from "./collegiateFinance.ts";

const confs = [
	{ cid: 0, name: "SEC", collegiateTier: "P4" as const },
	{ cid: 1, name: "MAC", collegiateTier: "G6" as const },
	{ cid: 2, name: "FBS Independents", collegiateTier: "G6" as const },
	{ cid: 3, name: "Missouri Valley", collegiateTier: "FCS" as const },
];

describe("college media and CFP deals", () => {
	test("splits a conference deal equally and keeps Notre Dame on its own deal", () => {
		const deals = [
			...buildMediaDeals({
				confs,
				memberCounts: new Map([
					[0, 16],
					[1, 12],
					[2, 4],
					[3, 10],
				]),
				season: 2026,
				roll: () => 0,
			}),
			...buildSchoolMediaDeals({
				schools: [
					{ region: "Notre Dame", collegiateTier: "P4", cid: 2 },
					{ region: "UConn", collegiateTier: "G6", cid: 2 },
					{ region: "Alabama", collegiateTier: "P4", cid: 0 },
				],
				season: 2026,
				roll: () => 0,
			}),
		];
		assert.equal(
			deals.some((deal) => deal.id === "conf:2"),
			false,
		);
		assert.equal(mediaForSchool(deals, 0, "Alabama", 16), 75_000);
		assert.equal(mediaForSchool(deals, 2, "Notre Dame", 4), 50_000);
		assert.equal(mediaForSchool(deals, 2, "UConn", 4), 2_000);
		assert.equal(mediaForSchool(deals, 1, "Toledo", 12), 2_000);
	});

	test("clamps a renewal to about 25 percent", () => {
		assert.equal(renewAmount(10_000, 0), 7_500);
		assert.equal(renewAmount(10_000, 1), 12_500);
		assert.equal(renewAmount(10_000, 0.5), 10_000);
	});

	test("reweights CFP shares without changing the pot", () => {
		const deal = buildCfpDeal({
			confs,
			memberCounts: new Map([
				[0, 16],
				[1, 12],
				[2, 1],
			]),
			schools: [
				{ region: "Notre Dame", collegiateTier: "P4" },
				{ region: "Alabama", collegiateTier: "P4" },
			],
			season: 2026,
			roll: 0,
		});
		const before = deal.shares.reduce(
			(sum, share) => sum + share.annualPayout,
			0,
		);
		const next = reweightPot(deal.shares, {
			"conf:0": 1,
			"conf:1": 0,
			"school:Notre Dame": 0.5,
		});
		const after = next.reduce((sum, share) => sum + share.annualPayout, 0);
		assert.ok(Math.abs(after - before) <= next.length);
		const sec = next.find((share) => share.id === "conf:0")!.annualPayout;
		const mac = next.find((share) => share.id === "conf:1")!.annualPayout;
		assert.ok(sec > mac * 4);
		assert.equal(cfpForSchool(deal, 3, "North Dakota State", 10), 0);
		assert.equal(cfpForSchool(deal, 2, "Notre Dame", 1), 12_000);
		assert.equal(
			deal.shares.find((share) => share.id === "school:Notre Dame")
				?.distribution,
			"performance",
		);
	});
});

describe("hype, attendance, and the operating ledger", () => {
	test("starts hype at prestige and will not drop below it for a top program", () => {
		assert.equal(initialHype(80), 0.8);
		const target = hypeTargetFromRank(40, 50, 90);
		assert.ok(target >= 0.9);
		assert.ok(Math.abs(stepHype(0.5, 0.9) - 0.54) < 0.001);
	});

	test("can leave seats empty", () => {
		const fill = collegiateFill("FCS", 0.3, 0.4, 40);
		assert.ok(fill < 0.92);
		assert.ok(fill > 0.2);
	});

	test("subsidy fills a Group of 6 gap and stays off a healthy Power 4 ledger", () => {
		assert.equal(subsidyFor("P4", 80_000), 0);
		assert.ok(subsidyFor("G6", 4_000) > 0);
		assert.equal(subsidyFor("FCS", 0), 10_000);
	});

	test("owner mood treats a few million as noise at a Power 4 school", () => {
		assert.ok(Math.abs(collegiateMoneyDelta(-3_000, "P4")) < 0.2);
		assert.ok(collegiateMoneyDelta(-3_000, "FCS") < -0.7);
	});

	test("a CPU school spends donor NIL only when the roster still breaks even", () => {
		assert.equal(cpuNilBudget(20_000, 5_000), 20_000);
		assert.equal(cpuNilBudget(20_000, -6_000), 14_000);
	});

	test("Ivy scholarships are free and Power 4 coaching is in the real band", () => {
		assert.equal(scholarshipExpense("FCS", "Yale"), 0);
		assert.ok(scholarshipExpense("P4", "Alabama") > 0);
		const low = sliderAnnualCost("P4", 1, "coaching");
		const high = sliderAnnualCost("P4", 100, "coaching");
		assert.ok(low >= 12_000 && high <= 30_000);
	});
});

describe("season bands", () => {
	const year = (
		region: string,
		tier: "P4" | "G6" | "FCS",
		prestige: number,
		media: number,
	) => {
		const market = getCollegeMarket(region);
		assert.ok(market);
		const hype = initialHype(prestige);
		const pop = effectivePop(market.metro, tier, prestige);
		const fill = collegiateFill(tier, hype, pop, prestige);
		const price = collegiateTicketPrice(tier, hype, pop);
		return projectedTicketRevenue(market.stadium, fill, price, 6) + media;
	};

	test("Power 4, Group of 6, and FCS ticket-plus-media land in real ranges", () => {
		const alabama = year("Alabama", "P4", 90, 75_000);
		const toledo = year("Toledo", "G6", 45, 2_000);
		const yale = year("Yale", "FCS", 55, 500);
		assert.ok(alabama > 90_000 && alabama < 200_000, String(alabama));
		assert.ok(toledo > 4_000 && toledo < 25_000, String(toledo));
		assert.ok(yale > 500 && yale < 8_000, String(yale));
	});
});

describe("Sideline name matching", () => {
	test("shorter school names do not copy a longer school's football number", () => {
		const pairs = [
			["West Georgia", "Georgia"],
			["Alabama State", "Alabama"],
			["Missouri State", "Missouri"],
			["Northern Iowa", "Iowa"],
			["Utah Tech", "Utah"],
			["North Carolina A&T", "North Carolina"],
			["Illinois State", "Illinois"],
			["South Florida", "Florida"],
			["San Diego", "San Diego State"],
			["Washington", "Washington State"],
		] as const;
		for (const [shorter, longer] of pairs) {
			assert.notEqual(
				COLLEGIATE_BUDGET_MAP[shorter]?.football,
				COLLEGIATE_BUDGET_MAP[longer]?.football,
				shorter,
			);
		}
		assert.equal(COLLEGIATE_BUDGET_MAP.Washington?.football, 7.5);
	});
});

describe("stadium ledger lines", () => {
	test("premium, concessions, parking, upkeep, and rent change operating profit", () => {
		const base = {
			conferenceTv: 1000,
			cfp: 0,
			tickets: 2000,
			donations: 0,
			nilFunding: 0,
			subsidy: 0,
			federal: 0,
			sponsor: 0,
			merch: 0,
			bowl: 0,
			salary: 500,
			coaching: 0,
			scouting: 0,
			health: 0,
			facilities: 0,
			scholarships: 0,
			otherSports: 0,
			debtService: 0,
		};
		const withStadium = {
			...base,
			premium: 400,
			concession: 150,
			parking: 80,
			stadiumUpkeep: 200,
			stadiumDebt: 100,
			stadiumRent: 50,
		};
		assert.equal(
			earnedOperatingRevenue(withStadium),
			1000 + 2000 + 400 + 150 + 80,
		);
		assert.ok(
			ledgerProfit(withStadium) <
				ledgerProfit({ ...base, premium: 400, concession: 150, parking: 80 }),
		);
	});
});

const members = (posted: number) => [
	{ tid: 1, weight: 1, postedCfp: posted },
	{ tid: 2, weight: 1, postedCfp: posted },
	{ tid: 3, weight: 1, postedCfp: posted },
	{ tid: 4, weight: 1, postedCfp: posted },
];

const sumDeltas = (deltas: { bowl: number; cfp: number }[]) =>
	deltas.reduce((sum, row) => sum + row.bowl + row.cfp, 0);

describe("postseason distribution", () => {
	test("names the historic conference rules and charter defaults", () => {
		assert.equal(postseasonDistributionForConference("SEC"), "hybrid");
		assert.equal(postseasonDistributionForConference("ACC"), "performance");
		assert.equal(postseasonDistributionForConference("Big Ten"), "equal");
		assert.equal(postseasonDistributionForConference("Sun Belt"), "equal");
		assert.equal(defaultCharterDistribution("FCS", 80), undefined);
		assert.equal(defaultCharterDistribution("P4", 70), "hybrid");
		assert.equal(defaultCharterDistribution("P4", 69), "equal");
		assert.equal(defaultCharterDistribution("G6", 80), "equal");
	});

	test("caps bowl retainage by the published payout band", () => {
		assert.equal(bowlRetainage(1_000), 1_000);
		assert.equal(bowlRetainage(1_400), 1_050);
		assert.equal(bowlRetainage(2_000), 1_325);
		assert.equal(bowlRetainage(5_000), 1_525);
		assert.equal(bowlRetainage(6_500), 2_050);
	});

	test("an equal conference pools the whole bowl payout", () => {
		const deltas = settleConferenceReceipt({
			members: members(0),
			receipt: 6_500,
			participantTid: 1,
			keep: participationKeep({
				distribution: "equal",
				event: "bowl",
				bowlPayout: 6_500,
				solo: false,
				alreadyKept: 0,
			}),
			weightedSplit: true,
		});
		assert.equal(deltas.find((row) => row.tid === 1)?.bowl, 0);
		assert.equal(
			deltas.every((row) => row.cfp === 1_625),
			true,
		);
		assert.equal(sumDeltas(deltas), 6_500);
	});

	test("a hybrid conference keeps SEC retainage and pools the rest", () => {
		const deltas = settleConferenceReceipt({
			members: members(0),
			receipt: 6_500,
			participantTid: 1,
			keep: participationKeep({
				distribution: "hybrid",
				event: "bowl",
				bowlPayout: 6_500,
				solo: false,
				alreadyKept: 0,
			}),
			weightedSplit: false,
		});
		assert.equal(deltas.find((row) => row.tid === 1)?.bowl, 2_050);
		assert.equal(
			deltas.every((row) => row.cfp === 1_113 || row.cfp === 1_112),
			true,
		);
		assert.equal(sumDeltas(deltas), 6_500);
	});

	test("a performance bid is clawed back from CFP money already posted", () => {
		const keep = participationKeep({
			distribution: "performance",
			event: "bid",
			solo: false,
			alreadyKept: 0,
		});
		assert.equal(keep, 4_000);
		const deltas = settleConferenceReceipt({
			members: members(10_000),
			receipt: 0,
			participantTid: 1,
			keep,
			weightedSplit: false,
		});
		assert.equal(deltas.find((row) => row.tid === 1)?.bowl, 4_000);
		assert.equal(
			deltas.every((row) => row.cfp === -1_000),
			true,
		);
		assert.equal(sumDeltas(deltas), 0);
	});

	test("a bonus cannot exceed the conference pot", () => {
		const deltas = settleConferenceReceipt({
			members: [
				{ tid: 1, weight: 1, postedCfp: 500 },
				{ tid: 2, weight: 1, postedCfp: 500 },
			],
			receipt: 0,
			participantTid: 1,
			keep: 4_000,
			weightedSplit: false,
		});
		assert.equal(deltas.find((row) => row.tid === 1)?.bowl, 1_000);
		assert.equal(sumDeltas(deltas), 0);
	});

	test("a waived school is left out of the pool", () => {
		const deltas = settleConferenceReceipt({
			members: [
				{ tid: 1, weight: 0, postedCfp: 0 },
				{ tid: 2, weight: 1, postedCfp: 0 },
			],
			receipt: 4_000,
			participantTid: 1,
			keep: 0,
			weightedSplit: true,
		});
		assert.equal(deltas.find((row) => row.tid === 1)?.cfp, 0);
		assert.equal(deltas.find((row) => row.tid === 2)?.cfp, 4_000);
	});

	test("a solo school gets the Notre Dame bid or a capped SEC stack", () => {
		assert.equal(
			participationKeep({
				distribution: "performance",
				event: "bid",
				solo: true,
				alreadyKept: 0,
			}),
			6_000,
		);
		assert.equal(
			participationKeep({
				distribution: "performance",
				event: "quarterfinal",
				solo: true,
				alreadyKept: 6_000,
			}),
			0,
		);
		assert.equal(
			participationKeep({
				distribution: "hybrid",
				event: "first",
				solo: true,
				alreadyKept: 0,
			}),
			3_000,
		);
		assert.equal(
			participationKeep({
				distribution: "hybrid",
				event: "quarterfinal",
				solo: true,
				alreadyKept: 3_000,
			}),
			3_000,
		);
		assert.equal(
			participationKeep({
				distribution: "hybrid",
				event: "semifinal",
				solo: true,
				alreadyKept: 6_000,
			}),
			0,
		);
		assert.equal(
			participationKeep({
				distribution: "equal",
				event: "bid",
				solo: true,
				alreadyKept: 0,
			}),
			0,
		);
		assert.equal(
			participationKeep({
				distribution: "hybrid",
				event: "first",
				solo: false,
				alreadyKept: 0,
			}) +
				participationKeep({
					distribution: "hybrid",
					event: "quarterfinal",
					solo: false,
					alreadyKept: 0,
				}),
			6_500,
		);
	});

	test("a campus host keeps concessions and a neutral site keeps nothing", () => {
		const campus = playoffHostRevenue({
			neutralSite: false,
			ticket: 8_000,
			concession: 400,
			parking: 200,
			merch: 1_200,
			sponsor: 800,
		});
		assert.deepEqual(campus, {
			ticket: 0,
			concession: 400,
			parking: 0,
			merch: 0,
			sponsor: 0,
			gateToPool: 8_000,
		});
		const neutral = playoffHostRevenue({
			neutralSite: true,
			ticket: 8_000,
			concession: 400,
			parking: 200,
			merch: 1_200,
			sponsor: 800,
		});
		assert.equal(neutral.concession, 0);
		assert.equal(neutral.gateToPool, 0);
		assert.equal(neutral.ticket, 0);
	});

	test("allocate and clawback conserve the dollars they move", () => {
		const split = allocateByWeight(10, [
			{ tid: 1, weight: 1 },
			{ tid: 2, weight: 1 },
			{ tid: 3, weight: 1 },
		]);
		assert.equal(
			[...split.values()].reduce((sum, value) => sum + value, 0),
			10,
		);
		const claw = clawbackFromPosted(5, [
			{ tid: 1, posted: 1 },
			{ tid: 2, posted: 10 },
			{ tid: 3, posted: 10 },
		]);
		assert.equal(
			[...claw.values()].reduce((sum, value) => sum + value, 0),
			5,
		);
		assert.ok((claw.get(1) ?? 0) <= 1);
	});
});
