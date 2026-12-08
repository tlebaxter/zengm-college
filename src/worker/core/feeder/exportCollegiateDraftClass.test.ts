import { assert, test } from "vitest";
import { PLAYER } from "../../../common/constants.ts";
import type { Player } from "../../../common/types.ts";
import { playerToFeederDraftExport } from "./exportCollegiateDraftClass.ts";

const makeCollegePlayer = (): Player => {
	return {
		pid: 42,
		awards: [{ season: 2025, type: "All-Conference" }],
		born: { year: 2003, loc: "USA" },
		college: "",
		contractDemand: { amount: 500, exp: 2026 },
		contracts: [],
		crossLeagueKey: "test-key-abc",
		draft: {
			round: 0,
			pick: 0,
			tid: -1,
			originalTid: -1,
			year: 2021,
			pot: 0,
			ovr: 0,
			skills: [],
		},
		face: { color: "#000", eyebrows: 0, eyes: 0, nose: 0, mouth: 0 },
		firstName: "Test",
		gamesUntilTradable: 0,
		hgt: 72,
		imgURL: "",
		injury: { type: "Healthy", gamesRemaining: 0 },
		injuries: [],
		lastName: "Player",
		moodTraits: [],
		numDaysFreeAgent: 0,
		ptModifier: 1,
		ratings: [
			{
				season: 2025,
				ovr: 70,
				pot: 75,
				fuzz: 0,
				pos: "QB",
				skills: [],
				hgt: 72,
				spd: 50,
				endu: 50,
			},
		],
		relatives: [],
		retiredYear: Infinity,
		rosterOrder: 1,
		salaries: [{ amount: 100, season: 2025 }],
		stats: [{ season: 2025, tid: 5, gp: 10 }],
		statsTids: [5],
		tid: 5,
		transactions: [],
		weight: 200,
		yearsFreeAgent: 0,
		value: 50,
		valueFuzz: 50,
		valueNoPot: 50,
		valueNoPotFuzz: 50,
	} as unknown as Player;
};

test("playerToFeederDraftExport strips collegiate fields and sets draft year", () => {
	const p = makeCollegePlayer();
	p.collegiateClass = "Sr";
	p.collegiateSeasonsUsed = 4;

	const exportPlayer = playerToFeederDraftExport(p, 2025);

	assert.equal(exportPlayer.collegePid, 42);
	assert.equal(exportPlayer.crossLeagueKey, "test-key-abc");
	assert.equal(exportPlayer.draft.year, 2025);
	assert.equal(exportPlayer.tid, PLAYER.UNDRAFTED);
	assert.equal(exportPlayer.awards?.length, 1);
	assert.equal(exportPlayer.stats.length, 1);
	assert.equal((exportPlayer as any).collegiateClass, undefined);
});
