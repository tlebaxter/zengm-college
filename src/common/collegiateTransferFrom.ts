import { PLAYER } from "./constants.ts";
import type { PlayerWithoutKey } from "./types.ts";

type TransferPlayer = Pick<
	PlayerWithoutKey,
	"stats" | "transactions" | "collegiatePortalFromTid"
>;

export const setCollegiatePortalFromTid = (
	p: Pick<PlayerWithoutKey, "tid" | "collegiatePortalFromTid">,
) => {
	if (p.tid >= 0) {
		p.collegiatePortalFromTid = p.tid;
	}
};

export const clearCollegiatePortalFromTid = (
	p: Pick<PlayerWithoutKey, "collegiatePortalFromTid">,
) => {
	delete p.collegiatePortalFromTid;
};

export const getCollegiateTransferFromTid = (
	p: TransferPlayer,
	destinationTid: number,
	options?: {
		transactionFromTid?: number;
		transactionSeason?: number;
	},
) => {
	const portalFromTid = p.collegiatePortalFromTid;
	if (
		portalFromTid !== undefined &&
		portalFromTid >= 0 &&
		portalFromTid !== destinationTid
	) {
		return portalFromTid;
	}

	const transactions = p.transactions ?? [];
	for (let i = transactions.length - 1; i >= 0; i--) {
		const transaction = transactions[i]!;
		if (
			transaction.type === "freeAgent" &&
			transaction.tid >= 0 &&
			transaction.tid !== destinationTid
		) {
			return transaction.tid;
		}
	}

	const stats = p.stats ?? [];
	for (let i = stats.length - 1; i >= 0; i--) {
		const row = stats[i]!;
		if (
			row.tid >= 0 &&
			row.tid !== destinationTid &&
			row.tid !== PLAYER.TOT &&
			(options?.transactionSeason === undefined ||
				row.season <= options.transactionSeason)
		) {
			return row.tid;
		}
	}

	if (
		options?.transactionFromTid !== undefined &&
		options.transactionFromTid >= 0 &&
		options.transactionFromTid !== destinationTid
	) {
		return options.transactionFromTid;
	}
};

export const getCollegiateSigningTidForSeason = (
	p: Pick<PlayerWithoutKey, "transactions">,
	season: number,
) => {
	const transactions = p.transactions ?? [];
	let tid: number | undefined;
	for (const transaction of transactions) {
		if (
			transaction.type === "freeAgent" &&
			transaction.tid >= 0 &&
			transaction.season === season
		) {
			tid = transaction.tid;
		}
	}
	return tid;
};
