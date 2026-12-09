import { assert, test } from "vitest";
import {
	getCollegiateDevelopmentContract,
	shouldOfferCollegiateDevelopmentDeal,
} from "./collegiateEligibility.ts";

test("a young quarterback with room to grow gets a two-year premium", () => {
	assert.strictEqual(
		shouldOfferCollegiateDevelopmentDeal({
			collegiateClass: "Fr",
			ovr: 62,
			pos: "QB",
			pot: 78,
		}),
		true,
	);

	const deal = getCollegiateDevelopmentContract({
		amount: 2000,
		collegiateClass: "Fr",
		exp: 2027,
		maxAmount: 12000,
		ovr: 62,
		pos: "QB",
		pot: 78,
	});

	assert.strictEqual(deal.exp, 2028);
	assert.strictEqual(deal.amount, 3600);
});

test("a veteran who has arrived stays on a one-year deal", () => {
	const deal = getCollegiateDevelopmentContract({
		amount: 6000,
		collegiateClass: "Jr",
		exp: 2027,
		maxAmount: 12000,
		ovr: 78,
		pos: "QB",
		pot: 80,
	});

	assert.strictEqual(deal.exp, 2027);
	assert.strictEqual(deal.amount, 6000);
});
