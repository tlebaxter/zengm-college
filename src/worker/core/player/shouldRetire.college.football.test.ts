import { assert, test } from "vitest";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { COLLEGIATE_TEAMS } from "../../../common/collegeDefaultData.ts";
import { resetCache, resetG } from "../../../test/helpers.ts";
import { g } from "../../util/index.ts";
import type { Player } from "../../../common/types.ts";
import { player, team } from "../index.ts";
import shouldRetire from "./shouldRetire.ts";

const makeCollegeTeam = () => {
	const raw = COLLEGIATE_TEAMS.find((t) => t.collegiateTier === "P4");
	if (!raw) {
		throw new Error("Missing P4 team");
	}
	const t = team.generate({
		...raw,
		popRank: 1,
	});
	t.collegiateTier = raw.collegiateTier;
	return t;
};

test("freshmen and HS recruits never declare early", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	const t = makeCollegeTeam();
	await resetCache({ teams: [t] });

	const p = player.generate(t.tid, 18, g.get("season"), true, DEFAULT_LEVEL);
	p.pid = 1;
	p.highSchoolClassYear = g.get("season");
	p.stats = [];
	p.proCeiling = 80;

	assert.equal(await shouldRetire(p as Player), false);
});

test("a high-hype recruit who never leaped stays in school", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	const t = makeCollegeTeam();
	await resetCache({ teams: [t] });

	const p = player.generate(t.tid, 20, g.get("season"), true, DEFAULT_LEVEL);
	p.pid = 2;
	p.highSchoolClassYear = g.get("season") - 2;
	p.collegiateSeasonsUsed = 2;
	p.proCeiling = 52;
	p.stats = [
		{ season: g.get("season") - 2, tid: t.tid, gp: 2, playoffs: false },
		{ season: g.get("season") - 1, tid: t.tid, gp: 3, playoffs: false },
	] as typeof p.stats;
	const ratings = p.ratings[0]!;
	ratings.ovr = 48;
	ratings.pot = 86;
	ratings.pos = "WR";

	assert.equal(await shouldRetire(p as Player), false);
});

test("finishing fifth-year players leave before the pro draft", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("season", 2024);

	const p = player.generate(0, 22, 2020, false, DEFAULT_LEVEL);
	p.pid = 3;
	p.tid = 0;
	p.draft.year = 2020;
	p.highSchoolClassYear = 2020;
	p.stats = [
		{ season: 2020, tid: 0, gp: 8, playoffs: false },
		{ season: 2021, tid: 0, gp: 8, playoffs: false },
		{ season: 2022, tid: 0, gp: 8, playoffs: false },
		{ season: 2023, tid: 0, gp: 8, playoffs: false },
		{ season: 2024, tid: 0, gp: 8, playoffs: false },
	] as typeof p.stats;

	assert.equal(await shouldRetire(p as Player), true);
});

test("clock-expired players with an unused season leave before the pro draft", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("season", 2024);

	const p = player.generate(0, 22, 2020, false, DEFAULT_LEVEL);
	p.pid = 4;
	p.tid = 0;
	p.draft.year = 2020;
	p.highSchoolClassYear = 2020;
	p.stats = [
		{ season: 2020, tid: 0, gp: 8, playoffs: false },
		{ season: 2021, tid: 0, gp: 8, playoffs: false },
		{ season: 2022, tid: 0, gp: 8, playoffs: false },
		{ season: 2023, tid: 0, gp: 8, playoffs: false },
	] as typeof p.stats;

	assert.equal(await shouldRetire(p as Player), true);
});

test("a player with one year left does not declare", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("season", 2027);
	const t = makeCollegeTeam();
	await resetCache({ teams: [t] });

	const p = player.generate(t.tid, 21, 2024, false, DEFAULT_LEVEL);
	p.pid = 5;
	p.tid = t.tid;
	p.draft.year = 2024;
	p.highSchoolClassYear = 2024;
	p.proCeiling = 52;
	p.stats = [
		{ season: 2024, tid: t.tid, gp: 8, playoffs: false },
		{ season: 2025, tid: t.tid, gp: 8, playoffs: false },
		{ season: 2026, tid: t.tid, gp: 8, playoffs: false },
	] as typeof p.stats;
	const ratings = p.ratings[0]!;
	ratings.ovr = 48;
	ratings.pot = 55;
	ratings.pos = "WR";

	assert.equal(await shouldRetire(p as Player), false);
});
