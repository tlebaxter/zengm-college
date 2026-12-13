import { createElement } from "react";
import { assert, test } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import CfpRevealBoard from "./CfpRevealBoard.tsx";

type Show = Parameters<typeof CfpRevealBoard>[0]["show"];
type FbsShow = Extract<Show, { subdivision: "fbs" }>;
type FcsShow = Extract<Show, { subdivision: "fcs" }>;
type Team = Extract<Show["steps"][number], { kind: "seed" }>["team"];

const team = (
	seed: number,
	region: string,
	color: string,
	userTeam = false,
): Team => ({
	tid: seed,
	seed,
	region,
	name: "Team",
	color,
	won: 10,
	lost: 2,
	tied: 0,
	conference: seed === 21 ? "FBS Independent" : "Big Ten",
	userTeam,
});

const colors = ["#0021A5", "#BA0C2F", "#CF0A2C", "#F56600", "#4E2A84"];

const regions = [
	"LSU",
	"Kansas",
	"Louisville",
	"Miami",
	"Boise State",
	"Clemson",
	"Florida",
	"Iowa State",
	"Colorado",
	"Wisconsin",
	"Nebraska",
	"Houston",
	"Oklahoma",
	"Florida State",
	"Alabama",
	"Tennessee",
	"North Dakota",
	"Ohio",
	"UNLV",
	"Miami (OH)",
	"Oregon",
	"Duke",
	"Indiana",
	"North Carolina",
];

const steps: Show["steps"] = [
	...regions.map((region, index) => ({
		kind: "seed" as const,
		team: team(
			index + 1,
			region,
			colors[index % colors.length]!,
			index + 1 === 2,
		),
	})),
	{
		kind: "path" as const,
		seed: 1 as const,
		bowlId: "cotton",
		name: "Goodyear Cotton Bowl Classic",
		city: "Arlington",
		dateLabel: "Jan 1",
		semifinal: {
			bowlId: "sugar",
			name: "Allstate Sugar Bowl",
			city: "New Orleans",
			dateLabel: "Jan 15",
		},
		otherSemifinal: {
			bowlId: "orange",
			name: "Capital One Orange Bowl",
			city: "Miami Gardens",
			dateLabel: "Jan 14",
		},
	},
	{
		kind: "path" as const,
		seed: 4 as const,
		bowlId: "rose",
		name: "Rose Bowl Game presented by Prudential",
		city: "Pasadena",
		dateLabel: "Jan 1",
	},
	{
		kind: "path" as const,
		seed: 3 as const,
		bowlId: "peach",
		name: "Chick-fil-A Peach Bowl",
		city: "Atlanta",
		dateLabel: "Jan 1",
	},
	{
		kind: "path" as const,
		seed: 2 as const,
		bowlId: "fiesta",
		name: "Vrbo Fiesta Bowl",
		city: "Glendale",
		dateLabel: "Dec 30",
	},
];

const baseShow: FbsShow = {
	subdivision: "fbs",
	kicker: "FBS PLAYOFFS",
	done: true,
	awaitingPick: false,
	awaitingSeed: undefined,
	revealed: [],
	steps,
	eliminatedSeeds: [],
	roundWinners: [],
	championship: { city: "Las Vegas", dateLabel: "Jan 25" },
	quarterfinalOptions: [],
	semifinalOptions: [],
};

const renderBoard = (show: FbsShow | FcsShow) =>
	renderToStaticMarkup(createElement(CfpRevealBoard, { show }));

test("second-round chips stack and later rounds stay connected", () => {
	const html = renderBoard(baseShow);
	assert.equal(html.match(/class="cfp-stack"/g)?.length, 8);
	assert.equal(html.match(/class="cfp-tbd-slot"/g)?.length, 8);
	assert.equal(html.match(/class="cfp-bye-slot"/g)?.length, 8);
	assert.equal(html.match(/cfp-join cfp-join-playin/g)?.length, 8);
	assert.equal(html.match(/cfp-join cfp-join-out/g)?.length, 8);
	assert.equal(html.match(/cfp-join cfp-join-sf/g)?.length, 4);
	assert.equal(html.match(/cfp-join cfp-join-champ/g)?.length, 2);
	assert.equal(html.match(/cfp-pill-empty">TBD/g)?.length, 22);
	const stack = html.slice(html.indexOf('class="cfp-stack"'));
	const winnerAt = stack.indexOf("cfp-tbd-slot");
	const byeAt = stack.indexOf("cfp-bye-slot");
	assert.ok(winnerAt >= 0 && byeAt > winnerAt);
	assert.ok(!html.includes("196px 14px 196px 196px"));
});

test("empty rounds keep dashed slots and the national championship logo", () => {
	const html = renderBoard(baseShow);
	assert.ok(html.includes("National Championship"));
	assert.ok(html.includes("/img/bowl-logos/national-championship.svg"));
	assert.equal(html.match(/cfp-pill-empty">TBD/g)?.length, 22);
	assert.ok(html.includes("Goodyear Cotton Bowl Classic"));
	assert.ok(!html.includes(">Championship<"));
});

test("winners advance their chip into the next open slot", () => {
	const html = renderBoard({
		...baseShow,
		eliminatedSeeds: [17, 16, 8, 24],
		roundWinners: [
			{ round: 0, index: 0, seed: 16 },
			{ round: 1, index: 0, seed: 1 },
			{ round: 1, index: 1, seed: 24 },
			{ round: 2, index: 0, seed: 1 },
			{ round: 3, index: 0, seed: 1 },
		],
		championSeed: 1,
	});
	assert.ok(html.includes("Tennessee"));
	assert.ok(html.includes("cfp-pill-champion"));
	assert.ok(html.includes("cfp-pill-out"));
	assert.ok((html.match(/cfp-pill-empty">TBD/g)?.length ?? 0) < 22);
	assert.ok(html.includes("National Championship"));
});

test("the FCS final stays an on-campus championship", () => {
	const fcsShow: FcsShow = {
		subdivision: "fcs",
		kicker: "FCS PLAYOFFS",
		done: true,
		awaitingPick: false,
		awaitingSeed: undefined,
		revealed: [],
		steps,
		eliminatedSeeds: [],
		roundWinners: [],
		championship: { city: "On campus", dateLabel: "" },
		quarterfinalOptions: [],
		semifinalOptions: [],
	};
	const html = renderBoard(fcsShow);
	assert.ok(html.includes("FCS championship"));
	assert.ok(!html.includes("national-championship.svg"));
	assert.ok(!html.includes("National Championship"));
});
