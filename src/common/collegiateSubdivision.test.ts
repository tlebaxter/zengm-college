import { assert, test } from "vitest";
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
