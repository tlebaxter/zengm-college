import { assert, describe, test, beforeAll, afterAll } from "vitest";
import {
	buildTidToCidMap,
	filterPlayersByConference,
	makeAllConferenceTeams,
	makeRoyFilter,
} from "./awards.ts";
import { g } from "../../util/index.ts";
import type { Conf, PlayerFiltered } from "../../../common/types.ts";
import { getCollegiateEligibilityInfo } from "../../../common/collegiateEligibility.ts";

const confs: Conf[] = [
	{ cid: 0, name: "SEC" },
	{ cid: 1, name: "Big Ten" },
];

const makePlayer = (
	pid: number,
	tid: number,
	season: number,
	classYear: number,
	stats?: { season: number; gp: number; playoffs?: boolean }[],
): PlayerFiltered => {
	return {
		pid,
		tid,
		draft: { year: classYear },
		currentStats: { season },
		stats: stats ?? [{ season, gp: 10, playoffs: false }],
	} as PlayerFiltered;
};

describe("collegiate awards helpers", () => {
	beforeAll(() => {
		g.setWithoutSavingToDB("collegiateMode", true);
	});

	afterAll(() => {
		g.setWithoutSavingToDB("collegiateMode", false);
	});

	test("makeRoyFilter selects freshmen by collegiate class", () => {
		const season = 2025;
		const filter = makeRoyFilter(season);
		const freshman = makePlayer(1, 0, season, season - 1, [
			{ season, gp: 3, playoffs: false },
		]);
		const sophomore = makePlayer(2, 0, season, season - 2, [
			{ season: season - 1, gp: 10, playoffs: false },
			{ season, gp: 3, playoffs: false },
		]);

		assert.equal(
			getCollegiateEligibilityInfo(freshman, season).collegiateClass,
			"Fr",
		);
		assert.equal(
			getCollegiateEligibilityInfo(sophomore, season).collegiateClass,
			"So",
		);
		assert.equal(filter(freshman), true);
		assert.equal(filter(sophomore), false);
	});

	test("makeAllConferenceTeams partitions players by conference", () => {
		const players = [
			makePlayer(1, 0, 2025, 2024),
			makePlayer(2, 1, 2025, 2024),
			makePlayer(3, 2, 2025, 2024),
		];
		const teams = [
			{ tid: 0, seasonAttrs: { cid: 0 } },
			{ tid: 1, seasonAttrs: { cid: 0 } },
			{ tid: 2, seasonAttrs: { cid: 1 } },
		];
		const tidToCid = buildTidToCidMap(teams);

		assert.deepEqual(
			filterPlayersByConference(players, tidToCid, 0).map((p) => p.pid),
			[1, 2],
		);

		const allConference = makeAllConferenceTeams(
			confs,
			players,
			tidToCid,
			(confPlayers) =>
				confPlayers.map((p) => ({
					pid: p.pid,
					name: `Player ${p.pid}`,
					tid: p.tid,
				})),
		);

		assert.equal(allConference.length, 2);
		assert.equal(allConference[0]!.name, "SEC");
		assert.equal(allConference[0]!.teams.length, 2);
		assert.equal(allConference[1]!.name, "Big Ten");
		assert.equal(allConference[1]!.teams.length, 1);
	});

	test("makeAllConferenceTeams returns empty array outside collegiate mode", () => {
		g.setWithoutSavingToDB("collegiateMode", false);
		const result = makeAllConferenceTeams(confs, [], new Map(), () => []);
		assert.deepEqual(result, []);
		g.setWithoutSavingToDB("collegiateMode", true);
	});
});
