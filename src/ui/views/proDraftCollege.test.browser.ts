import { createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { flushSync } from "react-dom";
import { afterEach, assert, test } from "vitest";
import { PHASE } from "../../common/constants.ts";
import type { FeederLinkLocal, View } from "../../common/types.ts";
import { local } from "../util/local.ts";
import Draft from "./Draft/index.tsx";
import DraftHistory from "./DraftHistory.tsx";

const USER_COLLEGE = "State Lions";
const OTHER_COLLEGE = "Tech Owls";

const feederLink: FeederLinkLocal = {
	activeRole: "pro",
	awaitingCollegeResign: false,
	collegeAlumniUrl: "/l/1/feeder_alumni",
	collegeDashboardUrl: "/l/1",
	collegeLeagueName: "Test College",
	collegeLid: 1,
	collegeRosterUrl: "/l/1/roster",
	collegeTeamLabel: USER_COLLEGE,
	proDashboardUrl: "/l/2",
	proDraftUrl: "/l/2/draft",
	proLeagueName: "Test College Pro",
	proLid: 2,
};

const team = {
	abbrev: "TCH",
	imgURL: undefined,
	imgURLSmall: undefined,
	tid: 4,
};

let root: Root | undefined;
let container: HTMLDivElement | undefined;

const mount = (node: ReactNode) => {
	container = document.createElement("div");
	document.body.append(container);
	root = createRoot(container);
	flushSync(() => {
		root?.render(node);
	});
};

const rowByCollege = (college: string) => {
	assert.ok(container);
	const row = [...container.querySelectorAll("tbody tr")].find((candidate) =>
		candidate.textContent?.includes(college),
	);
	assert.ok(row, `missing row for ${college}`);
	return row;
};

const collegeColumnIndex = (table: HTMLTableElement) => {
	const headerRow = [...table.querySelectorAll("thead tr")].find((row) =>
		[...row.children].some((cell) => cell.textContent === "College"),
	);
	assert.ok(headerRow);
	return [...headerRow.children].findIndex(
		(cell) => cell.textContent === "College",
	);
};

afterEach(() => {
	root?.unmount();
	container?.remove();
	root = undefined;
	container = undefined;
	local.setState({ feederLink: undefined });
});

const setProSpectator = () => {
	local.setState({
		challengeNoRatings: false,
		draftType: "nba2019",
		feederLink,
		feederViewOnly: true,
		lid: 2,
		phase: PHASE.DRAFT,
		season: 2026,
		spectator: true,
		startingSeason: 2026,
		teamInfoCache: [
			{
				abbrev: "ATL",
				disabled: undefined,
				imgURL: undefined,
				imgURLSmall: undefined,
				name: "Hawks",
				region: "Atlanta",
			},
		],
		userTid: 0,
		userTids: [0],
	});
};

const historyPlayer = ({
	college,
	pid,
	pick,
	tid,
}: {
	college: string;
	pid: number;
	pick: number;
	tid: number;
}): View<"draftHistory">["players"][number] => ({
	ageAtDeath: null,
	awardCounts: {
		allStar: 0,
		champ: 0,
		hof: 0,
		mvp: 0,
		roy: 0,
	},
	awards: [],
	careerStats: {
		ast: 0,
		av: 0,
		dps: 0,
		gp: 10,
		keyStats: "",
		min: 20,
		ops: 0,
		per: 15,
		playoffs: false,
		ps: 0,
		pts: 12,
		trb: 4,
		war: 1,
		ws: 3,
	},
	college,
	currentAbbrev: "TCH",
	currentAge: 23,
	currentOvr: 55,
	currentPot: 60,
	currentSkills: [],
	currentTid: tid,
	draft: {
		age: 22,
		originalTid: tid,
		ovr: 50,
		pick,
		pot: 60,
		round: 1,
		skills: [],
		tid,
		year: 2026,
	},
	firstName: college === USER_COLLEGE ? "Ada" : "Bea",
	firstNameShort: college === USER_COLLEGE ? "A." : "B.",
	hof: false,
	lastName: "Prospect",
	peakAge: 24,
	peakOvr: 70,
	peakPot: 72,
	peakSkills: [],
	pid,
	pos: "G",
	watch: 0,
});

test("pro draft history shows college and highlights the user's school", () => {
	setProSpectator();
	const players = [
		historyPlayer({ college: USER_COLLEGE, pid: 1, pick: 2, tid: 4 }),
		historyPlayer({ college: OTHER_COLLEGE, pid: 2, pick: 1, tid: 0 }),
	];

	mount(
		createElement(DraftHistory, {
			players,
			season: 2026,
			stats: ["gp", "min", "pts", "trb", "ast", "per", "ws"],
			summaryStat: "ws",
			teamsByTid: { 0: { ...team, abbrev: "ATL", tid: 0 }, 4: team },
		}),
	);

	assert.ok(container);
	const table = container.querySelector("table");
	assert.ok(table);
	const collegeIndex = collegeColumnIndex(table);
	assert.ok(container.textContent?.includes(`Players from ${USER_COLLEGE}`));
	const lions = rowByCollege(USER_COLLEGE);
	const others = rowByCollege(OTHER_COLLEGE);
	assert.equal(lions.children[collegeIndex]?.textContent, USER_COLLEGE);
	assert.equal(others.children[collegeIndex]?.textContent, OTHER_COLLEGE);
	assert.ok(lions.classList.contains("table-info"));
	assert.equal(others.classList.contains("table-info"), false);
});

test("draft history outside the pro league still highlights picks by your team", () => {
	setProSpectator();
	local.setState({ feederLink: undefined, userTid: 0 });
	const players = [
		historyPlayer({ college: OTHER_COLLEGE, pid: 2, pick: 1, tid: 0 }),
	];

	mount(
		createElement(DraftHistory, {
			players,
			season: 2026,
			stats: ["gp", "min", "pts", "trb", "ast", "per", "ws"],
			summaryStat: "ws",
			teamsByTid: { 0: { ...team, abbrev: "ATL", tid: 0 } },
		}),
	);

	assert.ok(container);
	assert.equal(
		[...container.querySelectorAll("th")].some(
			(header) => header.textContent === "College",
		),
		false,
	);
	assert.ok(container.textContent?.includes("Players drafted by your team"));
	const yourPick = [...container.querySelectorAll("tbody tr")].find((row) =>
		row.textContent?.includes("Bea"),
	);
	assert.ok(yourPick);
	assert.ok(yourPick.classList.contains("table-info"));
});

const draftProspect = ({
	college,
	pid,
	rank,
}: {
	college: string;
	pid: number;
	rank: number;
}): View<"draft">["undrafted"][number] =>
	({
		abbrev: "FA",
		age: 22,
		college,
		contract: { amount: 1, exp: 2027 },
		draft: {
			age: 22,
			originalTid: -1,
			ovr: 50,
			pick: 0,
			pot: 60,
			round: 0,
			skills: [],
			tid: -1,
			year: 2026,
		},
		firstName: college === USER_COLLEGE ? "Ada" : "Bea",
		firstNameShort: college === USER_COLLEGE ? "A." : "B.",
		injury: { gamesRemaining: 0, type: "Healthy" },
		lastName: "Prospect",
		pid,
		rank,
		ratings: { ovr: 50, pos: "G", pot: 60, skills: [] },
		stats: { playoffs: false },
		tid: -2,
		valueFuzz: 80 - rank,
		watch: 0,
	}) as unknown as View<"draft">["undrafted"][number];

test("pro draft spectator screen shows college and highlights the user's school", () => {
	setProSpectator();
	const undrafted = [
		draftProspect({ college: USER_COLLEGE, pid: 11, rank: 1 }),
		draftProspect({ college: OTHER_COLLEGE, pid: 12, rank: 2 }),
	];
	const lions = undrafted[0]!;
	const drafted: View<"draft">["drafted"] = [
		{
			...lions,
			draft: {
				...lions.draft,
				dpid: 1,
				originalTid: 4,
				pick: 1,
				round: 1,
				tid: 4,
			},
			pid: 21,
			prevAbbrev: undefined,
			prevTid: undefined,
		},
	];

	mount(
		createElement(Draft, {
			challengeNoDraftPicks: false,
			drafted,
			expansionDraftFilteredTeamsMessage: undefined,
			fantasyDraft: false,
			stats: [],
			teamsByTid: { 4: team },
			undrafted,
			userNextPickYear: 2027,
			userPlayers: [],
		}),
	);

	assert.ok(container);
	const tables = [...container.querySelectorAll("table")];
	assert.equal(tables.length, 2);
	for (const table of tables) {
		const collegeIndex = collegeColumnIndex(table);
		const lionsRows = [...table.querySelectorAll("tbody tr")].filter((row) =>
			row.textContent?.includes(USER_COLLEGE),
		);
		const otherRows = [...table.querySelectorAll("tbody tr")].filter((row) =>
			row.textContent?.includes(OTHER_COLLEGE),
		);
		assert.ok(lionsRows.length > 0);
		assert.ok(
			lionsRows.every(
				(row) =>
					row.classList.contains("table-info") &&
					row.children[collegeIndex]?.textContent === USER_COLLEGE,
			),
		);
		assert.ok(
			otherRows.every(
				(row) =>
					!row.classList.contains("table-info") &&
					row.children[collegeIndex]?.textContent === OTHER_COLLEGE,
			),
		);
	}
	assert.ok(container.textContent?.includes(`Players from ${USER_COLLEGE}`));
});

test("pro draft with no user team shows sim one pick and hides your-team controls", () => {
	setProSpectator();
	local.setState({ userTids: [] });
	const undrafted = [
		draftProspect({ college: USER_COLLEGE, pid: 11, rank: 1 }),
		draftProspect({ college: OTHER_COLLEGE, pid: 12, rank: 2 }),
	];
	const lions = undrafted[0]!;
	const drafted: View<"draft">["drafted"] = [
		{
			...lions,
			draft: {
				...lions.draft,
				dpid: 1,
				originalTid: 0,
				pick: 1,
				round: 1,
				tid: 0,
			},
			pid: 21,
			prevAbbrev: undefined,
			prevTid: undefined,
		},
		{
			draft: {
				dpid: 2,
				originalTid: 0,
				pick: 2,
				round: 1,
				tid: 0,
			},
			pid: -1,
		} as View<"draft">["drafted"][number],
	];

	mount(
		createElement(Draft, {
			challengeNoDraftPicks: false,
			drafted,
			expansionDraftFilteredTeamsMessage: undefined,
			fantasyDraft: false,
			stats: [],
			teamsByTid: { 0: { ...team, abbrev: "ATL", tid: 0 } },
			undrafted,
			userNextPickYear: 2027,
			userPlayers: [],
		}),
	);

	assert.ok(container);
	assert.ok(container.textContent?.includes("Sim one pick"));
	assert.ok(container.textContent?.includes("To end of draft"));
	assert.equal(container.textContent?.includes("To your next pick"), false);
	assert.equal(container.textContent?.includes("You're up"), false);
	assert.ok(
		container.textContent?.includes(
			"You don't control a pro team. Sim one pick at a time",
		),
	);

	const tables = [...container.querySelectorAll("table")];
	assert.equal(tables.length, 2);
	for (const table of tables) {
		const collegeIndex = collegeColumnIndex(table);
		const lionsRows = [...table.querySelectorAll("tbody tr")].filter((row) =>
			row.textContent?.includes(USER_COLLEGE),
		);
		assert.ok(lionsRows.length > 0);
		assert.ok(
			lionsRows.every(
				(row) =>
					row.classList.contains("table-info") &&
					row.children[collegeIndex]?.textContent === USER_COLLEGE,
			),
		);
	}
});
