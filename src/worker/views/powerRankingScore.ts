import type { HeadToHead } from "../../common/types.ts";

export type CollegiateSosTier = "P4" | "G6" | "FCS";

export const COLLEGIATE_TIER_SOS: Record<CollegiateSosTier, number> = {
	P4: 1,
	G6: 0,
	FCS: -1,
};

export const COLLEGIATE_SOS_WEIGHT = 12;

const isCollegiateSosTier = (tier: unknown): tier is CollegiateSosTier =>
	tier === "P4" || tier === "G6" || tier === "FCS";

export const getCollegiateSos = (
	opponentTiers: ReadonlyArray<CollegiateSosTier | undefined>,
): number | undefined => {
	let sum = 0;
	let count = 0;
	for (const tier of opponentTiers) {
		if (!isCollegiateSosTier(tier)) {
			continue;
		}
		sum += COLLEGIATE_TIER_SOS[tier];
		count += 1;
	}
	if (count === 0) {
		return undefined;
	}
	return sum / count;
};

const getGamesPlayed = (record: HeadToHead["regularSeason"][number][number]) =>
	record.won + record.lost + record.tied + record.otl + record.otw;

export const getOpponentTiersFromHeadToHead = (
	tid: number,
	headToHead: HeadToHead,
	tierByTid: ReadonlyMap<number, CollegiateSosTier | undefined>,
): Array<CollegiateSosTier | undefined> => {
	const tiers: Array<CollegiateSosTier | undefined> = [];

	const addOpponent = (
		oppTid: number,
		record: HeadToHead["regularSeason"][number][number],
	) => {
		const games = getGamesPlayed(record);
		const tier = tierByTid.get(oppTid);
		for (let i = 0; i < games; i++) {
			tiers.push(tier);
		}
	};

	const asFirst = headToHead.regularSeason[tid];
	if (asFirst) {
		for (const [oppTid, record] of Object.entries(asFirst)) {
			addOpponent(Number(oppTid), record);
		}
	}

	for (const [tid0, opponents] of Object.entries(headToHead.regularSeason)) {
		const firstTid = Number(tid0);
		if (firstTid >= tid) {
			continue;
		}
		const record = opponents[tid];
		if (record) {
			addOpponent(firstTid, record);
		}
	}

	return tiers;
};

export const getPowerRankingScore = ({
	mov,
	gp,
	numGames,
	ovr,
	winsLastTen,
	collegiateSos,
}: {
	mov: number;
	gp: number;
	numGames: number;
	ovr: number;
	winsLastTen: number;
	collegiateSos?: number;
}): number => {
	let score = (mov * gp) / numGames;
	score += ovr * 0.6 - 30;
	score += -10 + 2 * winsLastTen;
	if (collegiateSos !== undefined && numGames > 0) {
		score += collegiateSos * COLLEGIATE_SOS_WEIGHT * (gp / numGames);
	}
	return score;
};
