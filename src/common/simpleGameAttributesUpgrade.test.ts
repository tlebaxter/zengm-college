import { assert, test } from "vitest";
import simpleGameAttributesUpgrade from "./simpleGameAttributesUpgrade.ts";

test("existing college leagues stop reseeding playoff rounds", () => {
	const gameAttributes = {
		collegiateMode: true,
		playoffsReseed: true,
		confs: [],
	};

	simpleGameAttributesUpgrade(gameAttributes as never, undefined);

	assert.strictEqual(gameAttributes.playoffsReseed, false);
});

test("pro leagues keep the reseed setting", () => {
	const gameAttributes = {
		collegiateMode: false,
		playoffsReseed: true,
		confs: [],
	};

	simpleGameAttributesUpgrade(gameAttributes as never, undefined);

	assert.strictEqual(gameAttributes.playoffsReseed, true);
});
