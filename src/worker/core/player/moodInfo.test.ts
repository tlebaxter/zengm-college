import { assert, test } from "vitest";
import { PLAYER } from "../../../common/constants.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { resetCache, resetG } from "../../../test/helpers.ts";
import { idb } from "../../db/index.ts";
import { g, helpers } from "../../util/index.ts";
import { player, team } from "../index.ts";

test("allows zero dollar collegiate free agent asks after mood adjustment", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);

	const teamsDefault = helpers.getTeamsDefault();
	const p = player.generate(
		PLAYER.FREE_AGENT,
		19,
		g.get("season"),
		true,
		DEFAULT_LEVEL,
	);
	p.contract.amount = 0;

	await resetCache({
		players: [p],
		teams: [team.generate(teamsDefault[0]!)],
	});

	const [freeAgent] = await idb.cache.players.indexGetAll(
		"playersByTid",
		PLAYER.FREE_AGENT,
	);
	if (!freeAgent) {
		throw new Error("Expected generated free agent");
	}

	const mood = await player.moodInfo(freeAgent, g.get("userTid"));

	assert.strictEqual(mood.contractAmount, 0);
	assert.strictEqual(mood.willing, true);
});
