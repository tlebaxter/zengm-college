import { assert, test } from "vitest";
import { PHASE, PLAYER } from "../../../common/constants.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { resetCache, resetG } from "../../../test/helpers.ts";
import { g, helpers } from "../../util/index.ts";
import { player, team } from "../index.ts";
import addToFreeAgents from "./addToFreeAgents.ts";
import { idb } from "../../db/index.ts";
import type { PlayerStats, PlayerWithoutKey } from "../../../common/types.ts";

const applyCollegeSeasons = (
	p: PlayerWithoutKey,
	seasonsUsed: number,
	tid: number,
) => {
	const season = g.get("season");
	p.highSchoolClassYear = season - (seasonsUsed - 1);
	p.draft.year = p.highSchoolClassYear;
	p.collegiateSeasonsUsed = undefined;
	p.stats = Array.from({ length: seasonsUsed }, (_, i) => ({
		gp: 1,
		playoffs: false,
		season: season - (seasonsUsed - 1 - i),
		tid,
	})) as unknown as PlayerStats[];
};

const setupNavy = async (seasonsUsed: number) => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("phase", PHASE.RESIGN_PLAYERS);
	g.setWithoutSavingToDB("numTeams", 2);
	g.setWithoutSavingToDB("numActiveTeams", 2);

	const p = player.generate(1, 20, g.get("season") - 2, true, DEFAULT_LEVEL);
	p.tid = 1;
	applyCollegeSeasons(p, seasonsUsed, 1);

	const teamsDefault = helpers.getTeamsDefault();
	const teams = teamsDefault.slice(0, 2).map(team.generate);
	teams[1]!.region = "Navy";
	teams[1]!.collegiateTier = "G6";

	g.setWithoutSavingToDB(
		"teamInfoCache",
		teams.map((t) => ({
			abbrev: t.abbrev,
			disabled: false,
			imgURL: t.imgURL,
			imgURLSmall: t.imgURLSmall,
			name: t.name,
			region: t.region,
		})),
	);

	await resetCache({
		players: [p],
		teams,
	});

	const cached = (await idb.cache.players.getAll())[0];
	if (!cached) {
		throw new Error("Expected a cached player");
	}
	return cached;
};

test("keeps a Navy junior on the roster instead of sending them to the portal", async () => {
	const p = await setupNavy(3);
	await addToFreeAgents(p, {}, undefined);
	assert.strictEqual(p.tid, 1);
});

test("lets a Navy sophomore enter the portal", async () => {
	const p = await setupNavy(2);
	await addToFreeAgents(p, {}, undefined);
	assert.strictEqual(p.tid, PLAYER.FREE_AGENT);
});

test("graduates a player with no eligibility remaining instead of sending them to the portal", async () => {
	const p = await setupNavy(5);
	await addToFreeAgents(p, {}, undefined);
	assert.strictEqual(p.tid, PLAYER.RETIRED);
});

test("releases a Navy junior into the portal", async () => {
	const p = await setupNavy(3);
	await player.release(p, false);
	assert.strictEqual(p.tid, PLAYER.FREE_AGENT);
});
