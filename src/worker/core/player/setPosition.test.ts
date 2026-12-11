import { assert, test } from "vitest";
import { PHASE } from "../../../common/constants.ts";
import type { MinimalPlayerRatings } from "../../../common/types.ts";
import { isSport } from "../../../common/sportFunctions.ts";
import {
	getCollegePositionChangeError,
	setListedPosition,
	type CollegePositionChangeContext,
} from "./setPosition.ts";

const allowedChange = (): CollegePositionChangeContext => ({
	collegiateMode: true,
	phase: PHASE.PRESEASON,
	playerTid: 0,
	spectator: false,
	userTid: 0,
});

const makeRatings = (pos: string): MinimalPlayerRatings => ({
	endu: 50,
	fuzz: 0,
	hgt: 50,
	ovr: 40,
	pos,
	pot: 77,
	season: 2026,
	skills: [],
	spd: 50,
});

test("allows a position change for the user's players in a college preseason", () => {
	assert.strictEqual(getCollegePositionChangeError(allowedChange()), undefined);
});

test("blocks a position change outside a college preseason", () => {
	const allowed = allowedChange();
	assert.ok(
		getCollegePositionChangeError({ ...allowed, collegiateMode: false }),
	);
	assert.ok(
		getCollegePositionChangeError({
			...allowed,
			phase: PHASE.REGULAR_SEASON,
		}),
	);
	assert.ok(getCollegePositionChangeError({ ...allowed, spectator: true }));
	assert.ok(getCollegePositionChangeError({ ...allowed, playerTid: 1 }));
});

test("rejects a position that cannot be listed", () => {
	const p = { ratings: [makeRatings("PG")] };
	assert.throws(() => setListedPosition(p, "ZZZ"), /Invalid position/);
});

test("basketball changes the position label and keeps overall", () => {
	if (!isSport("basketball")) {
		return;
	}

	const ratings = makeRatings("PG");
	const p = { pos: "PG", ratings: [ratings] };

	setListedPosition(p, "C");

	assert.strictEqual(ratings.pos, "C");
	assert.strictEqual(ratings.ovr, 40);
	assert.strictEqual(ratings.pot, 77);
	assert.strictEqual(p.pos, undefined);
});
