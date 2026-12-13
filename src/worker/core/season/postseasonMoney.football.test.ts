import { assert, beforeAll, describe, test } from "vitest";
import { PHASE } from "../../../common/constants.ts";
import { FCS_CFP_QUALIFIER_PAYOUT } from "../../../common/collegiateFinance.ts";
import { mockIDBLeague, resetCache, resetG } from "../../../test/helpers.ts";
import { idb } from "../../db/index.ts";
import { g, helpers } from "../../util/index.ts";
import { settleCampusGate, settleParticipation } from "./postseasonMoney.ts";

const season = 2027;

const ledger = async (count: number) => {
	const teams = helpers.getTeamsDefault().slice(0, count);
	await resetCache({ teams });
	for (const source of teams) {
		await idb.cache.teamSeasons.add({
			tid: source.tid,
			cid: 0,
			did: source.did,
			region: source.region,
			name: source.name,
			abbrev: source.abbrev,
			imgURL: source.imgURL,
			colors: source.colors,
			season,
			gpHome: 0,
			att: 0,
			cash: 0,
			won: 10,
			lost: 2,
			tied: 0,
			otl: 0,
			wonHome: 0,
			lostHome: 0,
			tiedHome: 0,
			otlHome: 0,
			wonAway: 0,
			lostAway: 0,
			tiedAway: 0,
			otlAway: 0,
			wonDiv: 0,
			lostDiv: 0,
			tiedDiv: 0,
			otlDiv: 0,
			wonConf: 0,
			lostConf: 0,
			tiedConf: 0,
			otlConf: 0,
			lastTen: [],
			streak: 0,
			playoffRoundsWon: 0,
			hype: 0.5,
			pop: 1,
			stadiumCapacity: 50000,
			revenues: {
				luxuryTaxShare: 0,
				merch: 0,
				sponsor: 0,
				ticket: 0,
				nationalTv: 0,
				localTv: 0,
				cfp: 10_000,
			},
			expenses: {
				salary: 0,
				luxuryTax: 0,
				minTax: 0,
				scouting: 0,
				coaching: 0,
				health: 0,
				facilities: 0,
			},
			expenseLevels: {
				scouting: 0,
				coaching: 0,
				health: 0,
				facilities: 0,
			},
			payrollEndOfSeason: -1,
			numPlayersTradedAway: 0,
		});
	}
};

const row = async (tid: number) => {
	const teamSeason = await idb.cache.teamSeasons.indexGet(
		"teamSeasonsBySeasonTid",
		[season, tid],
	);
	return {
		cash: teamSeason?.cash,
		bowl: teamSeason?.revenues.bowl,
		cfp: teamSeason?.revenues.cfp,
	};
};

const setRegion = async (tid: number, region: string) => {
	const team = await idb.cache.teams.get(tid);
	const teamSeason = await idb.cache.teamSeasons.indexGet(
		"teamSeasonsBySeasonTid",
		[season, tid],
	);
	if (!team || !teamSeason) {
		throw new Error(`missing team ${tid}`);
	}
	team.region = region;
	teamSeason.region = region;
	await idb.cache.teams.put(team);
	await idb.cache.teamSeasons.put(teamSeason);
};

beforeAll(() => {
	idb.league = mockIDBLeague();
});

describe("conference postseason settlement", () => {
	test("an FCS bid pays the Group of 6 rate and later rounds add nothing", async () => {
		resetG();
		g.setWithoutSavingToDB("season", season);
		g.setWithoutSavingToDB("phase", PHASE.PLAYOFFS);
		g.setWithoutSavingToDB("confs", [
			{ cid: 0, name: "Big Sky", abbrev: "BSKY", collegiateTier: "FCS" },
		]);
		await ledger(1);
		await settleParticipation(0, "bid");
		assert.deepEqual(await row(0), {
			cash: FCS_CFP_QUALIFIER_PAYOUT,
			bowl: undefined,
			cfp: 10_000 + FCS_CFP_QUALIFIER_PAYOUT,
		});
		await settleParticipation(0, "quarterfinal");
		assert.equal((await row(0)).cash, FCS_CFP_QUALIFIER_PAYOUT);
	});

	test("a campus gate is split and the host does not keep the tickets", async () => {
		resetG();
		g.setWithoutSavingToDB("season", season);
		g.setWithoutSavingToDB("phase", PHASE.PLAYOFFS);
		g.setWithoutSavingToDB("confs", [
			{ cid: 0, name: "Mountain West", abbrev: "MWC" },
		]);
		await ledger(2);
		await settleCampusGate(0, 4_000);
		assert.deepEqual(await row(0), {
			cash: 2_000,
			bowl: undefined,
			cfp: 12_000,
		});
		assert.deepEqual(await row(1), {
			cash: 2_000,
			bowl: undefined,
			cfp: 12_000,
		});
	});

	test("an SEC first-round bonus is clawed from posted CFP money", async () => {
		resetG();
		g.setWithoutSavingToDB("season", season);
		g.setWithoutSavingToDB("phase", PHASE.PLAYOFFS);
		g.setWithoutSavingToDB("confs", [{ cid: 0, name: "SEC", abbrev: "SEC" }]);
		await ledger(4);
		await settleParticipation(0, "first");
		assert.equal((await row(0)).bowl, 3_000);
		assert.equal((await row(0)).cfp, 9_250);
		assert.equal((await row(1)).bowl, undefined);
		assert.equal((await row(1)).cfp, 9_250);
		const cash = [0, 1, 2, 3].map(async (tid) => (await row(tid)).cash ?? 0);
		assert.equal(
			(await Promise.all(cash)).reduce((sum, value) => sum + value, 0),
			0,
		);
	});

	test("Notre Dame keeps $6M for a bid and nothing more for a later round", async () => {
		resetG();
		g.setWithoutSavingToDB("season", season);
		g.setWithoutSavingToDB("phase", PHASE.PLAYOFFS);
		g.setWithoutSavingToDB("confs", [
			{ cid: 0, name: "FBS Independents", abbrev: "IND" },
		]);
		await ledger(2);
		await setRegion(0, "Notre Dame");
		await settleParticipation(0, "bid");
		await settleParticipation(0, "quarterfinal");
		assert.deepEqual(await row(0), {
			cash: 6_000,
			bowl: 6_000,
			cfp: 10_000,
		});
		assert.deepEqual(await row(1), {
			cash: 0,
			bowl: undefined,
			cfp: 10_000,
		});
		await settleCampusGate(0, 8_000);
		assert.equal((await row(0)).cash, 6_000);
		assert.equal((await row(1)).cash, 0);
	});
});
