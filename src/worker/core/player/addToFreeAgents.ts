import { PLAYER } from "../../../common/constants.ts";
import { clampCollegiateContractExp } from "../../../common/collegiateEligibility.ts";
import { getServiceAcademyOutgoingPortalBlockReason } from "../../../common/collegiateServiceAcademy.ts";
import { setCollegiatePortalFromTid } from "../../../common/collegiateTransferFrom.ts";
import type { Player, PlayerWithoutKey } from "../../../common/types.ts";
import { g } from "../../util/index.ts";
import {
	graduateAndExportIneligibleCollegiatePlayer,
	isCollegiateOutOfEligibility,
} from "./graduateIneligibleCollegiatePlayer.ts";

/**
 * Adds player to the free agents list.
 *
 * This should be THE ONLY way that players are added to the free agents
 * list, because this will also calculate their demanded contract and mood.
 *
 * @memberOf core.player
 * @param {Object} p Player object.
 */
const addToFreeAgents = async (
	p: PlayerWithoutKey,
	numPlayersTradedAwayNormalized: Record<number, number>,
	options?: {
		force?: boolean;
	},
) => {
	if (g.get("collegiateMode")) {
		if (isCollegiateOutOfEligibility(p, g.get("season"), g.get("phase"))) {
			if (typeof p.pid === "number") {
				await graduateAndExportIneligibleCollegiatePlayer(p as Player);
			} else {
				p.tid = PLAYER.RETIRED;
				p.retiredYear = g.get("season");
			}
			return;
		}

		if (p.tid >= 0 && !options?.force) {
			const blockReason = getServiceAcademyOutgoingPortalBlockReason(
				p,
				g.get("teamInfoCache")[p.tid]?.region,
				g.get("season"),
				g.get("phase"),
			);
			if (blockReason) {
				return;
			}
		}

		setCollegiatePortalFromTid(p);
	}

	p.tid = PLAYER.FREE_AGENT;
	p.numDaysFreeAgent = 0;
	p.ptModifier = 1;

	// Extra check is for console scripts from before numPlayersTradedAwayNormalized was a required parameter
	// Spread is because addToFreeAgents is often called in a loop, with numPlayersTradedAwayNormalized calculated once up front
	p.numPlayersTradedAwayNormalized = numPlayersTradedAwayNormalized
		? { ...numPlayersTradedAwayNormalized }
		: undefined;

	if (g.get("collegiateMode")) {
		const clampedExp = clampCollegiateContractExp(
			p,
			p.contract.exp,
			g.get("season"),
			g.get("phase"),
			p.contract.amount,
		);
		if (clampedExp !== undefined) {
			p.contract.exp = clampedExp;
		}
	}
};

export default addToFreeAgents;
