import { assert, test } from "vitest";
import { PHASE } from "../../../../common/constants.ts";
import { resetG } from "../../../../test/helpers.ts";
import { g } from "../../../util/index.ts";
import { createRandomPlayers } from "./createRandomPlayers.ts";
import { DEFAULT_LEVEL } from "../../../../common/budgetLevels.ts";
import { isCollegiateStubStatsRow } from "../../../../common/collegiateEligibility.ts";

test("does not invent pre-league box-score seasons and stores pre-league eligibility", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("season", 2027);
	g.setWithoutSavingToDB("startingSeason", 2027);
	g.setWithoutSavingToDB("phase", PHASE.PRESEASON);
	g.setWithoutSavingToDB("maxRosterSize", 15);
	g.setWithoutSavingToDB("minRosterSize", 10);

	const players = await createRandomPlayers({
		activeTids: [0, 1],
		onlyFreeAgents: false,
		scoutingLevel: DEFAULT_LEVEL,
		teams: [
			{ tid: 0, region: "Navy", collegiateTier: "G6" },
			{ tid: 1, region: "Army", collegiateTier: "G6" },
		],
	});

	assert.ok(players.length > 0);
	assert.ok(
		players.every((p) =>
			p.stats.every((row) => !isCollegiateStubStatsRow(row)),
		),
	);
	assert.ok(players.every((p) => p.stats.length === 0));

	const veterans = players.filter(
		(p) => (p.collegiatePreLeagueSeasonsUsed ?? 0) > 0,
	);
	assert.ok(veterans.length > 0);
	assert.ok(
		veterans.every(
			(p) =>
				p.highSchoolClassYear !== undefined &&
				p.collegiatePreLeagueSeasonsUsed === 2027 - p.highSchoolClassYear,
		),
	);

	const hsClass = players.filter((p) => p.highSchoolClassYear === 2027);
	assert.ok(hsClass.length > 0);
	assert.ok(
		hsClass.every((p) => p.collegiatePreLeagueSeasonsUsed === undefined),
	);
});
