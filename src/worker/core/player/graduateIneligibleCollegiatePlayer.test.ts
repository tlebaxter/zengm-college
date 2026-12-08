import { assert, test } from "vitest";
import { PHASE, PLAYER } from "../../../common/constants.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { resetCache, resetG } from "../../../test/helpers.ts";
import { g } from "../../util/index.ts";
import { idb } from "../../db/index.ts";
import type {
	Player,
	PlayerStats,
	PlayerWithoutKey,
} from "../../../common/types.ts";
import { player } from "../index.ts";
import {
	getCollegiateCollegeTid,
	graduateIneligibleCollegiateFreeAgents,
	graduateIneligibleCollegiatePlayer,
} from "./graduateIneligibleCollegiatePlayer.ts";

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

const makeIneligiblePortalPlayer = async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("phase", PHASE.PRESEASON);

	const p = player.generate(
		PLAYER.FREE_AGENT,
		22,
		g.get("season") - 4,
		false,
		DEFAULT_LEVEL,
	);
	p.pid = 10;
	p.tid = PLAYER.FREE_AGENT;
	p.collegiatePortalFromTid = 3;
	applyCollegeSeasons(p, 5, 3);

	await resetCache({
		players: [p],
	});

	const cached = (await idb.cache.players.get(10)) as Player | undefined;
	if (!cached) {
		throw new Error("Expected a cached player");
	}
	return cached;
};

test("resolves a portal player's last college team", () => {
	const collegeTid = getCollegiateCollegeTid({
		tid: PLAYER.FREE_AGENT,
		collegiatePortalFromTid: 7,
		stats: [
			{ season: 2015, tid: 4, gp: 8, playoffs: false },
		] as unknown as PlayerStats[],
	});
	assert.strictEqual(collegeTid, 7);
});

test("sweeps an ineligible Grad out of the preseason portal", async () => {
	const p = await makeIneligiblePortalPlayer();
	assert.strictEqual(p.tid, PLAYER.FREE_AGENT);

	await graduateIneligibleCollegiateFreeAgents();

	const updated = await idb.cache.players.get(10);
	assert.strictEqual(updated?.tid, PLAYER.RETIRED);
});

test("queues a linked pro draft export when feeder is enabled", async () => {
	const p = await makeIneligiblePortalPlayer();
	g.setWithoutSavingToDB("feederEnabled", true);
	g.setWithoutSavingToDB("feederProLid", 99);

	const result = await graduateIneligibleCollegiatePlayer(p);

	assert.strictEqual(p.tid, PLAYER.RETIRED);
	assert.ok(result.feederPlayer);
	assert.strictEqual(result.collegeTid, 3);
	assert.strictEqual(p.feederCareer?.lid, 99);
});
