import { assert, test } from "vitest";
import { PHASE } from "../../../common/constants.ts";
import { idb } from "../../db/index.ts";
import {
	getContractAmount,
	getCurrentContract,
} from "../../../common/contracts.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { resetCache, resetG } from "../../../test/helpers.ts";
import { g, helpers } from "../../util/index.ts";
import { player, team } from "../index.ts";
import { addContract, createContract } from "../contract/index.ts";
import genSeasonRow from "./genSeasonRow.ts";
import getPayroll from "./getPayroll.ts";
import { capNilOffer, enforceNilPoolHardCap } from "./nilPoolHardCap.ts";
import sign from "../player/sign.ts";

const giveContract = (amount: number) => {
	const p = player.generate(0, 19, g.get("season") - 1, true, DEFAULT_LEVEL);
	p.tid = 0;
	p.highSchoolClassYear = g.get("season") - 1;
	addContract(
		p,
		createContract({
			contract: { amount, exp: g.get("season") },
			type: "freeAgent",
		}),
	);
	return p;
};

test("capNilOffer stops at the room left in the pool", () => {
	assert.strictEqual(capNilOffer(500, 800, 1000), 200);
	assert.strictEqual(capNilOffer(100, 800, 1000), 100);
	assert.strictEqual(capNilOffer(500, 1000, 1000), 0);
	assert.strictEqual(capNilOffer(500, 1200, 1000), 0);
});

test("does not cut signed NIL deals when payroll is above donor funding", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("phase", PHASE.REGULAR_SEASON);
	g.setWithoutSavingToDB("minContract", 0);
	g.setWithoutSavingToDB("userTid", 0);

	const depth = giveContract(400);
	depth.lastName = "Depth";
	const starter = giveContract(1500);
	starter.lastName = "Starter";

	const raw = helpers.getTeamsDefault()[0]!;
	const school = team.generate(raw);
	school.tid = 0;
	school.region = "Bowling Green";
	school.name = "Falcons";
	school.collegiateTier = "G6";

	await resetCache({
		players: [depth, starter],
		teams: [school],
		teamSeasons: [
			{
				...genSeasonRow(school),
				nilPoolLimit: 1000,
			},
		],
	});

	await enforceNilPoolHardCap(g.get("season"));

	const payroll = await getPayroll(0, g.get("season"));
	assert.strictEqual(payroll, 1900);

	const saved = await idb.cache.players.getAll();
	const savedDepth = saved.find((p) => p.lastName === "Depth")!;
	const savedStarter = saved.find((p) => p.lastName === "Starter")!;
	assert.strictEqual(
		getContractAmount(getCurrentContract(savedDepth)!, g.get("season")),
		400,
	);
	assert.strictEqual(
		getContractAmount(getCurrentContract(savedStarter)!, g.get("season")),
		1500,
	);
});

test("a new deal is cut to the NIL room instead of putting the team over", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("phase", PHASE.REGULAR_SEASON);
	g.setWithoutSavingToDB("minContract", 0);
	g.setWithoutSavingToDB("maxContract", 12000);
	g.setWithoutSavingToDB("userTid", 0);
	g.setWithoutSavingToDB("season", 2027);

	const rostered = giveContract(800);
	const incoming = player.generate(
		-1,
		19,
		g.get("season"),
		true,
		DEFAULT_LEVEL,
	);
	incoming.tid = -1;
	incoming.highSchoolClassYear = g.get("season");
	incoming.contractDemand = { amount: 500, exp: g.get("season") };

	const raw = helpers.getTeamsDefault()[0]!;
	const school = team.generate(raw);
	school.tid = 0;
	school.region = "Texas State";
	school.name = "Bobcats";
	school.collegiateTier = "G6";
	school.budget.nil = 1000;
	g.setWithoutSavingToDB("teamInfoCache", [
		{
			abbrev: school.abbrev,
			disabled: false,
			imgURL: school.imgURL,
			imgURLSmall: school.imgURLSmall,
			name: school.name,
			region: school.region,
		},
	]);

	await resetCache({
		players: [rostered, incoming],
		teams: [school],
		teamSeasons: [
			{
				...genSeasonRow(school),
				season: 2027,
				nilPoolLimit: 1000,
			},
		],
	});

	await sign(
		incoming,
		0,
		{ amount: 500, exp: g.get("season") },
		PHASE.REGULAR_SEASON,
	);

	assert.strictEqual(
		getContractAmount(getCurrentContract(incoming)!, g.get("season")),
		200,
	);
	assert.strictEqual(await getPayroll(0, g.get("season")), 1000);
});

test("a non-finite NIL budget uses the season pool instead of a NaN contract", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("phase", PHASE.REGULAR_SEASON);
	g.setWithoutSavingToDB("minContract", 0);
	g.setWithoutSavingToDB("maxContract", 12000);
	g.setWithoutSavingToDB("userTid", 0);
	g.setWithoutSavingToDB("season", 2027);

	const rostered = giveContract(800);
	const incoming = player.generate(
		-1,
		19,
		g.get("season"),
		true,
		DEFAULT_LEVEL,
	);
	incoming.tid = -1;
	incoming.highSchoolClassYear = g.get("season");
	incoming.contractDemand = { amount: 500, exp: g.get("season") };

	const raw = helpers.getTeamsDefault()[0]!;
	const school = team.generate(raw);
	school.tid = 0;
	school.region = "Texas State";
	school.name = "Bobcats";
	school.collegiateTier = "G6";
	school.budget.nil = Number.NaN;
	g.setWithoutSavingToDB("teamInfoCache", [
		{
			abbrev: school.abbrev,
			disabled: false,
			imgURL: school.imgURL,
			imgURLSmall: school.imgURLSmall,
			name: school.name,
			region: school.region,
		},
	]);

	await resetCache({
		players: [rostered, incoming],
		teams: [school],
		teamSeasons: [
			{
				...genSeasonRow(school),
				season: 2027,
				nilPoolLimit: 1000,
			},
		],
	});

	await sign(
		incoming,
		0,
		{ amount: 500, exp: g.get("season") },
		PHASE.REGULAR_SEASON,
	);

	assert.strictEqual(
		getContractAmount(getCurrentContract(incoming)!, g.get("season")),
		200,
	);
});
