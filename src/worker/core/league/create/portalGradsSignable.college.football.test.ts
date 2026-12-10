import * as fakeIndexedDB from "fake-indexeddb";
import { assert, test } from "vitest";
import { PHASE, PLAYER } from "../../../../common/constants.ts";
import {
	getCollegiateEligibilityInfo,
	getCollegiatePortalContractBlockReason,
} from "../../../../common/collegiateEligibility.ts";
import type { Conditions } from "../../../../common/types.ts";
import accept from "../../../core/contractNegotiation/accept.ts";
import { idb } from "../../../db/index.ts";
import { g } from "../../../util/index.ts";
import { actualPhase } from "../../../util/actualPhase.ts";
import { getNewLeagueLid } from "../../../util/getNewLeagueLid.ts";
import { getDefaultSettings } from "../../../views/newLeague.ts";
import { league } from "../../index.ts";
import createStreamFromLeagueObject from "./createStreamFromLeagueObject.ts";

const IDB_GLOBALS = [
	"IDBCursor",
	"IDBCursorWithValue",
	"IDBDatabase",
	"IDBIndex",
	"IDBObjectStore",
	"IDBOpenDBRequest",
	"IDBRequest",
	"IDBTransaction",
] as const;

const installIndexedDb = () => {
	for (const name of IDB_GLOBALS) {
		(globalThis as Record<string, unknown>)[name] = fakeIndexedDB[name];
	}
	globalThis.indexedDB = new fakeIndexedDB.IDBFactory();
};

test("a new college league can sign every portal player, including grads", async () => {
	installIndexedDb();

	const lid = await getNewLeagueLid();
	const teams = [
		["State", "Lions", "STL"],
		["Tech", "Owls", "TCH"],
	].map(([region, name, abbrev], tid) => ({
		tid,
		cid: 0,
		did: 0,
		region: region!,
		name: name!,
		abbrev: abbrev!,
		pop: 1,
		popRank: tid + 1,
		colors: ["#003366", "#ffffff", "#cccccc"] as [string, string, string],
		collegiateTier: "G6" as const,
	}));
	const conditions: Conditions = {};

	await league.createStream(createStreamFromLeagueObject({}), {
		conditions,
		confs: [{ cid: 0, name: "Conference", collegiateTier: "G6" }],
		divs: [{ did: 0, cid: 0, name: "Division" }],
		fromFile: {
			gameAttributes: undefined,
			hasRookieContracts: false,
			maxGid: undefined,
			startingSeason: 2026,
			teams: undefined,
			version: undefined,
		},
		getLeagueOptions: undefined,
		keptKeys: new Set([
			"gameAttributes",
			"teams",
			"players",
			"draftPicks",
			"schedule",
			"teamSeasons",
			"teamStats",
		]),
		lid,
		name: "Portal Grads",
		setLeagueCreationStatus: () => {},
		settings: {
			...getDefaultSettings(),
			collegiateMode: true,
			collegiateIncludeFcs: false,
			feederEnabled: false,
			maxRosterSize: 15,
			minRosterSize: 10,
			playIn: false,
			playoffsByConf: false,
		},
		shuffleRosters: false,
		startingSeasonFromInput: "2026",
		teamsFromInput: teams,
		tid: 0,
	});

	const { beforeLeague } = await import("../../../util/beforeView.ts");
	await beforeLeague(lid, conditions, {
		skipHeartbeat: true,
		skipUI: true,
	});

	assert.strictEqual(g.get("phase"), PHASE.PRESEASON);
	assert.strictEqual(g.get("season"), 2026);
	assert.strictEqual(actualPhase(), PHASE.PRESEASON);

	const portal = await idb.cache.players.indexGetAll(
		"playersByTid",
		PLAYER.FREE_AGENT,
	);
	assert.ok(portal.length > 0);

	const blocked = portal.flatMap((p) => {
		const exp = p.contractDemand?.exp ?? g.get("season");
		const amount = p.contractDemand?.amount ?? 0;
		const reason = getCollegiatePortalContractBlockReason(
			p,
			exp,
			g.get("season"),
			actualPhase(),
			amount,
		);
		if (!reason) {
			return [];
		}
		const info = getCollegiateEligibilityInfo(
			p,
			g.get("season"),
			g.get("phase"),
		);
		return [
			{
				name: `${p.firstName} ${p.lastName}`,
				class: info.collegiateClass,
				exp,
				amount,
				preLeague: p.collegiatePreLeagueSeasonsUsed,
				classYear: p.highSchoolClassYear,
				draftYear: p.draft.year,
				stats: p.stats.length,
				reason,
				remaining: info.eligibilityRemaining,
				out: info.outOfEligibility,
				used: info.seasonsUsed,
				clock: info.clockExpired,
			},
		];
	});

	assert.deepStrictEqual(blocked, []);
	assert.ok(portal.some((p) => p.collegiateClass === "Grad"));

	const grad = portal.find((p) => p.collegiateClass === "Grad");
	assert.ok(grad);
	const signed = await accept({
		negotiation: {
			pid: grad.pid,
			tid: 0,
			resigning: false,
		},
		amount: 0,
		exp: grad.contractDemand.exp,
	});
	assert.notStrictEqual(typeof signed, "string", String(signed));
});
