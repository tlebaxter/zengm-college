import { PLAYER } from "../../../common/constants.ts";
import { syncCollegiateEligibilityFields } from "../../../common/collegiateEligibility.ts";
import type { Conditions, Player } from "../../../common/types.ts";
import { player } from "../index.ts";
import { g, helpers, logEvent } from "../../util/index.ts";
import { idb } from "../../db/index.ts";

const retireCollegiateOutOfEligibilityPlayers = async (
	conditions?: Conditions,
) => {
	if (!g.get("collegiateMode")) {
		return;
	}

	const season = g.get("season");
	const players = await idb.cache.players.indexGetAll("playersByTid", [
		PLAYER.FREE_AGENT,
		Infinity,
	]);

	const retiredPlayersByTeam = new Map<number, Player[]>();

	for (const p of players) {
		const eligibilityInfo = syncCollegiateEligibilityFields(p, season);
		if (!eligibilityInfo.outOfEligibility) {
			continue;
		}

		if (p.tid >= 0) {
			const retiredPlayers = retiredPlayersByTeam.getOrInsert(p.tid, []);
			retiredPlayers.push(p);
		}

		await player.retire(p, conditions);
		await idb.cache.players.put(p);
	}

	for (const [tid, retiredPlayers] of retiredPlayersByTeam) {
		const text = retiredPlayers
			.map(
				(p) =>
					`<a href="${helpers.leagueUrl(["player", p.pid])}">${p.firstName} ${
						p.lastName
					}</a> retired.`,
			)
			.join("<br>");
		logEvent(
			{
				type: "retiredList",
				text,
				showNotification: tid === g.get("userTid"),
				pids: retiredPlayers.map((p) => p.pid),
				tids: [tid],
				saveToDb: false,
			},
			conditions,
		);
	}
};

export default retireCollegiateOutOfEligibilityPlayers;
