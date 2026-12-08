import { assert, test } from "vitest";
import { PLAYER } from "../../../common/constants.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { COLLEGIATE_TEAMS } from "../../../common/collegeDefaultData.ts";
import { resetCache, resetG } from "../../../test/helpers.ts";
import type { Player } from "../../../common/types.ts";
import { g } from "../../util/index.ts";
import { player, team } from "../index.ts";
import moodComponents from "./moodComponents.ts";

const houstonBorn = {
	loc: "Houston, TX",
	lat: 29.785743,
	lon: -95.388806,
};

const makeCollegeTeam = (region: string) => {
	const raw = COLLEGIATE_TEAMS.find((t) => t.region === region);
	if (!raw) {
		throw new Error(`Missing college team ${region}`);
	}
	const t = team.generate({
		...raw,
		popRank: 1,
	});
	t.collegiateTier = raw.collegiateTier;
	return t;
};

test("hometown mood is higher for a nearby campus than a distant one", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);

	const texasAm = makeCollegeTeam("Texas A&M");
	const washington = makeCollegeTeam("Washington");
	const p = player.generate(
		PLAYER.FREE_AGENT,
		18,
		g.get("season"),
		true,
		DEFAULT_LEVEL,
	);
	p.born = {
		year: p.born.year,
		...houstonBorn,
	};
	p.highSchoolClassYear = g.get("season");
	p.proximityWeight = 1.5;
	p.developmentWeight = 0;
	p.moodTraits = [];

	await resetCache({
		players: [p],
		teams: [texasAm, washington],
	});

	const nearby = await moodComponents(p as Player, texasAm.tid);
	const distant = await moodComponents(p as Player, washington.tid);

	assert.ok(nearby.hometown > distant.hometown);
	assert.ok(nearby.hometown > 0);
	assert.equal(distant.hometown, 0);
});

test("transfer mood is worse toward a rival than a non-rival", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);

	const auburn = makeCollegeTeam("Auburn");
	const alabama = makeCollegeTeam("Alabama");
	const vanderbilt = makeCollegeTeam("Vanderbilt");
	const p = player.generate(
		auburn.tid,
		21,
		g.get("season"),
		true,
		DEFAULT_LEVEL,
	);
	p.tid = auburn.tid;
	p.proximityWeight = 0;
	p.developmentWeight = 0;
	p.moodTraits = [];

	await resetCache({
		players: [p],
		teams: [auburn, alabama, vanderbilt],
	});

	const rival = await moodComponents(p as Player, alabama.tid);
	const nonRival = await moodComponents(p as Player, vanderbilt.tid);

	assert.ok(rival.rivals < nonRival.rivals);
	assert.ok(rival.rivals < 0);
	assert.equal(nonRival.rivals, 0);
});
