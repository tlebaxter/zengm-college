import { PLAYER } from "../../../common/constants.ts";
import {
	clampCollegiateContractExp,
	getCollegiatePortalMaxContractExp,
} from "../../../common/collegiateEligibility.ts";
import { getServiceAcademyOutgoingPortalBlockReason } from "../../../common/collegiateServiceAcademy.ts";
import { setCollegiatePortalFromTid } from "../../../common/collegiateTransferFrom.ts";
import { getCurrentContract } from "../../../common/contracts.ts";
import type {
	ContractEndedEarly,
	Player,
	PlayerWithoutKey,
} from "../../../common/types.ts";
import { g } from "../../util/index.ts";
import {
	graduateAndExportIneligibleCollegiatePlayer,
	isCollegiateOutOfEligibility,
} from "./graduateIneligibleCollegiatePlayer.ts";
import {
	endContract,
	isContractFullyPaid,
	setContractDemandFromCurrentContract,
	updateOwedByTids,
} from "../contract/index.ts";

/**
 * Adds player to the free agents list.
 *
 * This should be THE ONLY way that players are added to the free agents list.
 *
 * @memberOf core.player
 * @param {Object} p Player object.
 */
const addToFreeAgents = async (
	p: PlayerWithoutKey,
	numPlayersTradedAwayNormalized: Record<number, number>,
	releasedByTid: number | undefined | "noContractToEnd",
) => {
	if (g.get("collegiateMode")) {
		const season = g.get("season");
		const phase = g.get("phase");
		// A Grad still inside the clock has one signable season and stays. Anyone
		// with no contract year left graduates instead of entering the portal.
		if (
			isCollegiateOutOfEligibility(p, season, phase) ||
			getCollegiatePortalMaxContractExp(p, season, phase) === undefined
		) {
			if (typeof p.pid === "number") {
				await graduateAndExportIneligibleCollegiatePlayer(p as Player);
			} else {
				p.tid = PLAYER.RETIRED;
				p.retiredYear = g.get("season");
			}
			return;
		}

		// A team-initiated release (releasedByTid is a number) is a cut, not a
		// voluntary portal entry, so it bypasses the service academy block.
		if (p.tid >= 0 && typeof releasedByTid !== "number") {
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

	const contract = getCurrentContract(p);

	// Free agents always have a contract demand. This is based on his contract, so its before his contract ends.
	setContractDemandFromCurrentContract(p);

	// His contract ends, so he has no current contract as a free agent
	if (contract && !isContractFullyPaid(contract)) {
		if (releasedByTid === "noContractToEnd") {
			throw new Error(
				`Contract for ${p.firstName} ${p.lastName} (pid ${p.pid}) is not fully paid, so it needs a reason to end`,
			);
		}

		const endedEarly: ContractEndedEarly = {
			season: g.get("season"),
			phase: g.get("phase"),
		};
		if (releasedByTid !== undefined) {
			endedEarly.tid = releasedByTid;
		}
		endContract(contract, endedEarly);
		updateOwedByTids(p);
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
			p.contractDemand!.exp,
			g.get("season"),
			g.get("phase"),
			p.contractDemand!.amount,
		);
		if (clampedExp !== undefined) {
			p.contractDemand!.exp = clampedExp;
		}
	}
};

export default addToFreeAgents;
