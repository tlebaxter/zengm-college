import { assert, test } from "vitest";
import { collegiateByeDays } from "./collegiateByeWeeks.ts";

test("week 0 is a current bye when the user does not play it", () => {
	assert.deepStrictEqual(
		collegiateByeDays({
			playedDays: [],
			currentDay: 1,
			userDays: [],
		}),
		[{ day: 1, played: false }],
	);
});

test("a team playing the opener has no leading bye", () => {
	assert.deepStrictEqual(
		collegiateByeDays({
			playedDays: [],
			currentDay: 1,
			userDays: [1],
		}),
		[],
	);
});

test("past byes stay behind the current bye and future weeks stay off the bar", () => {
	assert.deepStrictEqual(
		collegiateByeDays({
			playedDays: [1, 2, 3, 4],
			currentDay: 5,
			userDays: [2, 3, 4],
		}),
		[
			{ day: 1, played: true },
			{ day: 5, played: false },
		],
	);
});
