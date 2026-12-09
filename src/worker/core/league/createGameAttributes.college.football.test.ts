import { assert, test } from "vitest";
import { COLLEGIATE_NIL_MAX_CONTRACT } from "../../../common/collegiateNilAsk.ts";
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

	assert.strictEqual(gameAttributes.minContract, 0);
	assert.strictEqual(gameAttributes.maxContract, COLLEGIATE_NIL_MAX_CONTRACT);
	assert.strictEqual(COLLEGIATE_NIL_MAX_CONTRACT, 12000);
	assert.strictEqual(unwrapGameAttribute(gameAttributes, "numGames"), 12);
	assert.strictEqual(
		gameAttributes.scrimmageTouchbackKickoff,
		TOUCHBACK_KICKOFF_COLLEGE,
	);
});

test("college football keeps a fixed playoff bracket", async () => {
	const gameAttributes = await createGameAttributes({
		startingSeason: 2026,
		gameAttributesInput: {
			collegiateMode: true,
			playoffsReseed: true,
		},
		teamInfos: helpers.getTeamsDefault(),
		userTid: 0,
	});

	assert.strictEqual(gameAttributes.playoffsReseed, false);
});
