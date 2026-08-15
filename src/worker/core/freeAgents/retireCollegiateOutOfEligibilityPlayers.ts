import { PLAYER } from "../../../common/constants.ts";
import {
	isCollegiateInSeasonPhase,
	syncCollegiateEligibilityFields,
} from "../../../common/collegiateEligibility.ts";
import type { Conditions, Player } from "../../../common/types.ts";
import { player } from "../index.ts";
import { g, helpers, logEvent } from "../../util/index.ts";
import { idb } from "../../db/index.ts";
import queueFeederDraftExport from "../feeder/exportCollegiateDraftClass.ts";
import { preparePlayerForFeederRetire } from "../feeder/retireForFeederDraft.ts";

const retireCollegiateOutOfEligibilityPlayers = async (
	conditions?: Conditions,
) => {
	if (!g.get("collegiateMode")) {
		return;
	}

	const phase = g.get("phase");
	if (isCollegiateInSeasonPhase(phase)) {
		return;
	}

	const season = g.get("season");
	const feederEnabled =
		g.get("feederEnabled") && g.get("feederProLid") !== undefined;
	const feederProLid = g.get("feederProLid");
	const players = await idb.cache.players.indexGetAll("playersByTid", [
		PLAYER.FREE_AGENT,
		Infinity,
	]);

	const retiredPlayersByTeam = new Map<number, Player[]>();
	const feederDraftPlayers: Player[] = [];

	for (const p of players) {
		if (p.tid === PLAYER.RETIRED) {
			continue;
		}

		const eligibilityInfo = syncCollegiateEligibilityFields(p, season, phase);
		if (!eligibilityInfo.outOfEligibility) {
			continue;
		}

		if (p.tid >= 0) {
			const retiredPlayers = retiredPlayersByTeam.getOrInsert(p.tid, []);
			retiredPlayers.push(p);
		}

		if (feederEnabled && feederProLid !== undefined) {
			preparePlayerForFeederRetire(p, feederProLid);
			await player.retire(p, conditions, { logRetiredEvent: false });
			feederDraftPlayers.push(p);
		} else {
			await player.retire(p, conditions);
		}
		await idb.cache.players.put(p);
	}

	if (
		feederEnabled &&
		feederProLid !== undefined &&
		feederDraftPlayers.length > 0
	) {
		await queueFeederDraftExport({
			collegeLid: g.get("lid"),
			players: feederDraftPlayers,
			proLid: feederProLid,
			season,
		});
	}

	for (const [tid, retiredPlayers] of retiredPlayersByTeam) {
		const text = retiredPlayers
			.map(
				(p) =>
					`<a href="${helpers.leagueUrl(["player", p.pid])}">${p.firstName} ${
						p.lastName
					}</a> ${feederEnabled ? "declared for the pro draft." : "retired."}`,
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
