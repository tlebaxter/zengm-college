import { assert, test } from "vitest";
import { PHASE, PLAYER } from "../../common/constants.ts";
import { DEFAULT_LEVEL } from "../../common/budgetLevels.ts";
import { resetCache, resetG } from "../../test/helpers.ts";
import { g } from "../util/index.ts";
import { player } from "../core/index.ts";
import playerCollegeCareer from "./playerCollegeCareer.ts";

const getRedirectUrl = (result: unknown) => {
	if (result && typeof result === "object" && "redirectUrl" in result) {
		const redirectUrl = result.redirectUrl;
		if (typeof redirectUrl === "string") {
			return redirectUrl;
		}
	}
	throw new Error("expected a redirect");
};

test("redirects pro players without a linked college career back to overview", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", false);
	g.setWithoutSavingToDB("phase", PHASE.REGULAR_SEASON);
	g.setWithoutSavingToDB("lid", 1);

	const p = player.generate(PLAYER.RETIRED, 22, 2020, true, DEFAULT_LEVEL);
	p.pid = 7;
	p.tid = PLAYER.RETIRED;
	await resetCache({
		players: [p],
	});

	const result = await playerCollegeCareer.load({
		inputs: { pid: 7 },
		updateEvents: new Set(["firstRun"]),
		prevInputs: undefined,
		prevOutput: {},
		conditions: {},
	});

	assert.match(getRedirectUrl(result), /\/player\/7$/);
});

test("redirects college-league player pages away from the college career tab", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("lid", 2);

	const result = await playerCollegeCareer.load({
		inputs: { pid: 9 },
		updateEvents: new Set(["firstRun"]),
		prevInputs: undefined,
		prevOutput: {},
		conditions: {},
	});

	assert.match(getRedirectUrl(result), /\/player\/9$/);
});
