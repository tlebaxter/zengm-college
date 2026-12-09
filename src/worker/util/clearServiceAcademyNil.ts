import {
	isServiceAcademy,
	zeroCurrentAndFutureNil,
} from "../../common/collegiateServiceAcademy.ts";
import { idb } from "../db/index.ts";
import g from "./g.ts";

// Leagues created while Air Force still had a football budget stored that base
// and the contracts generation wrote against it. Opening the league stores $0.
const clearServiceAcademyNil = async () => {
	if (!g.get("collegiateMode")) {
		return;
	}

	const academyTids = new Set(
		(await idb.cache.teams.getAll())
			.filter((t) => isServiceAcademy(t.region))
			.map((t) => t.tid),
	);
	if (academyTids.size === 0) {
		return;
	}

	for (const row of await idb.cache.teamSeasons.getAll()) {
		if (!academyTids.has(row.tid)) {
			continue;
		}
		if (row.nilPoolBase === 0 && row.nilPoolLimit === 0) {
			continue;
		}

		row.nilPoolBase = 0;
		row.nilPoolLimit = 0;
		await idb.cache.teamSeasons.put(row);
	}

	const season = g.get("season");
	for (const tid of academyTids) {
		const roster = await idb.cache.players.indexGetAll("playersByTid", tid);
		for (const p of roster) {
			if (zeroCurrentAndFutureNil(p, season)) {
				await idb.cache.players.put(p);
			}
		}
	}
};

export default clearServiceAcademyNil;
