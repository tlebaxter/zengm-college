import { assert, test } from "vitest";
import {
	getPlayerProfileOptions,
	getPlayerProfilePath,
	hasLinkedCollegeCareer,
	hasLinkedProCareer,
} from "./playerProfileNav.ts";

test("shows a college career tab only for linked pro players", () => {
	assert.strictEqual(hasLinkedCollegeCareer({ lid: 2, pid: 10 }, false), true);
	assert.strictEqual(hasLinkedCollegeCareer({ lid: 2 }, false), false);
	assert.strictEqual(hasLinkedCollegeCareer({ lid: 2, pid: 10 }, true), false);
});

test("shows a pro career tab only for linked college players", () => {
	assert.strictEqual(hasLinkedProCareer({ lid: 3, pid: 20 }, true), true);
	assert.strictEqual(hasLinkedProCareer({ lid: 3, pid: 20 }, false), false);
	assert.strictEqual(hasLinkedProCareer({ lid: 3 }, true), false);
});

test("adds College Career to the player profile dropdown", () => {
	assert.deepStrictEqual(
		getPlayerProfileOptions({
			showCollegeCareer: true,
			showProCareer: false,
		})?.map((option) => option.key),
		["overview", "gameLog", "collegeCareer"],
	);
	assert.strictEqual(
		getPlayerProfileOptions({
			showCollegeCareer: false,
			showProCareer: false,
		}),
		undefined,
	);
});

test("routes college career to an in-league tab and pro career across leagues", () => {
	assert.deepStrictEqual(
		getPlayerProfilePath({
			playerProfile: "collegeCareer",
			pid: 44,
			gameLogSeason: 2026,
			feederCareer: { lid: 2, pid: 9 },
			collegiateMode: false,
		}),
		["player_college_career", 44],
	);
	assert.strictEqual(
		getPlayerProfilePath({
			playerProfile: "proCareer",
			pid: 9,
			gameLogSeason: 2024,
			feederCareer: { lid: 3, pid: 44 },
			collegiateMode: true,
		}),
		"/l/3/player/44",
	);
	assert.deepStrictEqual(
		getPlayerProfilePath({
			playerProfile: "overview",
			pid: 44,
			gameLogSeason: 2026,
			collegiateMode: false,
		}),
		["player", 44],
	);
});
