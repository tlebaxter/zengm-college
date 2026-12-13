import { assert, test } from "vitest";
import { PHASE, PLAYER } from "../../../common/constants.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import {
	getContractExp,
	getCurrentContract,
} from "../../../common/contracts.ts";
import { resetCache, resetG } from "../../../test/helpers.ts";
import { g, helpers } from "../../util/index.ts";
import { contractNegotiation, player, team } from "../index.ts";
import genSeasonRow from "../team/genSeasonRow.ts";
import newPhaseResignPlayers from "../phase/newPhaseResignPlayers.ts";
import { generateContractOptions } from "../contractNegotiation/generateContractOptions.ts";
import { idb } from "../../db/index.ts";
import { last } from "../../../common/utils.ts";
import { collegiateShouldEnterPortal } from "./collegiateWalkOn.ts";
import {
	getCollegiateLevelOffer,
	getCollegiatePlayerChartAsk,
} from "../../../common/collegiatePortalMarket.ts";

const SCHOOLS = [
	{ region: "South Dakota", tier: "FCS" },
	{ region: "Alabama", tier: "P4" },
	{ region: "Boise State", tier: "G6" },
	{ region: "Kent State", tier: "G6" },
] as const;

const prepareLeague = (schoolCount: number) => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("phase", PHASE.RESIGN_PLAYERS);
	g.setWithoutSavingToDB("minContract", 0);
	g.setWithoutSavingToDB("maxContract", 12000);
	g.setWithoutSavingToDB("numTeams", schoolCount);
	g.setWithoutSavingToDB("numActiveTeams", schoolCount);
	g.setWithoutSavingToDB("userTids", [0]);
	g.setWithoutSavingToDB("userTid", 0);
	g.setWithoutSavingToDB("playersRefuseToNegotiate", false);
	g.setWithoutSavingToDB("playerMoodTraits", true);
	g.setWithoutSavingToDB("maxRosterSize", 105);
	g.setWithoutSavingToDB("spectator", false);

	const defaults = helpers.getTeamsDefault();
	const teams = SCHOOLS.slice(0, schoolCount).map((school, index) => {
		const next = team.generate(defaults[index]!);
		next.tid = index;
		next.region = school.region;
		next.collegiateTier = school.tier;
		return next;
	});
	g.setWithoutSavingToDB(
		"teamInfoCache",
		teams.map((next) => ({
			abbrev: next.abbrev,
			disabled: false,
			imgURL: next.imgURL,
			imgURLSmall: next.imgURLSmall,
			name: next.name,
			region: next.region,
			collegiateTier: next.collegiateTier,
		})),
	);
	return teams;
};

const seasonRows = (
	teams: ReturnType<typeof prepareLeague>,
	nilPoolLimit: number,
) => {
	const seasons = [g.get("season"), g.get("season") + 1];
	return seasons.flatMap((season) =>
		teams.map((next) => ({
			...genSeasonRow(next, undefined, season),
			nilPoolLimit,
			prestige: 80,
		})),
	);
};

const makeReceiver = (
	tid: number,
	ovr: number,
	traits: Array<"F" | "D" | "L">,
) => {
	const p = player.generate(tid, 19, g.get("season") - 2, true, DEFAULT_LEVEL);
	p.tid = tid;
	p.highSchoolClassYear = g.get("season") - 2;
	p.draft.year = g.get("season") - 2;
	p.value = ovr;
	p.moodTraits = traits;
	p.contractDemand = {
		amount: 5000,
		exp: g.get("season"),
	};
	const ratings = last(p.ratings);
	ratings.pos = "WR";
	ratings.ovr = ovr;
	ratings.pot = ovr;
	if (ratings.ovrs) {
		for (const pos of Object.keys(ratings.ovrs)) {
			ratings.ovrs[pos] = ovr;
		}
	}
	return p;
};

const contractOf = (
	pid: number,
	players: Awaited<ReturnType<typeof idb.cache.players.getAll>>,
) => {
	const p = players.find((player) => player.pid === pid);
	if (!p) {
		throw new Error(`Missing player ${pid}`);
	}
	const contract = getCurrentContract(p);
	if (!contract) {
		throw new Error(`Player ${pid} has no contract`);
	}
	return {
		p,
		amount: contract.amounts[0] ?? 0,
		exp: getContractExp(contract),
	};
};

test("a buried receiver walks on, and the same ratings ask where the school would play him", async () => {
	const teams = prepareLeague(2);
	const buried = makeReceiver(0, 55, ["L"]);
	buried.value = 1;
	const blockers = Array.from({ length: 6 }, (_, index) =>
		makeReceiver(0, 70 - index, ["L"]),
	);
	const undeveloped = makeReceiver(1, 32, ["L"]);
	await resetCache({
		players: [...blockers, buried, undeveloped],
		teams,
		teamSeasons: seasonRows(teams, 40000),
	});

	const roster = await idb.cache.players.indexGetAll("playersByTid", 0);
	const subject = roster.find((p) => last(p.ratings).ovr === 55);
	const young = (await idb.cache.players.indexGetAll("playersByTid", 1)).find(
		(p) => last(p.ratings).ovr === 32,
	);
	if (!subject || !young) {
		throw new Error("Expected both receivers");
	}

	const fcsAsk = await player.moodInfo(subject, 0);
	const p4Ask = await player.moodInfo(subject, 1);
	const youngAtPowerFour = await player.moodInfo(young, 1);
	assert.strictEqual(fcsAsk.contractAmount, 0);
	assert(p4Ask.contractAmount > 0);
	assert.strictEqual(youngAtPowerFour.contractAmount, 0);
});

test("a portal quarterback above an FCS school keeps the drop-down ask while a Power 4 school can pay", async () => {
	const teams = prepareLeague(2);
	g.setWithoutSavingToDB("phase", PHASE.FREE_AGENCY);
	const starters = [80, 78].map((ovr) => {
		const quarterback = makeReceiver(0, ovr, ["L"]);
		last(quarterback.ratings).pos = "QB";
		return quarterback;
	});
	const star = makeReceiver(PLAYER.FREE_AGENT, 75, ["L"]);
	star.born = { year: star.born.year, loc: "Nowhere" };
	star.proximityWeight = 0;
	star.moodTraits = [];
	star.contractDemand = { amount: 4000, exp: g.get("season") + 1 };
	const starRatings = last(star.ratings);
	starRatings.pos = "QB";
	await resetCache({
		players: [...starters, star],
		teams,
		teamSeasons: seasonRows(teams, 40000),
	});

	const portalStar = (
		await idb.cache.players.indexGetAll("playersByTid", PLAYER.FREE_AGENT)
	)[0];
	if (!portalStar) {
		throw new Error("Expected the portal quarterback");
	}

	const chartAsk = getCollegiatePlayerChartAsk(
		portalStar,
		g.get("season"),
		g.get("phase"),
		g.get("maxContract"),
	);
	const fcsAsk = await player.moodInfo(portalStar, 0);
	assert.strictEqual(
		fcsAsk.contractAmount,
		Math.round(
			getCollegiateLevelOffer({
				decayedAsk: 4000,
				chartAsk,
				bucket: "midFCS",
				ovr: 75,
				fittingBidder: true,
				maxContract: g.get("maxContract"),
				walkOn: true,
			}),
		),
	);
	assert.ok(fcsAsk.contractAmount > 0);

	const paidSeason = g.get("season") + 1;
	const powerFourSeason = await idb.cache.teamSeasons.indexGet(
		"teamSeasonsByTidSeason",
		[1, paidSeason],
	);
	if (!powerFourSeason) {
		throw new Error("Expected the Power 4 season row");
	}
	powerFourSeason.nilPoolLimit = 0;
	await idb.cache.teamSeasons.put(powerFourSeason);

	const fcsBroke = await player.moodInfo(portalStar, 0);
	assert.strictEqual(fcsBroke.contractAmount, 0);
});

test("AI schools pay through the slots their tier pays for", async () => {
	const teams = prepareLeague(4);
	g.setWithoutSavingToDB("spectator", true);
	const receivers = [
		...Array.from({ length: 10 }, (_, index) =>
			makeReceiver(1, 70 - index, ["L"]),
		),
		...Array.from({ length: 10 }, (_, index) =>
			makeReceiver(2, 70 - index, ["L"]),
		),
		...Array.from({ length: 8 }, (_, index) =>
			makeReceiver(3, 70 - index, ["L"]),
		),
		...Array.from({ length: 8 }, (_, index) =>
			makeReceiver(0, 70 - index, ["L"]),
		),
	];
	await resetCache({
		players: receivers,
		teams,
		teamSeasons: seasonRows(teams, 40000),
	});

	await newPhaseResignPlayers({});

	const paidCount = async (tid: number) => {
		const roster = await idb.cache.players.indexGetAll("playersByTid", tid);
		assert.strictEqual(roster.length, tid === 1 || tid === 2 ? 10 : 8);
		return roster.filter((p) => {
			const contract = getCurrentContract(p);
			return contract !== undefined && (contract.amounts[0] ?? 0) > 0;
		}).length;
	};

	assert.strictEqual(await paidCount(1), 10);
	assert.strictEqual(await paidCount(2), 9);
	assert.strictEqual(await paidCount(3), 6);
	assert.strictEqual(await paidCount(0), 6);
});

test("the user chooses a walk-on renewal, and Fame leaves while other traits stay", async () => {
	const teams = prepareLeague(2);
	const userWalkOn = makeReceiver(0, 32, ["L"]);
	const loyal = makeReceiver(1, 32, ["L"]);
	const developing = makeReceiver(1, 31, ["D"]);
	const fame = makeReceiver(1, 30, ["F"]);
	await resetCache({
		players: [userWalkOn, loyal, developing, fame],
		teams,
		teamSeasons: seasonRows(teams, 40000),
	});
	const before = await idb.cache.players.getAll();
	const userPid = before.find((p) => p.tid === 0)!.pid;
	const loyalPid = before.find(
		(p) => p.moodTraits.includes("L") && p.tid === 1,
	)!.pid;
	const developingPid = before.find((p) => p.moodTraits.includes("D"))!.pid;
	const famePid = before.find((p) => p.moodTraits.includes("F"))!.pid;

	await newPhaseResignPlayers({});

	const after = await idb.cache.players.getAll();
	const user = after.find((p) => p.pid === userPid);
	if (!user) {
		throw new Error("Expected the user's walk-on");
	}
	assert.strictEqual(user.tid, PLAYER.FREE_AGENT);
	assert.strictEqual(user.contractDemand?.amount, 0);
	const negotiation = await idb.cache.negotiations.get(userPid);
	assert(negotiation !== undefined);

	const loyalContract = contractOf(loyalPid, after);
	const developingContract = contractOf(developingPid, after);
	assert.strictEqual(loyalContract.p.tid, 1);
	assert.strictEqual(loyalContract.amount, 0);
	assert.strictEqual(loyalContract.exp, g.get("season") + 1);
	assert.strictEqual(developingContract.p.tid, 1);
	assert.strictEqual(developingContract.amount, 0);

	const famePlayer = after.find((p) => p.pid === famePid);
	if (!famePlayer) {
		throw new Error("Expected the Fame receiver");
	}
	assert.strictEqual(famePlayer.tid, PLAYER.FREE_AGENT);
	assert((famePlayer.contractDemand?.amount ?? 0) > 0);
	assert((await idb.cache.negotiations.get(famePid)) === undefined);
});

test("a paid freshman or sophomore walks on until he is in the paid slots", async () => {
	const teams = prepareLeague(2);
	const buriedFreshman = makeReceiver(1, 60, ["L"]);
	buriedFreshman.highSchoolClassYear = g.get("season");
	buriedFreshman.draft.year = g.get("season") - 1;
	buriedFreshman.value = 1;
	buriedFreshman.stats = [
		{
			gp: 1,
			playoffs: false,
			season: g.get("season"),
			tid: 1,
		},
	] as typeof buriedFreshman.stats;
	const developedFreshman = makeReceiver(1, 90, ["L"]);
	developedFreshman.highSchoolClassYear = g.get("season");
	developedFreshman.draft.year = g.get("season") - 1;
	developedFreshman.stats = [
		{
			gp: 1,
			playoffs: false,
			season: g.get("season"),
			tid: 1,
		},
	] as typeof developedFreshman.stats;
	const buriedSophomore = makeReceiver(0, 60, ["L"]);
	buriedSophomore.highSchoolClassYear = g.get("season") - 1;
	buriedSophomore.draft.year = g.get("season") - 2;
	buriedSophomore.value = 1;
	buriedSophomore.stats = [
		{
			gp: 1,
			playoffs: false,
			season: g.get("season") - 1,
			tid: 0,
		},
	] as typeof buriedSophomore.stats;
	const ahead = Array.from({ length: 10 }, (_, index) =>
		makeReceiver(1, 80 - index, ["L"]),
	);
	const fcsAhead = Array.from({ length: 6 }, (_, index) =>
		makeReceiver(0, 80 - index, ["L"]),
	);
	await resetCache({
		players: [
			...ahead,
			buriedFreshman,
			developedFreshman,
			...fcsAhead,
			buriedSophomore,
		],
		teams,
		teamSeasons: seasonRows(teams, 40000),
	});
	const before = await idb.cache.players.getAll();
	const buriedPid = before.find(
		(p) => p.tid === 1 && p.value === 1 && last(p.ratings).ovr === 60,
	)!.pid;
	const developedPid = before.find(
		(p) => p.tid === 1 && last(p.ratings).ovr === 90,
	)!.pid;
	const sophomorePid = before.find((p) => p.tid === 0 && p.value === 1)!.pid;

	await newPhaseResignPlayers({});

	const after = await idb.cache.players.getAll();
	const buried = contractOf(buriedPid, after);
	const developed = contractOf(developedPid, after);
	const sophomore = after.find((p) => p.pid === sophomorePid);
	assert.strictEqual(buried.amount, 0);
	assert(developed.amount > 0);
	if (!sophomore) {
		throw new Error("Expected the sophomore");
	}
	assert.strictEqual(sophomore.tid, PLAYER.FREE_AGENT);
	assert.strictEqual(sophomore.contractDemand?.amount, 0);
});

test("a $0 portal demand is only a one-year walk-on", async () => {
	const teams = prepareLeague(1);
	g.setWithoutSavingToDB("phase", PHASE.FREE_AGENCY);
	const blockers = Array.from({ length: 6 }, (_, index) => {
		const p = makeReceiver(0, 70 - index, ["L"]);
		p.contractDemand = {
			amount: 100,
			exp: g.get("season") + 2,
		};
		return p;
	});
	const walkOn = makeReceiver(PLAYER.FREE_AGENT, 55, ["L"]);
	walkOn.highSchoolClassYear = g.get("season") - 1;
	walkOn.draft.year = g.get("season") - 1;
	walkOn.contractDemand = {
		amount: 0,
		exp: g.get("season") + 1,
	};
	walkOn.stats = [
		{
			gp: 12,
			playoffs: false,
			season: g.get("season") - 1,
			tid: 0,
		},
	] as typeof walkOn.stats;
	await resetCache({
		players: [...blockers, walkOn],
		teams,
		teamSeasons: seasonRows(teams, 40000),
	});
	const p = (
		await idb.cache.players.indexGetAll("playersByTid", PLAYER.FREE_AGENT)
	)[0];
	if (!p) {
		throw new Error("Expected the walk-on");
	}
	const negotiation = await contractNegotiation.create(p.pid, false);
	if (typeof negotiation === "string") {
		throw new Error(negotiation);
	}
	const options = await generateContractOptions(
		negotiation,
		{ amount: 0, exp: g.get("season") + 1 },
		55,
	);
	assert.deepStrictEqual(
		options.map((option) => ({
			amount: option.amount,
			exp: option.exp,
			years: option.years,
		})),
		[
			{
				amount: 0,
				exp: g.get("season") + 1,
				years: 1,
			},
		],
	);

	const renewed = await contractNegotiation.accept({
		negotiation,
		amount: 0,
		exp: g.get("season") + 1,
		dryRun: true,
	});
	assert.strictEqual(renewed, undefined);
	const multiYear = await contractNegotiation.accept({
		negotiation,
		amount: 0,
		exp: g.get("season") + 2,
		dryRun: true,
	});
	assert.strictEqual(
		multiYear,
		"Walk-on ($0 NIL) contracts can only be for 1 season.",
	);
});

test("a high-overall portal player at $0 can walk on for the next season", async () => {
	const teams = prepareLeague(1);
	g.setWithoutSavingToDB("phase", PHASE.FREE_AGENCY);
	const star = makeReceiver(PLAYER.FREE_AGENT, 70, ["L"]);
	star.highSchoolClassYear = g.get("season") - 1;
	star.draft.year = g.get("season") - 1;
	star.contractDemand = {
		amount: 0,
		exp: g.get("season") + 1,
	};
	star.stats = [
		{
			gp: 12,
			playoffs: false,
			season: g.get("season") - 1,
			tid: 0,
		},
	] as typeof star.stats;
	await resetCache({
		players: [star],
		teams,
		teamSeasons: seasonRows(teams, 40000),
	});
	const p = (
		await idb.cache.players.indexGetAll("playersByTid", PLAYER.FREE_AGENT)
	)[0];
	if (!p) {
		throw new Error("Expected the portal player");
	}

	const mood = await player.moodInfo(p, g.get("userTid"));
	assert.strictEqual(mood.contractAmount, 0);
	assert.strictEqual(mood.willing, true);

	const negotiation = await contractNegotiation.create(p.pid, false);
	if (typeof negotiation === "string") {
		throw new Error(negotiation);
	}
	const options = await generateContractOptions(
		negotiation,
		{ amount: mood.contractAmount / 1000, exp: g.get("season") + 1 },
		70,
	);
	assert.deepStrictEqual(
		options.map((option) => ({
			amount: option.amount,
			exp: option.exp,
			years: option.years,
		})),
		[
			{
				amount: 0,
				exp: g.get("season") + 1,
				years: 1,
			},
		],
	);

	const signed = await contractNegotiation.accept({
		negotiation,
		amount: 0,
		exp: g.get("season") + 1,
		dryRun: false,
	});
	assert.strictEqual(typeof signed, "function");
	const after = await idb.cache.players.get(p.pid);
	if (!after) {
		throw new Error("Expected the signed player");
	}
	const contract = getCurrentContract(after);
	if (!contract) {
		throw new Error("Expected a walk-on contract");
	}
	assert.strictEqual(after.tid, g.get("userTid"));
	assert.strictEqual(contract.amounts[0], 0);
	assert.strictEqual(getContractExp(contract), g.get("season") + 1);
});

test("Fame is the only buried player who enters the portal", () => {
	assert.strictEqual(
		collegiateShouldEnterPortal({
			buried: true,
			fame: true,
			gradTransfer: false,
			lowPlayingTime: true,
			probWilling: 0.1,
		}),
		true,
	);
	assert.strictEqual(
		collegiateShouldEnterPortal({
			buried: true,
			fame: false,
			gradTransfer: false,
			lowPlayingTime: true,
			probWilling: 0.1,
		}),
		false,
	);
	assert.strictEqual(
		collegiateShouldEnterPortal({
			buried: false,
			fame: false,
			gradTransfer: false,
			lowPlayingTime: true,
			probWilling: 0.9,
		}),
		true,
	);
});
