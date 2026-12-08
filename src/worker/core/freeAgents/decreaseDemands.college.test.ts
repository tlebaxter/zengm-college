import { assert, test } from "vitest";
import { PHASE, PLAYER } from "../../../common/constants.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { resetCache, resetG } from "../../../test/helpers.ts";
import { g, helpers } from "../../util/index.ts";
import { player } from "../index.ts";
import decreaseDemands from "./decreaseDemands.ts";
import { idb } from "../../db/index.ts";

const makeFreeAgent = (amount: number, lastName: string) => {
	const p = player.generate(
		PLAYER.FREE_AGENT,
		18,
		g.get("season"),
		true,
		DEFAULT_LEVEL,
	);
	p.lastName = lastName;
	p.contractDemand = {
		amount,
		exp: g.get("season") + 1,
	};
	return p;
};

test("college portal cuts an even share of the remaining ask and hits $0 on the last day", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("phase", PHASE.FREE_AGENCY);
	g.setWithoutSavingToDB("daysLeft", 30);
	g.setWithoutSavingToDB("minContract", 15);
	g.setWithoutSavingToDB("maxContract", 4000);

	await resetCache({
		players: [makeFreeAgent(1800, "Star"), makeFreeAgent(30, "Role")],
	});

	await decreaseDemands();

	const players = await idb.cache.players.indexGetAll(
		"playersByTid",
		PLAYER.FREE_AGENT,
	);
	const star = players.find((p) => p.lastName === "Star");
	const role = players.find((p) => p.lastName === "Role");
	assert.ok(star?.contractDemand);
	assert.ok(role?.contractDemand);
	assert.equal(star.contractDemand.amount, 1740);
	assert.equal(role.contractDemand.amount, 29);

	g.setWithoutSavingToDB("daysLeft", 1);
	star.contractDemand.amount = 1800;
	role.contractDemand.amount = 30;
	await idb.cache.players.put(star);
	await idb.cache.players.put(role);

	await decreaseDemands();

	const afterLastDay = await idb.cache.players.indexGetAll(
		"playersByTid",
		PLAYER.FREE_AGENT,
	);
	assert.equal(
		afterLastDay.find((p) => p.lastName === "Star")?.contractDemand?.amount,
		0,
	);
	assert.equal(
		afterLastDay.find((p) => p.lastName === "Role")?.contractDemand?.amount,
		0,
	);
});

test("pro free agency cuts a flat dollar amount and stops at the minimum salary", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", false);
	g.setWithoutSavingToDB("phase", PHASE.FREE_AGENCY);
	g.setWithoutSavingToDB("daysLeft", 30);
	g.setWithoutSavingToDB("minContract", 500);
	g.setWithoutSavingToDB("maxContract", 30000);
	g.setWithoutSavingToDB("numGames", 17);

	await resetCache({
		players: [makeFreeAgent(2000, "Veteran"), makeFreeAgent(520, "Minimum")],
	});

	await decreaseDemands();

	const players = await idb.cache.players.indexGetAll(
		"playersByTid",
		PLAYER.FREE_AGENT,
	);
	const veteran = players.find((p) => p.lastName === "Veteran");
	const minimum = players.find((p) => p.lastName === "Minimum");
	assert.ok(veteran?.contractDemand);
	assert.ok(minimum?.contractDemand);
	const flatCut = 50 * Math.sqrt(30000 / 20000);
	assert.equal(
		veteran.contractDemand.amount,
		helpers.roundContract(2000 - flatCut),
	);
	assert.equal(minimum.contractDemand.amount, 500);
});
