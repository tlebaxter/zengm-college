import { assert, test } from "vitest";
import { resetG } from "../../../test/helpers.ts";
import { computeNilPoolLimit } from "../../../common/collegiateNilPool.ts";
import type { TeamBasic, TeamSeasonWithoutKey } from "../../../common/types.ts";
import genSeasonRow from "./genSeasonRow.ts";

test("freezes collegiate NIL pool with decayed booster strength", () => {
	resetG();
	const team: TeamBasic = {
		tid: 0,
		cid: 0,
		did: 0,
		region: "Test State",
		name: "Testers",
		abbrev: "TST",
		pop: 1,
		imgURL: "/img/logos-primary/TST.svg",
		colors: ["#000000", "#ffffff", "#cccccc"],
		collegiateTier: "G6",
	};
	const prevSeason = {
		alumniWealth: 70,
		alumniWealthBaseline: 65,
		boosterStrength: 40,
		historyAlumniSuccess: [75],
		nilPoolBase: 5000,
		prestige: 60,
	} as TeamSeasonWithoutKey;

	const seasonRow = genSeasonRow(team, prevSeason, 2027);
	const boosterStrength = Math.floor(40 * 0.85);

	assert.strictEqual(seasonRow.boosterStrength, boosterStrength);
	assert.strictEqual(
		seasonRow.nilPoolLimit,
		computeNilPoolLimit({
			nilPoolBase: 5000,
			prestige: 60,
			alumniWealth: 70,
			boosterStrength,
		}),
	);
});

test("stores a $0 NIL pool for a service academy even when last season had a budget", () => {
	resetG();
	const team: TeamBasic = {
		tid: 1,
		cid: 0,
		did: 0,
		region: "Air Force",
		name: "Falcons",
		abbrev: "AFA",
		pop: 1,
		imgURL: "/img/logos-primary/AFA.svg",
		colors: ["#003087", "#ffffff", "#8A8D8F"],
		collegiateTier: "G6",
	};
	const prevSeason = {
		alumniWealth: 48,
		alumniWealthBaseline: 48,
		boosterStrength: 0,
		nilPoolBase: 3500,
		nilPoolLimit: 2508,
		prestige: 15,
	} as TeamSeasonWithoutKey;

	const carried = genSeasonRow(team, prevSeason, 2027);
	assert.strictEqual(carried.nilPoolBase, 0);
	assert.strictEqual(carried.nilPoolLimit, 0);

	const firstSeason = genSeasonRow(team, undefined, 2026);
	assert.strictEqual(firstSeason.nilPoolBase, 0);
	assert.strictEqual(firstSeason.nilPoolLimit, 0);
});
