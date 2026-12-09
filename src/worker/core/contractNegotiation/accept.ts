import { player, team } from "../index.ts";
import cancel from "./cancel.ts";
import { idb } from "../../db/index.ts";
import { g, helpers, toUI } from "../../util/index.ts";
import type { Negotiation, FlatContractInfo } from "../../../common/types.ts";
import { PHASE, PLAYER } from "../../../common/constants.ts";
import { isSport } from "../../../common/sportFunctions.ts";
import { getContractStartSeason } from "../../util/getContractStartSeason.ts";
import {
	capNilOffer,
	getNilSigningCap,
	nilChargeAlreadyOnPayroll,
} from "../team/nilPoolHardCap.ts";
import {
	getCollegiateGhostTransferBlockReason,
	getCollegiatePortalContractBlockReason,
} from "../../../common/collegiateEligibility.ts";
import { getServiceAcademyIncomingSignBlockReason } from "../../../common/collegiateServiceAcademy.ts";
import { actualPhase } from "../../util/actualPhase.ts";
import {
	getContractDemand,
	getContractSummaryOrThrow,
} from "../contract/index.ts";

/**
 * Accept the player's offer.
 *
 * If successful, then the team's current roster will be displayed.
 *
 * @memberOf core.contractNegotiation
 * @param {number} pid An integer that must correspond with the player ID of a player in an ongoing negotiation.
 * @return {Promise.<string=>} If an error occurs, resolves to a string error message.
 */
const accept = async <
	DryRun extends boolean,
	SuccessReturn extends (DryRun extends true ? void : () => Promise<boolean>),
>({
	negotiation,
	amount,
	exp,
	dryRun,
}: {
	negotiation: Negotiation;
	amount: number;
	exp: number;
	dryRun: DryRun;
}) => {
	const salaryCapType = g.get("salaryCapType");
	const tid = g.get("userTid");

	if (g.get("collegiateMode")) {
		if (negotiation.resigning) {
			if (g.get("phase") !== PHASE.RESIGN_PLAYERS) {
				return "Returning players can only be re-signed during the re-signing phase.";
			}
		}

		const t = await idb.cache.teams.get(tid);
		if (t && t.collegiateTier !== undefined) {
			const paidSeason = getContractStartSeason();
			const nilPool = await getNilSigningCap(tid, paidSeason);
			const payroll = await team.getPayroll(tid, paidSeason);
			const signingPlayer = await idb.cache.players.get(negotiation.pid);
			const alreadyCounted = signingPlayer
				? nilChargeAlreadyOnPayroll(signingPlayer, paidSeason)
				: 0;
			const rosterPlayers = await idb.cache.players.indexGetAll(
				"playersByTid",
				t.tid,
			);
			const scholarshipPlayers = rosterPlayers.filter(
				(p) => getContractSummaryOrThrow(p).amount > 0,
			);
			const scholarshipLimit = isSport("football") ? 105 : 15;

			if (amount > 0) {
				if (scholarshipPlayers.length >= scholarshipLimit) {
					return `You cannot offer any more scholarships. Your roster is limited to ${scholarshipLimit} scholarships. Any additional players must be signed as Walk-Ons ($0 NIL).`;
				}
				if (capNilOffer(amount, payroll - alreadyCounted, nilPool) < amount) {
					return `You cannot exceed your booster-funded NIL Pool of ${helpers.formatCurrency(nilPool / 1000, "M")} (current roster NIL: ${helpers.formatCurrency((payroll - alreadyCounted) / 1000, "M")}). You can only sign Walk-Ons ($0 NIL) now.`;
				}
			}
		}
	} else if (salaryCapType !== "none") {
		const payroll = await team.getPayroll(tid);
		const birdException = negotiation.resigning && salaryCapType === "soft";

		// If this contract brings team over the salary cap, it's not a minimum contract, and it's not re-signing a current
		// player with the Bird exception, ERROR!
		if (
			!birdException &&
			payroll + amount - 1 > g.get("salaryCap") &&
			amount - 1 > g.get("minContract")
		) {
			return `You cannot go over the salary cap to sign ${
				salaryCapType === "hard" ? "players" : "free agents"
			} to contracts higher than the minimum salary.`;
		}
	}

	// This error is for sanity checking in multi team mode. Need to check for existence of negotiation.tid because it
	// wasn't there originally and I didn't write upgrade code. Can safely get rid of it later.
	if (negotiation.tid !== undefined && negotiation.tid !== tid) {
		return `This negotiation was started by the ${
			g.get("teamInfoCache")[negotiation.tid]?.region
		} ${g.get("teamInfoCache")[negotiation.tid]?.name} but you are the ${
			g.get("teamInfoCache")[tid]?.region
		} ${
			g.get("teamInfoCache")[tid]?.name
		}. Either switch teams or cancel this negotiation.`;
	}

	const p = await idb.cache.players.get(negotiation.pid);
	if (!p) {
		return "Invalid pid";
	}

	if (g.get("collegiateMode")) {
		if (!negotiation.resigning) {
			const blockReason = getCollegiateGhostTransferBlockReason(
				p,
				g.get("userTid"),
				g.get("season"),
				g.get("phase"),
			);
			if (blockReason) {
				return blockReason;
			}

			const incomingBlockReason = getServiceAcademyIncomingSignBlockReason(
				p,
				g.get("teamInfoCache")[tid]?.region,
				g.get("season"),
			);
			if (incomingBlockReason) {
				return incomingBlockReason;
			}
		}

		const contractBlockReason = getCollegiatePortalContractBlockReason(
			p,
			exp,
			g.get("season"),
			g.get("phase"),
			amount,
		);
		if (contractBlockReason) {
			return contractBlockReason;
		}
	}

	// Make sure the user didn't do something in another tab to change the willingness to negotiate, such as trading away players
	const mood = await player.moodInfo(p, tid);
	if (!mood.willing) {
		return "Player is no longer willing to negotiate.";
	}

	if (g.get("collegiateMode") && amount === 0 && mood.contractAmount > 0) {
		return "This player will not accept a walk-on ($0 NIL) offer.";
	}

	const phase = actualPhase();

	const contract: FlatContractInfo = {
		amount,
		exp,
	};
	if (getContractDemand(p).rookie && phase === PHASE.RESIGN_PLAYERS) {
		// Not sure if the phase condition is necessary. The purpose of this is for hard cap rookies with rookie contract scale.
		contract.rookie = true;
	}

	if (!dryRun) {
		const rollbackInfo = {
			numDaysFreeAgent: p.numDaysFreeAgent,
			numPlayersTradedAwayNormalized: helpers.deepCopy(
				p.numPlayersTradedAwayNormalized,
			),
			jerseyNumber: p.jerseyNumber,
			contractDemand: helpers.deepCopy(p.contractDemand),
			contracts: [...p.contracts],
			transactions: helpers.deepCopy(p.transactions),
		};

		const eid = await player.sign(p, tid, contract, phase);
		await idb.cache.players.put(p);
		await cancel(negotiation.pid);

		// Rollback
		return (async () => {
			const p = await idb.cache.players.get(negotiation.pid);
			if (!p) {
				return false;
			}

			if (p.tid !== tid) {
				return false;
			}

			Object.assign(p, rollbackInfo);
			p.tid = PLAYER.FREE_AGENT;

			if (phase === PHASE.RESIGN_PLAYERS) {
				await idb.cache.negotiations.add({
					pid: p.pid,
					tid,
					resigning: true,
				});
			}

			await idb.cache.players.put(p);
			await idb.cache.events.delete(eid);

			void toUI("realtimeUpdate", [["playerMovement"]]);

			return true;
		}) as SuccessReturn;
	}

	return undefined as SuccessReturn;
};

export default accept;
