import {
	getTeamNilPoolLimit,
	projectNextNilPoolLimit,
} from "../../../common/collegiateNilPool.ts";
import {
	getContractAmount,
	getCurrentContract,
} from "../../../common/contracts.ts";
import type { Contract, Player } from "../../../common/types.ts";
import { idb } from "../../db/index.ts";
import { g, helpers, logEvent } from "../../util/index.ts";
import { getOwedContracts } from "../contract/index.ts";
import getPayroll from "./getPayroll.ts";

// Hard cap for a contract that starts in `season`. Uses that season's frozen
// pool when the row exists, otherwise the pool the next season row will freeze.
export const getNilSigningCap = async (tid: number, season: number) => {
	const t = await idb.cache.teams.get(tid);
	if (!t) {
		return 0;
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

type SeasonCharge = {
	p: Player;
	contract: Contract;
	index: number;
};

const seasonCharge = (
	p: Player,
	contract: Contract,
	season: number,
): SeasonCharge | undefined => {
	const index = season - contract.start;
	const amount = contract.amounts[index];
	if (index < 0 || amount === undefined || amount <= 0) {
		return;
	}

	return { p, contract, index };
};

// Cut the smallest deals on `season` until payroll is at or under the NIL pool.
// A single deal larger than the pool is reduced to the pool.
export const enforceNilPoolHardCap = async (season: number) => {
	if (!g.get("collegiateMode")) {
		return;
	}

	const teams = await idb.cache.teams.getAll();
	for (const t of teams) {
		if (t.disabled) {
			continue;
		}

		const teamSeason = await idb.cache.teamSeasons.indexGet(
			"teamSeasonsByTidSeason",
			[t.tid, season],
		);
		if (!teamSeason) {
			continue;
		}

		const limit = getTeamNilPoolLimit(t, teamSeason);
		const payroll = await getPayroll(t.tid, season);
		if (payroll <= limit) {
			continue;
		}

		const charges: SeasonCharge[] = [];
		for (const p of await idb.cache.players.indexGetAll(
			"playersByTid",
			t.tid,
		)) {
			const contract = getCurrentContract(p);
			if (!contract) {
				continue;
			}
			const charge = seasonCharge(p, contract, season);
			if (charge) {
				charges.push(charge);
			}
		}
		for (const { p, contract } of await getOwedContracts(t.tid)) {
			const charge = seasonCharge(p, contract, season);
			if (charge) {
				charges.push(charge);
			}
		}

		charges.sort(
			(a, b) => a.contract.amounts[a.index]! - b.contract.amounts[b.index]!,
		);

		let excess = payroll - limit;
		const dirty = new Set<Player>();
		for (const charge of charges) {
			if (excess <= 0) {
				break;
			}

			const current = charge.contract.amounts[charge.index]!;
			const reduction = Math.min(current, excess);
			charge.contract.amounts[charge.index] = current - reduction;
			excess -= reduction;
			dirty.add(charge.p);
		}

		if (dirty.size === 0) {
			continue;
		}

		await idb.cache.players.putAll([...dirty]);

		const cut = payroll - limit - Math.max(0, excess);
		await logEvent({
			type: "info",
			text: `The ${t.region} ${t.name} NIL pool is a hard cap of ${helpers.formatCurrency(limit / 1000, "M")}, so ${helpers.formatCurrency(cut / 1000, "M")} was cut from the smallest deals.`,
			tids: [t.tid],
			showNotification: t.tid === g.get("userTid"),
			saveToDb: true,
		});
	}
};

// Payroll already charged to `season` for this player, when the new contract
// replaces that charge. Free agents with a contract demand are not in payroll.
export const nilChargeAlreadyOnPayroll = (p: Player, season: number) => {
	const current = getCurrentContract(p);
	if (!current) {
		return 0;
	}

	return getContractAmount(current, season) ?? 0;
};
