import { createElement } from "react";
import { assert, test } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Trophies } from "./Trophies.tsx";

const memory = new Map<string, string>();

const storage: Storage = {
	getItem: (key) => memory.get(key) ?? null,
	setItem: (key, value) => {
		memory.set(key, value);
	},
	removeItem: (key) => {
		memory.delete(key);
	},
	clear: () => {
		memory.clear();
	},
	key: (index) => [...memory.keys()][index] ?? null,
	get length() {
		return memory.size;
	},
};

test("CFP berth tiles show the playoff logo", () => {
	const hadStorage = Object.hasOwn(globalThis, "localStorage");
	const previous = globalThis.localStorage;
	Object.defineProperty(globalThis, "localStorage", {
		configurable: true,
		value: storage,
	});

	let html: string;
	try {
		html = renderToStaticMarkup(
			createElement(Trophies, {
				cfpBerths: [{ season: 2028, seed: 19 }],
				cfpBowlWins: [],
				conferenceChampionships: [],
				history: [
					{
						abbrev: "OHIO",
						colors: ["#00694E", "#FFFFFF", "#000000"],
						lost: 2,
						numPlayoffRounds: 4,
						playoffRoundsWon: 0,
						roundsWonText: "",
						season: 2028,
						tid: 1,
						won: 10,
					},
				],
				playerTrophies: [],
			}),
		);
	} finally {
		if (hadStorage) {
			Object.defineProperty(globalThis, "localStorage", {
				configurable: true,
				value: previous,
			});
		} else {
			Reflect.deleteProperty(globalThis, "localStorage");
		}
	}

	assert.equal(html.match(/src="\/img\/bowl-logos\/cfp\.svg"/g)?.length, 1);
	assert.match(html, /background:\s*#fff\b/);
	assert.ok(html.includes("2028"));
	assert.ok(html.includes("No. 19 seed"));
});
