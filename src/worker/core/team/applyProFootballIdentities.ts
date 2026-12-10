import { isSport } from "../../../common/sportFunctions.ts";
import { proFootballTeamForFictionalName } from "../../../common/proFootballDefaultData.ts";
import type { Team, TeamBasic, TeamSeason } from "../../../common/types.ts";
import { idb } from "../../db/index.ts";
import { g } from "../../util/index.ts";
import { league } from "../index.ts";
import { getTeamInfoCache } from "./getTeamInfoCache.ts";
import updateMeta from "../league/updateMeta.ts";

type IdentityRow = {
	abbrev: string;
	colors?: [string, string, string];
	imgURL?: string;
	imgURLSmall?: string;
	jersey?: string;
	name: string;
	region: string;
};

const copyProIdentity = (row: IdentityRow, source: TeamBasic) => {
	row.abbrev = source.abbrev;
	row.colors = source.colors;
	row.imgURL = source.imgURL;
	row.jersey = source.jersey;
	row.name = source.name;
	row.region = source.region;
	delete row.imgURLSmall;
};

const applyIdentity = async (
	row: Team | TeamSeason,
	source: TeamBasic,
	store: "teams" | "teamSeasons",
) => {
	copyProIdentity(row, source);
	if (store === "teams") {
		await idb.cache.teams.put(row as Team);
		return;
	}
	await idb.cache.teamSeasons.put(row as TeamSeason);
};

// Existing pro leagues keep the names they were created with. Rewrite a team
// only when its nickname is still the fictional default for that tid.
const applyProFootballIdentities = async () => {
	if (!isSport("football") || g.get("collegiateMode")) {
		return;
	}

	const season = g.get("season");
	const teams = await idb.cache.teams.getAll();
	let updated = false;

	for (const t of teams) {
		const next = proFootballTeamForFictionalName(t.tid, t.name);
		if (next) {
			await applyIdentity(t, next, "teams");
			updated = true;
		}

		const teamSeason = await idb.cache.teamSeasons.indexGet(
			"teamSeasonsByTidSeason",
			[t.tid, season],
		);
		if (!teamSeason) {
			continue;
		}
		const seasonNext = proFootballTeamForFictionalName(
			teamSeason.tid,
			teamSeason.name,
		);
		if (seasonNext) {
			await applyIdentity(teamSeason, seasonNext, "teamSeasons");
			updated = true;
		}
	}

	if (!updated) {
		return;
	}

	await league.setGameAttributes({
		teamInfoCache: getTeamInfoCache(await idb.cache.teams.getAll()),
	});
	await updateMeta();
};

export default applyProFootballIdentities;
