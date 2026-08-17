import { assert, test } from "vitest";
import { isPlayerFromLinkedCollege } from "./isPlayerFromLinkedCollege.ts";

test("matches only the exact linked college label", () => {
	assert.equal(
		isPlayerFromLinkedCollege("Virginia Cavaliers", "Virginia Cavaliers"),
		true,
	);
	assert.equal(isPlayerFromLinkedCollege("", "Virginia Cavaliers"), false);
	assert.equal(isPlayerFromLinkedCollege("None", "Virginia Cavaliers"), false);
	assert.equal(
		isPlayerFromLinkedCollege("Alabama Crimson Tide", "Virginia Cavaliers"),
		false,
	);
	assert.equal(
		isPlayerFromLinkedCollege("Virginia Cavaliers", undefined),
		false,
	);
	assert.equal(
		isPlayerFromLinkedCollege(undefined, "Virginia Cavaliers"),
		false,
	);
});
