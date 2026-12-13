import {
	getTeamNilPoolLimit,
	projectNextNilPoolLimit,
} from "../../../common/collegiateNilPool.ts";
import {
	getContractAmount,
	getCurrentContract,
} from "../../../common/contracts.ts";
import type { Player } from "../../../common/types.ts";
import { idb } from "../../db/index.ts";

// Hard cap for a contract that starts in `season`. Uses that season's frozen
// pool when the row exists, otherwise the pool the next season row will freeze.
export const getNilSigningCap = async (tid: number, season: number) => {
	const t = await idb.cache.teams.get(tid);
	if (!t) {
		return 0;
	}

	// A missing or non-finite budget falls through to the season row. NaN is a
	// number, and using it as the cap turns every paid signing into NaN.
	if (typeof t.budget.nil === "number" && Number.isFinite(t.budget.nil)) {
		return t.budget.nil;
	}

	const teamSeason = await idb.cache.teamSeasons.indexGet(
		"teamSeasonsByTidSeason",
		[tid, season],
	);
	if (teamSeason) {
		return getTeamNilPoolLimit(t, teamSeason);
	}

	const previousSeason = await idb.cache.teamSeasons.indexGet(
		"teamSeasonsByTidSeason",
		[tid, season - 1],
	);
	return projectNextNilPoolLimit(t, previousSeason);
};

export const capNilOffer = (amount: number, payroll: number, limit: number) => {
	const room = limit - payroll;
	if (amount <= room) {
		return amount;
	}

	return Math.max(0, room);
};

// Donations include the NIL pool. The roster budget is the only signing
// limit, and it is applied when an offer is signed.
export const enforceNilPoolHardCap = async (_season: number) => {};

// Payroll already charged to `season` for this player, when the new contract
// replaces that charge. Free agents with a contract demand are not in payroll.
export const nilChargeAlreadyOnPayroll = (p: Player, season: number) => {
	const current = getCurrentContract(p);
	if (!current) {
		return 0;
	}

	return getContractAmount(current, season) ?? 0;
};
