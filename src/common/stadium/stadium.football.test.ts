import { assert, describe, test } from "vitest";
import { atmosphereOvrDelta, homeCourtFactorForDelta } from "./atmosphere.ts";
import { openCapacity, towerMeetsPressRule } from "./capacity.ts";
import { constructionPriceIndex } from "./costs.ts";
import { annualBondPayment, bondIsLegal, donorCeilingCash } from "./funding.ts";
import { revenueMaxPrice } from "./pricing.ts";
import { projectScope, scopeTimeline } from "./project.ts";
import { visitorFill } from "./gameday.ts";
import { synthesizeStadium } from "./synthesize.ts";
import { isCollegeFootballStadiumLeague } from "./gate.ts";
import type { Stadium } from "./types.ts";

const isLeague = (sport: string, collegiateMode: boolean) =>
	sport === "football" && collegiateMode;

describe("college football gate", () => {
	test("pro and other sports stay outside the stadium system", () => {
		assert.strictEqual(isLeague("football", false), false);
		assert.strictEqual(isLeague("basketball", true), false);
		assert.strictEqual(isLeague("football", true), true);
		assert.strictEqual(isCollegeFootballStadiumLeague(false), false);
	});
});

describe("stadium synthesis", () => {
	test("keeps a legal press tower and the starting capacity band", () => {
		const small = synthesizeStadium({
			region: "William & Mary",
			capacity: 12500,
			season: 2026,
			condition: 70,
		});
		assert.strictEqual(small.track, true);
		assert.ok(towerMeetsPressRule(small.zones, 12500));
		assert.strictEqual(openCapacity(small), 12500);
		assert.strictEqual(small.debt, null);

		const big = synthesizeStadium({
			region: "Michigan",
			capacity: 107601,
			season: 2026,
			condition: 80,
		});
		assert.strictEqual(big.track, false);
		assert.ok(towerMeetsPressRule(big.zones, 107601));
		assert.ok(big.zones.some((zone) => zone.designation === "student"));
	});
});

describe("pricing and funding", () => {
	test("revenue-max price can sit below a sellout", () => {
		const price = revenueMaxPrice(10000, (asked) => 400000 / asked ** 1.4);
		assert.ok(price > 1);
		assert.ok(price < 250);
	});

	test("a bond that would eat the budget is refused", () => {
		const payment = annualBondPayment(500000, 0.05, 30);
		assert.ok(payment > 0);
		assert.strictEqual(bondIsLegal(payment, 0, 40000), false);
		assert.strictEqual(bondIsLegal(10000, 0, 100000), true);
	});

	test("academies are not stuck below a peer donor ceiling", () => {
		const shared = {
			alumniSize: 20000,
			alumniWealth: 30,
			boosterStrength: 0,
			prestige: 55,
			winPct: 0.5,
			maturedEngaged: 0,
			fatigue: false,
			tier: "P4" as const,
		};
		const school = donorCeilingCash({ ...shared, academy: false });
		const academy = donorCeilingCash({ ...shared, academy: true });
		assert.ok(academy >= school);
		assert.ok(academy >= 180000);
	});

	test("historical prices discount faster than a flat modern list", () => {
		const modern = constructionPriceIndex(2024, 3);
		const past = constructionPriceIndex(1965, 3);
		const future = constructionPriceIndex(2034, 3);
		assert.strictEqual(modern, 1);
		assert.ok(past < 0.2);
		assert.ok(future > 1);
	});
});

describe("atmosphere and visitors", () => {
	test("home field stays inside three overall points and is unchanged at zero", () => {
		const stadium = synthesizeStadium({
			region: "Michigan",
			capacity: 100000,
			season: 2026,
		});
		const delta = atmosphereOvrDelta({
			zones: stadium.zones,
			track: false,
			hype: 1,
			studentAttendance: 20000,
			visitorFilled: 0,
			rentAway: false,
		});
		assert.ok(delta <= 3);
		assert.ok(delta >= -3);
		assert.strictEqual(homeCourtFactorForDelta(1, 0), 1);
		const moved = homeCourtFactorForDelta(1, delta);
		assert.ok(Math.abs(moved - 1) < 0.01);
	});

	test("a track cannot make a section close enough to erase the penalty", () => {
		const stadium = synthesizeStadium({
			region: "William & Mary",
			capacity: 12500,
			season: 2026,
		});
		const withTrack = atmosphereOvrDelta({
			zones: stadium.zones,
			track: true,
			hype: 1,
			studentAttendance: 4000,
			visitorFilled: 0,
			rentAway: false,
		});
		const without = atmosphereOvrDelta({
			zones: stadium.zones,
			track: false,
			hype: 1,
			studentAttendance: 4000,
			visitorFilled: 0,
			rentAway: false,
		});
		assert.ok(without > withTrack);
	});

	test("rival visitors buy more of the block and the rest can stay empty", () => {
		const quiet = visitorFill({
			blockSeats: 4000,
			rivalry: false,
			ranked: false,
			gameMatters: false,
			tripShort: false,
			schoolHype: 0.2,
		});
		const rivalry = visitorFill({
			blockSeats: 4000,
			rivalry: true,
			ranked: true,
			gameMatters: true,
			tripShort: true,
			schoolHype: 0.9,
		});
		assert.ok(rivalry.sold > quiet.sold);
		assert.ok(quiet.empty > 0);
		assert.ok(rivalry.sold + rivalry.empty === 4000);
	});
});

describe("project timeline", () => {
	test("a teardown takes three seasons and a move takes four", () => {
		assert.strictEqual(
			scopeTimeline({
				fitOut: false,
				newDeck: false,
				newStand: false,
				newTower: false,
				newGarage: false,
				newComplex: false,
				removeTrack: false,
				teardown: true,
				relocate: false,
			}).seasons,
			3,
		);
		assert.strictEqual(
			scopeTimeline({
				fitOut: true,
				newDeck: true,
				newStand: false,
				newTower: false,
				newGarage: false,
				newComplex: false,
				removeTrack: false,
				teardown: false,
				relocate: true,
			}).seasons,
			4,
		);
		assert.strictEqual(
			scopeTimeline({
				fitOut: true,
				newDeck: false,
				newStand: false,
				newTower: false,
				newGarage: false,
				newComplex: false,
				removeTrack: false,
				teardown: false,
				relocate: false,
			}).mode,
			"fitOut",
		);
	});

	test("changing parcels is a relocation", () => {
		const stadium = synthesizeStadium({
			region: "BYU",
			capacity: 62000,
			season: 2026,
		});
		const scope = projectScope(stadium, stadium.zones, stadium.track, {
			...stadium.site,
			parcelId: "remote",
		});
		assert.strictEqual(scope.relocate, true);
	});
});

describe("season charges", () => {
	test("upkeep and debt are expenses and the construction draw is not", async () => {
		const { advanceStadiumYear } = await import("./year.ts");
		const stadium = synthesizeStadium({
			region: "Texas Tech",
			capacity: 60000,
			season: 2026,
			condition: 80,
		});
		stadium.debt = {
			principal: 200000,
			annualPayment: 12000,
			seasonsRemaining: 25,
			rate: 0.05,
		};
		const { charges } = advanceStadiumYear({
			stadium,
			season: 2026,
			donor: {
				alumniSize: 100000,
				alumniWealth: 70,
				boosterStrength: 10,
				prestige: 80,
				winPct: 0.6,
				maturedEngaged: 0,
				fatigue: false,
				academy: false,
				tier: "P4",
			},
			hype: 0.7,
			winPct: 0.6,
			alumniWealth: 70,
			trailingRevenue: 80000,
			cash: 10000,
		});
		assert.ok(charges.upkeepCash > 0);
		assert.strictEqual(charges.debtCash, 12000);
		assert.strictEqual(charges.rentCash, 0);
		assert.ok(!("construction" in charges));
	});
});

describe("cohort", () => {
	test("luxury seats that replaced a student section do not produce alumni", async () => {
		const { recordCohort } = await import("./year.ts");
		const stadium: Stadium = synthesizeStadium({
			region: "SMU",
			capacity: 32000,
			season: 2026,
		});
		for (const zone of stadium.zones) {
			if (zone.designation === "student") {
				zone.designation = "general";
				zone.product = "club";
			}
		}
		stadium.studentAttendanceTotal = 50000;
		stadium.studentGames = 6;
		const cohorts = recordCohort(stadium, 2026);
		assert.strictEqual(cohorts.length, 0);
	});
});
