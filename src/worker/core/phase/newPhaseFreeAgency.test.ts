import { assert, test } from "vitest";
import { PHASE } from "../../../common/constants.ts";
import { resetCache, resetG } from "../../../test/helpers.ts";
import playMenu from "../../api/playMenu.ts";
import { g, helpers, lock } from "../../util/index.ts";
import newPhaseFreeAgency from "./newPhaseFreeAgency.ts";
import { FREE_AGENCY_DAYS } from "./newPhaseResignPlayers.ts";

const dropDaysLeft = () => {
	delete (g as { daysLeft?: number }).daysLeft;
};

test("entering free agency stores daysLeft when it was missing", async () => {
	resetG();
	g.setWithoutSavingToDB("phase", PHASE.RESIGN_PLAYERS);
	g.setWithoutSavingToDB("numActiveTeams", 0);
	dropDaysLeft();
	await resetCache({});

	await newPhaseFreeAgency({});

	assert.strictEqual(g.get("daysLeft"), FREE_AGENCY_DAYS);
	assert.strictEqual(helpers.daysLeft(true), `${FREE_AGENCY_DAYS} days left`);
});

test("until free agency does not read daysLeft when the phase change does not run", async () => {
	resetG();
	g.setWithoutSavingToDB("phase", PHASE.RESIGN_PLAYERS);
	dropDaysLeft();
	await resetCache({});
	await lock.set("newPhase", true);

	try {
		await playMenu.untilFreeAgency(undefined, {});
		assert.strictEqual(g.get("phase"), PHASE.RESIGN_PLAYERS);
		assert.strictEqual(Object.hasOwn(g, "daysLeft"), false);
	} finally {
		lock.reset();
	}
});
