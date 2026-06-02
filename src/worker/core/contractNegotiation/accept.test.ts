import { afterEach, assert, beforeAll, test } from "vitest";
import { PHASE } from "../../../common/constants.ts";
import { contractNegotiation } from "../index.ts";
import { idb } from "../../db/index.ts";
import { g } from "../../util/index.ts";
import { beforeTests, givePlayerMinContract } from "./testHelpers.ts";
import { generateContractOptions } from "./generateContractOptions.ts";

beforeAll(beforeTests);
afterEach(() => idb.cache.negotiations.clear());

test("no signing non-minimum contracts that cause team to exceed the salary cap", async () => {
	const pid = 1;
	await givePlayerMinContract(pid);
	const negotiation = await contractNegotiation.create(pid, false);
	if (typeof negotiation === "string") {
		throw new Error("Should never happen");
	}
	const error2 = await contractNegotiation.accept({
		negotiation,
		amount: g.get("salaryCap"),
		exp: g.get("season") + 1,
	});
	assert.strictEqual(
		error2,
		"You cannot go over the salary cap to sign free agents to contracts higher than the minimum salary.",
	);
});

test("limits collegiate portal contract options to remaining eligibility", async () => {
	const pid = 0;
	await givePlayerMinContract(pid);
	const p = await idb.cache.players.get(pid);
	if (!p) {
		throw new Error("Invalid pid");
	}

	Object.assign(g, {
		collegiateMode: true,
		phase: PHASE.FREE_AGENCY,
	});
	p.highSchoolClassYear = g.get("season") - 2;
	p.collegiateSeasonsUsed = undefined;
	p.stats = [
		{ gp: 4, playoffs: false, season: g.get("season") - 2, tid: 1 },
		{ gp: 4, playoffs: false, season: g.get("season") - 1, tid: 1 },
	];
	p.contract.exp = g.get("season") + 2;
	await idb.cache.players.put(p);

	const negotiation = await contractNegotiation.create(pid, false);
	if (typeof negotiation === "string") {
		throw new Error("Should never happen");
	}
	const options = await generateContractOptions(
		negotiation,
		p.contract,
		p.ratings.at(-1)!.ovr,
	);

	assert(options.length > 0);
	assert(
		options.every(
			(option) =>
				option.exp >= g.get("season") + 1 && option.exp <= g.get("season") + 2,
		),
	);
});

test("limits collegiate re-sign contract options to remaining eligibility", async () => {
	const pid = 0;
	const p = await idb.cache.players.get(pid);
	if (!p) {
		throw new Error("Invalid pid");
	}

	Object.assign(g, {
		collegiateMode: true,
		phase: PHASE.RESIGN_PLAYERS,
	});
	p.highSchoolClassYear = g.get("season") - 3;
	p.collegiateSeasonsUsed = undefined;
	p.stats = [
		{
			gp: 4,
			playoffs: false,
			season: g.get("season") - 3,
			tid: g.get("userTid"),
		},
		{
			gp: 4,
			playoffs: false,
			season: g.get("season") - 2,
			tid: g.get("userTid"),
		},
		{
			gp: 4,
			playoffs: false,
			season: g.get("season") - 1,
			tid: g.get("userTid"),
		},
	];
	p.contract.exp = g.get("season");
	p.contract.amount = 0;
	await idb.cache.players.put(p);

	const negotiation = await contractNegotiation.create(pid, true);
	if (typeof negotiation === "string") {
		throw new Error("Should never happen");
	}
	const options = await generateContractOptions(
		negotiation,
		p.contract,
		p.ratings.at(-1)!.ovr,
	);

	assert(options.length > 0);
	assert(options.every((option) => option.exp === g.get("season") + 1));
});

test("blocks collegiate re-sign contracts beyond remaining eligibility", async () => {
	const pid = 0;
	const p = await idb.cache.players.get(pid);
	if (!p) {
		throw new Error("Invalid pid");
	}

	Object.assign(g, {
		collegiateMode: true,
		phase: PHASE.RESIGN_PLAYERS,
	});
	p.highSchoolClassYear = g.get("season") - 3;
	p.collegiateSeasonsUsed = undefined;
	p.stats = [
		{
			gp: 4,
			playoffs: false,
			season: g.get("season") - 3,
			tid: g.get("userTid"),
		},
		{
			gp: 4,
			playoffs: false,
			season: g.get("season") - 2,
			tid: g.get("userTid"),
		},
		{
			gp: 4,
			playoffs: false,
			season: g.get("season") - 1,
			tid: g.get("userTid"),
		},
	];
	p.contract.exp = g.get("season");
	p.contract.amount = 0;
	await idb.cache.players.put(p);

	const negotiation = await contractNegotiation.create(pid, true);
	if (typeof negotiation === "string") {
		throw new Error("Should never happen");
	}
	const error = await contractNegotiation.accept({
		negotiation,
		amount: 0,
		exp: g.get("season") + 5,
	});

	assert.strictEqual(
		error,
		"Contract cannot extend beyond this player's remaining eligibility (1 season).",
	);
});
