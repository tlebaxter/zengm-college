import { syncCollegiateEligibilityFields } from "../../common/collegiateEligibility.ts";
import { idb } from "../db/index.ts";
import g from "./g.ts";

const backfillCollegiateEligibilityFields = async () => {
	if (!g.get("collegiateMode")) {
		return;
	}

	const players = await idb.cache.players.indexGetAll("playersByTid", [
		0,
		Infinity,
	]);

	for (const p of players) {
		if (
			p.collegiateSeasonsUsed !== undefined &&
			p.collegiateEligibilityRemaining !== undefined &&
			p.collegiateClass !== undefined
		) {
			continue;
		}

		syncCollegiateEligibilityFields(p, g.get("season"), g.get("phase"));
		await idb.cache.players.put(p);
	}
};

export default backfillCollegiateEligibilityFields;
