import { PHASE, PLAYER } from "../../../common/constants.ts";
import type { Negotiation, FlatContractInfo } from "../../../common/types.ts";
import { last, range } from "../../../common/utils.ts";
import {
	getCollegiateContractStartSeason,
	getCollegiateEligibilityInfo,
	getCollegiatePortalMaxContractExp,
	getCollegiatePreferredContractExp,
} from "../../../common/collegiateEligibility.ts";
import {
	getCollegiateMarketAsk,
	getCollegiateNilContractLengthMultiplier,
} from "../../../common/collegiateNilAsk.ts";
import { idb } from "../../db/index.ts";
import g from "../../util/g.ts";
import helpers from "../../util/helpers.ts";
import { getContractStartSeason } from "../../util/getContractStartSeason.ts";
import accept from "./accept.ts";

export const generateContractOptions = async (
	negotiation: Negotiation,
	contract: FlatContractInfo,
	ovr: number,
) => {
	let growthFactor = 0.15;

	// Modulate contract amounts based on last digit of ovr (add some deterministic noise)
	growthFactor += (ovr % 10) * 0.01 - 0.05;
	const startSeason = getContractStartSeason();
	let found: number | undefined;

	let minExp: number | undefined;
	let maxExp: number | undefined;
	let chartThousands = 0;
	let portalWalkOnDemand = false;
	if (g.get("collegiateMode")) {
		const p = await idb.cache.players.get(negotiation.pid);
		if (!p) {
			return [];
		}

		portalWalkOnDemand =
			g.get("phase") === PHASE.FREE_AGENCY &&
			!negotiation.resigning &&
			p.tid === PLAYER.FREE_AGENT &&
			p.contractDemand?.amount === 0;

		minExp = getCollegiateContractStartSeason(g.get("season"), g.get("phase"));
		maxExp = getCollegiatePortalMaxContractExp(
			p,
			g.get("season"),
			g.get("phase"),
		);
		if (maxExp === undefined) {
			return [];
		}
		if (__SPORT === "football") {
			const ratings = last(p.ratings);
			chartThousands = getCollegiateMarketAsk({
				ovr: ratings.ovr,
				pos: ratings.pos,
				eligibilityRemaining: getCollegiateEligibilityInfo(
					p,
					g.get("season"),
					g.get("phase"),
				).eligibilityRemaining,
				maxContract: g.get("maxContract"),
			});
		}
	}
	// A stored $0 portal ask is only the one-year walk-on. The chart price is not
	// offered beside it.
	const askAmount = portalWalkOnDemand ? 0 : contract.amount;
	const paidWalkOnMenu =
		__SPORT === "football" &&
		g.get("collegiateMode") &&
		!portalWalkOnDemand &&
		askAmount === 0 &&
		chartThousands > 0;

	const allowedLengths = range(
		g.get("minContractLength"),
		g.get("maxContractLength") + 1,
	).filter((contractLength) => {
		const contractExp = startSeason + contractLength - 1;
		return (
			(minExp === undefined || contractExp >= minExp) &&
			(maxExp === undefined || contractExp <= maxExp) &&
			!(
				g.get("collegiateMode") &&
				askAmount === 0 &&
				contractLength > 1 &&
				!paidWalkOnMenu
			)
		);
	});
	if (allowedLengths.length === 0) {
		return [];
	}

	const contractOptions: {
		exp: number;
		years: number;
		amount: number;
		smallestAmount: boolean;
		disabledReason?: string;
	}[] = allowedLengths.map((contractLength, i) => {
		return {
			exp: startSeason + contractLength - 1,
			years: contractLength,
			amount: 0,
			smallestAmount: false,
		};
	});

	if (g.get("collegiateMode")) {
		const preferredExp = getCollegiatePreferredContractExp(
			g.get("season"),
			g.get("phase"),
		);
		found = contractOptions.findIndex(
			(contractOption) => contractOption.exp === preferredExp,
		);
		if (found < 0) {
			found = 0;
		}
	} else {
		for (const [i, contractOption] of contractOptions.entries()) {
			if (contractOption.exp === contract.exp) {
				contractOption.amount = contract.amount;
				contractOption.smallestAmount = true;
				found = i;
				break;
			}
		}
	}

	if (found === undefined) {
		contractOptions[0]!.amount = askAmount;
		contractOptions[0]!.smallestAmount = true;
		found = 0;
	} else if (g.get("collegiateMode")) {
		for (const contractOption of contractOptions) {
			contractOption.smallestAmount = false;
		}
		contractOptions[found]!.amount = askAmount;
		contractOptions[found]!.smallestAmount = true;
	}

	// From the desired contract, ask for more money for less or more years
	for (const [i, contractOption] of contractOptions.entries()) {
		const factor = g.get("collegiateMode")
			? getCollegiateNilContractLengthMultiplier(contractOption.years)
			: 1 + Math.abs(found - i) * growthFactor;
		contractOption.amount = contractOptions[found]!.amount * factor;
		contractOption.amount =
			helpers.roundContract(contractOption.amount * 1000) / 1000;
	}

	if (paidWalkOnMenu) {
		const priced = (years: number) =>
			helpers.roundContract(
				chartThousands * getCollegiateNilContractLengthMultiplier(years),
			) / 1000;
		const oneYear = contractOptions.find((option) => option.years === 1);
		if (oneYear) {
			oneYear.amount = 0;
			oneYear.smallestAmount = true;
			const paidOneYear = priced(1);
			if (paidOneYear > 0) {
				contractOptions.splice(contractOptions.indexOf(oneYear) + 1, 0, {
					exp: oneYear.exp,
					years: 1,
					amount: paidOneYear,
					smallestAmount: false,
				});
			}
		}
		for (const option of contractOptions) {
			if (option.years > 1) {
				option.amount = priced(option.years);
				option.smallestAmount = false;
			}
		}
	}

	const possible = contractOptions
		.filter((contractOption) => {
			if (contractOption.smallestAmount) {
				return true;
			}

			if (
				g.get("challengeNoFreeAgents") &&
				g.get("phase") !== PHASE.RESIGN_PLAYERS &&
				contractOption.amount * 1000 > g.get("minContract")
			) {
				return false;
			}

			return contractOption.amount * 1000 <= g.get("maxContract");
		})
		.filter(
			(contractOption) =>
				!(
					g.get("collegiateMode") &&
					Math.round(contractOption.amount * 1000) === 0 &&
					contractOption.years > 1
				),
		);

	for (const row of possible) {
		const disabledReason = await accept({
			negotiation,
			amount: Math.round(row.amount * 1000),
			exp: row.exp,
			dryRun: true,
		});
		if (typeof disabledReason === "string") {
			row.disabledReason = disabledReason;
		}
	}

	return possible;
};
