import {
	computeExitBuyout,
	generateMediaContractOffers,
	type MediaContractOffer,
} from "../../common/collegiateFinance.ts";
import {
	evaluateConferenceStability,
	evaluateFbsStepDown,
	evaluateFcsPromotion,
	type CollegiateConferencePhaseState,
	type CollegiateConferencePolicy,
	type CollegiateRealignmentHistoryEntry,
	type CollegiateRealignmentPace,
	type CollegiateRealignmentPendingMove,
	type ConferenceStabilityReport,
} from "../../common/collegiateRealignment.ts";
import { isSport } from "../../common/sportFunctions.ts";
import { defineView } from "../util/defineView.ts";
import { g } from "../util/index.ts";
import {
	defaultPolicyForConf,
	loadRealignmentSnapshot,
} from "../core/collegiate/realignment.ts";

export type RealignmentConfRow = ConferenceStabilityReport & {
	abbrev: string;
	cfpPerSchool: number;
	policy: CollegiateConferencePolicy;
	gorStrength: string;
	revenueSplit: string;
	endSeason: number;
};

export type RealignmentSchoolOption = {
	tid: number;
	cid: number;
	region: string;
	name: string;
	abbrev: string;
	tier: "P4" | "G6" | "FCS";
	prestige: number;
	initialPrestige: number;
	alumniWealth: number;
	confName: string;
};

export default defineView({
	id: "realignment",
	load: async () => {
		const enabled = Boolean(g.get("collegiateMode") && isSport("football"));
		if (!enabled) {
			return { enabled: false as const };
		}

		const season = g.get("season");
		const userTid = g.get("userTid");
		const pace: CollegiateRealignmentPace =
			g.get("collegiateRealignmentPace") ?? "realistic";
		const phaseState: CollegiateConferencePhaseState | undefined = g.get(
			"collegiateConferencePhase",
		);
		const snapshot = await loadRealignmentSnapshot(season);
		const confByCid = new Map(snapshot.confs.map((c) => [c.cid, c]));

		const confRows: RealignmentConfRow[] = snapshot.confs.map((conf) => {
			const members = snapshot.schools.filter((s) => s.cid === conf.cid);
			const deal = snapshot.deals.find((d) => d.id === `conf:${conf.cid}`);
			const report = evaluateConferenceStability(conf, members, deal, season);
			const cfpShare = snapshot.cfp?.shares.find(
				(s) => s.id === `conf:${conf.cid}`,
			);
			const cfpPerSchool =
				cfpShare && members.length > 0
					? Math.round(cfpShare.annualPayout / members.length)
					: 0;
			const policy = snapshot.policies[conf.cid] ?? defaultPolicyForConf(conf);
			return {
				...report,
				abbrev: conf.abbrev ?? conf.name.slice(0, 6).toUpperCase(),
				cfpPerSchool,
				policy,
				gorStrength: deal?.gorStrength ?? "standard",
				revenueSplit: deal?.revenueSplit ?? policy.revenueSplit,
				endSeason: deal?.endSeason ?? season,
			};
		});

		const userSchool = snapshot.schools.find((s) => s.tid === userTid);
		const userConf = userSchool
			? confRows.find((c) => c.cid === userSchool.cid)
			: undefined;

		let tvOffers: MediaContractOffer[] = [];
		if (userConf && userConf.name !== "FBS Independents") {
			tvOffers = generateMediaContractOffers(
				userConf.marketValuation,
				userConf.tier,
				userConf.policy.revenueSplit,
			);
		}

		const userDeal = userSchool
			? snapshot.deals.find((d) => d.id === `conf:${userSchool.cid}`)
			: undefined;
		const userBuyout =
			userSchool && userConf
				? computeExitBuyout(userDeal, userConf.memberCount, season + 1)
				: 0;

		const schools: RealignmentSchoolOption[] = snapshot.schools
			.map((s) => ({
				tid: s.tid,
				cid: s.cid,
				region: s.region,
				name: s.name,
				abbrev: s.abbrev,
				tier: s.tier,
				prestige: s.prestige,
				initialPrestige: s.initialPrestige,
				alumniWealth: s.alumniWealth,
				confName: confByCid.get(s.cid)?.name ?? "",
			}))
			.sort((a, b) => b.prestige - a.prestige);

		return {
			enabled: true as const,
			season,
			pace,
			phaseState,
			cfpEndSeason: snapshot.cfp?.endSeason,
			userTid,
			userSchool,
			userConf,
			userBuyout,
			fcsPromotion: userSchool ? evaluateFcsPromotion(userSchool) : undefined,
			fbsStepDown: userSchool ? evaluateFbsStepDown(userSchool) : undefined,
			tvOffers,
			confs: confRows,
			schools,
			pending: snapshot.pending as CollegiateRealignmentPendingMove[],
			history: [
				...snapshot.history,
			].reverse() as CollegiateRealignmentHistoryEntry[],
		};
	},
});
