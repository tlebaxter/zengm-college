import { assert, test } from "vitest";
import { TOUCHBACK_KICKOFF_COLLEGE } from "../../../common/collegiateFootballRules.ts";
import { unwrapGameAttribute } from "../../../common/unwrapGameAttribute.ts";
import { helpers } from "../../util/index.ts";
import createGameAttributes from "./createGameAttributes.ts";

test("college football sets a 12-game season and 25-yard kickoff touchback", async () => {
	const gameAttributes = await createGameAttributes({
		startingSeason: 2026,
		gameAttributesInput: {
			collegiateMode: true,
		},
		teamInfos: helpers.getTeamsDefault(),
		userTid: 0,
	});

	assert.strictEqual(unwrapGameAttribute(gameAttributes, "numGames"), 12);
	assert.strictEqual(
		gameAttributes.scrimmageTouchbackKickoff,
		TOUCHBACK_KICKOFF_COLLEGE,
	);
});
