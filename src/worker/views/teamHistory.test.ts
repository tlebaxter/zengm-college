import { assert, test } from "vitest";
import { DEFAULT_LEVEL } from "../../common/budgetLevels.ts";
import type { Player, TeamSeason } from "../../common/types.ts";
import { resetG } from "../../test/helpers.ts";
import { player } from "../core/index.ts";
import { g } from "../util/index.ts";
import { getHistoryPlayerProcessor } from "./teamHistory.ts";

test("includes a player whose only season with the team has no games", () => {
	resetG();
	const season = g.get("season");
	const tid = 1;
	const generated = player.generate(tid, 20, season - 1, false, DEFAULT_LEVEL);
	const p: Player = {
		pid: 4,
		...generated,
		tid,
		stats: [],
		statsTids: [],
	};
	player.addStatsRow(p, season, false);

	const processPlayer = getHistoryPlayerProcessor(
		[{ abbrev: "ZZZ", season, tid } as TeamSeason],
		[],
		false,
	);
	const row = processPlayer(p);

	assert.ok(row);
	assert.strictEqual(row.pid, 4);
	assert.strictEqual(row.lastYr, String(season));
});
