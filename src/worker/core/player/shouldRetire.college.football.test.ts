import { assert, test } from "vitest";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { COLLEGIATE_TEAMS } from "../../../common/collegeDefaultData.ts";
import { collegiateDeclareRandom } from "../../../common/collegeToProRatings.ts";
import { resetCache, resetG } from "../../../test/helpers.ts";
import { g } from "../../util/index.ts";
import type { Player } from "../../../common/types.ts";
import type { PlayerRatings } from "../../../common/types.football.ts";
import { player, team } from "../index.ts";
import {
	buildCollegiateDraftSlots,
	setCollegiateDraftSlots,
} from "./collegiateDraftClass.ts";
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

test("sophomores never declare, even with a top projected pick", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	const season = g.get("season");
	const t = makeCollegeTeam();
	await resetCache({ teams: [t] });

	const p = player.generate(t.tid, 19, season - 1, false, DEFAULT_LEVEL);
	p.pid = 11;
	p.tid = t.tid;
	p.draft.year = season - 1;
	p.highSchoolClassYear = season - 1;
	p.collegiateSeasonsUsed = undefined;
	p.proCeiling = 85;
	p.stats = [
		{ season: season - 1, tid: t.tid, gp: 10, playoffs: false },
	] as typeof p.stats;
	const ratings = p.ratings[0]!;
	ratings.ovr = 90;
	ratings.pos = "QB";
	setCollegiateDraftSlots(new Map([[p.pid, 1]]));

	assert.equal(await shouldRetire(p as Player), false);
	setCollegiateDraftSlots(undefined);
});

test("a junior whose slot pays more than NIL declares", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	const season = g.get("season");
	const t = makeCollegeTeam();
	await resetCache({ teams: [t] });

	let pid = 20;
	while (!(collegiateDeclareRandom(pid, season)() < 0.9)) {
		pid += 1;
	}

	const p = player.generate(t.tid, 20, season - 2, false, DEFAULT_LEVEL);
	p.pid = pid;
	p.tid = t.tid;
	p.draft.year = season - 2;
	p.highSchoolClassYear = season - 2;
	p.collegiateSeasonsUsed = undefined;
	p.proCeiling = 80;
	p.stats = [
		{ season: season - 2, tid: t.tid, gp: 10, playoffs: false },
		{ season: season - 1, tid: t.tid, gp: 10, playoffs: false },
	] as typeof p.stats;
	const ratings = p.ratings[0]!;
	ratings.ovr = 70;
	ratings.pos = "WR";
	setCollegiateDraftSlots(new Map([[p.pid, 1]]));

	assert.equal(await shouldRetire(p as Player), true);
	setCollegiateDraftSlots(undefined);
});

test("a junior at a minimum or undrafted slot stays when NIL is larger", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	const season = g.get("season");
	const t = makeCollegeTeam();
	await resetCache({ teams: [t] });

	const p = player.generate(t.tid, 20, season - 2, false, DEFAULT_LEVEL);
	p.pid = 40;
	p.tid = t.tid;
	p.draft.year = season - 2;
	p.highSchoolClassYear = season - 2;
	p.collegiateSeasonsUsed = undefined;
	p.proCeiling = 55;
	p.stats = [
		{ season: season - 2, tid: t.tid, gp: 10, playoffs: false },
		{ season: season - 1, tid: t.tid, gp: 10, playoffs: false },
	] as typeof p.stats;
	const ratings = p.ratings[0]!;
	ratings.ovr = 85;
	ratings.pos = "QB";
	setCollegiateDraftSlots(
		new Map([
			[p.pid, 200],
			[41, 300],
		]),
	);

	assert.equal(await shouldRetire(p as Player), false);

	p.pid = 41;
	assert.equal(await shouldRetire(p as Player), false);
	setCollegiateDraftSlots(undefined);
});

test("a junior below camp grade is not slotted and stays in school", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	const season = g.get("season");
	const t = makeCollegeTeam();
	await resetCache({ teams: [t] });

	const p = player.generate(t.tid, 20, season - 2, false, DEFAULT_LEVEL);
	p.pid = 70;
	p.tid = t.tid;
	p.draft.year = season - 2;
	p.highSchoolClassYear = season - 2;
	p.collegiateSeasonsUsed = undefined;
	p.proCeiling = 42;
	p.awards = [];
	p.stats = [
		{ season: season - 2, tid: t.tid, gp: 10, playoffs: false },
		{ season: season - 1, tid: t.tid, gp: 10, playoffs: false },
	] as typeof p.stats;
	const ratings = p.ratings[0] as PlayerRatings;
	ratings.ovr = 48;
	ratings.pos = "WR";
	ratings.hgt = 40;
	ratings.spd = 40;
	ratings.stre = 40;

	const slots = buildCollegiateDraftSlots([p as Player], [t], season);
	assert.equal(slots.has(p.pid), false);
	setCollegiateDraftSlots(slots);
	assert.equal(await shouldRetire(p as Player), false);
	setCollegiateDraftSlots(undefined);
});

test("a high-ceiling junior with no production is still slotted", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	const season = g.get("season");
	const t = makeCollegeTeam();
	await resetCache({ teams: [t] });

	const p = player.generate(t.tid, 20, season - 2, false, DEFAULT_LEVEL);
	p.pid = 71;
	p.tid = t.tid;
	p.draft.year = season - 2;
	p.highSchoolClassYear = season - 2;
	p.collegiateSeasonsUsed = undefined;
	p.proCeiling = 82;
	p.awards = [];
	p.stats = [
		{ season: season - 2, tid: t.tid, gp: 10, playoffs: false },
		{ season: season - 1, tid: t.tid, gp: 10, playoffs: false },
	] as typeof p.stats;
	const ratings = p.ratings[0] as PlayerRatings;
	ratings.ovr = 58;
	ratings.pos = "WR";
	ratings.hgt = 55;
	ratings.spd = 55;
	ratings.stre = 55;

	const slots = buildCollegiateDraftSlots([p as Player], [t], season);
	assert.equal(typeof slots.get(p.pid), "number");
});
