import { assert, beforeEach, test } from "vitest";
import { PHASE, PLAYER } from "../../../common/constants.ts";
import { resetCache, resetG } from "../../../test/helpers.ts";
import { player } from "../../core/index.ts";
import { idb } from "../index.ts";
import { g } from "../../util/index.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import type { Player } from "../../../common/types.ts";

beforeEach(() => {
	resetG();
	g.setWithoutSavingToDB("season", 2026);
	g.setWithoutSavingToDB("phase", PHASE.PRESEASON);
});

const makePlayer = (overrides: Partial<Player> = {}): Player => {
	const generated = player.generate(
		PLAYER.FREE_AGENT,
		20,
		2026,
		false,
		DEFAULT_LEVEL,
	);
	return {
		pid: 1,
		...generated,
		tid: 5,
		statsTids: [],
		stats: [],
		transactions: [],
		...overrides,
	};
};

const getLatestTransactionText = async (p: Player) => {
	await resetCache({ players: [p] });
	const pf = await idb.getCopy.playersPlus(p, {
		attrs: ["latestTransaction"],
		tid: p.tid,
		season: 2026,
		disableAbbrevsCacheDatabaseAccess: true,
	});
	if (!pf) {
		throw new Error("Missing player");
	}
	return pf.latestTransaction;
};

test("collegiate freeAgent with fromTid shows transferred from school", async () => {
	g.setWithoutSavingToDB("collegiateMode", true);
	const fromTeam = g.get("teamInfoCache")[3]!;
	const fromName = `${fromTeam.region} ${fromTeam.name}`;
	const text = await getLatestTransactionText(
		makePlayer({
			statsTids: [3, 5],
			transactions: [
				{
					season: 2026,
					phase: PHASE.PRESEASON,
					tid: 5,
					type: "freeAgent",
					fromTid: 3,
				},
			],
		}),
	);

	assert.match(text!, /Transferred from/);
	assert.match(text!, new RegExp(fromName));
});

test("collegiate freeAgent backfills prior school from stats rows", async () => {
	g.setWithoutSavingToDB("collegiateMode", true);
	const fromTeam = g.get("teamInfoCache")[2]!;
	const fromName = `${fromTeam.region} ${fromTeam.name}`;
	const text = await getLatestTransactionText(
		makePlayer({
			statsTids: [5],
			stats: [{ season: 2025, tid: 2, gp: 10, playoffs: false }],
			transactions: [
				{
					season: 2026,
					phase: PHASE.PRESEASON,
					tid: 5,
					type: "freeAgent",
				},
			],
		}),
	);

	assert.match(text!, /Transferred from/);
	assert.match(text!, new RegExp(fromName));
});

test("collegiate freeAgent backfills prior school from statsTids", async () => {
	g.setWithoutSavingToDB("collegiateMode", true);
	const fromTeam = g.get("teamInfoCache")[7]!;
	const fromName = `${fromTeam.region} ${fromTeam.name}`;
	const text = await getLatestTransactionText(
		makePlayer({
			statsTids: [7, 5],
			transactions: [
				{
					season: 2026,
					phase: PHASE.PRESEASON,
					tid: 5,
					type: "freeAgent",
				},
			],
		}),
	);

	assert.match(text!, /Transferred from/);
	assert.match(text!, new RegExp(fromName));
});

test("collegiate HS recruit with no prior school shows high school signing", async () => {
	g.setWithoutSavingToDB("collegiateMode", true);
	const text = await getLatestTransactionText(
		makePlayer({
			highSchoolClassYear: 2026,
			collegiateSeasonsUsed: 0,
			draft: {
				round: 0,
				pick: 0,
				tid: -1,
				year: 2026,
				originalTid: -1,
				pot: 50,
				ovr: 50,
				skills: [],
			},
			transactions: [
				{
					season: 2026,
					phase: PHASE.PRESEASON,
					tid: 5,
					type: "freeAgent",
				},
			],
		}),
	);

	assert.strictEqual(text, "High school signing in 2026");
});

test("non-collegiate freeAgent keeps free agent signing text", async () => {
	g.setWithoutSavingToDB("collegiateMode", false);
	const text = await getLatestTransactionText(
		makePlayer({
			statsTids: [3, 5],
			transactions: [
				{
					season: 2026,
					phase: PHASE.PRESEASON,
					tid: 5,
					type: "freeAgent",
					fromTid: 3,
				},
			],
		}),
	);

	assert.strictEqual(text, "Free agent signing in 2026");
});
