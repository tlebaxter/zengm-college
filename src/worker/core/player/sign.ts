import { PHASE, PLAYER } from "../../../common/constants.ts";
import setContract from "./setContract.ts";
import { g, helpers, logEvent } from "../../util/index.ts";
import type { Phase, Player, PlayerContract } from "../../../common/types.ts";
import genJerseyNumber from "./genJerseyNumber.ts";
import setJerseyNumber from "./setJerseyNumber.ts";
import { isSport } from "../../../common/sportFunctions.ts";
import {
	getCollegiateGhostTransferBlockReason,
	getCollegiatePortalContractBlockReason,
	isCollegiateHsRecruit,
} from "../../../common/collegiateEligibility.ts";
import { getServiceAcademyIncomingSignBlockReason } from "../../../common/collegiateServiceAcademy.ts";
import {
	clearCollegiatePortalFromTid,
	getCollegiateTransferFromTid,
} from "../../../common/collegiateTransferFrom.ts";

const sign = async (
	p: Player,
	tid: number,
	contract: PlayerContract,
	phase: Phase,
) => {
	const isRookie =
		!g.get("collegiateMode") &&
		p.stats.length === 0 &&
		p.draft.year === g.get("season") &&
		p.draft.tid === tid;

	if (g.get("collegiateMode")) {
		const blockReason = getCollegiateGhostTransferBlockReason(
			p,
			tid,
			g.get("season"),
			phase,
		);
		if (blockReason) {
			throw new Error(blockReason);
		}

		const contractBlockReason = getCollegiatePortalContractBlockReason(
			p,
			contract.exp,
			g.get("season"),
			phase,
			contract.amount,
		);
		if (contractBlockReason) {
			throw new Error(contractBlockReason);
		}

		const resigningOwnPlayer = phase === PHASE.RESIGN_PLAYERS && p.tid === tid;
		if (!resigningOwnPlayer) {
			const incomingBlockReason = getServiceAcademyIncomingSignBlockReason(
				p,
				g.get("teamInfoCache")[tid]?.region,
				g.get("season"),
			);
			if (incomingBlockReason) {
				throw new Error(incomingBlockReason);
			}
		}
	}

	const collegiateTransferFromTid = g.get("collegiateMode")
		? getCollegiateTransferFromTid(p, tid, {
				transactionSeason: g.get("season"),
			})
		: undefined;

	p.tid = tid;
	p.numDaysFreeAgent = 0;
	p.gamesUntilTradable = isRookie ? 0 : Math.round(0.17 * g.get("numGames")); // 14 for basketball, 3 for football
	delete p.numPlayersTradedAwayNormalized;

	// Handle stats if the season is in progress. Otherwise, not needed until next season.
	if (phase <= PHASE.PLAYOFFS) {
		setJerseyNumber(p, await genJerseyNumber(p));
	}

	let score = p.valueFuzz - 45;
	if (isSport("football")) {
		score -= 7;
	}
	score = Math.round(helpers.bound(score, 0, Infinity));

	setContract(p, contract, true);
	const resigning =
		phase === PHASE.RESIGN_PLAYERS &&
		p.draft.year !== g.get("season") &&
		!(g.get("collegiateMode") && isCollegiateHsRecruit(p, g.get("season")));
	const eventType = resigning ? "reSigned" : "freeAgent";
	const eid = await logEvent({
		type: eventType,
		showNotification: false,
		pids: [p.pid],
		tids: [p.tid],
		score,
		contract: p.contract,
	});

	const freeAgent = !resigning && !isRookie;
	if (freeAgent) {
		if (!p.transactions) {
			p.transactions = [];
		}
		p.transactions.push({
			season: g.get("season"),
			phase: g.get("phase"),
			tid: p.tid,
			type: "freeAgent",
			eid,
			...(collegiateTransferFromTid !== undefined
				? { fromTid: collegiateTransferFromTid }
				: {}),
		});
	}

	if (g.get("collegiateMode")) {
		clearCollegiatePortalFromTid(p);
	}

	return eid;
};

export default sign;
