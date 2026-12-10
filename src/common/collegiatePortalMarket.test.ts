import { assert, describe, test } from "vitest";
import {
	getCollegiateLevelOffer,
	hasCollegiateFittingBidder,
	HIGH_P4_ASK_DISCOUNT,
} from "./collegiatePortalMarket.ts";

const maxContract = 12000;
const chartAsk = 3333;
const decayedAsk = 1000;

describe("getCollegiateLevelOffer", () => {
	test("a top Power 4 school pays 90 percent of the decayed ask", () => {
		assert.strictEqual(
			getCollegiateLevelOffer({
				decayedAsk,
				chartAsk,
				bucket: "highP4",
				ovr: 90,
				fittingBidder: false,
				maxContract,
			}),
			decayedAsk * HIGH_P4_ASK_DISCOUNT,
		);
	});

	test("a school at his level pays the decayed ask", () => {
		assert.strictEqual(
			getCollegiateLevelOffer({
				decayedAsk,
				chartAsk,
				bucket: "highFCS",
				ovr: 61,
				fittingBidder: true,
				maxContract,
			}),
			decayedAsk,
		);
		assert.strictEqual(
			getCollegiateLevelOffer({
				decayedAsk,
				chartAsk,
				bucket: "lowFCS",
				ovr: 40,
				fittingBidder: true,
				maxContract,
			}),
			decayedAsk,
		);
	});

	test("a school below his level pays the chart premium while a bidder remains", () => {
		assert.strictEqual(
			getCollegiateLevelOffer({
				decayedAsk,
				chartAsk,
				bucket: "highFCS",
				ovr: 69,
				fittingBidder: true,
				maxContract,
			}),
			decayedAsk + chartAsk * 0.5,
		);
		assert.strictEqual(
			getCollegiateLevelOffer({
				decayedAsk,
				chartAsk,
				bucket: "highFCS",
				ovr: 75,
				fittingBidder: true,
				maxContract,
			}),
			decayedAsk + chartAsk,
		);
	});

	test("the premium comes off once no fitting school can take him", () => {
		assert.strictEqual(
			getCollegiateLevelOffer({
				decayedAsk,
				chartAsk,
				bucket: "highFCS",
				ovr: 75,
				fittingBidder: false,
				maxContract,
			}),
			decayedAsk,
		);
	});

	test("a much lower school adds 1.75 times the chart", () => {
		assert.strictEqual(
			getCollegiateLevelOffer({
				decayedAsk,
				chartAsk,
				bucket: "lowFCS",
				ovr: 75,
				fittingBidder: true,
				maxContract,
			}),
			decayedAsk + chartAsk * 1.75,
		);
	});

	test("re-signing his own school skips the premium", () => {
		assert.strictEqual(
			getCollegiateLevelOffer({
				decayedAsk,
				chartAsk,
				bucket: "highFCS",
				ovr: 75,
				fittingBidder: true,
				maxContract,
				staying: true,
			}),
			decayedAsk,
		);
		assert.strictEqual(
			getCollegiateLevelOffer({
				decayedAsk,
				chartAsk,
				bucket: "highP4",
				ovr: 90,
				fittingBidder: false,
				maxContract,
				staying: true,
			}),
			decayedAsk * HIGH_P4_ASK_DISCOUNT,
		);
	});

	test("a walk-on keeps the drop-down premium while a bidder remains", () => {
		assert.strictEqual(
			getCollegiateLevelOffer({
				decayedAsk,
				chartAsk,
				bucket: "highFCS",
				ovr: 75,
				fittingBidder: true,
				maxContract,
				walkOn: true,
			}),
			decayedAsk + chartAsk,
		);
	});

	test("a walk-on is free once no fitting school can take him", () => {
		assert.strictEqual(
			getCollegiateLevelOffer({
				decayedAsk,
				chartAsk,
				bucket: "highFCS",
				ovr: 75,
				fittingBidder: false,
				maxContract,
				walkOn: true,
			}),
			0,
		);
		assert.strictEqual(
			getCollegiateLevelOffer({
				decayedAsk,
				chartAsk,
				bucket: "highFCS",
				ovr: 61,
				fittingBidder: true,
				maxContract,
				walkOn: true,
			}),
			0,
		);
		assert.strictEqual(
			getCollegiateLevelOffer({
				decayedAsk,
				chartAsk,
				bucket: "highFCS",
				ovr: 75,
				fittingBidder: true,
				maxContract,
				staying: true,
				walkOn: true,
			}),
			0,
		);
	});

	test("caps the offer at the max contract", () => {
		assert.strictEqual(
			getCollegiateLevelOffer({
				decayedAsk: maxContract,
				chartAsk: maxContract,
				bucket: "lowFCS",
				ovr: 90,
				fittingBidder: true,
				maxContract,
			}),
			maxContract,
		);
	});
});

describe("hasCollegiateFittingBidder", () => {
	const bidder = {
		tid: 2,
		bucket: "highP4" as const,
		rosterCount: 10,
		nilRoom: 50000,
	};

	test("counts a fitting school with a roster spot and enough NIL for the chart", () => {
		assert.strictEqual(
			hasCollegiateFittingBidder([bidder], 75, chartAsk, maxContract, 85),
			true,
		);
	});

	test("ignores a full roster, an empty pool, and the school making the offer", () => {
		assert.strictEqual(
			hasCollegiateFittingBidder(
				[{ ...bidder, rosterCount: 85 }],
				75,
				chartAsk,
				maxContract,
				85,
			),
			false,
		);
		assert.strictEqual(
			hasCollegiateFittingBidder(
				[{ ...bidder, nilRoom: 0 }],
				75,
				chartAsk,
				maxContract,
				85,
			),
			false,
		);
		assert.strictEqual(
			hasCollegiateFittingBidder(
				[bidder],
				75,
				chartAsk,
				maxContract,
				85,
				bidder.tid,
			),
			false,
		);
	});
});
