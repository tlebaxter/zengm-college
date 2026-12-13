import { createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { flushSync } from "react-dom";
import { afterEach, assert, test } from "vitest";
import { TeamColumn } from "./Standings.tsx";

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

afterEach(() => {
	root?.unmount();
	container?.remove();
	root = undefined;
	container = undefined;
});

const team = (region: string, clinchedPlayoffs: "o" | "x") => ({
	tid: region === "Miami" ? 18 : region === "UConn" ? 9 : 14,
	seasonAttrs: {
		abbrev: region.slice(0, 3).toUpperCase(),
		clinchedPlayoffs,
		region,
	},
});

const rowText = (region: string) => {
	assert.ok(container);
	const row = [...container.querySelectorAll("tr")].find((candidate) =>
		candidate.textContent?.includes(region),
	);
	assert.ok(row, `missing row for ${region}`);
	return row.textContent ?? "";
};

const labeledRow = (
	label: string,
	rank: number,
	region: string,
	mark: "o" | "x",
	standingsTable: "conference" | "poll",
) =>
	createElement(
		"div",
		null,
		createElement("div", null, label),
		createElement(
			"table",
			null,
			createElement(
				"tbody",
				null,
				createElement(
					"tr",
					null,
					createElement(TeamColumn, {
						maxRank: 25,
						rank,
						standingsTable,
						t: team(region, mark),
					}),
				),
			),
		),
	);

test("the out-of-contention mark stays on the conference table and off the CFP poll", () => {
	mount(
		createElement(
			"div",
			{
				style: {
					background: "#1c2128",
					color: "#d0d4dc",
					fontFamily: "sans-serif",
					padding: "16px",
					width: "360px",
				},
			},
			labeledRow("Conference", 2, "Notre Dame", "o", "conference"),
			labeledRow("CFP Top 25", 18, "Miami", "o", "poll"),
			labeledRow("CFP Top 25", 9, "UConn", "x", "poll"),
		),
	);

	const conference = rowText("Notre Dame");
	const pollEliminated = rowText("Miami");
	const pollClinched = rowText("UConn");

	assert.ok(conference.includes(" o") || conference.endsWith("o"));
	assert.equal(pollEliminated.includes(" o"), false);
	assert.equal(pollEliminated.endsWith("o"), false);
	assert.ok(pollClinched.includes("x"));
});
