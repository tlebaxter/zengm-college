import { assert, describe, test } from "vitest";
import {
	COLLEGIATE_NIL_MAX_CONTRACT,
	getCollegiateMarketAsk,
	getCollegiateNilContractLengthMultiplier,
	getCollegiateNilRetentionMultiplier,
	isCollegiateNilChartBaseSubstantial,
} from "./collegiateNilAsk.ts";

describe("isCollegiateNilChartBaseSubstantial", () => {
	test("stays a walk-on until the role-player anchor", () => {
		assert.strictEqual(isCollegiateNilChartBaseSubstantial(32), false);
		assert.strictEqual(isCollegiateNilChartBaseSubstantial(44), false);
		assert.strictEqual(isCollegiateNilChartBaseSubstantial(45), true);
	});
});

describe("getCollegiateMarketAsk", () => {
	test("pays a small positive ask below the P4 role-player band", () => {
		const depth = getCollegiateMarketAsk({ ovr: 35, pos: "LB" });
		assert(depth > 0);
		assert(depth < 30);
		assert.strictEqual(getCollegiateMarketAsk({ ovr: 24, pos: "LB" }), 0);
	});

	test("uses the P4 band anchors for 1.0x skill players", () => {
		assert.strictEqual(getCollegiateMarketAsk({ ovr: 45, pos: "LB" }), 30);
		assert.strictEqual(getCollegiateMarketAsk({ ovr: 55, pos: "LB" }), 722);
		assert.strictEqual(getCollegiateMarketAsk({ ovr: 65, pos: "LB" }), 1778);
		assert.strictEqual(getCollegiateMarketAsk({ ovr: 75, pos: "LB" }), 3333);
		assert.strictEqual(getCollegiateMarketAsk({ ovr: 85, pos: "LB" }), 5000);
		assert.strictEqual(
			getCollegiateMarketAsk({ ovr: 90, pos: "LB" }),
			COLLEGIATE_NIL_MAX_CONTRACT,
		);
	});

	test("discounts RBs below other skill players at the same ovr", () => {
		const rb = getCollegiateMarketAsk({ ovr: 55, pos: "RB" });
		const lb = getCollegiateMarketAsk({ ovr: 55, pos: "LB" });
		const wr = getCollegiateMarketAsk({ ovr: 55, pos: "WR" });

		assert(Math.abs(rb - 722 * 0.55) < 1e-9);
		assert(rb < lb);
		assert(rb < wr);
	});

	test("is convex so MVP candidates pull away from starters", () => {
		const role = getCollegiateMarketAsk({ ovr: 45, pos: "LB" });
		const starter = getCollegiateMarketAsk({ ovr: 55, pos: "LB" });
		const mvp = getCollegiateMarketAsk({ ovr: 75, pos: "LB" });

		assert(starter > role);
		assert(mvp / starter > 4);
	});

	test("applies a QB premium that can reach the ceiling", () => {
		const skillMvp = getCollegiateMarketAsk({ ovr: 75, pos: "LB" });
		const qbMvp = getCollegiateMarketAsk({ ovr: 75, pos: "QB" });
		const qbGreat = getCollegiateMarketAsk({ ovr: 85, pos: "QB" });
		const qbCeiling = getCollegiateMarketAsk({ ovr: 90, pos: "QB" });

		assert.strictEqual(qbMvp, skillMvp * 1.8);
		assert.strictEqual(qbGreat, 5000 * 1.8);
		assert(qbGreat < COLLEGIATE_NIL_MAX_CONTRACT);
		assert.strictEqual(qbCeiling, COLLEGIATE_NIL_MAX_CONTRACT);
		assert.strictEqual(COLLEGIATE_NIL_MAX_CONTRACT, 12000);
	});

	test("keeps money for skilled one-year rentals", () => {
		const starter = getCollegiateMarketAsk({
			ovr: 55,
			pos: "LB",
			eligibilityRemaining: 1,
		});
		const allLeague = getCollegiateMarketAsk({
			ovr: 65,
			pos: "LB",
			eligibilityRemaining: 1,
		});

		assert.strictEqual(starter, 722);
		assert.strictEqual(allLeague, 1778 * 1.1);
	});

	test("steeply cuts one-year role players", () => {
		assert.strictEqual(
			getCollegiateMarketAsk({
				ovr: 45,
				pos: "LB",
				eligibilityRemaining: 1,
			}),
			30 * 0.25,
		);
	});

	test("gives a loyal returner a bigger stay discount than a money-first player", () => {
		const loyal = getCollegiateNilRetentionMultiplier({ stayScore: 8 });
		const typical = getCollegiateNilRetentionMultiplier({ stayScore: 5 });
		const unhappy = getCollegiateNilRetentionMultiplier({ stayScore: 0 });
		const money = getCollegiateNilRetentionMultiplier({
			stayScore: 5,
			moneyFirst: true,
		});

		const leavingForMoney = getCollegiateNilRetentionMultiplier({
			stayScore: 0,
			moneyFirst: true,
		});
		const veryLoyal = getCollegiateNilRetentionMultiplier({ stayScore: 20 });

		assert.strictEqual(getCollegiateNilRetentionMultiplier(), 0.7);
		assert.strictEqual(typical, 0.9);
		assert.strictEqual(loyal, 0.81);
		assert.ok(loyal < typical);
		assert.ok(typical < unhappy);
		assert.ok(money > typical);
		assert.strictEqual(veryLoyal, 0.75);
		assert.strictEqual(leavingForMoney, 1.15);
	});

	test("prices retention cheaper than the open market", () => {
		const portal = getCollegiateMarketAsk({ ovr: 55, pos: "LB" });
		const retained = getCollegiateMarketAsk({
			ovr: 55,
			pos: "LB",
			retention: true,
		});

		assert.strictEqual(
			retained,
			portal * getCollegiateNilRetentionMultiplier(),
		);
		assert(retained < portal);
	});
});

describe("getCollegiateNilContractLengthMultiplier", () => {
	test("leaves one-year deals unchanged and taxes extra years steeply", () => {
		assert.strictEqual(getCollegiateNilContractLengthMultiplier(1), 1);
		assert.strictEqual(getCollegiateNilContractLengthMultiplier(2), 1.8);
		assert(Math.abs(getCollegiateNilContractLengthMultiplier(3) - 3.24) < 1e-9);
	});
});
