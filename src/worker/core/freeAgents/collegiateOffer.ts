import {
	getCollegiateLevelOffer,
	getCollegiatePlayerChartAsk,
	getCollegiatePlayerOvr,
	hasCollegiateFittingBidder,
	type CollegiateMarketSchool,
} from "../../../common/collegiatePortalMarket.ts";
import { getCollegiateProgramProfiles } from "../../../common/collegiateProgramProfile.ts";
import { idb } from "../../db/index.ts";
import { g, helpers } from "../../util/index.ts";
import { getContractStartSeason } from "../../util/getContractStartSeason.ts";
import { getNilSigningCap } from "../team/nilPoolHardCap.ts";
import getPayroll from "../team/getPayroll.ts";
import type { Player } from "../../../common/types.ts";

type SnapshotTeam = {
	tid: number;
	region: string;
	collegiateTier?: "P4" | "G6" | "FCS";
	disabled?: boolean;
};

export const buildCollegiatePortalSnapshot = async (
	teams: readonly SnapshotTeam[],
): Promise<CollegiateMarketSchool[]> => {
	const profiles = getCollegiateProgramProfiles([...teams]);
	const paidSeason = getContractStartSeason();
	const schools: CollegiateMarketSchool[] = [];

	for (const t of teams) {
		if (t.collegiateTier === undefined) {
			continue;
		}
		const rosterCount = (
			await idb.cache.players.indexGetAll("playersByTid", t.tid)
		).length;
		const payroll = await getPayroll(t.tid, paidSeason);
		const cap = await getNilSigningCap(t.tid, paidSeason);
		schools.push({
			tid: t.tid,
			bucket: profiles.get(t.tid)?.programBucket,
			rosterCount,
			nilRoom: cap - payroll,
			disabled: t.disabled,
		});
	}

	return schools;
};

export const noteCollegiateSigning = (
	schools: CollegiateMarketSchool[],
	tid: number,
	amount: number,
) => {
	const school = schools.find((row) => row.tid === tid);
	if (!school) {
		return;
	}
	school.nilRoom -= amount;
	school.rosterCount += 1;
};

export const collegiateOfferForSchool = (
	p: Player,
	school: CollegiateMarketSchool | undefined,
	schools: readonly CollegiateMarketSchool[],
	decayedAsk: number,
	staying = false,
	walkOn = false,
) => {
	const maxContract = g.get("maxContract");
	const ovr = getCollegiatePlayerOvr(p);
	const chartAsk = getCollegiatePlayerChartAsk(
		p,
		g.get("season"),
		g.get("phase"),
		maxContract,
	);
	const fittingBidder =
		school !== undefined &&
		hasCollegiateFittingBidder(
			schools,
			ovr,
			chartAsk,
			maxContract,
			g.get("maxRosterSize"),
			school.tid,
		);

	return helpers.roundContract(
		getCollegiateLevelOffer({
			decayedAsk,
			chartAsk,
			bucket: school?.bucket,
			ovr,
			fittingBidder,
			maxContract,
			staying,
			walkOn,
		}),
	);
};
