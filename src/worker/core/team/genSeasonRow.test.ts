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
