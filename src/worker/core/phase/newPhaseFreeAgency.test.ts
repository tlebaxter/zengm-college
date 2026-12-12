import { assert, test } from "vitest";
import { PHASE, PLAYER } from "../../../common/constants.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { isCollegiateHsRecruit } from "../../../common/collegiateEligibility.ts";
import type { PlayerStats } from "../../../common/types.ts";
import { mockIDBLeague, resetCache, resetG } from "../../../test/helpers.ts";
import playMenu from "../../api/playMenu.ts";
import { idb } from "../../db/index.ts";
import { g, helpers, lock } from "../../util/index.ts";
import { player, team } from "../index.ts";
import genSeasonRow from "../team/genSeasonRow.ts";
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

test("a freshman in the portal does not block the high school signing class", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("phase", PHASE.RESIGN_PLAYERS);
	g.setWithoutSavingToDB("numActiveTeams", 2);
	g.setWithoutSavingToDB("numTeams", 2);
	g.setWithoutSavingToDB("maxRosterSize", 15);
	g.setWithoutSavingToDB("userTid", 0);
	g.setWithoutSavingToDB("userTids", [0]);

	const season = g.get("season");
	const freshman = player.generate(
		PLAYER.FREE_AGENT,
		19,
		season,
		true,
		DEFAULT_LEVEL,
	);
	freshman.firstName = "Portal";
	freshman.lastName = "Freshman";
	freshman.yearsFreeAgent = 0;
	freshman.stats = [
		{
			gp: 1,
			playoffs: false,
			season,
			tid: 0,
		},
	] as unknown as PlayerStats[];

	const teams = helpers.getTeamsDefault().slice(0, 2).map(team.generate);
	teams[0]!.collegiateTier = "G6";
	teams[1]!.collegiateTier = "G6";

	await resetCache({
		players: [freshman],
		teams,
		teamSeasons: teams.map((t) => ({
			...genSeasonRow(t),
			nilPoolLimit: 5000,
		})),
	});
	idb.league = mockIDBLeague();

	const hsRecruits = async () => {
		const portal = await idb.cache.players.indexGetAll(
			"playersByTid",
			PLAYER.FREE_AGENT,
		);
		return portal.filter((p) => isCollegiateHsRecruit(p, season));
	};

	try {
		await newPhaseFreeAgency({});

		const firstClass = await hsRecruits();
		assert.ok(firstClass.length > 0);

		const portal = await idb.cache.players.indexGetAll(
			"playersByTid",
			PLAYER.FREE_AGENT,
		);
		const stillFreshman = portal.find(
			(p) => p.firstName === "Portal" && p.lastName === "Freshman",
		);
		assert.ok(stillFreshman);
		assert.strictEqual(isCollegiateHsRecruit(stillFreshman, season), false);

		await newPhaseFreeAgency({});

		const secondClass = await hsRecruits();
		assert.strictEqual(secondClass.length, firstClass.length);
	} finally {
		// @ts-expect-error
		idb.league = undefined;
	}
});
