import { assert, test } from "vitest";
import { PHASE } from "../../../common/constants.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { resetCache, resetG } from "../../../test/helpers.ts";
import { g, helpers } from "../../util/index.ts";
import { player, team } from "../index.ts";
import genSeasonRow from "../team/genSeasonRow.ts";
import newPhaseResignPlayers from "./newPhaseResignPlayers.ts";
import { idb } from "../../db/index.ts";
import { last } from "../../../common/utils.ts";

test("college re-signing keeps a full linebacker room instead of the pro chart", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("phase", PHASE.RESIGN_PLAYERS);
	g.setWithoutSavingToDB("minContract", 0);
	g.setWithoutSavingToDB("maxContract", 12000);
	g.setWithoutSavingToDB("numTeams", 2);
	g.setWithoutSavingToDB("numActiveTeams", 2);
	g.setWithoutSavingToDB("userTids", [0]);
	g.setWithoutSavingToDB("userTid", 0);
	g.setWithoutSavingToDB("playersRefuseToNegotiate", false);

	const linebackers = Array.from({ length: 10 }, (_, index) => {
		const p = player.generate(1, 19, g.get("season") - 1, true, DEFAULT_LEVEL);
		p.tid = 1;
		p.highSchoolClassYear = g.get("season") - 1;
		p.draft.year = g.get("season") - 1;
		p.value = 100 - index;
		const ratings = last(p.ratings);
		ratings.pos = "LB";
		ratings.ovr = 30;
		ratings.pot = 30;
		p.moodTraits = ["L"];
		p.contractDemand = {
			amount: 0,
			exp: g.get("season"),
		};
		if (ratings.ovrs) {
			for (const pos of Object.keys(ratings.ovrs)) {
				ratings.ovrs[pos] = 30;
			}
		}
		return p;
	});

	const teams = helpers.getTeamsDefault().slice(0, 2).map(team.generate);
	for (const t of teams) {
		t.region = "Alabama";
		t.collegiateTier = "P4";
	}
	g.setWithoutSavingToDB(
		"teamInfoCache",
		teams.map((t) => ({
			abbrev: t.abbrev,
			disabled: false,
			imgURL: t.imgURL,
			imgURLSmall: t.imgURLSmall,
			name: t.name,
			region: t.region,
			collegiateTier: t.collegiateTier,
		})),
	);

	await resetCache({
		players: linebackers,
		teams,
		teamSeasons: teams.map((t) => ({
			...genSeasonRow(t),
			nilPoolLimit: 30000,
			prestige: 80,
		})),
	});

	await newPhaseResignPlayers({});

	const roster = await idb.cache.players.indexGetAll("playersByTid", 1);
	assert.strictEqual(roster.length, 10);
});
