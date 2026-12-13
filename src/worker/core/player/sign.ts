import { PHASE } from "../../../common/constants.ts";
import { g, helpers, local, logEvent } from "../../util/index.ts";
import type { Phase, Player, FlatContractInfo } from "../../../common/types.ts";
import genJerseyNumber from "./genJerseyNumber.ts";
import setJerseyNumber from "./setJerseyNumber.ts";
import { addContract, createContract } from "../contract/index.ts";
import {
	getCollegiateContractStartSeason,
	getCollegiateGhostTransferBlockReason,
	getCollegiatePortalContractBlockReason,
	getCollegiateWalkOnMaxContractExp,
	isCollegiateHsRecruit,
} from "../../../common/collegiateEligibility.ts";
import { getContractStartSeason } from "../../util/getContractStartSeason.ts";
import getPayroll from "../team/getPayroll.ts";
import {
	capNilOffer,
	getNilSigningCap,
	nilChargeAlreadyOnPayroll,
} from "../team/nilPoolHardCap.ts";
import addStatsRow from "./addStatsRow.ts";
import { getServiceAcademyIncomingSignBlockReason } from "../../../common/collegiateServiceAcademy.ts";
import {
	clearCollegiatePortalFromTid,
	getCollegiateTransferFromTid,
} from "../../../common/collegiateTransferFrom.ts";
import { getCollegiatePlayoffSignBlockReason } from "../../../common/transactionPhases.ts";

const sign = async (
	p: Player,
	tid: number,
	contractInput: FlatContractInfo,
	phase: Phase,
) => {
	local.undoLog.invalidate("transaction");

	const isRookie =
		!g.get("collegiateMode") &&
		p.stats.length === 0 &&
		p.draft.year === g.get("season") &&
		p.draft.tid === tid;

	if (g.get("collegiateMode")) {
		const playoffBlockReason = getCollegiatePlayoffSignBlockReason(phase);
		if (playoffBlockReason) {
			throw new Error(playoffBlockReason);
		}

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
			contractInput.exp,
			g.get("season"),
			phase,
			contractInput.amount,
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

	// A college signing for the current season is a roster year even if he never plays.
	if (g.get("collegiateMode")) {
		const rosterSeason = getCollegiateContractStartSeason(
			g.get("season"),
			phase,
		);
		if (rosterSeason === g.get("season")) {
			const hasRosterRow = p.stats.some(
				(row) =>
					row.season === rosterSeason && !row.playoffs && row.tid === p.tid,
			);
			if (!hasRosterRow) {
				addStatsRow(p, rosterSeason, false);
			}
		}
	}

	let score = p.valueFuzz - 45;
	if (__SPORT === "football") {
		score -= 7;
	}
	score = Math.round(helpers.bound(score, 0, Infinity));

	// Copy so later changes to the contract demand don't affect this
	const contractSummary: FlatContractInfo = {
		amount: contractInput.amount,
		exp: contractInput.exp,
	};
	if (contractInput.rookie) {
		contractSummary.rookie = true;
	}

	// Sigh, don't know why this is needed, but people tell me that sometimes the #1 pick has a massively negative contract
	if (contractSummary.amount < 0) {
		contractSummary.amount = g.get("minContract");
	}

	if (g.get("collegiateMode") && contractSummary.amount > 0) {
		const paidSeason = Math.min(
			getContractStartSeason(phase),
			contractSummary.exp,
		);
		const limit = await getNilSigningCap(tid, paidSeason);
		const payroll = await getPayroll(tid, paidSeason);
		contractSummary.amount = capNilOffer(
			contractSummary.amount,
			payroll - nilChargeAlreadyOnPayroll(p, paidSeason),
			limit,
		);
		if (contractSummary.amount === 0) {
			const walkOnExp = getCollegiateWalkOnMaxContractExp(
				g.get("season"),
				phase,
			);
			if (contractSummary.exp > walkOnExp) {
				contractSummary.exp = walkOnExp;
			}
		}
	}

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
		contract: contractSummary,
	});

	addContract(
		p,
		createContract({
			contract: contractSummary,
			eid,
			type: contractSummary.rookie
				? "rookie"
				: resigning
					? "reSign"
					: "freeAgent",
		}),
	);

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
