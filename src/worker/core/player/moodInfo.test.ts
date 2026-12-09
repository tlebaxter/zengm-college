import { assert, test } from "vitest";
import { PHASE, PLAYER } from "../../../common/constants.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { resetCache, resetG } from "../../../test/helpers.ts";
import { idb } from "../../db/index.ts";
import { g, helpers } from "../../util/index.ts";
import { COLLEGIATE_TEAMS } from "../../../common/collegeDefaultData.ts";
import type { Player } from "../../../common/types.ts";
import { player, team } from "../index.ts";
import { createMoodContext } from "./moodContext.ts";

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
	const context = await createMoodContext();
	const shared = await player.moodInfo(fa, g.get("userTid"), {}, context);
	assert.deepStrictEqual(shared, alone);

	const rosterAlone = await player.moodInfo(first, g.get("userTid"));
	const rosterShared = await player.moodInfos(first, {}, context);
	assert.deepStrictEqual(rosterShared.user, rosterAlone);
	assert.deepStrictEqual(rosterShared.current, rosterAlone);
});
