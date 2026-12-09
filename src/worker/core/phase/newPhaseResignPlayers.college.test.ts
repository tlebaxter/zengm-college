import { assert, test } from "vitest";
import { PHASE, PLAYER } from "../../../common/constants.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { resetCache, resetG } from "../../../test/helpers.ts";
import { g, helpers } from "../../util/index.ts";
import { player, team } from "../index.ts";
import genSeasonRow from "../team/genSeasonRow.ts";
import newPhaseResignPlayers from "./newPhaseResignPlayers.ts";
import { idb } from "../../db/index.ts";
import { getCurrentContract } from "../../../common/contracts.ts";
import { contractToSummary } from "../contract/index.ts";
import type { PlayerStats, PlayerWithoutKey } from "../../../common/types.ts";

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

const setupResign = async (seasonsUsed: number) => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("phase", PHASE.RESIGN_PLAYERS);
	g.setWithoutSavingToDB("minContract", 15);
	g.setWithoutSavingToDB("numTeams", 2);
	g.setWithoutSavingToDB("numActiveTeams", 2);
	g.setWithoutSavingToDB("userTids", [0]);
	g.setWithoutSavingToDB("userTid", 0);

	const juniorOrSo = player.generate(
		1,
		20,
		g.get("season") - 2,
		true,
		DEFAULT_LEVEL,
	);
	juniorOrSo.tid = 1;
	juniorOrSo.contractDemand = { amount: 15, exp: g.get("season") };
	juniorOrSo.value = 50;
	applyCollegeSeasons(juniorOrSo, seasonsUsed, 1);

	const userKeep = player.generate(
		0,
		20,
		g.get("season") - 1,
		true,
		DEFAULT_LEVEL,
	);
	userKeep.contractDemand = { amount: 15, exp: g.get("season") + 1 };

	const teamsDefault = helpers.getTeamsDefault();
	const teams = teamsDefault.slice(0, 2).map(team.generate);
	teams[0]!.collegiateTier = "G6";
	teams[1]!.region = "Navy";
	teams[1]!.collegiateTier = "G6";

	g.setWithoutSavingToDB(
		"teamInfoCache",
		teams.map((t) => ({
			abbrev: t.abbrev,
			disabled: false,
			imgURL: t.imgURL,
			imgURLSmall: t.imgURLSmall,
			name: t.name,
			region: t.region,
		})),
	);

	await resetCache({
		players: [userKeep, juniorOrSo],
		teams,
		teamSeasons: teams.map((t) => ({
			...genSeasonRow(t),
			nilPoolLimit: 5000,
		})),
	});
};

test("keeps a Navy junior instead of sending them to the portal", async () => {
	await setupResign(3);
	await newPhaseResignPlayers({});

	const navyRoster = await idb.cache.players.indexGetAll("playersByTid", 1);
	assert.strictEqual(navyRoster.length, 1);
	const signed = contractToSummary(getCurrentContract(navyRoster[0]!)!);
	assert.ok(signed.exp > g.get("season"));
	assert.strictEqual(signed.amount, 0);
});

test("graduates an expiring ineligible player instead of sending them to the portal", async () => {
	await setupResign(5);
	await newPhaseResignPlayers({});

	const navyRoster = await idb.cache.players.indexGetAll("playersByTid", 1);
	assert.strictEqual(navyRoster.length, 0);

	const portal = await idb.cache.players.indexGetAll(
		"playersByTid",
		PLAYER.FREE_AGENT,
	);
	assert.strictEqual(portal.length, 0);

	const retired = await idb.cache.players.indexGetAll(
		"playersByTid",
		PLAYER.RETIRED,
	);
	assert.ok(retired.some((p) => p.stats.some((row) => row.tid === 1)));
});
