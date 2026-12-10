import { assert, test } from "vitest";
import { PHASE } from "../../../../common/constants.ts";
import {
	getCollegiateEligibilityInfo,
	getCollegiatePortalContractBlockReason,
	getCollegiatePortalMaxContractExp,
} from "../../../../common/collegiateEligibility.ts";
import { resetG } from "../../../../test/helpers.ts";
import { g } from "../../../util/index.ts";
import {
	createRandomPlayers,
	getNumPlayersPerTeam,
} from "./createRandomPlayers.ts";
import { DEFAULT_LEVEL } from "../../../../common/budgetLevels.ts";

test("fills every roster and leaves a portal", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("season", 2027);
	g.setWithoutSavingToDB("startingSeason", 2027);
	g.setWithoutSavingToDB("phase", PHASE.PRESEASON);
	g.setWithoutSavingToDB("maxRosterSize", 15);
	g.setWithoutSavingToDB("minRosterSize", 10);
	g.setWithoutSavingToDB("numActiveTeams", 2);

	const players = await createRandomPlayers({
		activeTids: [0, 1],
		onlyFreeAgents: false,
		scoutingLevel: DEFAULT_LEVEL,
		teams: [
			{ tid: 0, region: "Navy", collegiateTier: "G6" },
			{ tid: 1, region: "Army", collegiateTier: "G6" },
		],
	});

	const perTeam = getNumPlayersPerTeam();
	for (const tid of [0, 1]) {
		assert.strictEqual(players.filter((p) => p.tid === tid).length, perTeam);
	}
	const portal = players.filter((p) => p.tid < 0);
	assert.ok(portal.length >= Math.round((perTeam * 2) / 3));
	assert.ok(portal.every((p) => p.collegiateClass !== "HS"));
	assert.ok(
		portal.every(
			(p) =>
				getCollegiatePortalMaxContractExp(
					p,
					g.get("season"),
					g.get("phase"),
				) !== undefined,
		),
	);
	const blocked = portal.flatMap((p) => {
		const reason = getCollegiatePortalContractBlockReason(
			p,
			p.contractDemand?.exp ?? g.get("season"),
			g.get("season"),
			g.get("phase"),
			p.contractDemand?.amount ?? 0,
		);
		if (!reason) {
			return [];
		}
		const info = getCollegiateEligibilityInfo(
			p,
			g.get("season"),
			g.get("phase"),
		);
		return [
			{
				class: info.collegiateClass,
				exp: p.contractDemand?.exp,
				amount: p.contractDemand?.amount,
				preLeague: p.collegiatePreLeagueSeasonsUsed,
				classYear: p.highSchoolClassYear,
				reason,
				remaining: info.eligibilityRemaining,
				out: info.outOfEligibility,
				used: info.seasonsUsed,
				clock: info.clockExpired,
			},
		];
	});
	assert.deepStrictEqual(blocked, []);
});
