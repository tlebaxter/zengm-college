import { PLAYER } from "../../../common/constants.ts";
import { getCollegiateEligibilityInfo } from "../../../common/collegiateEligibility.ts";
import { idb } from "../../db/index.ts";
import { g, helpers } from "../../util/index.ts";

type CollegiateFreeAgentPricingPlayer = {
	collegiateSeasonsUsed?: number;
	contract: {
		amount: number;
	};
	draft: {
		year: number;
	};
	highSchoolClassYear?: number;
	stats?:
		| {
				gp?: number;
				playoffs?: boolean;
				season: number;
				tid?: number;
		  }[]
		| Record<string, unknown>;
	tid: number;
	value: number;
};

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

const getValueCap = (value: number) => {
	if (value < 50) {
		return 0;
	}
	if (value < 60) {
		return 100;
	}
	if (value < 75) {
		return 300;
	}

	return 1000 + (value - 75) * 50;
};

export const getCollegiatePreseasonFreeAgentDemand = (
	p: CollegiateFreeAgentPricingPlayer,
	season: number,
	collegiateMode: boolean,
) => {
	if (!collegiateMode || p.tid !== PLAYER.FREE_AGENT) {
		return p.contract.amount;
	}

	const eligibilityInfo = getCollegiateEligibilityInfo(p, season);
	if (eligibilityInfo.outOfEligibility) {
		return 0;
	}
	if (eligibilityInfo.eligibilityRemaining === 1 && p.value < 60) {
		return 0;
	}

	const valueCap =
		getValueCap(p.value) *
		getEligibilityMultiplier(eligibilityInfo.eligibilityRemaining);
	if (valueCap <= 0) {
		return 0;
	}

	const leverageDiscount =
		p.contract.amount *
		getEligibilityMultiplier(eligibilityInfo.eligibilityRemaining);
	const discountedAmount = Math.min(
		p.contract.amount,
		valueCap,
		leverageDiscount,
	);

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
		if (amount !== p.contract.amount) {
			p.contract.amount = amount;
			await idb.cache.players.put(p);
		}
	}
};

export default applyCollegiatePreseasonFreeAgentDiscounts;
