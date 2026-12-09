import { assert, test } from "vitest";
import { resetG } from "../../../test/helpers.ts";
import { g } from "../../util/index.ts";
import ovr from "./ovr.ts";

const roster = (rating: number) => {
	const positions = [
		"QB",
		"RB",
		"TE",
		"WR",
		"WR",
		"WR",
		"OL",
		"OL",
		"OL",
		"OL",
		"OL",
		"CB",
		"CB",
		"S",
		"S",
		"LB",
		"LB",
		"DL",
		"DL",
		"DL",
		"DL",
		"K",
		"P",
	];
	return positions.map((pos) => ({
		injury: { gamesRemaining: 0, type: "Healthy" },
		ratings: { ovr: rating, pos },
		value: rating,
	}));
};

test("college team ratings stay on a 0-100 scale and spread with the roster", () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);

	const strong = ovr(roster(75));
	const weak = ovr(roster(40));

	assert.ok(strong >= 70);
	assert.ok(strong <= 100);
	assert.ok(weak >= 0);
	assert.ok(weak < strong);
	assert.ok(weak < 60);
});
