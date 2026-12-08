import type { Conf } from "../../common/types.ts";
import { league } from "../core/index.ts";
import { idb } from "../db/index.ts";
import g from "./g.ts";

const backfillCollegiateIvyTier = async () => {
	if (!g.get("collegiateMode")) {
		return;
	}

	let confsUpdated = false;
	const confs = g.get("confs");
	for (const conf of confs) {
		if (
			(conf as unknown as { collegiateTier?: string }).collegiateTier === "Ivy"
		) {
			(conf as Conf).collegiateTier = "FCS";
			confsUpdated = true;
		}
	}
	if (confsUpdated) {
		await league.setGameAttributes({ confs });
	}

	const teams = await idb.cache.teams.getAll();
	for (const t of teams) {
		if (
			(t as unknown as { collegiateTier?: string }).collegiateTier === "Ivy"
		) {
			t.collegiateTier = "FCS";
			await idb.cache.teams.put(t);
		}
	}
};

export default backfillCollegiateIvyTier;
