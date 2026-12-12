import { assert, test } from "vitest";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { range } from "../../../common/utils.ts";
import { mockIDBLeague, resetCache, resetG } from "../../../test/helpers.ts";
import { idb } from "../../db/index.ts";
import { g, helpers } from "../../util/index.ts";
import { player, team } from "../index.ts";
import { simulateConferenceChampionships } from "./newPhasePlayoffs.ts";

test("a 24-team football playoff does not play a conference championship", async () => {
	idb.league = mockIDBLeague();
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("season", 2027);
	g.setWithoutSavingToDB("userTid", 99);
	g.setWithoutSavingToDB("userTids", []);
	g.setWithoutSavingToDB("confs", [
		{ cid: 6, name: "American", collegiateTier: "G6" },
	]);

	const bases = helpers
		.getTeamsDefault()
		.slice(0, 4)
		.map((source, tid) => ({
			...source,
			tid,
			cid: 6,
			did: 0,
			collegiateTier: "G6" as const,
		}));
	const teams = bases.map((source) => team.generate(source));
	const teamSeasons = teams.map((source, index) => {
		const row = team.genSeasonRow(source);
		row.won = 10 - index;
		row.lost = 2 + index;
		return row;
	});
	const teamStats = teams.map((source) => {
		const row = team.genStatsRow(source.tid);
		row.gp = 12;
		row.pts = 360;
		row.oppPts = 240;
		return row;
	});
	await resetCache({
		// Full rosters, so a regression plays the game instead of crashing first.
		players: teams.flatMap((source) =>
			range(50).map(() =>
				player.generate(source.tid, 20, 2024, true, DEFAULT_LEVEL),
			),
		),
		teams,
		teamSeasons,
		teamStats,
	});

	await simulateConferenceChampionships({});

	assert.strictEqual((await idb.cache.games.getAll()).length, 0);
	assert.strictEqual((await idb.cache.schedule.getAll()).length, 0);
	const seasons = await idb.cache.teamSeasons.getAll();
	assert.ok(seasons.every((row) => row.confChampion !== true));
	const events = await idb.cache.events.getAll();
	assert.ok(
		events.every((event) => !event.text?.includes("Championship Game")),
	);
});
