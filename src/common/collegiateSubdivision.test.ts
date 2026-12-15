import { assert, test } from "vitest";
import {
	awardsForSubdivision,
	fbsCollegiateAwards,
	fcsPositionalAwards,
	withAllConferenceAwards,
} from "./collegiateFootballAwards.ts";
import { fcsSpecificAwards } from "./defaultGameAttributes.ts";
import {
	collegiateSplitAwardName,
	footballAwardOpenToBothSubdivisions,
} from "./awardDisplayNames.ts";
import {
	championshipAwardTargets,
	collegiatePlayoffBrackets,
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
	const withSavedFcsAward = [
		...national,
		{
			shortName: "PAYTON",
			name: "Walter Payton Award",
			formula: "0",
			showStats: "overall" as const,
		},
		{
			shortName: "GROZA",
			name: "Lou Groza Award",
			formula: "0",
			showStats: "kicking" as const,
		},
	];
	const fbs = awardsForSubdivision(withSavedFcsAward, "fbs").map(
		(award) => award.shortName,
	);
	const fcs = awardsForSubdivision(withSavedFcsAward, "fcs").map(
		(award) => award.shortName,
	);
	assert.deepStrictEqual(fbs.slice(0, 4), ["OPOY", "DPOY", "OROY", "DROY"]);
	assert.equal(fbs.includes("PAYTON"), false);
	assert.equal(fbs.includes("GROZA"), true);
	assert.equal(fbs.includes("GUY"), true);
	assert.equal(fbs.includes("JET"), true);
	assert.equal(fbs.includes("OBRIEN"), true);
	assert.equal(fbs.at(-2), "FMVP");
	assert.equal(fbs.at(-1), "ALL");
	assert.equal(fcs.includes("OPOY"), false);
	assert.equal(fcs.includes("OROY"), false);
	assert.equal(fcs.includes("GROZA"), false);
	assert.equal(fcs.includes("PAYTON"), true);
	assert.equal(fcs.includes("RICE"), true);
	assert.equal(fcs.includes("KPOY"), true);
	assert.equal(fcs.includes("PPOY"), true);
	assert.equal(fcs.includes("RPOY"), true);
	assert.equal(fcs.includes("QBPOY"), true);
	assert.equal(fcs.at(-2), "FMVP");
	assert.equal(fcs.at(-1), "ALL");
	const groza = fbsCollegiateAwards.find(
		(award) => award.shortName === "GROZA",
	);
	const guy = fbsCollegiateAwards.find((award) => award.shortName === "GUY");
	const jet = fbsCollegiateAwards.find((award) => award.shortName === "JET");
	const thorpe = fbsCollegiateAwards.find(
		(award) => award.shortName === "THORPE",
	);
	const kicker = fcsPositionalAwards.find(
		(award) => award.shortName === "KPOY",
	);
	assert.equal(groza?.formula, "0");
	assert.equal(groza?.formulaByPos?.K?.includes("fg50"), true);
	assert.equal(guy?.formulaByPos?.P?.includes("pntYds"), true);
	assert.equal(jet?.formula.includes("krYds"), true);
	assert.equal(jet?.formula.includes("prYds"), true);
	assert.equal(jet?.formulaByPos, undefined);
	assert.equal(thorpe?.formulaByPos?.CB !== undefined, true);
	assert.equal(thorpe?.formulaByPos?.S !== undefined, true);
	assert.equal(thorpe?.formulaByPos?.LB, undefined);
	assert.equal(kicker?.name, "Placekicker of the Year");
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

test("each conference gets its own all-conference team from the all-league roster", () => {
	const national = [
		{
			shortName: "ALL",
			name: "All-League",
			formula: "ps",
			formulaByPos: { QB: "pssYds" },
			showStats: "overall" as const,
			numTeams: 2,
		},
		{
			shortName: "ALR",
			name: "All-Rookie",
			formula: "ps",
			showStats: "overall" as const,
			numTeams: 1,
			rookie: true as const,
		},
	];
	const awards = withAllConferenceAwards(national);
	const conference = awards.find((award) => award.shortName === "ALLCONF");
	const freshman = awards.find((award) => award.shortName === "ALRCONF");
	assert.equal(conference?.name, "All-Conference");
	assert.equal(conference?.group, "conf");
	assert.equal(conference?.numTeams, 2);
	assert.equal(
		conference && "formulaByPos" in conference
			? conference.formulaByPos?.QB
			: undefined,
		"pssYds",
	);
	assert.equal(freshman?.name, "All-Freshman");
	assert.equal(freshman?.group, "conf");
	assert.equal(
		freshman && "rookie" in freshman ? freshman.rookie : undefined,
		true,
	);
	assert.equal(
		withAllConferenceAwards(awards).filter(
			(award) => award.shortName === "ALLCONF",
		).length,
		1,
	);
});

const game = (home: number, away: number) => ({
	home: { tid: home },
	away: { tid: away },
});

test("an FCS team in the CFP still plays for the FBS national championship", () => {
	const cfp = [[game(10, 11), game(12, 2)], [game(2, 10)]];
	const fcsPlayoff = [[game(20, 21)], [game(20, 22)]];
	const seeds = new Set([10, 11, 12, 2]);
	const subdivisionOfTid = (tid: number) =>
		tid === 2 || tid >= 20 ? ("fcs" as const) : ("fbs" as const);

	const userPlaysFcs = collegiatePlayoffBrackets({
		series: fcsPlayoff,
		extraSeries: cfp,
		cfpSeedTids: seeds,
		subdivisionOfTid,
	});
	assert.equal(userPlaysFcs.fbs, cfp);
	assert.equal(userPlaysFcs.fcs, fcsPlayoff);
	assert.equal(userPlaysFcs.fbs.at(-1)?.[0]?.home.tid, 2);

	const userPlaysFbs = collegiatePlayoffBrackets({
		series: cfp,
		extraSeries: fcsPlayoff,
		cfpSeedTids: seeds,
		subdivisionOfTid,
	});
	assert.equal(userPlaysFbs.fbs, cfp);
	assert.equal(userPlaysFbs.fcs, fcsPlayoff);
});

test("a CFP field made up of FCS teams is still the FBS championship", () => {
	const cfp = [[game(2, 3)], [game(2, 4)]];
	const fcsPlayoff = [[game(20, 21)]];
	const brackets = collegiatePlayoffBrackets({
		series: cfp,
		extraSeries: fcsPlayoff,
		cfpSeedTids: new Set([2, 3, 4]),
		subdivisionOfTid: () => "fcs",
	});
	assert.equal(brackets.fbs, cfp);
	assert.equal(brackets.fcs, fcsPlayoff);
});

test("without CFP seeds, the bracket that is not mostly FCS is the FBS playoff", () => {
	const fcsPlayoff = [[game(20, 21)], [game(20, 22)]];
	const cfp = [[game(10, 11)], [game(10, 2)]];
	const subdivisionOfTid = (tid: number) =>
		tid === 2 || tid >= 20 ? ("fcs" as const) : ("fbs" as const);

	const userPlaysFcs = collegiatePlayoffBrackets({
		series: fcsPlayoff,
		extraSeries: cfp,
		cfpSeedTids: new Set(),
		subdivisionOfTid,
	});
	assert.equal(userPlaysFcs.fbs, cfp);
	assert.equal(userPlaysFcs.fcs, fcsPlayoff);

	const userPlaysFbs = collegiatePlayoffBrackets({
		series: cfp,
		extraSeries: fcsPlayoff,
		cfpSeedTids: new Set(),
		subdivisionOfTid,
	});
	assert.equal(userPlaysFbs.fbs, cfp);
	assert.equal(userPlaysFbs.fcs, fcsPlayoff);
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
