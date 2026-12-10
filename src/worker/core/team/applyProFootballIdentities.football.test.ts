import { assert, test } from "vitest";
import { idb } from "../../db/index.ts";
import { g } from "../../util/index.ts";
import { resetCache, resetG } from "../../../test/helpers.ts";
import applyProFootballIdentities from "./applyProFootballIdentities.ts";
import { team } from "../index.ts";

const fictionalTeam = () => {
	const row = team.generate({
		tid: 0,
		cid: 0,
		did: 0,
		region: "Boston",
		name: "Massacre",
		abbrev: "BOS",
		pop: 7.3,
		popRank: 1,
		colors: ["#ffffff", "#e70000", "#003188"],
		jersey: "football3",
		imgURL: "/img/logos-primary/BOS.svg",
		imgURLSmall: "/img/logos-secondary/BOS.svg",
	});
	return row;
};

const customTeam = () =>
	team.generate({
		tid: 1,
		cid: 0,
		did: 0,
		region: "Brooklyn",
		name: "Custom",
		abbrev: "BKN",
		pop: 21.5,
		popRank: 2,
		colors: ["#034757", "#67c7e9", "#b78254"],
		jersey: "football5",
		imgURL: "/img/logos-primary/BKN.svg",
	});

test("fictional pro teams become the real franchise and renamed teams stay", async () => {
	resetG();
	const old = fictionalTeam();
	const custom = customTeam();
	await resetCache({
		teams: [old, custom],
		teamSeasons: [team.genSeasonRow(old), team.genSeasonRow(custom)],
	});
	g.setWithoutSavingToDB("teamInfoCache", [
		{
			abbrev: "BOS",
			disabled: undefined,
			imgURL: "/img/logos-primary/BOS.svg",
			imgURLSmall: "/img/logos-secondary/BOS.svg",
			name: "Massacre",
			region: "Boston",
		},
		{
			abbrev: "BKN",
			disabled: undefined,
			imgURL: "/img/logos-primary/BKN.svg",
			imgURLSmall: undefined,
			name: "Custom",
			region: "Brooklyn",
		},
	]);

	await applyProFootballIdentities();

	const teams = await idb.cache.teams.getAll();
	const patriots = teams.find((t) => t.tid === 0);
	const kept = teams.find((t) => t.tid === 1);
	assert.equal(patriots?.region, "New England");
	assert.equal(patriots?.name, "Patriots");
	assert.equal(patriots?.abbrev, "NE");
	assert.equal(patriots?.imgURL, "/img/nfl-logos/NE.png");
	assert.equal(patriots?.imgURLSmall, undefined);
	assert.equal(kept?.name, "Custom");
	assert.equal(kept?.abbrev, "BKN");

	const teamSeason = await idb.cache.teamSeasons.indexGet(
		"teamSeasonsByTidSeason",
		[0, g.get("season")],
	);
	assert.equal(teamSeason?.name, "Patriots");
	assert.equal(teamSeason?.abbrev, "NE");
	assert.equal(g.get("teamInfoCache")[0]?.abbrev, "NE");
	assert.equal(g.get("teamInfoCache")[1]?.name, "Custom");
});

test("college leagues keep fictional pro names", async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	const old = fictionalTeam();
	await resetCache({
		teams: [old],
		teamSeasons: [team.genSeasonRow(old)],
	});

	await applyProFootballIdentities();

	const teams = await idb.cache.teams.getAll();
	assert.equal(teams[0]?.name, "Massacre");
	assert.equal(teams[0]?.abbrev, "BOS");
});
