import { assert, test } from "vitest";
import { PHASE, PLAYER } from "../../../common/constants.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { resetCache, resetG } from "../../../test/helpers.ts";
import { g, helpers } from "../../util/index.ts";
import { player, team } from "../index.ts";
import genSeasonRow from "../team/genSeasonRow.ts";
import { idb } from "../../db/index.ts";
import { normalizeContractDemands } from "./normalizeContractDemands.ts";
import { last } from "../../../common/utils.ts";
import { COLLEGIATE_NIL_MAX_CONTRACT } from "../../../common/collegiateNilAsk.ts";
import {
	clampCollegiateContractExp,
	getCollegiatePreferredContractExp,
} from "../../../common/collegiateEligibility.ts";
import { getContractStartSeason } from "../../util/getContractStartSeason.ts";
import { getInSeasonContractExp } from "./decreaseDemands.ts";

const requirePid = (pid: number | undefined) => {
	if (pid === undefined) {
		throw new Error("generated player is missing a pid");
	}
	return pid;
};

const withCenteredRandom = async (run: () => Promise<void>) => {
	const random = Math.random;
	Math.random = () => 0.5;
	try {
		await run();
	} finally {
		Math.random = random;
	}
};

const makeCollegePlayer = (ovr: number, tid: number) => {
	const p = player.generate(tid, 18, g.get("season"), false, DEFAULT_LEVEL);
	p.tid = tid;
	p.highSchoolClassYear = g.get("season");
	const ratings = last(p.ratings);
	ratings.ovr = ovr;
	ratings.pos = "LB";
	p.contractDemand = {
		amount: 0,
		exp: g.get("season"),
	};
	return p;
};

const makeSchool = (nilPoolLimit: number) => {
	const raw = helpers.getTeamsDefault()[0]!;
	const school = team.generate(raw);
	school.region = "Alabama";
	school.collegiateTier = "P4";
	return {
		school,
		season: {
			...genSeasonRow(school),
			nilPoolLimit,
		},
	};
};

test("college portal asks stay on the chart instead of unspent NIL", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("phase", PHASE.FREE_AGENCY);
	g.setWithoutSavingToDB("minContract", 0);
	g.setWithoutSavingToDB("maxContract", COLLEGIATE_NIL_MAX_CONTRACT);

	const role = makeCollegePlayer(55, PLAYER.FREE_AGENT);
	const star = makeCollegePlayer(75, PLAYER.FREE_AGENT);
	const { school, season } = makeSchool(2000);
	await resetCache({
		players: [role, star],
		teams: [school],
		teamSeasons: [season],
	});

	await withCenteredRandom(() =>
		normalizeContractDemands({ type: "freeAgentsOnly" }),
	);

	const demands = await idb.cache.players.getAll();
	const amounts = demands.map((p) => p.contractDemand?.amount ?? 0);
	const sum = amounts.reduce((total, amount) => total + amount, 0);
	assert.strictEqual(sum, 722 + 3333);
	assert.ok(Math.max(...amounts) < COLLEGIATE_NIL_MAX_CONTRACT);
});

test("a mid college quarterback is not pinned at the contract cap", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("phase", PHASE.FREE_AGENCY);
	g.setWithoutSavingToDB("minContract", 0);
	g.setWithoutSavingToDB("maxContract", COLLEGIATE_NIL_MAX_CONTRACT);

	const quarterback = makeCollegePlayer(64, PLAYER.FREE_AGENT);
	last(quarterback.ratings).pos = "QB";
	const { school, season } = makeSchool(30000);
	await resetCache({
		players: [quarterback],
		teams: [school],
		teamSeasons: [season],
	});

	await withCenteredRandom(() =>
		normalizeContractDemands({ type: "freeAgentsOnly" }),
	);

	const updated = await idb.cache.players.get(requirePid(quarterback.pid));
	const amount = updated?.contractDemand?.amount ?? 0;
	assert.ok(amount > 1000);
	assert.ok(amount < 6000);
	assert.ok(amount < COLLEGIATE_NIL_MAX_CONTRACT);
});

test("college portal asks do not grow just because the pool is larger", async () => {
	const askSum = async (nilPoolLimit: number) => {
		resetG();
		g.setWithoutSavingToDB("collegiateMode", true);
		g.setWithoutSavingToDB("phase", PHASE.FREE_AGENCY);
		g.setWithoutSavingToDB("minContract", 0);
		g.setWithoutSavingToDB("maxContract", COLLEGIATE_NIL_MAX_CONTRACT);

		const { school, season } = makeSchool(nilPoolLimit);
		await resetCache({
			players: [
				makeCollegePlayer(55, PLAYER.FREE_AGENT),
				makeCollegePlayer(75, PLAYER.FREE_AGENT),
			],
			teams: [school],
			teamSeasons: [season],
		});
		await withCenteredRandom(() =>
			normalizeContractDemands({ type: "freeAgentsOnly" }),
		);
		const demands = await idb.cache.players.getAll();
		return demands.reduce(
			(total, p) => total + (p.contractDemand?.amount ?? 0),
			0,
		);
	};

	const rich = await askSum(4000);
	const thin = await askSum(1000);
	const empty = await askSum(0);

	assert.strictEqual(rich, 722 + 3333);
	assert.strictEqual(thin, rich);
	assert.strictEqual(empty, rich);
});

test("college re-signing uses the chart ask", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("phase", PHASE.RESIGN_PLAYERS);
	g.setWithoutSavingToDB("minContract", 0);
	g.setWithoutSavingToDB("maxContract", COLLEGIATE_NIL_MAX_CONTRACT);

	const returner = makeCollegePlayer(55, 0);
	const { school, season } = makeSchool(2000);
	await resetCache({
		players: [returner],
		teams: [school],
		teamSeasons: [season],
	});

	await withCenteredRandom(() =>
		normalizeContractDemands({ type: "includeExpiringContracts" }),
	);

	const updated = await idb.cache.players.get(requirePid(returner.pid));
	assert.strictEqual(updated?.contractDemand?.amount ?? 0, 722);
});

test("pro free agency still clamps asks between 60% and 140% before the downward shave", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", false);
	g.setWithoutSavingToDB("phase", PHASE.FREE_AGENCY);
	g.setWithoutSavingToDB("minContract", 500);
	g.setWithoutSavingToDB("maxContract", 30000);
	g.setWithoutSavingToDB("salaryCap", 200000);

	const raw = helpers.getTeamsDefault()[0]!;
	const proTeam = team.generate(raw);
	const prospect = player.generate(
		PLAYER.FREE_AGENT,
		25,
		g.get("season") - 4,
		false,
		DEFAULT_LEVEL,
	);
	prospect.tid = PLAYER.FREE_AGENT;
	prospect.value = 70;
	last(prospect.ratings).pos = "LB";
	prospect.contractDemand = {
		amount: 0,
		exp: g.get("season"),
	};
	const chart = player.genContract(prospect, false).amount;

	await resetCache({
		players: [prospect],
		teams: [proTeam],
	});
	await withCenteredRandom(() =>
		normalizeContractDemands({ type: "freeAgentsOnly" }),
	);

	const updated = await idb.cache.players.get(requirePid(prospect.pid));
	const minContract = 500;
	const expected =
		minContract + (chart - minContract) * 1.4 * (0.75 + 0.5 * 0.25);
	assert.strictEqual(
		updated?.contractDemand?.amount ?? 0,
		helpers.roundContract(expected),
	);
});

test("collegiate release reprices only the released player", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("phase", PHASE.REGULAR_SEASON);
	g.setWithoutSavingToDB("minContract", 0);
	g.setWithoutSavingToDB("maxContract", COLLEGIATE_NIL_MAX_CONTRACT);

	const released = makeCollegePlayer(80, PLAYER.FREE_AGENT);
	released.contractDemand = { amount: 500, exp: g.get("season") };
	const other = makeCollegePlayer(55, PLAYER.FREE_AGENT);
	other.contractDemand = { amount: 1111, exp: g.get("season") };
	const schools = [0, 1].map((tid) => {
		const raw = helpers.getTeamsDefault()[tid]!;
		const school = team.generate({ ...raw, tid });
		school.region = tid === 0 ? "Alabama" : "Ohio State";
		school.collegiateTier = "P4";
		return {
			school,
			season: {
				...genSeasonRow(school),
				nilPoolLimit: 20_000,
			},
		};
	});

	await resetCache({
		players: [released, other],
		teams: schools.map((row) => row.school),
		teamSeasons: schools.map((row) => row.season),
	});

	const players = await idb.cache.players.getAll();
	const releasedSaved = players.find((p) => last(p.ratings).ovr === 80);
	const otherSaved = players.find((p) => last(p.ratings).ovr === 55);
	if (!releasedSaved || !otherSaved) {
		throw new Error("Expected both free agents");
	}

	const maxContract = g.get("maxContract");
	let amount = player.genContract(releasedSaved, false).amount;
	const contractStartSeason = getContractStartSeason();
	let exp = getCollegiatePreferredContractExp(g.get("season"), g.get("phase"));
	const inSeasonShortContract = amount >= maxContract / 4;
	if (inSeasonShortContract) {
		amount = (amount + maxContract / 4) / 2;
	}
	amount = helpers.bound(helpers.roundContract(amount), 0, maxContract);
	if (inSeasonShortContract) {
		exp = getInSeasonContractExp(amount, contractStartSeason);
	}
	const minNewContractExp =
		contractStartSeason + g.get("minContractLength") - 1;
	if (releasedSaved.tid === PLAYER.FREE_AGENT && exp < minNewContractExp) {
		exp = minNewContractExp;
	}
	const clampedExp = clampCollegiateContractExp(
		releasedSaved,
		exp,
		g.get("season"),
		g.get("phase"),
		amount,
	);
	if (clampedExp !== undefined) {
		exp = clampedExp;
	}

	await normalizeContractDemands({
		type: "dummyExpiringContracts",
		pids: [requirePid(releasedSaved.pid)],
	});

	const updated = await idb.cache.players.get(requirePid(releasedSaved.pid));
	const untouched = await idb.cache.players.get(requirePid(otherSaved.pid));
	assert.strictEqual(updated?.contractDemand?.amount, amount);
	assert.strictEqual(updated?.contractDemand?.exp, exp);
	assert.deepStrictEqual(untouched?.contractDemand, {
		amount: 1111,
		exp: g.get("season"),
	});
});
