import { PHASE, PLAYER } from "../../../common/constants.ts";
import { getCollegiateEligibilityInfo } from "../../../common/collegiateEligibility.ts";
import { COLLEGIATE_ROSTER_THRESHOLDS } from "../../../common/collegiateProgramProfile.ts";
import { idb } from "../../db/index.ts";
import { g, helpers } from "../../util/index.ts";
import { getContractDemand } from "../contract/index.ts";

type CollegiateFreeAgentPricingPlayer = {
	collegiateSeasonsUsed?: number;
	contractDemand?: {
		amount: number;
	};
	draft: {
		year: number;
	};
	highSchoolClassYear?: number;
	ratings?:
		| {
				ovr: number;
		  }[]
		| Record<string, unknown>;
	stats?:
		| {
				gp?: number;
				playoffs?: boolean | "combined";
				season: number;
				tid?: number;
		  }[]
		| Record<string, unknown>;
	tid: number;
	value: number;
};

const P4_BANDS = COLLEGIATE_ROSTER_THRESHOLDS.highP4;

const getEligibilityMultiplier = (eligibilityRemaining: number) => {
	if (eligibilityRemaining <= 0) {
		return 0;
	}
	if (eligibilityRemaining === 1) {
		return 0.25;
	}
	if (eligibilityRemaining === 2) {
		return 0.45;
	}
	if (eligibilityRemaining === 3) {
		return 0.65;
	}
	if (eligibilityRemaining === 4) {
		return 0.85;
	}
	return 0.85;
};

const getPricingOvr = (p: CollegiateFreeAgentPricingPlayer) => {
	if (Array.isArray(p.ratings) && p.ratings.length > 0) {
		return p.ratings.at(-1)!.ovr;
	}
	return p.value;
};

export const getCollegiatePreseasonFreeAgentDemand = (
	p: CollegiateFreeAgentPricingPlayer,
	season: number,
	collegiateMode: boolean,
) => {
	if (!collegiateMode || p.tid !== PLAYER.FREE_AGENT) {
		return p.contractDemand!.amount;
	}

	const eligibilityInfo = getCollegiateEligibilityInfo(
		p,
		season,
		PHASE.PRESEASON,
	);
	if (eligibilityInfo.outOfEligibility) {
		return 0;
	}

	const ovr = getPricingOvr(p);

	// Starter+ talent keeps the portal ask, including skilled one-year rentals.
	if (ovr >= P4_BANDS.starter) {
		return p.contractDemand!.amount;
	}

	if (eligibilityInfo.eligibilityRemaining === 1 || ovr < P4_BANDS.rolePlayer) {
		return 0;
	}

	const leverageDiscount =
		p.contractDemand!.amount *
		getEligibilityMultiplier(eligibilityInfo.eligibilityRemaining);
	const discountedAmount = Math.min(p.contractDemand!.amount, leverageDiscount);

	return helpers.roundContract(discountedAmount);
};

const applyCollegiatePreseasonFreeAgentDiscounts = async () => {
	if (!g.get("collegiateMode")) {
		return;
	}

	const players = await idb.cache.players.indexGetAll(
		"playersByTid",
		PLAYER.FREE_AGENT,
	);

	for (const p of players) {
		const amount = getCollegiatePreseasonFreeAgentDemand(
			p,
			g.get("season"),
			true,
		);
		if (amount !== getContractDemand(p).amount) {
			getContractDemand(p).amount = amount;
			await idb.cache.players.put(p);
		}
	}
};

export default applyCollegiatePreseasonFreeAgentDiscounts;
