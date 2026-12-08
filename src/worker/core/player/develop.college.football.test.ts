import { assert, test } from "vitest";
import { PLAYER } from "../../../common/constants.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { last } from "../../../common/utils.ts";
import { resetG } from "../../../test/helpers.ts";
import { g } from "../../util/index.ts";
import type { PlayerStats } from "../../../common/types.ts";
import develop from "./develop.ts";
import generate from "./generate.ts";

const makePlayer = (
	pos: string,
	overrides: {
		ovr?: number;
		pot?: number;
		collegePeakOvr?: number;
		lastCollegeOvrDelta?: number;
		gp?: number;
		archetype?: "bust" | "normal" | "boom" | "earlyStar";
	} = {},
) => {
	const p = generate(
		PLAYER.FREE_AGENT,
		19,
		g.get("season"),
		true,
		DEFAULT_LEVEL,
		{
			college: "",
			country: "Houston, TX",
			firstName: "Test",
			lastName: "Player",
			race: "white",
		},
	);
	const ratings = last(p.ratings);
	ratings.pos = pos;
	if (overrides.ovr !== undefined) {
		ratings.ovr = overrides.ovr;
	}
	if (overrides.pot !== undefined) {
		ratings.pot = overrides.pot;
	}
	p.highSchoolClassYear = g.get("season") - 1;
	p.collegeGrowthArchetype = overrides.archetype ?? "boom";
	p.collegePeakOvr = overrides.collegePeakOvr ?? ratings.ovr;
	p.lastCollegeOvrDelta = overrides.lastCollegeOvrDelta;
	if (overrides.gp !== undefined) {
		p.stats = [
			{ season: g.get("season") - 1, tid: 0, gp: overrides.gp },
		] as unknown as PlayerStats[];
	}
	return p;
};

test("college football develop does not crash ovr after a leap", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);

	const p = makePlayer("WR", {
		lastCollegeOvrDelta: 12,
		pot: 86,
	});
	await develop(p, 0, false, DEFAULT_LEVEL);
	const peakOvr = last(p.ratings).ovr;
	p.collegePeakOvr = peakOvr;
	p.lastCollegeOvrDelta = 12;
	await develop(p, 1, false, DEFAULT_LEVEL);
	assert.ok(last(p.ratings).ovr >= peakOvr - 6);
	assert.ok((p.lastCollegeOvrDelta ?? 0) <= 4);
});

test("buried playing time drops pot more than ovr", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);

	const p = makePlayer("WR", {
		pot: 88,
		gp: 1,
		lastCollegeOvrDelta: 1,
		archetype: "bust",
	});
	const ovrBefore = last(p.ratings).ovr;
	const potBefore = last(p.ratings).pot;
	await develop(p, 1, false, DEFAULT_LEVEL);
	assert.ok(last(p.ratings).pot < potBefore);
	assert.ok(last(p.ratings).ovr >= ovrBefore - 6);
});

test("develop(0) keeps scouting pot instead of potEstimator", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);

	const p = makePlayer("WR", { pot: 86 });
	last(p.ratings).ovr = 48;
	last(p.ratings).pot = 86;
	await develop(p, 0, false, DEFAULT_LEVEL);
	assert.ok(last(p.ratings).pot >= 80);
});
