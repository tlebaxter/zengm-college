import { assert, test } from "vitest";
import {
	awardLayoutKind,
	awardMatchesSubdivision,
	conferenceAwardTitle,
	conferenceSectionsForAwards,
	showCollegiateAwardsLayout,
	splitAwardsByLayout,
	splitIndividualAwards,
} from "./collegiateAwardsLayout.ts";

const conf = (
	cid: number,
	name: string,
	collegiateTier?: "P4" | "G6" | "FCS",
) => ({ cid, name, collegiateTier });

test("an individual award, an All-American team, and a conference team land in those groups", () => {
	const awards = [
		{ shortName: "MVP", name: "Heisman Trophy" },
		{ shortName: "ALL", name: "All-American", numTeams: 2 },
		{
			shortName: "ALLCONF",
			name: "All-Conference",
			numTeams: 2,
			group: { type: "conf" as const, cid: 3 },
		},
	];
	assert.equal(awardLayoutKind(awards[0]!), "individual");
	assert.equal(awardLayoutKind(awards[1]!), "allLeague");
	assert.equal(awardLayoutKind(awards[2]!), "allConference");

	const split = splitAwardsByLayout(awards);
	assert.deepEqual(
		split.individual.map((award) => award.shortName),
		["MVP"],
	);
	assert.deepEqual(
		split.allLeague.map((award) => award.shortName),
		["ALL"],
	);
	assert.deepEqual(
		split.allConference.map((award) => award.shortName),
		["ALLCONF"],
	);
});

test("football positional trophies are separate from player of the year trophies", () => {
	const split = splitIndividualAwards([
		{ shortName: "MVP" },
		{ shortName: "OBRIEN" },
		{ shortName: "PAYTON" },
		{ shortName: "QBPOY" },
	]);
	assert.deepEqual(
		split.major.map((award) => award.shortName),
		["MVP", "PAYTON"],
	);
	assert.deepEqual(
		split.positional.map((award) => award.shortName),
		["OBRIEN", "QBPOY"],
	);
});

test("conference team awards group by tier, including independents and a conference with no tier", () => {
	const confs = [
		conf(1, "SEC", "P4"),
		conf(2, "Big Ten", "P4"),
		conf(3, "FBS Independents", "G6"),
		conf(4, "Sun Belt"),
		conf(5, "Big Sky", "FCS"),
	];
	const sections = conferenceSectionsForAwards(
		confs,
		[1, 2, 3, 4, 5],
		2,
		undefined,
	);
	assert.deepEqual(
		sections.map((section) => ({
			tier: section.tier,
			names: section.confs.map((row) => row.name),
		})),
		[
			{ tier: "P4", names: ["Big Ten", "SEC"] },
			{ tier: "independent", names: ["FBS Independents"] },
			{ tier: "FCS", names: ["Big Sky"] },
			{ tier: "other", names: ["Sun Belt"] },
		],
	);
});

test("an FBS selection hides FCS conferences, and an award with no subdivision stays visible", () => {
	const confs = [conf(1, "SEC", "P4"), conf(5, "Big Sky", "FCS")];
	const heisman = { shortName: "MVP", subdivision: undefined };
	const fcsAllAmerican = {
		shortName: "ALL",
		numTeams: 2,
		subdivision: "fcs" as const,
	};
	const secTeam = {
		shortName: "ALLCONF",
		numTeams: 2,
		group: { type: "conf" as const, cid: 1 },
	};
	const bigSkyTeam = {
		shortName: "ALLCONF",
		numTeams: 2,
		group: { type: "conf" as const, cid: 5 },
	};

	assert.equal(awardMatchesSubdivision(heisman, "fbs", confs), true);
	assert.equal(awardMatchesSubdivision(heisman, "fcs", confs), true);
	assert.equal(awardMatchesSubdivision(fcsAllAmerican, "fbs", confs), false);
	assert.equal(awardMatchesSubdivision(fcsAllAmerican, "fcs", confs), true);
	assert.equal(awardMatchesSubdivision(secTeam, "fbs", confs), true);
	assert.equal(awardMatchesSubdivision(secTeam, "fcs", confs), false);
	assert.equal(awardMatchesSubdivision(bigSkyTeam, "fbs", confs), false);
	assert.equal(awardMatchesSubdivision(bigSkyTeam, "fcs", confs), true);

	const fbsSections = conferenceSectionsForAwards(
		confs,
		[1, 5],
		undefined,
		"fbs",
	);
	assert.deepEqual(
		fbsSections.flatMap((section) => section.confs.map((row) => row.name)),
		["SEC"],
	);
});

test("a conference award title drops the conference prefix", () => {
	assert.equal(
		conferenceAwardTitle("SEC All-Conference", {
			abbrev: "SEC",
			name: "Southeastern",
		}),
		"All-Conference",
	);
	assert.equal(
		conferenceAwardTitle("All-Conference", { name: "SEC" }),
		"All-Conference",
	);
});

test("a pro league does not use the college awards layout", () => {
	assert.equal(showCollegiateAwardsLayout(false), false);
	assert.equal(showCollegiateAwardsLayout(true), true);
	assert.equal(awardLayoutKind({ numTeams: 2, shortName: "ALL" }), "allLeague");
});
