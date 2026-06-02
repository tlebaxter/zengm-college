import { PLAYER } from "../../../common/constants.ts";
import { getCollegiateEligibilityInfo } from "../../../common/collegiateEligibility.ts";
import type { Conditions } from "../../../common/types.ts";
import { player } from "../index.ts";
import { idb } from "../../db/index.ts";
import { g } from "../../util/index.ts";

const retireCollegiateIneligibleFreeAgents = async (
	conditions?: Conditions,
) => {
	if (!g.get("collegiateMode")) {
		return;
	}

	const players = await idb.cache.players.indexGetAll(
		"playersByTid",
		PLAYER.FREE_AGENT,
	);

	for (const p of players) {
		if (getCollegiateEligibilityInfo(p, g.get("season")).outOfEligibility) {
			await player.retire(p, conditions);
			await idb.cache.players.put(p);
		}
	}
};

export default retireCollegiateIneligibleFreeAgents;
