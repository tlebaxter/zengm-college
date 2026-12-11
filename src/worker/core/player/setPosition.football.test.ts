import { assert, test } from "vitest";
import { PLAYER } from "../../../common/constants.ts";
import type { MinimalPlayerRatings } from "../../../common/types.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { last } from "../../../common/utils.ts";
import { resetG } from "../../../test/helpers.ts";
import { g } from "../../util/index.ts";
import generate from "./generate.ts";
import ovr from "./ovr.ts";
import { setListedPosition } from "./setPosition.ts";

const makeRatings = (
	pos: string,
	overrides: Partial<MinimalPlayerRatings> = {},
): MinimalPlayerRatings => ({
	endu: 50,
	fuzz: 0,
	hgt: 50,
	ovr: 60,
	pos,
	pot: 88,
	season: 2026,
	skills: [],
	spd: 50,
	...overrides,
});

test("a college football move uses the new position overall and keeps potential", () => {
	const ratings = makeRatings("WR", {
		ovrs: { CB: 74, WR: 60 },
	});
	const p = { pos: "WR", ratings: [ratings] };

	setListedPosition(p, "CB");

	assert.strictEqual(ratings.pos, "CB");
	assert.strictEqual(ratings.ovr, 74);
	assert.strictEqual(ratings.pot, 88);
	assert.strictEqual(p.pos, undefined);
});

test("rejects kick and punt returner as a listed position", () => {
	const p = { ratings: [makeRatings("WR")] };
	assert.throws(() => setListedPosition(p, "KR"), /Invalid position/);
	assert.throws(() => setListedPosition(p, "PR"), /Invalid position/);
});

test("recomputes overall when position ratings are missing", () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	const p = generate(
		PLAYER.FREE_AGENT,
		19,
		g.get("season"),
		true,
		DEFAULT_LEVEL,
	);
	const ratings = last(p.ratings);
	const pot = ratings.pot;
	delete ratings.ovrs;
	p.pos = ratings.pos;
	const expected = ovr(ratings, "CB");

	setListedPosition(p, "CB");

	assert.strictEqual(ratings.pos, "CB");
	assert.strictEqual(ratings.ovr, expected);
	assert.strictEqual(ratings.pot, pot);
	assert.strictEqual(p.pos, undefined);
});
