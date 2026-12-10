import { assert, test } from "vitest";
import { PHASE, PLAYER } from "../../../common/constants.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { resetCache, resetG } from "../../../test/helpers.ts";
import { idb } from "../../db/index.ts";
import { g, helpers } from "../../util/index.ts";
import { COLLEGIATE_TEAMS } from "../../../common/collegeDefaultData.ts";
import type { Player } from "../../../common/types.ts";
import { player, team } from "../index.ts";
import { withMoodContext } from "./moodContext.ts";

test("allows zero dollar collegiate free agent asks after mood adjustment", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);

	const teamsDefault = helpers.getTeamsDefault();
	const p = player.generate(
		PLAYER.FREE_AGENT,
		19,
		g.get("season"),
		true,
		DEFAULT_LEVEL,
	);
	p.contractDemand!.amount = 0;

	await resetCache({
		players: [p],
		teams: [team.generate(teamsDefault[0]!)],
	});

	const [freeAgent] = await idb.cache.players.indexGetAll(
		"playersByTid",
		PLAYER.FREE_AGENT,
	);
	if (!freeAgent) {
		throw new Error("Expected generated free agent");
	}

	const mood = await player.moodInfo(freeAgent, g.get("userTid"));

	assert.strictEqual(mood.contractAmount, 0);
	assert.strictEqual(mood.willing, true);
});

test("nearby college hometown lowers NIL ask versus a distant school", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("playerMoodTraits", false);

	const p = player.generate(
		PLAYER.FREE_AGENT,
		18,
		g.get("season"),
		true,
		DEFAULT_LEVEL,
	);
	p.born = {
		year: p.born.year,
		loc: "Houston, TX",
		lat: 29.785743,
		lon: -95.388806,
	};
	p.highSchoolClassYear = g.get("season");
	p.proximityWeight = 2;
	p.developmentWeight = 0;
	p.moodTraits = [];
	p.contractDemand!.amount = 5000;

	const askFor = async (region: string) => {
		const raw = COLLEGIATE_TEAMS.find((t) => t.region === region);
		if (!raw) {
			throw new Error(`Missing ${region}`);
		}
		const teams = COLLEGIATE_TEAMS.slice(0, 8).map((teamInfo, i) => {
			const generated = team.generate({
				...teamInfo,
				tid: i === 0 ? 0 : i + 1,
				pop: 5,
				popRank: i + 1,
			});
			generated.collegiateTier = teamInfo.collegiateTier;
			return generated;
		});
		const target = team.generate({
			...raw,
			tid: 0,
			pop: 5,
			popRank: 1,
		});
		target.collegiateTier = raw.collegiateTier;
		teams[0] = target;
		await resetCache({
			players: [p],
			teams,
		});
		return player.moodInfo(p as Player, 0);
	};

	const nearby = await askFor("Texas A&M");
	const distant = await askFor("Washington");

	assert.ok(nearby.components.hometown > distant.components.hometown);
	assert.ok(nearby.contractAmount < distant.contractAmount);
});

test("a player who is neutral about home asks the same at a nearby and a distant campus", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("playerMoodTraits", false);

	const p = player.generate(
		PLAYER.FREE_AGENT,
		18,
		g.get("season"),
		true,
		DEFAULT_LEVEL,
	);
	p.born = {
		year: p.born.year,
		loc: "Houston, TX",
		lat: 29.785743,
		lon: -95.388806,
	};
	p.highSchoolClassYear = g.get("season");
	p.proximityWeight = 0.5;
	p.developmentWeight = 0;
	p.moodTraits = [];
	p.ratings.at(-1)!.pot = 50;
	p.contractDemand!.amount = 5000;

	const askFor = async (region: string) => {
		const raw = COLLEGIATE_TEAMS.find((t) => t.region === region);
		if (!raw) {
			throw new Error(`Missing ${region}`);
		}
		const teams = COLLEGIATE_TEAMS.slice(0, 8).map((teamInfo, i) => {
			const generated = team.generate({
				...teamInfo,
				tid: i === 0 ? 0 : i + 1,
				pop: 5,
				popRank: i + 1,
			});
			generated.collegiateTier = undefined;
			return generated;
		});
		const target = team.generate({
			...raw,
			tid: 0,
			pop: 5,
			popRank: 1,
		});
		target.collegiateTier = raw.collegiateTier;
		teams[0] = target;
		await resetCache({
			players: [p],
			teams,
		});
		return player.moodInfo(p as Player, 0);
	};

	const nearby = await askFor("Texas A&M");
	const distant = await askFor("Washington");

	assert.ok(nearby.components.hometown > distant.components.hometown);
	assert.strictEqual(nearby.contractAmount, distant.contractAmount);
});

test("retention ask is cheaper than the same player's portal ask", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("playerMoodTraits", false);

	const teamsDefault = helpers.getTeamsDefault();
	const school = team.generate(teamsDefault[0]!);
	const p = player.generate(
		school.tid,
		19,
		g.get("season"),
		true,
		DEFAULT_LEVEL,
	);
	p.moodTraits = [];
	p.contractDemand!.amount = 1000;
	p.highSchoolClassYear = g.get("season") - 1;

	await resetCache({
		players: [p],
		teams: [school],
	});

	const retained = await player.moodInfo(p as Player, school.tid);
	p.tid = PLAYER.FREE_AGENT;
	await idb.cache.players.put(p);
	const portal = await player.moodInfo(p as Player, school.tid);

	assert(retained.contractAmount < portal.contractAmount);
	assert(retained.contractAmount > 0);
});

test("a loyal college player asks less to stay than a money-first player", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("playerMoodTraits", true);

	const teamsDefault = helpers.getTeamsDefault();
	const school = team.generate(teamsDefault[0]!);
	const p = player.generate(
		school.tid,
		19,
		g.get("season"),
		true,
		DEFAULT_LEVEL,
	);
	p.moodTraits = ["L"];
	p.contractDemand!.amount = 1000;
	p.highSchoolClassYear = g.get("season") - 1;

	await resetCache({
		players: [p],
		teams: [school],
	});

	const loyal = await player.moodInfo(p as Player, school.tid);
	p.moodTraits = ["$"];
	const money = await player.moodInfo(p as Player, school.tid);

	assert.ok(loyal.contractAmount < money.contractAmount);
	assert.ok(money.contractAmount > 0);
});

test("shared mood context matches a one-player mood lookup", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("playerMoodTraits", true);
	g.setWithoutSavingToDB("phase", PHASE.RESIGN_PLAYERS);

	const teams = helpers
		.getTeamsDefault()
		.slice(0, 4)
		.map((info, i) =>
			team.generate({
				...info,
				tid: i,
				pop: 8 - i,
			}),
		);
	const rosterPlayer = player.generate(
		0,
		21,
		g.get("season"),
		false,
		DEFAULT_LEVEL,
	);
	rosterPlayer.tid = 0;
	const teammate = player.generate(
		0,
		22,
		g.get("season"),
		false,
		DEFAULT_LEVEL,
	);
	teammate.tid = 0;
	const freeAgent = player.generate(
		PLAYER.FREE_AGENT,
		19,
		g.get("season"),
		true,
		DEFAULT_LEVEL,
	);
	freeAgent.contractDemand!.amount = 4000;
	freeAgent.moodTraits = ["L", "H", "$"];

	await resetCache({
		players: [rosterPlayer, teammate, freeAgent],
		teams,
		teamSeasons: teams.map((t) => ({
			...team.genSeasonRow(t),
			won: 8 + t.tid,
			lost: 2,
			hype: 0.4 + t.tid * 0.1,
		})),
	});

	const players = await idb.cache.players.getAll();
	const onRoster = players.filter((p) => p.tid === 0);
	const fa = players.find((p) => p.tid === PLAYER.FREE_AGENT);
	const first = onRoster[0];
	const second = onRoster[1];
	if (!fa || !first || !second) {
		throw new Error("Expected roster players and a free agent");
	}

	fa.relatives = [
		{
			type: "brother",
			pid: first.pid,
			name: `${first.firstName} ${first.lastName}`,
		},
	];
	await idb.cache.players.put(fa);
	await idb.cache.negotiations.add({
		pid: fa.pid,
		tid: g.get("userTid"),
		resigning: true,
	});

	const alone = await player.moodInfo(fa, g.get("userTid"));
	const shared = await withMoodContext(() =>
		player.moodInfo(fa, g.get("userTid")),
	);
	assert.deepStrictEqual(shared, alone);

	const rosterAlone = await player.moodInfo(first, g.get("userTid"));
	const rosterShared = await withMoodContext(() => player.moodInfos(first));
	assert.deepStrictEqual(rosterShared.user, rosterAlone);
	assert.deepStrictEqual(rosterShared.current, rosterAlone);
});

test("a star costs an FCS school more until the Power 4 school cannot take him", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("phase", PHASE.FREE_AGENCY);
	g.setWithoutSavingToDB("playerMoodTraits", false);
	g.setWithoutSavingToDB("minContract", 0);
	g.setWithoutSavingToDB("maxContract", 12000);
	g.setWithoutSavingToDB("maxRosterSize", 5);
	g.setWithoutSavingToDB("numTeams", 2);
	g.setWithoutSavingToDB("numActiveTeams", 2);

	const teamsDefault = helpers.getTeamsDefault();
	const fcs = team.generate(teamsDefault[0]!);
	fcs.region = "Montana";
	fcs.collegiateTier = "FCS";
	const p4 = team.generate(teamsDefault[1]!);
	p4.region = "Alabama";
	p4.collegiateTier = "P4";

	const p = player.generate(
		PLAYER.FREE_AGENT,
		18,
		g.get("season"),
		true,
		DEFAULT_LEVEL,
	);
	p.born = { year: p.born.year, loc: "Nowhere" };
	p.proximityWeight = 0;
	p.moodTraits = [];
	p.contractDemand!.amount = 4000;
	const starRatings = p.ratings.at(-1)!;
	starRatings.ovr = 75;
	starRatings.pot = 75;
	if (starRatings.ovrs) {
		for (const pos of Object.keys(starRatings.ovrs)) {
			starRatings.ovrs[pos] = 75;
		}
	}
	p.highSchoolClassYear = g.get("season");
	p.draft.year = p.highSchoolClassYear;
	p.stats = [];

	const paidSeason = g.get("season") + 1;
	await resetCache({
		players: [p],
		teams: [fcs, p4],
		teamSeasons: [
			{ tid: fcs.tid, season: paidSeason, nilPoolLimit: 50000 },
			{ tid: p4.tid, season: paidSeason, nilPoolLimit: 50000 },
		],
	});

	const star = (
		await idb.cache.players.indexGetAll("playersByTid", PLAYER.FREE_AGENT)
	)[0];
	if (!star) {
		throw new Error("Expected the portal star");
	}

	const fcsAsk = await player.moodInfo(star, fcs.tid);
	const p4Ask = await player.moodInfo(star, p4.tid);
	assert.ok(fcsAsk.contractAmount > p4Ask.contractAmount);
	assert.strictEqual(p4Ask.contractAmount, 4000);

	for (let i = 0; i < 5; i++) {
		const filler = player.generate(
			p4.tid,
			20,
			g.get("season"),
			true,
			DEFAULT_LEVEL,
		);
		const ratings = filler.ratings.at(-1)!;
		ratings.pos = "K";
		ratings.ovr = 1;
		ratings.pot = 1;
		if (ratings.ovrs) {
			for (const pos of Object.keys(ratings.ovrs)) {
				ratings.ovrs[pos] = 1;
			}
		}
		await idb.cache.players.add(filler);
	}
	const fcsFull = await player.moodInfo(star, fcs.tid);
	const p4Full = await player.moodInfo(star, p4.tid);
	assert.strictEqual(fcsFull.contractAmount, p4Full.contractAmount);
	assert.strictEqual(fcsFull.contractAmount, 4000);

	for (const rosterPlayer of await idb.cache.players.indexGetAll(
		"playersByTid",
		p4.tid,
	)) {
		await idb.cache.players.delete(rosterPlayer.pid);
	}
	const p4Season = await idb.cache.teamSeasons.indexGet(
		"teamSeasonsByTidSeason",
		[p4.tid, paidSeason],
	);
	if (!p4Season) {
		throw new Error("Expected the Power 4 season row");
	}
	p4Season.nilPoolLimit = 0;
	await idb.cache.teamSeasons.put(p4Season);

	const fcsBroke = await player.moodInfo(star, fcs.tid);
	const p4Broke = await player.moodInfo(star, p4.tid);
	assert.strictEqual(fcsBroke.contractAmount, p4Broke.contractAmount);
	assert.strictEqual(fcsBroke.contractAmount, 4000);
});
