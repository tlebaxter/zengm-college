import { assert, test } from "vitest";
import {
	awardsForSubdivision,
	fcsSpecificAwards,
} from "./defaultGameAttributes.ts";
import {
	collegiateSplitAwardName,
	footballAwardOpenToBothSubdivisions,
} from "./awardDisplayNames.ts";
import {
	championshipAwardTargets,
	splitAwardDefinitions,
	tagAwards,
	tidInSubdivision,
} from "./collegiateSubdivision.ts";

test("an FCS stat leader is not in the FBS pool", () => {
	const byTid = new Map<number, "fbs" | "fcs">([
		[1, "fbs"],
		[2, "fcs"],
	]);
	const leaders = [
		{ name: "FBS passer", tid: 1 },
		{ name: "FCS passer", tid: 2 },
	];

	const fbs = leaders.filter((leader) =>
		tidInSubdivision(leader.tid, "fbs", byTid),
	);

	assert.deepStrictEqual(
		fbs.map((leader) => leader.name),
		["FBS passer"],
	);
	assert.strictEqual(tidInSubdivision(undefined, "fbs", byTid), false);
	assert.strictEqual(tidInSubdivision(99, "fbs", byTid), true);
});

test("both bracket winners get a tagged championship, and an unsplit league gets one untagged winner", () => {
	const split = championshipAwardTargets({
		split: true,
		bracketWinnerTids: [4, 9],
		subdivisionOfTid: (tid) => (tid === 9 ? "fcs" : "fbs"),
		fallbackTid: 4,
	});
	assert.deepStrictEqual(split, [
		{ tid: 4, subdivision: "fbs" },
		{ tid: 9, subdivision: "fcs" },
	]);

	const combined = championshipAwardTargets({
		split: false,
		bracketWinnerTids: [4, 9],
		subdivisionOfTid: () => "fbs",
		fallbackTid: 4,
	});
	assert.deepStrictEqual(combined, [{ tid: 4 }]);
});

test("the Heisman and Outland include both subdivisions, and FCS uses its own offense and defense trophies", () => {
	const heisman = {
		shortName: "MVP",
		name: "Most Valuable Player",
		actAs: "mvp" as const,
	};
	const outland = { shortName: "POY", name: "Protector of the Year" };
	const offense = { shortName: "OPOY", name: "Offensive Player of the Year" };
	const defense = { shortName: "DPOY", name: "Defensive Player of the Year" };

	assert.strictEqual(footballAwardOpenToBothSubdivisions(heisman), true);
	assert.strictEqual(footballAwardOpenToBothSubdivisions(outland), true);
	assert.strictEqual(footballAwardOpenToBothSubdivisions(offense), false);
	assert.strictEqual(footballAwardOpenToBothSubdivisions(defense), false);
	assert.strictEqual(
		collegiateSplitAwardName(offense, "fbs"),
		"Offensive Player of the Year",
	);
	assert.strictEqual(
		collegiateSplitAwardName(offense, "fcs"),
		"Walter Payton Award",
	);
	assert.strictEqual(
		collegiateSplitAwardName(defense, "fbs"),
		"Bronko Nagurski Trophy",
	);
	assert.strictEqual(
		collegiateSplitAwardName(defense, "fcs"),
		"Buck Buchanan Award",
	);
});

test("FCS uses the Payton, Buchanan, and Rice awards instead of the FBS offense, defense, and freshman awards", () => {
	const national = [
		{
			shortName: "OPOY",
			name: "Offensive Player of the Year",
			formula: "0",
			showStats: "overall" as const,
		},
		{
			shortName: "DPOY",
			name: "Defensive Player of the Year",
			formula: "0",
			showStats: "defense" as const,
		},
		{
			shortName: "OROY",
			name: "Offensive Rookie of the Year",
			formula: "0",
			showStats: "overall" as const,
		},
		{
			shortName: "DROY",
			name: "Defensive Rookie of the Year",
			formula: "0",
			showStats: "defense" as const,
		},
		{
			shortName: "FMVP",
			name: "Finals MVP",
			formula: "0",
			showStats: "overall" as const,
		},
		{
			shortName: "ALL",
			name: "All-League",
			formula: "0",
			showStats: "overall" as const,
			numTeams: 2,
		},
	];
	assert.deepStrictEqual(
		awardsForSubdivision(national, "fbs").map((award) => award.shortName),
		["OPOY", "DPOY", "OROY", "DROY", "FMVP", "ALL"],
	);
	assert.deepStrictEqual(
		awardsForSubdivision(national, "fcs").map((award) => award.shortName),
		["PAYTON", "BUCHANAN", "RICE", "FMVP", "ALL"],
	);
	const rice = fcsSpecificAwards.find((award) => award.shortName === "RICE");
	const payton = fcsSpecificAwards.find(
		(award) => award.shortName === "PAYTON",
	);
	const buchanan = fcsSpecificAwards.find(
		(award) => award.shortName === "BUCHANAN",
	);
	assert.equal(rice?.rookie, true);
	assert.equal(rice?.formula.includes("pssYds"), true);
	assert.equal(rice?.formula.includes("defSk"), true);
	assert.equal(payton?.opoyFormula?.includes("pssYds"), true);
	assert.equal(buchanan?.formula.includes("defSk"), true);
	assert.equal(buchanan?.formula.includes("pssYds"), false);
});

test("national awards are tagged once per subdivision and conference awards stay untagged", () => {
	const awards = [
		{ shortName: "MVP", name: "Most Valuable Player" },
		{ shortName: "All-League", name: "All-League", numTeams: 2 },
		{ shortName: "All-Conf", name: "All-Conference", group: "conf" },
	];
	const { national, grouped } = splitAwardDefinitions(awards);

	assert.deepStrictEqual(
		grouped.map((award) => award.shortName),
		["All-Conf"],
	);

	const realized = (["fbs", "fcs"] as const).flatMap((subdivision) =>
		tagAwards(national, subdivision),
	);

	assert.deepStrictEqual(
		realized.map((award) => [award.shortName, award.subdivision]),
		[
			["MVP", "fbs"],
			["All-League", "fbs"],
			["MVP", "fcs"],
			["All-League", "fcs"],
		],
	);
	assert.strictEqual("subdivision" in grouped[0]!, false);
});
