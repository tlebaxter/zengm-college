export type CollegiateTier = "P4" | "G6" | "FCS";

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
};

export type CfpShare = {
	id: string;
	annualPayout: number;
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
		id: share.id,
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

export const mediaForSchool = (
	deals: readonly MediaDeal[],
	cid: number,
	region: string,
	memberCount: number,
) => {
	const school = deals.find((deal) => deal.id === schoolDealId(region));
	if (school) {
		return school.annualPayout;
	}
	const conf = deals.find((deal) => deal.id === conferenceId(cid));
	if (!conf || memberCount <= 0) {
		return 0;
	}
	return conf.annualPayout / memberCount;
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
			shares.push({ id: schoolDealId(school.region), annualPayout: 18_000 });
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
	return conf.annualPayout / memberCount;
};

export const collegiateMoneyDelta = (profit: number, tier: CollegiateTier) => {
	const scale = tier === "P4" ? 25_000 : tier === "G6" ? 8_000 : 4_000;
	return bound(profit / scale, -1.5, 1.5);
};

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
