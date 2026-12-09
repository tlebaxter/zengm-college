import { afterEach, assert, beforeAll, test } from "vitest";
import { PHASE, PLAYER } from "../../../common/constants.ts";
import {
	clampCollegiateContractExp,
	getCollegiatePreferredContractExp,
} from "../../../common/collegiateEligibility.ts";
import { contractNegotiation, freeAgents, player } from "../index.ts";
import { idb } from "../../db/index.ts";
import { g } from "../../util/index.ts";
import { beforeTests, givePlayerMinContract } from "./testHelpers.ts";
import {
	getContractSummaryOrThrow,
	setContractDemandFromCurrentContract,
} from "../contract/index.ts";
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
		dryRun: false,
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
	setContractDemandFromCurrentContract(p!);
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
		{ gp: 1, playoffs: false, season: g.get("season") - 2, tid: 1 },
		{ gp: 1, playoffs: false, season: g.get("season") - 1, tid: 1 },
	] as typeof p.stats;
	p.contractDemand!.exp = g.get("season") + 2;
	await idb.cache.players.put(p);

	const negotiation = await contractNegotiation.create(pid, false);
	if (typeof negotiation === "string") {
		throw new Error("Should never happen");
	}
	const options = await generateContractOptions(
		negotiation,
		getContractSummaryOrThrow(p),
		p.ratings.at(-1)!.ovr,
	);

	assert(options.length > 0);
	assert(
		options.every(
			(option) =>
				option.exp >= g.get("season") + 1 && option.exp <= g.get("season") + 2,
		),
	);
	assert(!options.some((option) => option.years > 2));
	assert(!options.some((option) => option.disabledReason !== undefined));
});

test("prices collegiate two-year options far above one-year deals", async () => {
	const pid = 0;
	const p = await idb.cache.players.get(pid);
	setContractDemandFromCurrentContract(p!);
	if (!p) {
		throw new Error("Invalid pid");
	}

	Object.assign(g, {
		collegiateMode: true,
		phase: PHASE.FREE_AGENCY,
		maxContract: 4000,
	});
	p.highSchoolClassYear = g.get("season") - 2;
	p.collegiateSeasonsUsed = undefined;
	p.stats = [
		{ gp: 1, playoffs: false, season: g.get("season") - 2, tid: 1 },
		{ gp: 1, playoffs: false, season: g.get("season") - 1, tid: 1 },
	] as typeof p.stats;
	p.contractDemand!.amount = 0.2;
	p.contractDemand!.exp = g.get("season") + 1;
	await idb.cache.players.put(p);

	const negotiation = await contractNegotiation.create(pid, false);
	if (typeof negotiation === "string") {
		throw new Error("Should never happen");
	}
	const options = await generateContractOptions(
		negotiation,
		getContractSummaryOrThrow(p),
		p.ratings.at(-1)!.ovr,
	);

	const oneYear = options.find((option) => option.years === 1);
	const twoYear = options.find((option) => option.years === 2);
	assert(oneYear !== undefined);
	assert(twoYear !== undefined);
	assert(Math.abs(twoYear.amount / oneYear.amount - 1.8) < 0.05);
});

test("offers only one-year portal options when one season of eligibility remains", async () => {
	const pid = 0;
	await givePlayerMinContract(pid);
	const p = await idb.cache.players.get(pid);
	setContractDemandFromCurrentContract(p!);
	if (!p) {
		throw new Error("Invalid pid");
	}

	Object.assign(g, {
		collegiateMode: true,
		phase: PHASE.FREE_AGENCY,
	});
	p.highSchoolClassYear = g.get("season") - 3;
	p.collegiateSeasonsUsed = 0;
	p.stats = [
		{ gp: 1, playoffs: false, season: g.get("season") - 3, tid: 1 },
		{ gp: 1, playoffs: false, season: g.get("season") - 2, tid: 1 },
		{ gp: 1, playoffs: false, season: g.get("season") - 1, tid: 1 },
	] as typeof p.stats;
	p.contractDemand!.exp = g.get("season") + 4;
	await idb.cache.players.put(p);

	const negotiation = await contractNegotiation.create(pid, false);
	if (typeof negotiation === "string") {
		throw new Error("Should never happen");
	}
	const options = await generateContractOptions(
		negotiation,
		getContractSummaryOrThrow(p),
		p.ratings.at(-1)!.ovr,
	);

	assert.strictEqual(options.length, 1);
	assert.strictEqual(options[0]!.years, 1);
	assert.strictEqual(options[0]!.exp, g.get("season") + 1);
	assert.strictEqual(options[0]!.disabledReason, undefined);

	const error = await contractNegotiation.accept({
		negotiation,
		amount: p.contractDemand!.amount,
		exp: g.get("season") + 2,
		dryRun: false,
	});
	assert.strictEqual(
		error,
		"Contract cannot extend beyond this player's remaining eligibility (1 season).",
	);
});

test("limits collegiate re-sign contract options to remaining eligibility", async () => {
	const pid = 0;
	const p = await idb.cache.players.get(pid);
	setContractDemandFromCurrentContract(p!);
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
			gp: 1,
			playoffs: false,
			season: g.get("season") - 3,
			tid: g.get("userTid"),
		},
		{
			gp: 1,
			playoffs: false,
			season: g.get("season") - 2,
			tid: g.get("userTid"),
		},
		{
			gp: 1,
			playoffs: false,
			season: g.get("season") - 1,
			tid: g.get("userTid"),
		},
	] as typeof p.stats;
	p.contractDemand!.exp = g.get("season");
	p.contractDemand!.amount = 0;
	await idb.cache.players.put(p);

	const negotiation = await contractNegotiation.create(pid, true);
	if (typeof negotiation === "string") {
		throw new Error("Should never happen");
	}
	const options = await generateContractOptions(
		negotiation,
		getContractSummaryOrThrow(p),
		p.ratings.at(-1)!.ovr,
	);

	assert(options.length > 0);
	assert(options.every((option) => option.exp === g.get("season") + 1));
});

test("blocks collegiate re-sign contracts beyond remaining eligibility", async () => {
	const pid = 0;
	const p = await idb.cache.players.get(pid);
	setContractDemandFromCurrentContract(p!);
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
			gp: 1,
			playoffs: false,
			season: g.get("season") - 3,
			tid: g.get("userTid"),
		},
		{
			gp: 1,
			playoffs: false,
			season: g.get("season") - 2,
			tid: g.get("userTid"),
		},
		{
			gp: 1,
			playoffs: false,
			season: g.get("season") - 1,
			tid: g.get("userTid"),
		},
	] as typeof p.stats;
	p.contractDemand!.exp = g.get("season");
	p.contractDemand!.amount = 0;
	await idb.cache.players.put(p);

	const negotiation = await contractNegotiation.create(pid, true);
	if (typeof negotiation === "string") {
		throw new Error("Should never happen");
	}
	const error = await contractNegotiation.accept({
		negotiation,
		amount: 0,
		exp: g.get("season") + 5,
		dryRun: false,
	});

	assert.strictEqual(
		error,
		"Contract cannot extend beyond this player's remaining eligibility (1 season).",
	);
});

test("clamps a too-long collegiate re-sign demand so player.sign succeeds", async () => {
	const pid = 0;
	const p = await idb.cache.players.get(pid);
	setContractDemandFromCurrentContract(p!);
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
			gp: 1,
			playoffs: false,
			season: g.get("season") - 3,
			tid: g.get("userTid"),
		},
		{
			gp: 1,
			playoffs: false,
			season: g.get("season") - 2,
			tid: g.get("userTid"),
		},
		{
			gp: 1,
			playoffs: false,
			season: g.get("season") - 1,
			tid: g.get("userTid"),
		},
	] as typeof p.stats;
	p.contractDemand!.amount = 0;
	p.contractDemand!.exp = g.get("season") + 5;
	await idb.cache.players.put(p);

	const clampedExp = clampCollegiateContractExp(
		p,
		p.contractDemand!.exp,
		g.get("season"),
		PHASE.RESIGN_PLAYERS,
		p.contractDemand!.amount,
	);
	assert.strictEqual(clampedExp, g.get("season") + 1);
	if (clampedExp === undefined) {
		throw new Error("Expected a clamped contract expiration");
	}

	await player.sign(
		p,
		g.get("userTid"),
		{
			amount: 0,
			exp: clampedExp,
		},
		PHASE.RESIGN_PLAYERS,
	);
	assert.strictEqual(p.tid, g.get("userTid"));
	assert.strictEqual(getContractSummaryOrThrow(p).exp, g.get("season") + 1);

	p.tid = PLAYER.FREE_AGENT;
	await idb.cache.players.put(p);
});

const setupCollegiatePortalPlayer = async (
	pid: number,
	contractAmount: number,
) => {
	const p = await idb.cache.players.get(pid);
	setContractDemandFromCurrentContract(p!);
	if (!p) {
		throw new Error("Invalid pid");
	}

	Object.assign(g, {
		collegiateMode: true,
		phase: PHASE.FREE_AGENCY,
		minContract: 15,
		maxContract: 2000,
	});
	p.highSchoolClassYear = g.get("season") - 3;
	p.collegiateSeasonsUsed = undefined;
	p.stats = [
		{ gp: 12, playoffs: false, season: g.get("season") - 3, tid: 1 },
		{ gp: 12, playoffs: false, season: g.get("season") - 2, tid: 1 },
		{ gp: 12, playoffs: false, season: g.get("season") - 1, tid: 1 },
	] as typeof p.stats;
	p.contractDemand!.amount = contractAmount;
	p.contractDemand!.exp = g.get("season") + 1;
	await idb.cache.players.put(p);

	return p;
};

test("does not offer $0 option for paid collegiate portal ask", async () => {
	const pid = 0;
	const p = await setupCollegiatePortalPlayer(pid, 73);

	const negotiation = await contractNegotiation.create(pid, false);
	if (typeof negotiation === "string") {
		throw new Error("Should never happen");
	}
	const options = await generateContractOptions(
		negotiation,
		{
			amount: p.contractDemand!.amount / 1000,
			exp: p.contractDemand!.exp,
		},
		p.ratings.at(-1)!.ovr,
	);

	assert(!options.some((option) => option.amount === 0));
	assert(options.some((option) => option.smallestAmount && option.amount > 0));
});

test("rejects $0 accept for paid collegiate portal ask", async () => {
	const pid = 0;
	const p = await setupCollegiatePortalPlayer(pid, 73);

	const negotiation = await contractNegotiation.create(pid, false);
	if (typeof negotiation === "string") {
		throw new Error("Should never happen");
	}
	const error = await contractNegotiation.accept({
		negotiation,
		amount: 0,
		exp: p.contractDemand!.exp,
		dryRun: false,
	});

	assert.strictEqual(
		error,
		"This player will not accept a walk-on ($0 NIL) offer.",
	);
});

test("offers $0 option when collegiate portal ask is zero", async () => {
	const pid = 0;
	const p = await setupCollegiatePortalPlayer(pid, 0);

	const negotiation = await contractNegotiation.create(pid, false);
	if (typeof negotiation === "string") {
		throw new Error("Should never happen");
	}
	const options = await generateContractOptions(
		negotiation,
		{
			amount: p.contractDemand!.amount / 1000,
			exp: p.contractDemand!.exp,
		},
		p.ratings.at(-1)!.ovr,
	);

	assert(options.some((option) => option.amount === 0));

	const error = await contractNegotiation.accept({
		negotiation,
		amount: 0,
		exp: p.contractDemand!.exp,
		dryRun: true,
	});

	assert.strictEqual(error, undefined);
});

test("limits walk-on contract options to one year", async () => {
	const pid = 0;
	const p = await idb.cache.players.get(pid);
	setContractDemandFromCurrentContract(p!);
	if (!p) {
		throw new Error("Invalid pid");
	}

	Object.assign(g, {
		collegiateMode: true,
		phase: PHASE.FREE_AGENCY,
		minContract: 15,
		maxContract: 2000,
	});
	p.highSchoolClassYear = g.get("season") - 1;
	p.collegiateSeasonsUsed = undefined;
	p.stats = [
		{ gp: 12, playoffs: false, season: g.get("season") - 1, tid: 1 },
	] as typeof p.stats;
	p.tid = PLAYER.FREE_AGENT;
	p.contractDemand!.amount = 0;
	p.contractDemand!.exp = g.get("season") + 1;
	const ratings = p.ratings.at(-1)!;
	ratings.ovr = 10;
	ratings.pot = 10;
	if (ratings.ovrs) {
		for (const pos of Object.keys(ratings.ovrs)) {
			ratings.ovrs[pos] = 10;
		}
	}
	await idb.cache.players.put(p);

	const negotiation = await contractNegotiation.create(pid, false);
	if (typeof negotiation === "string") {
		throw new Error("Should never happen");
	}
	const options = await generateContractOptions(
		negotiation,
		{
			amount: p.contractDemand!.amount / 1000,
			exp: p.contractDemand!.exp,
		},
		p.ratings.at(-1)!.ovr,
	);

	assert(options.length > 0);
	assert(options.every((option) => option.years === 1));
	assert(options.every((option) => option.amount === 0));
});

test("rejects multi-year walk-on accept", async () => {
	const pid = 0;
	const p = await idb.cache.players.get(pid);
	setContractDemandFromCurrentContract(p!);
	if (!p) {
		throw new Error("Invalid pid");
	}

	Object.assign(g, {
		collegiateMode: true,
		phase: PHASE.FREE_AGENCY,
		minContract: 15,
		maxContract: 2000,
	});
	p.highSchoolClassYear = g.get("season") - 1;
	p.collegiateSeasonsUsed = undefined;
	p.stats = [
		{ gp: 12, playoffs: false, season: g.get("season") - 1, tid: 1 },
	] as typeof p.stats;
	p.tid = PLAYER.FREE_AGENT;
	p.contractDemand!.amount = 0;
	p.contractDemand!.exp = g.get("season") + 1;
	await idb.cache.players.put(p);

	const negotiation = await contractNegotiation.create(pid, false);
	if (typeof negotiation === "string") {
		throw new Error("Should never happen");
	}
	const error = await contractNegotiation.accept({
		negotiation,
		amount: 0,
		exp: g.get("season") + 2,
		dryRun: false,
	});

	assert.strictEqual(
		error,
		"Walk-on ($0 NIL) contracts can only be for 1 season.",
	);
});

test("anchors collegiate portal options on one-year deal even when player asks for longer", async () => {
	const pid = 0;
	await givePlayerMinContract(pid);
	const p = await idb.cache.players.get(pid);
	setContractDemandFromCurrentContract(p!);
	if (!p) {
		throw new Error("Invalid pid");
	}

	Object.assign(g, {
		collegiateMode: true,
		phase: PHASE.FREE_AGENCY,
		minContract: 15,
		maxContract: 2000,
	});
	p.highSchoolClassYear = g.get("season");
	p.collegiateSeasonsUsed = 0;
	p.stats = [] as typeof p.stats;
	p.tid = PLAYER.FREE_AGENT;
	p.contractDemand!.amount = 73;
	p.contractDemand!.exp = g.get("season") + 4;
	await idb.cache.players.put(p);

	const negotiation = await contractNegotiation.create(pid, false);
	if (typeof negotiation === "string") {
		throw new Error("Should never happen");
	}
	const options = await generateContractOptions(
		negotiation,
		{
			amount: p.contractDemand!.amount / 1000,
			exp: p.contractDemand!.exp,
		},
		p.ratings.at(-1)!.ovr,
	);

	assert(options.length > 1);
	const oneYearOption = options.find((option) => option.years === 1);
	assert(oneYearOption !== undefined);
	assert.strictEqual(oneYearOption.smallestAmount, true);
	const minAmount = Math.min(...options.map((option) => option.amount));
	assert.strictEqual(oneYearOption.amount, minAmount);
	for (const option of options) {
		if (option.years > 1) {
			assert(option.amount > oneYearOption.amount);
		}
	}
});

test("sets collegiate free agent contract demands to one year", async () => {
	const pid = 0;
	await givePlayerMinContract(pid);
	const p = await idb.cache.players.get(pid);
	setContractDemandFromCurrentContract(p!);
	if (!p) {
		throw new Error("Invalid pid");
	}

	Object.assign(g, {
		collegiateMode: true,
		phase: PHASE.FREE_AGENCY,
	});
	p.highSchoolClassYear = g.get("season") - 1;
	p.collegiateSeasonsUsed = undefined;
	p.stats = [
		{ gp: 12, playoffs: false, season: g.get("season") - 1, tid: 1 },
	] as typeof p.stats;
	p.tid = PLAYER.FREE_AGENT;
	p.contractDemand!.exp = g.get("season") + 3;
	await idb.cache.players.put(p);

	await freeAgents.normalizeContractDemands({ type: "freeAgentsOnly" });

	const updated = await idb.cache.players.get(pid);
	if (!updated) {
		throw new Error("Invalid pid");
	}
	assert.strictEqual(
		getContractSummaryOrThrow(updated).exp,
		getCollegiatePreferredContractExp(g.get("season"), g.get("phase")),
	);
});

test("rejects a portal sign when the user team is Navy", async () => {
	const pid = 0;
	const p = await setupCollegiatePortalPlayer(pid, 73);

	const teams = await idb.cache.teams.getAll();
	const userTeam = teams.find((t) => t.tid === g.get("userTid"));
	if (!userTeam) {
		throw new Error("Expected a user team");
	}
	userTeam.region = "Navy";
	userTeam.collegiateTier = "G6";
	await idb.cache.teams.put(userTeam);

	g.setWithoutSavingToDB(
		"teamInfoCache",
		g
			.get("teamInfoCache")
			.map((t, tid) =>
				tid === g.get("userTid") ? { ...t, region: "Navy" } : t,
			),
	);

	const negotiation = await contractNegotiation.create(pid, false);
	if (typeof negotiation === "string") {
		assert.strictEqual(
			negotiation,
			"Service academies cannot sign transfer portal players.",
		);
		return;
	}

	const error = await contractNegotiation.accept({
		negotiation,
		amount: p.contractDemand!.amount,
		exp: p.contractDemand!.exp,
		dryRun: false,
	});
	assert.strictEqual(
		error,
		"Service academies cannot sign transfer portal players.",
	);
});
