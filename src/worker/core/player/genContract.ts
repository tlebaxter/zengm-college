import { g, helpers } from "../../util/index.ts";
import type {
	PlayerContract,
	PlayerWithoutKey,
} from "../../../common/types.ts";
import { isSport } from "../../../common/sportFunctions.ts";
import { last } from "../../../common/utils.ts";
import { realGauss } from "../../../common/random.ts";
import { getCollegiateEligibilityInfo } from "../../../common/collegiateEligibility.ts";
import { getCollegiateMarketAsk } from "../../../common/collegiateNilAsk.ts";

/**
 * Generate a contract for a player.
 *
 * @memberOf core.player
 * @param {Object} ratings Player object. At a minimum, this must have one entry in the ratings array.
 * @param {boolean} randomizeExp If true, then it is assumed that some random amount of years has elapsed since the contract was signed, thus decreasing the expiration date. This is used when generating players in a new league.
 * @return {Object.<string, number>} Object containing two properties with integer values, "amount" with the contract amount in thousands of dollars and "exp" with the contract expiration year.
 */
const genContract = (
	p: PlayerWithoutKey,
	randomizeAmount: boolean = true,
	noLimit: boolean = false,
): PlayerContract => {
	const ratings = last(p.ratings);
	const minAmount = g.get("collegiateMode") ? 0 : g.get("minContract");
	const maxContract = g.get("maxContract");
	let amount: number;

	if (g.get("collegiateMode")) {
		const eligibilityInfo = getCollegiateEligibilityInfo(
			p,
			g.get("season"),
			g.get("phase"),
		);
		amount = getCollegiateMarketAsk({
			ovr: ratings.ovr,
			pos: ratings.pos,
			eligibilityRemaining: eligibilityInfo.outOfEligibility
				? 0
				: eligibilityInfo.eligibilityRemaining,
			maxContract,
		});
	} else {
		let factor = g.get("salaryCapType") === "hard" ? 1.6 : 2;
		let factor2 = 1;

		if (isSport("basketball")) {
			factor *= 1.7;
		}

		if (isSport("football")) {
			if (ratings.pos === "QB") {
				if (p.value >= 75) {
					factor2 *= 1.25;
				} else if (p.value >= 50) {
					factor2 *= 0.75 + ((p.value - 50) * 0.5) / 25;
				}
			} else if (ratings.pos === "K" || ratings.pos === "P") {
				factor *= 0.25;
			}
		}

		if (isSport("baseball")) {
			factor *= 1.4;
		}

		if (isSport("hockey")) {
			factor *= 1.4;
		}

		amount =
			((factor2 * p.value) / 100 - 0.47) * factor * (maxContract - minAmount) +
			minAmount;
	}

	if (randomizeAmount) {
		amount *= helpers.bound(realGauss(1, 0.1), 0, 2); // Randomize
	}

	if (!noLimit) {
		if (amount < minAmount * 1.1) {
			amount = minAmount;
		} else if (amount > maxContract) {
			amount = maxContract;
		}
	} else if (amount < 0) {
		// Well, at least keep it positive
		amount = 0;
	}

	amount = helpers.roundContract(amount);

	return {
		amount,
		exp: g.get("season"),
	};
};

export default genContract;
