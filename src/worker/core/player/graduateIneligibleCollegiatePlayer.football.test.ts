import { assert, test } from "vitest";
import { PLAYER } from "../../../common/constants.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { resetCache, resetG } from "../../../test/helpers.ts";
import { g } from "../../util/index.ts";
import { idb } from "../../db/index.ts";
import type { Player, PlayerStats } from "../../../common/types.ts";
import type { PlayerRatings } from "../../../common/types.football.ts";
import { player } from "../index.ts";
import { graduateIneligibleCollegiatePlayer } from "./graduateIneligibleCollegiatePlayer.ts";

const graduateStats = (tid: number, produced: boolean) => {
	const season = g.get("season");
	return Array.from({ length: 5 }, (_, index) => ({
		gp: 10,
		playoffs: false,
		season: season - (4 - index),
		tid,
		...(produced && index === 4 ? { rusTD: 16, rusYds: 1600 } : {}),
	})) as unknown as PlayerStats[];
};

const makeGraduate = (produced: boolean) => {
	const season = g.get("season");
	const p = player.generate(3, 23, season - 4, false, DEFAULT_LEVEL);
	p.pid = produced ? 21 : 22;
	p.tid = 3;
	p.highSchoolClassYear = season - 4;
	p.draft.year = p.highSchoolClassYear;
	p.collegiateSeasonsUsed = undefined;
	p.awards = [];
	p.stats = graduateStats(3, produced);
	const ratings = p.ratings[0] as PlayerRatings;
	if (produced) {
		p.proCeiling = 80;
		ratings.ovr = 86;
		ratings.pos = "RB";
		ratings.hgt = 60;
		ratings.spd = 70;
		ratings.stre = 60;
	} else {
		p.proCeiling = 42;
		ratings.ovr = 50;
		ratings.pos = "WR";
		ratings.hgt = 40;
		ratings.spd = 40;
		ratings.stre = 40;
	}
	return p;
};

const loadGraduate = async (produced: boolean) => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("feederEnabled", true);
	g.setWithoutSavingToDB("feederProLid", 99);
	const p = makeGraduate(produced);
	const pid = p.pid;
	if (pid === undefined) {
		throw new Error("Expected a player id");
	}
	await resetCache({ players: [p] });
	const cached = (await idb.cache.players.get(pid)) as Player | undefined;
	if (!cached) {
		throw new Error("Expected a cached player");
	}
	return cached;
};

test("a camp-grade graduate is exported to the linked pro draft", async () => {
	const p = await loadGraduate(true);

	const result = await graduateIneligibleCollegiatePlayer(p);

	assert.equal(p.tid, PLAYER.RETIRED);
	assert.ok(result.feederPlayer);
	assert.equal(p.feederCareer?.lid, 99);
});

test("a graduate with no NFL camp grade retires instead of declaring", async () => {
	const p = await loadGraduate(false);

	const result = await graduateIneligibleCollegiatePlayer(p);

	assert.equal(p.tid, PLAYER.RETIRED);
	assert.equal(result.feederPlayer, undefined);
	assert.equal(p.feederCareer, undefined);
});
