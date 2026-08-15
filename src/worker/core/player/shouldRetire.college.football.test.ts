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
		{ season: g.get("season") - 2, tid: t.tid, gp: 2 },
		{ season: g.get("season") - 1, tid: t.tid, gp: 3 },
	];
	const ratings = p.ratings[0]!;
	ratings.ovr = 48;
	ratings.pot = 86;
	ratings.pos = "WR";

	assert.equal(await shouldRetire(p as Player), false);
});
