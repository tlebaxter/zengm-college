import { assert, test } from "vitest";
import { PHASE } from "./constants.ts";
import {
	clearCollegiatePortalFromTid,
	getCollegiateSigningTidForSeason,
	getCollegiateTransferFromTid,
	setCollegiatePortalFromTid,
} from "./collegiateTransferFrom.ts";
import type { PlayerStats } from "./types.ts";

const makePlayer = (
	overrides: Partial<Parameters<typeof getCollegiateTransferFromTid>[0]> = {},
) => ({
	stats: [] as PlayerStats[],
	transactions: [],
	...overrides,
});

test("uses the school recorded when entering the portal", () => {
	const p = makePlayer({
		collegiatePortalFromTid: 100,
		stats: [{ season: 2026, tid: 11, gp: 10 }] as PlayerStats[],
		transactions: [
			{
				season: 2026,
				phase: PHASE.PRESEASON,
				tid: 11,
				type: "freeAgent",
			},
		],
	});

	assert.strictEqual(getCollegiateTransferFromTid(p, 5), 100);
});

test("uses the last signed school even when that stop had zero games", () => {
	const p = makePlayer({
		stats: [{ season: 2026, tid: 11, gp: 2, min: 40 }] as PlayerStats[],
		transactions: [
			{
				season: 2026,
				phase: PHASE.PRESEASON,
				tid: 11,
				type: "freeAgent",
			},
			{
				season: 2027,
				phase: PHASE.PRESEASON,
				tid: 100,
				type: "freeAgent",
				fromTid: 11,
			},
		],
	});

	assert.strictEqual(getCollegiateTransferFromTid(p, 5), 100);
});

test("falls back to the last stats row including zero-game stops", () => {
	const p = makePlayer({
		stats: [
			{ season: 2026, tid: 11, gp: 10 },
			{ season: 2027, tid: 100, gp: 0 },
		] as PlayerStats[],
	});

	assert.strictEqual(getCollegiateTransferFromTid(p, 5), 100);
});

test("does not use statsTids order", () => {
	const p = makePlayer({
		stats: [{ season: 2026, tid: 11, gp: 10 }] as PlayerStats[],
	});

	assert.strictEqual(getCollegiateTransferFromTid(p, 5), 11);
});

test("uses a stored fromTid only when no better leaving school exists", () => {
	const p = makePlayer();

	assert.strictEqual(
		getCollegiateTransferFromTid(p, 5, { transactionFromTid: 3 }),
		3,
	);
});

test("records and clears the portal leaving school", () => {
	const p = {
		tid: 11,
		collegiatePortalFromTid: undefined as number | undefined,
	};
	setCollegiatePortalFromTid(p);
	assert.strictEqual(p.collegiatePortalFromTid, 11);
	clearCollegiatePortalFromTid(p);
	assert.strictEqual(p.collegiatePortalFromTid, undefined);
});

test("finds the signing team for a ratings season", () => {
	const p = makePlayer({
		transactions: [
			{
				season: 2026,
				phase: PHASE.PRESEASON,
				tid: 11,
				type: "freeAgent",
			},
		],
	});

	assert.strictEqual(getCollegiateSigningTidForSeason(p, 2026), 11);
	assert.strictEqual(getCollegiateSigningTidForSeason(p, 2027), undefined);
});
