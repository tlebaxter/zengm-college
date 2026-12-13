import { uniform } from "../../../common/random.ts";
import {
	blendHypeToPrestige,
	buildCfpDeal,
	buildMediaDeals,
	buildSchoolMediaDeals,
	cfpForSchool,
	conferenceTravelExpense,
	cpuNilBudget,
	donationRevenue,
	earnedOperatingRevenue,
	FEDERAL_SUPPORT,
	isFederalSupportSchool,
	ledgerProfit,
	mediaForSchool,
	otherSportsExpense,
	projectedTicketRevenue,
	renewCfpDeal,
	renewMediaDeals,
	scholarshipExpense,
	SEAT_COST_THOUSANDS,
	sliderAnnualCost,
	startingCash,
	subsidyFor,
	collegiateFill,
	collegiateTicketPrice,
	effectivePop,
	type CollegiateTier,
	type CfpDeal,
	type LedgerSnapshot,
	type MediaDeal,
} from "../../../common/collegiateFinance.ts";
import { getTeamNilPoolLimit } from "../../../common/collegiateNilPool.ts";
import { isCollegeFootballStadiumLeague } from "../../../common/stadium/gate.ts";
import { annualAlumniDonationCash } from "../../../common/stadium/funding.ts";
import { maturedEngaged } from "../../../common/stadium/year.ts";
import type { Team, TeamSeason } from "../../../common/types.ts";
import { idb } from "../../db/index.ts";
import { g, helpers } from "../../util/index.ts";
import { userControlsTeam } from "../../util/userControlsTeam.ts";

const roll = () => uniform(0, 0.999999);

const readDeals = (): MediaDeal[] | undefined => {
	if (!Object.hasOwn(g, "collegiateMediaDeals")) {
		return undefined;
	}
	return g.get("collegiateMediaDeals");
};

const readCfp = (): CfpDeal | undefined => {
	if (!Object.hasOwn(g, "collegiateCfpDeal")) {
		return undefined;
	}
	return g.get("collegiateCfpDeal");
};

const activeTeams = async () =>
	(await idb.cache.teams.getAll()).filter((team) => !team.disabled);

const memberCounts = (teams: Team[]) => {
	const counts = new Map<number, number>();
	for (const team of teams) {
		counts.set(team.cid, (counts.get(team.cid) ?? 0) + 1);
	}
	return counts;
};

const performanceIndexes = async (deals: MediaDeal[], season: number) => {
	const indexById: Record<string, number> = {};
	const scores: { id: string; score: number }[] = [];
	for (const deal of deals) {
		if (season <= deal.endSeason) {
			continue;
		}
		const seasons = await idb.cache.teamSeasons.getAll();
		const rows = seasons.filter((row) => {
			if (row.season < deal.startSeason || row.season > deal.endSeason) {
				return false;
			}
			if (deal.kind === "school") {
				return `school:${row.region}` === deal.id;
			}
			return `conf:${row.cid}` === deal.id;
		});
		const members = new Set(rows.map((row) => row.tid)).size || 1;
		let bids = 0;
		let rounds = 0;
		let bowls = 0;
		let prestige = 0;
		let prestigeCount = 0;
		for (const row of rows) {
			if (row.playoffRoundsWon >= 0) {
				bids += 1;
				rounds += row.playoffRoundsWon;
			}
			if (row.bowlWon) {
				bowls += 1;
			}
			if (row.prestige !== undefined) {
				prestige += row.prestige;
				prestigeCount += 1;
			}
		}
		const score =
			0.4 * (prestigeCount === 0 ? 0.5 : prestige / prestigeCount / 100) +
			0.4 * Math.min(1, bids / members) +
			0.2 * Math.min(1, (rounds + bowls) / members);
		scores.push({ id: deal.id, score });
	}
	const ranked = [...scores].sort((a, b) => b.score - a.score);
	ranked.forEach((row, i) => {
		indexById[row.id] = ranked.length <= 1 ? 0.5 : 1 - i / (ranked.length - 1);
	});
	return indexById;
};

export const ensureCollegiateDeals = async (season: number) => {
	if (!g.get("collegiateMode")) {
		return;
	}
	const teams = await activeTeams();
	const confs = g.get("confs");
	const counts = memberCounts(teams);
	let deals = readDeals();
	if (!deals) {
		const rollFor = () => roll();
		deals = [
			...buildMediaDeals({
				confs,
				memberCounts: counts,
				season,
				roll: rollFor,
			}),
			...buildSchoolMediaDeals({
				schools: teams,
				season,
				roll: rollFor,
			}),
		];
	} else {
		deals = renewMediaDeals(
			deals,
			season,
			await performanceIndexes(deals, season),
			() => roll(),
		);
	}
	let cfp = readCfp();
	if (!cfp) {
		cfp = buildCfpDeal({
			confs,
			memberCounts: counts,
			schools: teams,
			season,
			roll: roll(),
		});
	} else {
		cfp = renewCfpDeal(
			cfp,
			season,
			await performanceIndexes(
				cfp.shares.map((share) => ({
					id: share.id,
					annualPayout: share.annualPayout,
					startSeason: cfp!.startSeason,
					endSeason: cfp!.endSeason,
					kind: share.id.startsWith("school:") ? "school" : "conference",
					tier: "P4",
				})),
				season,
			),
			roll(),
		);
	}
	// These two keys are not history-wrapped and are not synced to the UI. Write them
	// directly so this module does not import the core barrel during worker startup.
	await idb.cache.gameAttributes.put({
		key: "collegiateMediaDeals",
		value: deals,
	});
	g.setWithoutSavingToDB("collegiateMediaDeals", deals);
	await idb.cache.gameAttributes.put({
		key: "collegiateCfpDeal",
		value: cfp,
	});
	g.setWithoutSavingToDB("collegiateCfpDeal", cfp);
};

const seasonWinPct = (teamSeason: TeamSeason | undefined) => {
	if (!teamSeason) {
		return 0.5;
	}
	const played =
		teamSeason.won +
		teamSeason.lost +
		(teamSeason.tied ?? 0) +
		(teamSeason.otl ?? 0);
	return played > 0 ? helpers.calcWinp(teamSeason) : 0.5;
};

export const alumniDonationsForTeam = (
	team: Team,
	teamSeason: TeamSeason,
	season: number,
	recordSeason?: TeamSeason,
) => {
	if (isFederalSupportSchool(team.region) || !team.collegiateTier) {
		return 0;
	}
	const tier = team.collegiateTier;
	const alumniWealth = teamSeason.alumniWealth ?? 50;
	const prestige = teamSeason.prestige ?? 50;
	const boosterStrength = teamSeason.boosterStrength ?? 0;
	if (
		!team.stadium ||
		!isCollegeFootballStadiumLeague(g.get("collegiateMode"))
	) {
		return donationRevenue(tier, alumniWealth, prestige, boosterStrength);
	}
	const schoolSize = team.schoolSize ?? teamSeason.schoolSize ?? 20000;
	const baseline = (schoolSize > 0 ? schoolSize : 20000) * 10;
	return annualAlumniDonationCash({
		tier,
		alumniWealth,
		prestige,
		boosterStrength,
		winPct: seasonWinPct(recordSeason),
		alumniSize: team.alumniSize ?? baseline,
		alumniBaseline: baseline,
		maturedEngaged: maturedEngaged(team.stadium, season),
		fatigue: team.stadium.fatigueUntilSeason > season,
		academy: false,
	});
};

const moneyRow = (teamSeason: TeamSeason): LedgerSnapshot => ({
	conferenceTv: teamSeason.revenues.conferenceTv ?? 0,
	cfp: teamSeason.revenues.cfp ?? 0,
	tickets: teamSeason.revenues.ticket ?? 0,
	donations: teamSeason.revenues.donations ?? 0,
	nilFunding: teamSeason.revenues.nilFunding ?? 0,
	subsidy: teamSeason.revenues.subsidy ?? 0,
	federal: teamSeason.revenues.federal ?? 0,
	sponsor: teamSeason.revenues.sponsor ?? 0,
	merch: teamSeason.revenues.merch ?? 0,
	bowl: teamSeason.revenues.bowl ?? 0,
	premium: teamSeason.revenues.premium ?? 0,
	concession: teamSeason.revenues.concession ?? 0,
	parking: teamSeason.revenues.parking ?? 0,
	salary: teamSeason.expenses.salary ?? 0,
	coaching: teamSeason.expenses.coaching ?? 0,
	scouting: teamSeason.expenses.scouting ?? 0,
	health: teamSeason.expenses.health ?? 0,
	facilities: teamSeason.expenses.facilities ?? 0,
	scholarships: teamSeason.expenses.scholarships ?? 0,
	otherSports: teamSeason.expenses.otherSports ?? 0,
	debtService: teamSeason.expenses.debtService ?? 0,
	stadiumUpkeep: teamSeason.expenses.stadiumUpkeep ?? 0,
	stadiumDebt: teamSeason.expenses.stadiumDebt ?? 0,
	stadiumRent: teamSeason.expenses.stadiumRent ?? 0,
});

export const postCollegiateAnnual = async (season: number) => {
	if (!g.get("collegiateMode")) {
		return;
	}
	await ensureCollegiateDeals(season);
	const deals = g.get("collegiateMediaDeals") ?? [];
	const cfp = g.get("collegiateCfpDeal");
	const teams = await activeTeams();
	const counts = memberCounts(teams);
	const confsByCid = new Map(g.get("confs").map((conf) => [conf.cid, conf]));
	const memberTidsByCid = new Map<number, number[]>();
	const memberRegionsByCid = new Map<number, string[]>();
	const seasonRowsByTid = new Map<number, TeamSeason>();
	const priorRowsByTid = new Map<number, TeamSeason>();
	for (const team of teams) {
		const list = memberTidsByCid.get(team.cid) ?? [];
		list.push(team.tid);
		memberTidsByCid.set(team.cid, list);
		const regions = memberRegionsByCid.get(team.cid) ?? [];
		regions.push(team.region);
		memberRegionsByCid.set(team.cid, regions);
		const ts = await idb.cache.teamSeasons.indexGet("teamSeasonsByTidSeason", [
			team.tid,
			season,
		]);
		if (ts) {
			seasonRowsByTid.set(team.tid, ts);
		}
		const prior = await idb.cache.teamSeasons.indexGet(
			"teamSeasonsByTidSeason",
			[team.tid, season - 1],
		);
		if (prior) {
			priorRowsByTid.set(team.tid, prior);
		}
	}
	const homeGames = 6;

	for (const team of teams) {
		const tier = team.collegiateTier;
		if (!tier) {
			continue;
		}
		const teamSeason = seasonRowsByTid.get(team.tid);
		if (!teamSeason || teamSeason.collegiateAnnualPosted) {
			continue;
		}
		const members = counts.get(team.cid) ?? 1;
		const confDeal = deals.find((d) => d.id === `conf:${team.cid}`);
		const memberTids = memberTidsByCid.get(team.cid) ?? [team.tid];
		let weightsByTid: Map<number, number> | undefined;
		if (
			confDeal &&
			(confDeal.revenueSplit === "performance" ||
				confDeal.revenueSplit === "brand")
		) {
			weightsByTid = new Map<number, number>();
			for (const memberTid of memberTids) {
				const row = seasonRowsByTid.get(memberTid);
				const memberPrestige = row?.prestige ?? 50;
				const uefa = row?.uefaCoefficient ?? 50;
				const weight =
					confDeal.revenueSplit === "brand"
						? 0.7 + (memberPrestige / 100) * 0.6
						: 0.75 + (uefa / 100) * 0.5;
				weightsByTid.set(memberTid, weight);
			}
		}
		const distOpts = {
			tid: team.tid,
			season,
			memberTids,
			weightsByTid,
		};
		const media = mediaForSchool(
			deals,
			team.cid,
			team.region,
			members,
			distOpts,
		);
		const cfpShare = cfpForSchool(cfp, team.cid, team.region, members, {
			...distOpts,
			confMediaDeal: confDeal,
		});
		const prestige = teamSeason.prestige ?? 50;
		const alumni = alumniDonationsForTeam(
			team,
			teamSeason,
			season,
			priorRowsByTid.get(team.tid),
		);
		const nilPool = isFederalSupportSchool(team.region)
			? 0
			: getTeamNilPoolLimit(team, teamSeason);
		const donations = postedDonorRevenue(alumni, nilPool);
		const federal = isFederalSupportSchool(team.region) ? FEDERAL_SUPPORT : 0;
		const scholarships = scholarshipExpense(tier, team.region);
		const confName = confsByCid.get(team.cid)?.name ?? "";
		const travelCost =
			confName === "FBS Independents"
				? 0
				: conferenceTravelExpense(
						team.region,
						memberRegionsByCid.get(team.cid) ?? [],
						tier,
					);
		const otherSports = otherSportsExpense(tier, media, cfpShare) + travelCost;
		const coaching = sliderAnnualCost(tier, team.budget.coaching, "coaching");
		const scouting = sliderAnnualCost(tier, team.budget.scouting, "scouting");
		const health = sliderAnnualCost(tier, team.budget.health, "health");
		const facilities = sliderAnnualCost(
			tier,
			team.budget.facilities,
			"facilities",
		);
		const debt =
			debtPayment(teamSeason.stadiumDebt ?? 0) +
			Math.round((teamSeason.realignmentDebt ?? 0) * 0.2);
		const pop = effectivePop(teamSeason.pop, tier, prestige);
		const tickets = projectedTicketRevenue(
			teamSeason.stadiumCapacity,
			collegiateFill(tier, teamSeason.hype, pop, prestige),
			collegiateTicketPrice(tier, teamSeason.hype, pop),
			homeGames,
		);
		const earned = media + cfpShare + donations + tickets + federal;
		const subsidy = isFederalSupportSchool(team.region)
			? 0
			: subsidyFor(tier, earned);
		const snapshot: LedgerSnapshot = {
			conferenceTv: media,
			cfp: cfpShare,
			tickets,
			donations,
			nilFunding: 0,
			subsidy,
			federal,
			sponsor: 0,
			merch: 0,
			bowl: 0,
			salary: nilPool,
			coaching,
			scouting,
			health,
			facilities,
			scholarships,
			otherSports,
			debtService: debt,
		};
		const profitAtPool = ledgerProfit(snapshot);

		teamSeason.revenues.conferenceTv = media;
		teamSeason.revenues.cfp = cfpShare;
		teamSeason.revenues.donations = donations;
		teamSeason.revenues.nilFunding = 0;
		teamSeason.revenues.subsidy = subsidy;
		teamSeason.revenues.federal = federal;
		teamSeason.expenses.scholarships = scholarships;
		teamSeason.expenses.otherSports = otherSports;
		teamSeason.expenses.debtService = debt;
		if (!userControlsTeam(team.tid) && !isFederalSupportSchool(team.region)) {
			team.budget.nil = cpuNilBudget(nilPool, profitAtPool);
			await idb.cache.teams.put(team);
		}
		teamSeason.cash += annualDepartmentCash({
			media,
			cfp: cfpShare,
			donations,
			subsidy,
			federal,
			scholarships,
			otherSports,
			debt,
		});
		teamSeason.collegiateAnnualPosted = true;
		await idb.cache.teamSeasons.put(teamSeason);
	}
};

const debtPayment = (principal: number) => Math.round(principal * 0.08);

export const reconcileCollegiateSubsidy = async (season: number) => {
	if (!g.get("collegiateMode")) {
		return;
	}
	const teams = await activeTeams();
	for (const team of teams) {
		const tier = team.collegiateTier;
		if (!tier || isFederalSupportSchool(team.region)) {
			continue;
		}
		const teamSeason = await idb.cache.teamSeasons.indexGet(
			"teamSeasonsByTidSeason",
			[team.tid, season],
		);
		if (!teamSeason) {
			continue;
		}
		const row = moneyRow(teamSeason);
		const desired = subsidyFor(tier, earnedOperatingRevenue(row));
		const delta = desired - row.subsidy;
		teamSeason.revenues.subsidy = desired;
		teamSeason.cash += delta;
		restrictUnusedNil(teamSeason);
		await idb.cache.teamSeasons.put(teamSeason);
	}
};

export const seasonOpenerHype = (
	previous: number | undefined,
	prestige: number,
) =>
	previous === undefined ? undefined : blendHypeToPrestige(previous, prestige);

export const initialCollegiateCash = (tier: CollegiateTier, prestige: number) =>
	startingCash(tier, prestige);

/** Alumni gifts and the NIL pool post as one donations line. */
export const postedDonorRevenue = (alumniDonations: number, nilPool: number) =>
	alumniDonations + nilPool;

/** Cash recognized when the annual lines post. Roster payroll is charged later, per game. */
export const annualDepartmentCash = (input: {
	media: number;
	cfp: number;
	donations: number;
	subsidy: number;
	federal: number;
	scholarships: number;
	otherSports: number;
	debt: number;
}) =>
	input.media +
	input.cfp +
	input.donations +
	input.subsidy +
	input.federal -
	input.scholarships -
	input.otherSports -
	input.debt;

type DonorNilSeason = {
	cash: number;
	nilCashPosted?: number;
	revenues: { nilFunding?: number };
	expenses: { salary?: number; nilUnused?: number };
};

export const restrictUnusedNil = (teamSeason: DonorNilSeason) => {
	const funding = teamSeason.revenues.nilFunding ?? 0;
	if (funding <= 0) {
		return;
	}
	const spent = teamSeason.expenses.salary ?? 0;
	const posted = teamSeason.nilCashPosted ?? funding;
	const recognized = Math.min(funding, spent);
	teamSeason.cash -= posted - recognized;
	teamSeason.nilCashPosted = recognized;
	teamSeason.expenses.nilUnused = Math.max(0, funding - spent);
};

const homeGames = () => Math.max(1, Math.round(g.get("numGames") / 2));

const projectedBudget = (
	team: Team,
	teamSeason: TeamSeason,
	deals: MediaDeal[],
	cfp: CfpDeal | undefined,
	members: number,
	season: number,
	recordSeason?: TeamSeason,
) => {
	const tier = team.collegiateTier ?? "FCS";
	const media = mediaForSchool(deals, team.cid, team.region, members);
	const cfpShare = cfpForSchool(cfp, team.cid, team.region, members);
	const prestige = teamSeason.prestige ?? 50;
	const pop = effectivePop(teamSeason.pop, tier, prestige);
	const tickets = projectedTicketRevenue(
		teamSeason.stadiumCapacity,
		collegiateFill(tier, teamSeason.hype, pop, prestige),
		collegiateTicketPrice(tier, teamSeason.hype, pop),
		homeGames(),
	);
	const alumni = alumniDonationsForTeam(team, teamSeason, season, recordSeason);
	const nilPool = isFederalSupportSchool(team.region)
		? 0
		: getTeamNilPoolLimit(team, teamSeason);
	const donations = postedDonorRevenue(alumni, nilPool);
	const earned = media + cfpShare + donations + tickets;
	const subsidy = subsidyFor(tier, earned);
	const profitAtPool = ledgerProfit({
		conferenceTv: media,
		cfp: cfpShare,
		tickets,
		donations,
		nilFunding: 0,
		subsidy,
		federal: 0,
		sponsor: 0,
		merch: 0,
		bowl: 0,
		salary: nilPool,
		coaching: sliderAnnualCost(tier, team.budget.coaching, "coaching"),
		scouting: sliderAnnualCost(tier, team.budget.scouting, "scouting"),
		health: sliderAnnualCost(tier, team.budget.health, "health"),
		facilities: sliderAnnualCost(tier, team.budget.facilities, "facilities"),
		scholarships: scholarshipExpense(tier, team.region),
		otherSports: otherSportsExpense(tier, media, cfpShare),
		debtService: debtPayment(teamSeason.stadiumDebt ?? 0),
	});
	return cpuNilBudget(nilPool, profitAtPool);
};

export const setCpuNilBudgets = async (season: number) => {
	if (!g.get("collegiateMode")) {
		return;
	}
	await ensureCollegiateDeals(season);
	const deals = g.get("collegiateMediaDeals") ?? [];
	const cfp = g.get("collegiateCfpDeal");
	const teams = await activeTeams();
	const counts = memberCounts(teams);
	for (const team of teams) {
		if (
			!team.collegiateTier ||
			userControlsTeam(team.tid) ||
			isFederalSupportSchool(team.region)
		) {
			continue;
		}
		const teamSeason =
			(await idb.cache.teamSeasons.indexGet("teamSeasonsByTidSeason", [
				team.tid,
				season,
			])) ??
			(await idb.cache.teamSeasons.indexGet("teamSeasonsByTidSeason", [
				team.tid,
				season - 1,
			]));
		if (!teamSeason) {
			continue;
		}
		const recordSeason =
			teamSeason.season === season
				? await idb.cache.teamSeasons.indexGet("teamSeasonsByTidSeason", [
						team.tid,
						season - 1,
					])
				: teamSeason;
		team.budget.nil = projectedBudget(
			team,
			teamSeason,
			deals,
			cfp,
			counts.get(team.cid) ?? 1,
			season,
			recordSeason ?? undefined,
		);
		await idb.cache.teams.put(team);
	}
};

const tierDebtRoom = (tier: CollegiateTier) =>
	tier === "P4" ? 8000 : tier === "G6" ? 2000 : 500;

export const maybeExpandStadiums = async (season: number) => {
	if (
		!g.get("collegiateMode") ||
		isCollegeFootballStadiumLeague(g.get("collegiateMode"))
	) {
		return;
	}
	const teams = await activeTeams();
	for (const team of teams) {
		const tier = team.collegiateTier;
		if (!tier || userControlsTeam(team.tid)) {
			continue;
		}
		const rows = [];
		for (const year of [season - 1, season - 2, season - 3]) {
			const row = await idb.cache.teamSeasons.indexGet(
				"teamSeasonsByTidSeason",
				[team.tid, year],
			);
			if (row) {
				rows.push(row);
			}
		}
		if (rows.length < 3) {
			continue;
		}
		const soldOut = rows.every((row) => {
			if (row.gpHome <= 0 || row.stadiumCapacity <= 0) {
				return false;
			}
			return row.att / row.gpHome > 0.95 * row.stadiumCapacity;
		});
		if (!soldOut) {
			continue;
		}
		const current = await idb.cache.teamSeasons.indexGet(
			"teamSeasonsByTidSeason",
			[team.tid, season],
		);
		if (!current) {
			continue;
		}
		const added = Math.max(2000, Math.round(current.stadiumCapacity * 0.08));
		const cost = added * SEAT_COST_THOUSANDS;
		const cashOnHand = Math.max(0, current.cash);
		const borrowed = Math.max(0, cost - cashOnHand);
		const extraDebt = debtPayment(borrowed);
		if (extraDebt > tierDebtRoom(tier)) {
			continue;
		}
		current.stadiumCapacity += added;
		current.stadiumDebt = (current.stadiumDebt ?? 0) + borrowed;
		current.cash -= cost - borrowed;
		if (current.collegiateAnnualPosted) {
			current.expenses.debtService =
				(current.expenses.debtService ?? 0) + extraDebt;
			current.cash -= extraDebt;
		}
		team.stadiumCapacity = current.stadiumCapacity;
		await idb.cache.teamSeasons.put(current);
		await idb.cache.teams.put(team);
	}
};

export const expandStadium = async (addedSeats: number) => {
	const seats = Math.round(addedSeats);
	if (!Number.isFinite(seats) || seats < 1000) {
		throw new Error("Add at least 1,000 seats");
	}
	const tid = g.get("userTid");
	const team = await idb.cache.teams.get(tid);
	const teamSeason = await idb.cache.teamSeasons.indexGet(
		"teamSeasonsByTidSeason",
		[tid, g.get("season")],
	);
	if (!team || !teamSeason) {
		throw new Error("No team season");
	}
	const cost = seats * SEAT_COST_THOUSANDS;
	const cashOnHand = Math.max(0, teamSeason.cash);
	const borrowed = Math.max(0, cost - cashOnHand);
	const extraDebt = debtPayment(borrowed);
	teamSeason.stadiumCapacity += seats;
	teamSeason.stadiumDebt = (teamSeason.stadiumDebt ?? 0) + borrowed;
	teamSeason.cash -= cost - borrowed;
	if (teamSeason.collegiateAnnualPosted) {
		teamSeason.expenses.debtService =
			(teamSeason.expenses.debtService ?? 0) + extraDebt;
		teamSeason.cash -= extraDebt;
	}
	team.stadiumCapacity = teamSeason.stadiumCapacity;
	await idb.cache.teamSeasons.put(teamSeason);
	await idb.cache.teams.put(team);
};
