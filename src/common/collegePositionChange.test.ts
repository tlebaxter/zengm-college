import { assert, test } from "vitest";
import { NOT_REAL_POSITIONS, PHASE, PLAYER, POSITIONS } from "./constants.ts";
import {
	getCollegePositionChangeError,
	isListedPosition,
} from "./collegePositionChange.ts";

const allowed = {
	collegiateMode: true,
	phase: PHASE.PRESEASON,
	playerTid: 4,
	spectator: false,
	userTid: 4,
};

test("college preseason position changes are allowed for the user's player", () => {
	assert.equal(getCollegePositionChangeError(allowed), undefined);
});

test("position changes stay limited to a college preseason roster", () => {
	assert.equal(
		getCollegePositionChangeError({ ...allowed, collegiateMode: false }),
		"Position changes are available in college leagues.",
	);
	assert.equal(
		getCollegePositionChangeError({
			...allowed,
			phase: PHASE.REGULAR_SEASON,
		}),
		"Position changes are available during the preseason.",
	);
	assert.equal(
		getCollegePositionChangeError({ ...allowed, spectator: true }),
		"The AI controls the roster in spectator mode.",
	);
	assert.equal(
		getCollegePositionChangeError({ ...allowed, playerTid: PLAYER.FREE_AGENT }),
		"Position changes are for players on your team.",
	);
});

test("listed positions are real roster positions", () => {
	const listed = POSITIONS.find((pos) => !NOT_REAL_POSITIONS.has(pos));
	assert.equal(typeof listed, "string");
	if (typeof listed === "string") {
		assert.equal(isListedPosition(listed), true);
	}
	for (const pos of NOT_REAL_POSITIONS) {
		assert.equal(isListedPosition(pos), false);
	}
	assert.equal(isListedPosition("ZZZ"), false);
});
