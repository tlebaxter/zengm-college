import { assert, test } from "vitest";
import type { MinimalPlayerRatings } from "../../../common/types.ts";
import { setListedPosition } from "./setPosition.ts";

const ratings = (pos: string): MinimalPlayerRatings => ({
	endu: 50,
	fuzz: 0,
	hgt: 50,
	ovr: 40,
	ovrs: { CF: 55, SS: 40 },
	pos,
	pot: 77,
	pots: { CF: 66, SS: 77 },
	season: 2026,
	skills: [],
	spd: 50,
});

test("baseball uses the new position overall and potential", () => {
	const row = ratings("SS");
	const p = { pos: "SS", ratings: [row] };

	setListedPosition(p, "CF");

	assert.strictEqual(row.pos, "CF");
	assert.strictEqual(row.ovr, 55);
	assert.strictEqual(row.pot, 66);
	assert.strictEqual(p.pos, undefined);
});
