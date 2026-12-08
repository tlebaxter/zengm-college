import {
	NO_LOTTERY_DRAFT_TYPES,
	getPhaseText,
	PHASE,
} from "../../common/constants.ts";
import g from "./g.ts";
import local from "./local.ts";
import { toUI, toUIWithoutWaiting } from "./toUI.ts";
import type { Conditions } from "../../common/types.ts";
import { league } from "../core/index.ts";
import { hasLinkedProAttributes } from "../core/feeder/hasLinkedProLeague.ts";
import { getFeederPausePhaseText } from "../core/feeder/feederDraftPhase.ts";

// Calculate phase text in worker rather than UI, because here we can easily cache it in the meta database
async function updatePhase(conditions?: Conditions) {
	let text = getPhaseText(g.get("phase"), g.get("collegiateMode"));

	if (g.get("phase") === PHASE.DRAFT_LOTTERY && hasLinkedProAttributes()) {
		text = getFeederPausePhaseText();
	} else if (
		g.get("phase") === PHASE.DRAFT_LOTTERY &&
		(g.get("repeatSeason") ||
			g.get("forceHistoricalRosters") ||
			NO_LOTTERY_DRAFT_TYPES.has(g.get("draftType")))
	) {
		text = "after playoffs";
	}

	const phaseText = `${g.get("season")} ${text}`;

	if (phaseText !== local.phaseText) {
		local.phaseText = phaseText;
		toUI("updateLocal", [
			{
				phaseText,
			},
		]);

		// Update phase in meta database. No need to have this block updating the UI or anything.
		league.updateMeta({
			phaseText,
			season: g.get("season"),
		});
	} else if (conditions !== undefined) {
		toUIWithoutWaiting(
			"updateLocal",
			[
				{
					phaseText,
				},
			],
			conditions,
		);
	}
}

export default updatePhase;
