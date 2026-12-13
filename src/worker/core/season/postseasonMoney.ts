import {
	FCS_CFP_QUALIFIER_PAYOUT,
	memberShareMultiplier,
	participationKeep,
	postseasonDistributionForConference,
	schoolDealId,
	settleConferenceReceipt,
	type ParticipationEvent,
	type PostseasonDistribution,
	type SettlementDelta,
	type SettlementMember,
} from "../../../common/collegiateFinance.ts";
import type { BowlSelectionState } from "../../../common/types.ts";
import { idb } from "../../db/index.ts";
import { g } from "../../util/index.ts";

export type SettledParticipation = {
	tid: number;
	event: Exclude<ParticipationEvent, "bowl">;
};

export const alreadySettled = (
	selection: BowlSelectionState,
	tid: number,
	event: SettledParticipation["event"],
) =>
	selection.settledParticipation?.some(
		(row) => row.tid === tid && row.event === event,
	) ?? false;

export const markSettled = (
	selection: BowlSelectionState,
	tid: number,
	event: SettledParticipation["event"],
) => {
	selection.settledParticipation = [
		...(selection.settledParticipation ?? []),
		{ tid, event },
	];
};

const seasonRows = async () => {
	const season = g.get("season");
	return idb.cache.teamSeasons.indexGetAll("teamSeasonsBySeasonTid", [
		[season],
		[season, "Z"],
	]);
};

const teamSeasonOf = async (tid: number) => {
	const season = g.get("season");
	return idb.cache.teamSeasons.indexGet("teamSeasonsBySeasonTid", [
		season,
		tid,
	]);
};

type DealContext = {
	solo: boolean;
	fcs: boolean;
	distribution: PostseasonDistribution;
	cid: number;
	region: string;
};

const contextFor = async (tid: number): Promise<DealContext | undefined> => {
	const team = await idb.cache.teams.get(tid);
	const teamSeason = await teamSeasonOf(tid);
	if (!team || !teamSeason) {
		return undefined;
	}
	const conf = g.get("confs").find((row) => row.cid === teamSeason.cid);
	const tier = team.collegiateTier ?? conf?.collegiateTier;
	const region = team.region || teamSeason.region;
	const solo = conf?.name === "FBS Independents";
	const schoolShare = g
		.get("collegiateCfpDeal")
		?.shares.find((share) => share.id === schoolDealId(region));
	let distribution: PostseasonDistribution = "equal";
	if (solo) {
		distribution =
			schoolShare?.distribution ??
			(region === "Notre Dame" ? "performance" : "equal");
	} else if (tier !== "FCS") {
		const policy = g.get("collegiateConferencePolicies")?.[teamSeason.cid];
		distribution =
			policy?.postseasonDistribution ??
			postseasonDistributionForConference(conf?.name ?? "");
	}
	return {
		solo,
		fcs: tier === "FCS",
		distribution,
		cid: teamSeason.cid,
		region,
	};
};

const membersFor = async (
	ctx: DealContext,
	participantTid: number,
): Promise<SettlementMember[]> => {
	const season = g.get("season");
	const rows = await seasonRows();
	const group = ctx.solo
		? rows.filter((row) => row.tid === participantTid)
		: rows.filter((row) => row.cid === ctx.cid);
	const deal = (g.get("collegiateMediaDeals") ?? []).find(
		(row) => row.id === `conf:${ctx.cid}`,
	);
	return group.map((row) => ({
		tid: row.tid,
		weight: ctx.solo ? 1 : memberShareMultiplier(deal, row.tid, season),
		postedCfp: row.revenues.cfp ?? 0,
	}));
};

const applyDeltas = async (deltas: readonly SettlementDelta[]) => {
	for (const delta of deltas) {
		if (delta.bowl === 0 && delta.cfp === 0) {
			continue;
		}
		const teamSeason = await teamSeasonOf(delta.tid);
		if (!teamSeason) {
			continue;
		}
		teamSeason.cash += delta.bowl + delta.cfp;
		if (delta.bowl !== 0) {
			teamSeason.revenues.bowl = (teamSeason.revenues.bowl ?? 0) + delta.bowl;
		}
		if (delta.cfp !== 0) {
			teamSeason.revenues.cfp = (teamSeason.revenues.cfp ?? 0) + delta.cfp;
		}
		await idb.cache.teamSeasons.put(teamSeason);
	}
};

const creditSchool = async (
	tid: number,
	amount: number,
	line: "bowl" | "cfp",
) => {
	if (amount === 0) {
		return;
	}
	const teamSeason = await teamSeasonOf(tid);
	if (!teamSeason) {
		return;
	}
	teamSeason.cash += amount;
	if (line === "bowl") {
		teamSeason.revenues.bowl = (teamSeason.revenues.bowl ?? 0) + amount;
	} else {
		teamSeason.revenues.cfp = (teamSeason.revenues.cfp ?? 0) + amount;
	}
	await idb.cache.teamSeasons.put(teamSeason);
};

/**
 * Pool one bowl payout or round bonus. A solo independent is paid their capped
 * keep directly. A conference reallocates: the keep comes out of the receipt,
 * and any shortfall comes out of CFP money already posted.
 */
export const settleParticipation = async (
	tid: number,
	event: ParticipationEvent,
	receipt = 0,
) => {
	const ctx = await contextFor(tid);
	if (!ctx) {
		return;
	}
	if (ctx.fcs) {
		if (event === "bid") {
			await creditSchool(tid, FCS_CFP_QUALIFIER_PAYOUT, "cfp");
		}
		return;
	}
	const teamSeason = await teamSeasonOf(tid);
	const keep = participationKeep({
		distribution: ctx.distribution,
		event,
		bowlPayout: receipt,
		solo: ctx.solo,
		alreadyKept: teamSeason?.revenues.bowl ?? 0,
	});
	if (ctx.solo) {
		await creditSchool(tid, keep, "bowl");
		return;
	}
	if (keep === 0 && receipt === 0) {
		return;
	}
	const members = await membersFor(ctx, tid);
	const deltas = settleConferenceReceipt({
		members,
		receipt,
		participantTid: tid,
		keep,
		weightedSplit: ctx.distribution === "equal",
	});
	await applyDeltas(deltas);
};

/**
 * Campus playoff gate. The host does not keep it. A real conference splits it.
 * A solo independent has no teammates, so the gate is not paid back to them.
 */
export const settleCampusGate = async (hostTid: number, gate: number) => {
	if (gate <= 0) {
		return;
	}
	const ctx = await contextFor(hostTid);
	if (!ctx || ctx.solo) {
		return;
	}
	const members = await membersFor(ctx, hostTid);
	const deltas = settleConferenceReceipt({
		members,
		receipt: gate,
		keep: 0,
		weightedSplit: ctx.distribution === "equal",
	});
	await applyDeltas(deltas);
};
