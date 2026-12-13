import {
	CFP_CHAMPIONSHIP_PAYOUT,
	CFP_FIELD_PAYOUT,
	CFP_QUARTERFINAL_PAYOUT,
	CFP_SEMIFINAL_PAYOUT,
} from "./collegiateBowls2026.ts";
import { COLLEGIATE_GEO_MAP } from "./collegeTeamGeo.ts";
import { haversineMiles } from "./haversine.ts";

export type CollegiateTier = "P4" | "G6" | "FCS";

export type MediaRevenueSplit = "equal" | "performance" | "brand";
export type GorStrength = "low" | "standard" | "ironclad";
export type BroadcastTimeZone = "ET" | "CT" | "MT" | "PT";

export type MemberShareOverride = {
	tid: number;
	/** Share multiplier in [0, 1], e.g. 0 for SMU revenue waiver, 0.5 for ramp-in. */
	shareFactor: number;
	startSeason: number;
	/** Last season (inclusive) this override applies. */
	untilSeason: number;
	/** Optional annual step-up after startSeason (e.g. 0.25/yr). */
	annualStep?: number;
};

const SERVICE_ACADEMIES = new Set(["Air Force", "Army", "Navy"]);

export const isFederalSupportSchool = (region: string) =>
	SERVICE_ACADEMIES.has(region);

export type MediaDeal = {
	id: string;
	annualPayout: number;
	startSeason: number;
	endSeason: number;
	kind: "conference" | "school";
	tier: CollegiateTier;
	gorStrength?: GorStrength;
	revenueSplit?: MediaRevenueSplit;
	proRata?: boolean;
	memberOverrides?: MemberShareOverride[];
};

/** How a conference turns bowl receipts, campus gates, and CFP rounds into school checks. */
export type PostseasonDistribution = "equal" | "hybrid" | "performance";

export type ParticipationEvent =
	| "bowl"
	| "bid"
	| "first"
	| "quarterfinal"
	| "semifinal"
	| "championship";

/** Notre Dame's negotiated base. The $6M bid bonus is paid only in a season they make the field. */
export const NOTRE_DAME_CFP_BASE = 12_000;
/** Cap on a one-school deal's participation bonus. A solo school has no teammates to tax. */
export const INDEPENDENT_PARTICIPATION_CAP = 6_000;
/** One-season check for an FCS team that makes the CFP, matching a new Group of 6 share. */
export const FCS_CFP_QUALIFIER_PAYOUT = 2_000;

export const HYBRID_ROUND_PAY: Record<
	Exclude<ParticipationEvent, "bowl" | "bid">,
	number
> = {
	first: 3_000,
	quarterfinal: 3_500,
	semifinal: 3_750,
	championship: 4_000,
};

export type CfpShare = {
	id: string;
	annualPayout: number;
	/** Set on a P4 independent's school share. Conferences use their policy instead. */
	distribution?: PostseasonDistribution;
};

export type CfpDeal = {
	startSeason: number;
	endSeason: number;
	pot: number;
	shares: CfpShare[];
};

export type SliderKey = "coaching" | "scouting" | "health" | "facilities";

const bound = (value: number, min: number, max: number) =>
	Math.max(min, Math.min(max, value));

const IVY = new Set([
	"Harvard",
	"Yale",
	"Princeton",
	"Dartmouth",
	"Penn",
	"Cornell",
	"Columbia",
	"Brown",
]);

const MEDIA_PER_SCHOOL: Record<string, number> = {
	SEC: 75_000,
	"Big Ten": 90_000,
	ACC: 45_000,
	"Big 12": 42_000,
	American: 9_000,
	"Pac-12": 8_000,
	"Mountain West": 5_000,
	"Sun Belt": 3_000,
	MAC: 2_000,
	"C-USA": 1_500,
	"Missouri Valley": 800,
	"Big Sky": 700,
	CAA: 600,
	"Ivy League": 500,
	SoCon: 500,
	Southland: 400,
	SWAC: 400,
	"Patriot League": 500,
	"Pioneer League": 300,
	Northeast: 400,
	"Big South-OVC": 400,
	UAC: 400,
	MEAC: 300,
};

const CFP_PER_SCHOOL: Record<string, number> = {
	SEC: 20_000,
	"Big Ten": 22_000,
	ACC: 12_000,
	"Big 12": 10_000,
	American: 4_000,
	"Pac-12": 2_500,
	"Mountain West": 2_500,
	"Sun Belt": 2_000,
	MAC: 1_500,
	"C-USA": 1_500,
};

const SLIDER_BANDS: Record<
	SliderKey,
	Record<CollegiateTier, [number, number]>
> = {
	coaching: { P4: [12_000, 30_000], G6: [3_000, 8_000], FCS: [1_000, 3_000] },
	scouting: { P4: [500, 4_000], G6: [200, 1_500], FCS: [50, 500] },
	health: { P4: [800, 3_500], G6: [300, 1_200], FCS: [100, 500] },
	facilities: { P4: [4_000, 20_000], G6: [1_000, 6_000], FCS: [300, 2_000] },
};

const DEFAULT_SLIDER: Record<SliderKey, Record<CollegiateTier, number>> = {
	coaching: { P4: 72, G6: 48, FCS: 28 },
	scouting: { P4: 68, G6: 42, FCS: 24 },
	health: { P4: 55, G6: 40, FCS: 30 },
	facilities: { P4: 64, G6: 40, FCS: 26 },
};

export const SEAT_COST_THOUSANDS = 15;
export const FEDERAL_SUPPORT = 15_000;

export const alumniFloorMillions = (tier: CollegiateTier, prestige: number) => {
	const base = tier === "P4" ? 1.5 : tier === "G6" ? 0.8 : 0.4;
	const span = tier === "P4" ? 2 : tier === "G6" ? 1 : 0.5;
	return base + ((prestige - 50) / 50) * span;
};

export const effectivePop = (
	metro: number,
	tier: CollegiateTier,
	prestige: number,
) => Math.max(metro, alumniFloorMillions(tier, prestige));

export const initialHype = (prestige: number) =>
	bound(prestige / 100, 0.05, 0.95);

export const hypeTargetFromRank = (
	rank: number,
	count: number,
	prestige: number,
) => {
	const span = count <= 1 ? 0 : (rank - 1) / (count - 1);
	const fromRank = 0.95 - span * 0.8;
	return bound(Math.max(fromRank, prestige / 100), 0, 1);
};

export const stepHype = (current: number, target: number) =>
	bound(current + bound(target - current, -0.04, 0.04), 0, 1);

export const blendHypeToPrestige = (hype: number, prestige: number) =>
	bound(0.5 * hype + 0.5 * (prestige / 100), 0, 1);

const marketFactor = (pop: number) =>
	Math.min(1, Math.log10(Math.max(pop, 0.2) + 1) / 1.3);

export const collegiateTicketPrice = (
	tier: CollegiateTier,
	hype: number,
	pop: number,
) => {
	const base = tier === "P4" ? 70 : tier === "G6" ? 32 : 18;
	const price =
		base * (0.75 + bound(hype, 0, 1) * 0.7) * (0.85 + marketFactor(pop) * 0.25);
	return Math.round(price * 100) / 100;
};

export const collegiateFill = (
	tier: CollegiateTier,
	hype: number,
	pop: number,
	prestige: number,
) => {
	const raw =
		0.25 +
		0.45 * bound(hype, 0, 1) +
		0.2 * bound(prestige / 100, 0, 1) +
		0.15 * marketFactor(pop);
	const cap = tier === "FCS" ? 0.92 : 0.98;
	return bound(raw, 0.2, cap);
};

export const projectedTicketRevenue = (
	capacity: number,
	fill: number,
	price: number,
	homeGames: number,
) => Math.round((capacity * fill * price * homeGames) / 1000);

export const sliderAnnualCost = (
	tier: CollegiateTier,
	level: number,
	key: SliderKey,
) => {
	const [min, max] = SLIDER_BANDS[key][tier];
	const t = (bound(Math.round(level), 1, 100) - 1) / 99;
	return Math.round(min + t * (max - min));
};

export const defaultSliderLevel = (tier: CollegiateTier, key: SliderKey) =>
	DEFAULT_SLIDER[key][tier];

export const scholarshipExpense = (tier: CollegiateTier, region: string) => {
	if (IVY.has(region) || isFederalSupportSchool(region)) {
		return 0;
	}
	if (tier === "FCS") {
		return 2_800;
	}
	if (tier === "G6") {
		return 4_500;
	}
	return 6_000;
};

export const donationRevenue = (
	tier: CollegiateTier,
	alumniWealth: number,
	prestige: number,
	boosterStrength: number,
) => {
	const base = tier === "P4" ? 28_000 : tier === "G6" ? 7_000 : 2_500;
	const alumni = 0.7 + (bound(alumniWealth, 0, 100) / 100) * 0.8;
	const brand = 0.75 + bound(prestige, 0, 100) / 200;
	const spike = 1 + bound(boosterStrength, 0, 100) / 250;
	return Math.round(base * alumni * brand * spike);
};

export const otherSportsExpense = (
	tier: CollegiateTier,
	media: number,
	cfp: number,
) => {
	const base = tier === "P4" ? 40_000 : tier === "G6" ? 8_000 : 3_000;
	return Math.round(base + 0.35 * (media + cfp));
};

export const operatingFloor = (tier: CollegiateTier) =>
	tier === "P4" ? 8_000 : tier === "G6" ? 18_000 : 10_000;

export const subsidyFor = (tier: CollegiateTier, earnedOps: number) =>
	Math.max(0, operatingFloor(tier) - earnedOps);

export const startingCash = (tier: CollegiateTier, prestige: number) => {
	const t = bound((prestige - 40) / 50, 0, 1);
	if (tier === "P4") {
		return Math.round(40_000 + t * 40_000);
	}
	if (tier === "G6") {
		return Math.round(8_000 + t * 12_000);
	}
	return Math.round(2_000 + t * 6_000);
};

export const debtService = (principal: number) => Math.round(principal * 0.08);

export const termLength = (min: number, max: number, roll: number) => {
	const span = max - min + 1;
	const index = Math.min(span - 1, Math.max(0, Math.floor(roll * span)));
	return min + index;
};

export const mediaTermBounds = (tier: CollegiateTier): [number, number] => {
	if (tier === "P4") {
		return [7, 12];
	}
	if (tier === "G6") {
		return [4, 8];
	}
	return [3, 6];
};

export const CFP_TERM_BOUNDS: [number, number] = [5, 8];

export const renewAmount = (current: number, index: number) => {
	const factor = 0.75 + 0.5 * bound(index, 0, 1);
	return Math.max(1, Math.round(current * factor));
};

export const performanceIndexFromRank = (rank: number, count: number) => {
	if (count <= 1) {
		return 0.5;
	}
	return 1 - (rank - 1) / (count - 1);
};

export const reweightPot = (
	shares: CfpShare[],
	indexById: Record<string, number>,
) => {
	const pot = shares.reduce((sum, share) => sum + share.annualPayout, 0);
	if (pot <= 0 || shares.length === 0) {
		return shares.map((share) => ({ ...share }));
	}
	const grown = shares.map((share) => {
		const index = bound(indexById[share.id] ?? 0.5, 0, 1);
		return share.annualPayout * (0.75 + 0.5 * index);
	});
	const grownSum = grown.reduce((sum, value) => sum + value, 0);
	return shares.map((share, i) => ({
		...share,
		annualPayout: Math.round((grown[i]! * pot) / grownSum),
	}));
};

export const conferenceMediaPerSchool = (
	name: string,
	tier: CollegiateTier,
) => {
	const listed = MEDIA_PER_SCHOOL[name];
	if (listed !== undefined) {
		return listed;
	}
	if (tier === "FCS") {
		return 500;
	}
	if (tier === "G6") {
		return 2_000;
	}
	return 40_000;
};

export const schoolMediaOverride = (region: string) => {
	if (region === "Notre Dame") {
		return 50_000;
	}
	if (region === "UConn") {
		return 2_000;
	}
	return undefined;
};

const conferenceId = (cid: number) => `conf:${cid}`;
export const schoolDealId = (region: string) => `school:${region}`;

export const buildMediaDeals = ({
	confs,
	memberCounts,
	season,
	roll,
}: {
	confs: { cid: number; name: string; collegiateTier?: CollegiateTier }[];
	memberCounts: Map<number, number>;
	season: number;
	roll: (id: string) => number;
}): MediaDeal[] => {
	const deals: MediaDeal[] = [];
	for (const conf of confs) {
		if (conf.name === "FBS Independents") {
			continue;
		}
		const tier = conf.collegiateTier ?? "G6";
		const members = memberCounts.get(conf.cid) ?? 0;
		if (members <= 0) {
			continue;
		}
		const [min, max] = mediaTermBounds(tier);
		const length = termLength(min, max, roll(conferenceId(conf.cid)));
		deals.push({
			id: conferenceId(conf.cid),
			annualPayout: conferenceMediaPerSchool(conf.name, tier) * members,
			startSeason: season,
			endSeason: season + length - 1,
			kind: "conference",
			tier,
		});
	}
	return deals;
};

export const buildSchoolMediaDeals = ({
	schools,
	season,
	roll,
}: {
	schools: { region: string; collegiateTier?: CollegiateTier; cid: number }[];
	season: number;
	roll: (id: string) => number;
}): MediaDeal[] => {
	const deals: MediaDeal[] = [];
	for (const school of schools) {
		const override = schoolMediaOverride(school.region);
		if (override === undefined || isFederalSupportSchool(school.region)) {
			continue;
		}
		const tier = school.collegiateTier ?? "G6";
		const [min, max] = mediaTermBounds(tier);
		const length = termLength(min, max, roll(schoolDealId(school.region)));
		deals.push({
			id: schoolDealId(school.region),
			annualPayout: override,
			startSeason: season,
			endSeason: season + length - 1,
			kind: "school",
			tier,
		});
	}
	return deals;
};

export const memberShareMultiplier = (
	deal: Pick<MediaDeal, "memberOverrides"> | undefined,
	tid: number | undefined,
	season: number | undefined,
): number => {
	if (!deal?.memberOverrides || tid === undefined || season === undefined) {
		return 1;
	}
	const override = deal.memberOverrides.find(
		(row) =>
			row.tid === tid && season >= row.startSeason && season <= row.untilSeason,
	);
	if (!override) {
		return 1;
	}
	const elapsed = Math.max(0, season - override.startSeason);
	const stepped = override.shareFactor + elapsed * (override.annualStep ?? 0);
	return bound(stepped, 0, 1);
};

export type DistributionOptions = {
	tid?: number;
	season?: number;
	memberTids?: readonly number[];
	weightsByTid?: ReadonlyMap<number, number>;
};

const conferenceMemberPayout = (
	annualPayout: number,
	deal: Pick<MediaDeal, "memberOverrides" | "revenueSplit"> | undefined,
	memberCount: number,
	options?: DistributionOptions,
): number => {
	if (memberCount <= 0 || annualPayout <= 0) {
		return 0;
	}
	const tid = options?.tid;
	const season = options?.season;
	const selfMult = memberShareMultiplier(deal, tid, season);
	if (selfMult <= 0) {
		return 0;
	}
	if (
		!options?.memberTids ||
		options.memberTids.length === 0 ||
		tid === undefined
	) {
		return (annualPayout / memberCount) * selfMult;
	}

	const split = deal?.revenueSplit ?? "equal";
	const rawWeights = options.memberTids.map((memberTid) => {
		const mult = memberShareMultiplier(deal, memberTid, season);
		if (mult <= 0) {
			return 0;
		}
		if (split === "equal" || !options.weightsByTid) {
			return mult;
		}
		const baseWeight = Math.max(0.25, options.weightsByTid.get(memberTid) ?? 1);
		return mult * baseWeight;
	});
	const totalWeight = rawWeights.reduce((sum, w) => sum + w, 0);
	if (totalWeight <= 0) {
		return 0;
	}
	const selfIndex = options.memberTids.indexOf(tid);
	const selfWeight = selfIndex >= 0 ? rawWeights[selfIndex]! : selfMult;
	return Math.round((annualPayout * selfWeight) / totalWeight);
};

export const mediaForSchool = (
	deals: readonly MediaDeal[],
	cid: number,
	region: string,
	memberCount: number,
	options?: DistributionOptions,
) => {
	const school = deals.find((deal) => deal.id === schoolDealId(region));
	if (school) {
		return school.annualPayout;
	}
	const conf = deals.find((deal) => deal.id === conferenceId(cid));
	if (!conf || memberCount <= 0) {
		return 0;
	}
	return conferenceMemberPayout(conf.annualPayout, conf, memberCount, options);
};

export const cfpPerSchoolAmount = (
	name: string,
	tier: CollegiateTier | undefined,
) => {
	if (tier === "FCS" || tier === undefined) {
		return 0;
	}
	return CFP_PER_SCHOOL[name] ?? (tier === "P4" ? 8_000 : 1_500);
};

export const buildCfpDeal = ({
	confs,
	memberCounts,
	schools,
	season,
	roll,
}: {
	confs: { cid: number; name: string; collegiateTier?: CollegiateTier }[];
	memberCounts: Map<number, number>;
	schools: { region: string; collegiateTier?: CollegiateTier }[];
	season: number;
	roll: number;
}): CfpDeal => {
	const shares: CfpShare[] = [];
	for (const conf of confs) {
		if (conf.collegiateTier === "FCS" || conf.name === "FBS Independents") {
			continue;
		}
		const members = memberCounts.get(conf.cid) ?? 0;
		if (members <= 0) {
			continue;
		}
		shares.push({
			id: conferenceId(conf.cid),
			annualPayout:
				cfpPerSchoolAmount(conf.name, conf.collegiateTier) * members,
		});
	}
	for (const school of schools) {
		if (school.region === "Notre Dame") {
			shares.push({
				id: schoolDealId(school.region),
				annualPayout: NOTRE_DAME_CFP_BASE,
				distribution: "performance",
			});
		} else if (school.region === "UConn") {
			shares.push({ id: schoolDealId(school.region), annualPayout: 1_000 });
		}
	}
	const length = termLength(CFP_TERM_BOUNDS[0], CFP_TERM_BOUNDS[1], roll);
	const pot = shares.reduce((sum, share) => sum + share.annualPayout, 0);
	return {
		startSeason: season,
		endSeason: season + length - 1,
		pot,
		shares,
	};
};

export const cfpForSchool = (
	deal: CfpDeal | undefined,
	cid: number,
	region: string,
	memberCount: number,
	options?: DistributionOptions & {
		confMediaDeal?: Pick<MediaDeal, "memberOverrides" | "revenueSplit">;
	},
) => {
	if (!deal) {
		return 0;
	}
	const school = deal.shares.find((share) => share.id === schoolDealId(region));
	if (school) {
		return school.annualPayout;
	}
	const conf = deal.shares.find((share) => share.id === conferenceId(cid));
	if (!conf || memberCount <= 0) {
		return 0;
	}
	return conferenceMemberPayout(
		conf.annualPayout,
		options?.confMediaDeal,
		memberCount,
		options,
	);
};

export const collegiateMoneyDelta = (profit: number, tier: CollegiateTier) => {
	const scale = tier === "P4" ? 25_000 : tier === "G6" ? 8_000 : 4_000;
	return bound(profit / scale, -1.5, 1.5);
};

/** CPU roster spend. `nilFunding` is the NIL pool, not combined donations. */
export const cpuNilBudget = (
	nilFunding: number,
	projectedProfitAtFunding: number,
) => {
	if (projectedProfitAtFunding >= 0) {
		return Math.round(nilFunding);
	}
	return Math.max(0, Math.round(nilFunding + projectedProfitAtFunding));
};

export type LedgerSnapshot = {
	conferenceTv: number;
	cfp: number;
	tickets: number;
	donations: number;
	nilFunding: number;
	subsidy: number;
	federal: number;
	sponsor: number;
	merch: number;
	bowl: number;
	premium?: number;
	concession?: number;
	parking?: number;
	salary: number;
	coaching: number;
	scouting: number;
	health: number;
	facilities: number;
	scholarships: number;
	otherSports: number;
	debtService: number;
	stadiumUpkeep?: number;
	stadiumDebt?: number;
	stadiumRent?: number;
};

export const ledgerRevenue = (row: LedgerSnapshot) =>
	row.conferenceTv +
	row.cfp +
	row.tickets +
	row.donations +
	row.nilFunding +
	row.subsidy +
	row.federal +
	row.sponsor +
	row.merch +
	row.bowl +
	(row.premium ?? 0) +
	(row.concession ?? 0) +
	(row.parking ?? 0);

export const ledgerExpenses = (row: LedgerSnapshot) =>
	row.salary +
	row.coaching +
	row.scouting +
	row.health +
	row.facilities +
	row.scholarships +
	row.otherSports +
	row.debtService +
	(row.stadiumUpkeep ?? 0) +
	(row.stadiumDebt ?? 0) +
	(row.stadiumRent ?? 0);

export const ledgerProfit = (row: LedgerSnapshot) =>
	ledgerRevenue(row) - ledgerExpenses(row);

export const breakEvenNil = (row: LedgerSnapshot) =>
	row.salary + ledgerProfit(row);

export const renewMediaDeals = (
	deals: readonly MediaDeal[],
	season: number,
	indexById: Record<string, number>,
	roll: (id: string) => number,
): MediaDeal[] =>
	deals.map((deal) => {
		if (season <= deal.endSeason) {
			return deal;
		}
		const [min, max] = mediaTermBounds(deal.tier);
		const length = termLength(min, max, roll(deal.id));
		return {
			...deal,
			annualPayout: renewAmount(deal.annualPayout, indexById[deal.id] ?? 0.5),
			startSeason: season,
			endSeason: season + length - 1,
		};
	});

export const renewCfpDeal = (
	deal: CfpDeal,
	season: number,
	indexById: Record<string, number>,
	roll: number,
): CfpDeal => {
	if (season <= deal.endSeason) {
		return deal;
	}
	const shares = reweightPot(deal.shares, indexById);
	const length = termLength(CFP_TERM_BOUNDS[0], CFP_TERM_BOUNDS[1], roll);
	return {
		startSeason: season,
		endSeason: season + length - 1,
		pot: shares.reduce((sum, share) => sum + share.annualPayout, 0),
		shares,
	};
};

export const earnedOperatingRevenue = (row: LedgerSnapshot) =>
	row.conferenceTv +
	row.cfp +
	row.tickets +
	row.donations +
	row.sponsor +
	row.merch +
	row.bowl +
	row.federal +
	(row.premium ?? 0) +
	(row.concession ?? 0) +
	(row.parking ?? 0);

export const schoolTimeZone = (region: string): BroadcastTimeZone => {
	const geo = COLLEGIATE_GEO_MAP[region];
	if (!geo) {
		return "CT";
	}
	if (geo.lon >= -85) {
		return "ET";
	}
	if (geo.lon >= -102) {
		return "CT";
	}
	if (geo.lon >= -114) {
		return "MT";
	}
	return "PT";
};

export const schoolState = (region: string): string | undefined =>
	COLLEGIATE_GEO_MAP[region]?.state;

export type ConferenceMarketMember = {
	tid: number;
	region: string;
	prestige: number;
	initialPrestige: number;
	alumniWealth: number;
	pop: number;
	tier: CollegiateTier;
};

export type ConferenceMarketValuation = {
	totalAnnualPayout: number;
	perSchoolPayout: number;
	parityMultiplier: number;
	tvWindowMultiplier: number;
	footprintMultiplier: number;
	timeZones: BroadcastTimeZone[];
	uniqueStates: number;
	avgPrestige: number;
};

const schoolBroadcastValue = (member: ConferenceMarketMember): number => {
	const effectivePrestige =
		0.65 * member.prestige + 0.35 * member.initialPrestige;
	const prestigeCurve = Math.pow(bound(effectivePrestige, 15, 99) / 75, 3.1);
	const alumniFactor = 0.8 + (bound(member.alumniWealth, 10, 100) / 100) * 0.45;
	const popFactor =
		0.85 +
		marketFactor(effectivePop(member.pop, member.tier, member.prestige)) * 0.35;
	const tierAnchor =
		member.tier === "P4" ? 46_000 : member.tier === "G6" ? 7_500 : 800;
	return tierAnchor * prestigeCurve * alumniFactor * popFactor;
};

export const estimateConferenceMarketValue = (
	members: readonly ConferenceMarketMember[],
	tier: CollegiateTier,
): ConferenceMarketValuation => {
	if (members.length === 0) {
		return {
			totalAnnualPayout: 0,
			perSchoolPayout: 0,
			parityMultiplier: 1,
			tvWindowMultiplier: 1,
			footprintMultiplier: 1,
			timeZones: [],
			uniqueStates: 0,
			avgPrestige: 0,
		};
	}

	const rawSum = members.reduce(
		(sum, member) => sum + schoolBroadcastValue(member),
		0,
	);
	const prestiges = members.map((m) => m.prestige);
	const avgPrestige =
		prestiges.reduce((sum, p) => sum + p, 0) / prestiges.length;
	const variance =
		prestiges.reduce((sum, p) => sum + (p - avgPrestige) ** 2, 0) /
		prestiges.length;
	const stdDev = Math.sqrt(variance);

	const relevanceThreshold = tier === "P4" ? 68 : tier === "G6" ? 52 : 34;
	const relevantRatio =
		members.filter((m) => m.prestige >= relevanceThreshold).length /
		members.length;
	// Top-heavy conferences (high spread + low depth) take a network discount;
	// deep, balanced conferences with multiple ranked matchups earn a premium.
	const spreadPenalty = bound((stdDev - 9) * 0.015, -0.06, 0.18);
	const depthBonus = (relevantRatio - 0.45) * 0.28;
	const parityMultiplier = bound(1 + depthBonus - spreadPenalty, 0.8, 1.18);

	// Broadcast TV window coverage across Noon ET, 3:30 ET, Prime Time, and Late Night PT.
	const relevantZones = new Set<BroadcastTimeZone>();
	const allZones = new Set<BroadcastTimeZone>();
	const stateCounts = new Map<string, number>();
	for (const member of members) {
		const tz = schoolTimeZone(member.region);
		allZones.add(tz);
		if (member.prestige >= relevanceThreshold - 10) {
			relevantZones.add(tz);
		}
		const state = schoolState(member.region);
		if (state) {
			stateCounts.set(state, (stateCounts.get(state) ?? 0) + 1);
		}
	}
	const zoneCount = Math.max(relevantZones.size, Math.min(allZones.size, 2));
	const tvWindowMultiplier =
		zoneCount >= 4
			? 1.12
			: zoneCount === 3
				? 1.06
				: zoneCount === 2
					? 1.0
					: 0.93;

	// Reward entering distinct states; apply diminishing returns for same-state saturation.
	let effectiveStateReach = 0;
	for (const count of stateCounts.values()) {
		effectiveStateReach += 1 + Math.log2(count) * 0.45;
	}
	const stateRatio =
		stateCounts.size > 0 ? effectiveStateReach / members.length : 0.75;
	const footprintMultiplier = bound(0.88 + stateRatio * 0.2, 0.88, 1.1);

	const totalAnnualPayout = Math.max(
		members.length * (tier === "P4" ? 18_000 : tier === "G6" ? 1_200 : 250),
		Math.round(
			rawSum * parityMultiplier * tvWindowMultiplier * footprintMultiplier,
		),
	);
	return {
		totalAnnualPayout,
		perSchoolPayout: Math.round(totalAnnualPayout / members.length),
		parityMultiplier,
		tvWindowMultiplier,
		footprintMultiplier,
		timeZones: [...allZones],
		uniqueStates: stateCounts.size,
		avgPrestige,
	};
};

export const estimateIndependentMediaValue = (
	member: ConferenceMarketMember,
): number => {
	const override = schoolMediaOverride(member.region);
	if (override !== undefined) {
		return override;
	}
	// Solo independent deals earn less than a top Power conference share unless
	// the school is a genuine national brand.
	const base = schoolBroadcastValue(member);
	const discount =
		member.tier === "P4" ? 0.62 : member.tier === "G6" ? 0.55 : 0.5;
	return Math.max(500, Math.round(base * discount));
};

export const estimateIndependentCfpShare = (
	member: Pick<ConferenceMarketMember, "region" | "prestige" | "tier">,
): number => {
	if (member.region === "Notre Dame") {
		return NOTRE_DAME_CFP_BASE;
	}
	if (member.region === "UConn") {
		return 1_000;
	}
	if (member.tier === "FCS") {
		return 0;
	}
	if (member.tier === "P4") {
		return Math.round(bound((member.prestige / 90) * 9_000, 3_000, 12_000));
	}
	return 1_000;
};

const GOR_MULTIPLIER: Record<GorStrength, number> = {
	low: 0.35,
	standard: 0.75,
	ironclad: 1.25,
};

export const computeExitBuyout = (
	deal: MediaDeal | undefined,
	memberCount: number,
	leaveSeason: number,
): number => {
	if (!deal || deal.kind !== "conference" || memberCount <= 0) {
		return 0;
	}
	const remainingYears = Math.max(0, deal.endSeason - leaveSeason + 1);
	if (remainingYears <= 0) {
		return 0;
	}
	const perSchool = deal.annualPayout / memberCount;
	const gor = GOR_MULTIPLIER[deal.gorStrength ?? "standard"];
	const cappedFactor = Math.min(3.5, remainingYears * gor);
	return Math.round(perSchool * cappedFactor);
};

export const applyProRataExpansion = (
	deal: MediaDeal,
	oldMemberCount: number,
	addingPeerTier: boolean,
	newcomerOverride?: MemberShareOverride,
): MediaDeal => {
	const shouldProRata = (deal.proRata ?? deal.tier === "P4") && addingPeerTier;
	const perSchool = oldMemberCount > 0 ? deal.annualPayout / oldMemberCount : 0;
	const nextPayout = shouldProRata
		? Math.round(deal.annualPayout + perSchool)
		: deal.annualPayout;
	const overrides = [...(deal.memberOverrides ?? [])];
	if (newcomerOverride) {
		const filtered = overrides.filter((o) => o.tid !== newcomerOverride.tid);
		filtered.push(newcomerOverride);
		return {
			...deal,
			annualPayout: nextPayout,
			memberOverrides: filtered,
		};
	}
	return {
		...deal,
		annualPayout: nextPayout,
	};
};

export const conferenceTravelExpense = (
	region: string,
	conferenceRegions: readonly string[],
	tier: CollegiateTier,
): number => {
	const home = COLLEGIATE_GEO_MAP[region];
	if (!home || conferenceRegions.length <= 1) {
		return 0;
	}
	let totalMiles = 0;
	let count = 0;
	for (const other of conferenceRegions) {
		if (other === region) {
			continue;
		}
		const target = COLLEGIATE_GEO_MAP[other];
		if (!target) {
			continue;
		}
		totalMiles += haversineMiles(home, target);
		count += 1;
	}
	if (count === 0) {
		return 0;
	}
	const avgMiles = totalMiles / count;
	// Regional leagues (~350 mi) pay minimal extra travel; coast-to-coast leagues
	// (~1,400+ mi) incur a meaningful multi-sport travel drag.
	const excessMiles = Math.max(0, avgMiles - 350);
	const ratePerMile = tier === "P4" ? 3.2 : tier === "G6" ? 1.5 : 0.6;
	return Math.round(excessMiles * ratePerMile);
};

export type MediaContractOffer = {
	id: "short" | "standard" | "long";
	label: string;
	termYears: number;
	annualPayout: number;
	perSchoolPayout: number;
	gorStrength: GorStrength;
	proRata: boolean;
	revenueSplit: MediaRevenueSplit;
	description: string;
};

export const generateMediaContractOffers = (
	valuation: ConferenceMarketValuation,
	tier: CollegiateTier,
	preferredSplit: MediaRevenueSplit = "equal",
): MediaContractOffer[] => {
	const base = valuation.totalAnnualPayout;
	const perSchool = valuation.perSchoolPayout;
	const shortYears = tier === "P4" ? 5 : tier === "G6" ? 4 : 3;
	const stdYears = tier === "P4" ? 8 : tier === "G6" ? 6 : 4;
	const longYears = tier === "P4" ? 12 : tier === "G6" ? 8 : 6;
	const shortPayout = Math.round(base * 0.92);
	const stdPayout = Math.round(base);
	const longPayout = Math.round(base * 1.07);
	return [
		{
			id: "short",
			label: `Short & Flexible (${shortYears} yrs)`,
			termYears: shortYears,
			annualPayout: shortPayout,
			perSchoolPayout: Math.round(perSchool * 0.92),
			gorStrength: "low",
			proRata: tier === "P4",
			revenueSplit: preferredSplit,
			description:
				"Lower annual guarantee and light exit fees; opens the next realignment window quickly.",
		},
		{
			id: "standard",
			label: `Balanced Market (${stdYears} yrs)`,
			termYears: stdYears,
			annualPayout: stdPayout,
			perSchoolPayout: perSchool,
			gorStrength: "standard",
			proRata: tier === "P4",
			revenueSplit: preferredSplit,
			description:
				"Full market valuation with standard Grant of Rights protection.",
		},
		{
			id: "long",
			label: `Long Lock-In (${longYears} yrs)`,
			termYears: longYears,
			annualPayout: longPayout,
			perSchoolPayout: Math.round(perSchool * 1.07),
			gorStrength: "ironclad",
			proRata: tier === "P4",
			revenueSplit: preferredSplit,
			description:
				"Highest annual payout with an ironclad Grant of Rights that deters poaching and locks in the league.",
		},
	];
};

export const postseasonDistributionForConference = (
	name: string,
): PostseasonDistribution => {
	if (name === "SEC") {
		return "hybrid";
	}
	if (name === "ACC") {
		return "performance";
	}
	return "equal";
};

/** CPU default when a breakaway league does not pick a rule. FCS leagues are not in the CFP. */
export const defaultCharterDistribution = (
	tier: CollegiateTier,
	avgPrestige: number,
): PostseasonDistribution | undefined => {
	if (tier === "FCS") {
		return undefined;
	}
	if (tier === "P4" && avgPrestige >= 70) {
		return "hybrid";
	}
	return "equal";
};

/** SEC bowl retainage. The school keeps a capped slice; the rest of the payout is pooled. */
export const bowlRetainage = (payout: number): number => {
	if (payout <= 0) {
		return 0;
	}
	const tier =
		payout >= 6_000
			? 2_050
			: payout >= 4_000
				? 1_525
				: payout >= 1_500
					? 1_325
					: 1_050;
	return Math.min(tier, payout);
};

const conferenceParticipation = (
	distribution: PostseasonDistribution,
	event: ParticipationEvent,
	bowlPayout: number,
): number => {
	if (distribution === "equal") {
		return 0;
	}
	if (event === "bowl") {
		return distribution === "hybrid" ? bowlRetainage(bowlPayout) : 0;
	}
	if (distribution === "performance") {
		if (event === "bid") {
			return CFP_FIELD_PAYOUT;
		}
		if (event === "quarterfinal") {
			return CFP_QUARTERFINAL_PAYOUT;
		}
		if (event === "semifinal") {
			return CFP_SEMIFINAL_PAYOUT;
		}
		if (event === "championship") {
			return CFP_CHAMPIONSHIP_PAYOUT;
		}
		return 0;
	}
	if (event === "bid") {
		return 0;
	}
	return HYBRID_ROUND_PAY[event];
};

/**
 * What the participating school keeps from one postseason event.
 * A solo deal cannot tax teammates, so performance is the Notre Dame bid bonus
 * and hybrid stops at the same cap.
 */
export const participationKeep = (input: {
	distribution: PostseasonDistribution;
	event: ParticipationEvent;
	bowlPayout?: number;
	solo: boolean;
	alreadyKept: number;
}): number => {
	const requested = conferenceParticipation(
		input.distribution,
		input.event,
		input.bowlPayout ?? 0,
	);
	if (!input.solo) {
		return requested;
	}
	if (input.distribution === "performance") {
		return input.event === "bid" ? INDEPENDENT_PARTICIPATION_CAP : 0;
	}
	if (input.distribution !== "hybrid") {
		return 0;
	}
	const room = Math.max(0, INDEPENDENT_PARTICIPATION_CAP - input.alreadyKept);
	return Math.min(requested, room);
};

export type WeightedShare = {
	tid: number;
	weight: number;
};

/** Split `amount` across positive weights. The shares sum to the rounded amount. */
export const allocateByWeight = (
	amount: number,
	rows: readonly WeightedShare[],
): Map<number, number> => {
	const active = rows.filter((row) => row.weight > 0);
	const out = new Map<number, number>();
	const totalAmount = Math.round(amount);
	if (totalAmount === 0 || active.length === 0) {
		return out;
	}
	const totalWeight = active.reduce((sum, row) => sum + row.weight, 0);
	const parts = active.map((row) => {
		const exact = (totalAmount * row.weight) / totalWeight;
		const share = Math.floor(exact);
		return { tid: row.tid, share, frac: exact - share };
	});
	let leftover = totalAmount - parts.reduce((sum, row) => sum + row.share, 0);
	const order = [...parts].sort((a, b) => b.frac - a.frac || a.tid - b.tid);
	for (const row of order) {
		if (leftover <= 0) {
			break;
		}
		row.share += 1;
		leftover -= 1;
	}
	for (const row of parts) {
		out.set(row.tid, row.share);
	}
	return out;
};

/** Take `shortfall` in equal shares, never more than each school has already posted. */
export const clawbackFromPosted = (
	shortfall: number,
	rows: readonly { tid: number; posted: number }[],
): Map<number, number> => {
	const taken = new Map<number, number>();
	let left = Math.max(0, Math.round(shortfall));
	const roomOf = (tid: number, posted: number) =>
		Math.max(0, Math.round(posted) - (taken.get(tid) ?? 0));
	for (let guard = 0; guard < rows.length + 1 && left > 0; guard++) {
		const open = rows.filter((row) => roomOf(row.tid, row.posted) > 0);
		if (open.length === 0) {
			break;
		}
		const alloc = allocateByWeight(
			left,
			open.map((row) => ({ tid: row.tid, weight: 1 })),
		);
		let moved = 0;
		for (const row of open) {
			const give = Math.min(
				alloc.get(row.tid) ?? 0,
				roomOf(row.tid, row.posted),
			);
			if (give <= 0) {
				continue;
			}
			taken.set(row.tid, (taken.get(row.tid) ?? 0) + give);
			moved += give;
		}
		left -= moved;
		if (moved === 0) {
			break;
		}
	}
	return taken;
};

export type SettlementMember = {
	tid: number;
	/** 0 keeps the school out of the split and the clawback. */
	weight: number;
	postedCfp: number;
};

export type SettlementDelta = {
	tid: number;
	bowl: number;
	cfp: number;
};

/**
 * Pay `keep` to the participant out of `receipt`, then split the remainder.
 * A shortfall is clawed back from CFP money already posted. The keep cannot
 * exceed the receipt plus that posted money.
 */
export const settleConferenceReceipt = (input: {
	members: readonly SettlementMember[];
	receipt: number;
	participantTid?: number;
	keep: number;
	weightedSplit: boolean;
}): SettlementDelta[] => {
	const deltas = new Map<number, SettlementDelta>();
	for (const member of input.members) {
		deltas.set(member.tid, { tid: member.tid, bowl: 0, cfp: 0 });
	}
	const eligible = input.members.filter((member) => member.weight > 0);
	const receipt = Math.max(0, Math.round(input.receipt));
	const posted = eligible.reduce(
		(sum, member) => sum + Math.max(0, Math.round(member.postedCfp)),
		0,
	);
	const capped = Math.min(
		Math.max(0, Math.round(input.keep)),
		receipt + posted,
	);
	const funded = Math.min(capped, receipt);
	const claw = clawbackFromPosted(
		capped - funded,
		eligible.map((member) => ({
			tid: member.tid,
			posted: member.postedCfp,
		})),
	);
	const clawed = [...claw.values()].reduce((sum, value) => sum + value, 0);
	const split = allocateByWeight(
		receipt - funded,
		eligible.map((member) => ({
			tid: member.tid,
			weight: input.weightedSplit ? member.weight : 1,
		})),
	);
	if (input.participantTid !== undefined) {
		const row = deltas.get(input.participantTid);
		if (row) {
			row.bowl += funded + clawed;
		}
	}
	for (const member of eligible) {
		const row = deltas.get(member.tid);
		if (!row) {
			continue;
		}
		row.cfp += (split.get(member.tid) ?? 0) - (claw.get(member.tid) ?? 0);
	}
	return [...deltas.values()];
};

/** Campus hosts keep concessions. Neutral sites pay neither school a gate. */
export const playoffHostRevenue = (input: {
	neutralSite: boolean;
	ticket: number;
	concession: number;
	parking: number;
	merch: number;
	sponsor: number;
}): {
	ticket: number;
	concession: number;
	parking: number;
	merch: number;
	sponsor: number;
	gateToPool: number;
} => {
	if (input.neutralSite) {
		return {
			ticket: 0,
			concession: 0,
			parking: 0,
			merch: 0,
			sponsor: 0,
			gateToPool: 0,
		};
	}
	return {
		ticket: 0,
		concession: input.concession,
		parking: 0,
		merch: 0,
		sponsor: 0,
		gateToPool: input.ticket,
	};
};
