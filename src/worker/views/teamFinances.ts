import { getContractAmount } from "../../common/contracts.ts";
import { finances, team } from "../core/index.ts";
import { idb } from "../db/index.ts";
import { g, helpers } from "../util/index.ts";
import type { TeamSeason } from "../../common/types.ts";
import { defineView } from "../util/defineView.ts";
import { getPayrollSeason } from "../util/getPayrollSeason.ts";
import { getAutoTicketPriceByTid } from "../core/game/attendance.ts";
import addFirstNameShort from "../util/addFirstNameShort.ts";
import { getNilSigningCap } from "../core/team/nilPoolHardCap.ts";
import { getTeamNilPoolLimit } from "../../common/collegiateNilPool.ts";
import {
	cfpForSchool,
	cfpPerSchoolAmount,
	collegiateFill,
	collegiateTicketPrice,
	conferenceMediaPerSchool,
	effectivePop,
	mediaForSchool,
	NOTRE_DAME_CFP_BASE,
	otherSportsExpense,
	projectedTicketRevenue,
	scholarshipExpense,
	schoolDealId,
	schoolMediaOverride,
	sliderAnnualCost,
	subsidyFor,
} from "../../common/collegiateFinance.ts";
import {
	breakEvenNilSpend,
	buildTeamLedger,
	operatingTotals,
	profitAtNilBudget,
	type DealContext,
	type TeamLedger,
} from "../../common/teamLedger.ts";
import type { RouteParams } from "../../ui/router/types.ts";
import { validateOption, validateTeam } from "../util/processInputs.ts";
import { dropdownKeys } from "../../common/dropdownKeys.ts";
import { isCollegeFootballStadiumLeague } from "../../common/stadium/gate.ts";
import { totalBondDebt } from "../../common/stadium/funding.ts";
import { alumniDonationsForTeam } from "../core/finances/collegiateLedger.ts";

const currentDeal = (
	school: { tid: number; cid: number; region: string },
	memberCount: number,
): DealContext => {
	const deals = g.get("collegiateMediaDeals") ?? [];
	const cfpDeal = g.get("collegiateCfpDeal");
	const season = g.get("season");
	const confDeal = deals.find((deal) => deal.id === `conf:${school.cid}`);
	const schoolMedia = deals.find(
		(deal) => deal.id === schoolDealId(school.region),
	);
	const mediaDeal = schoolMedia ?? confDeal;
	const members = Math.max(1, memberCount);
	const distribution = { tid: school.tid, season };
	const mediaPayout = mediaForSchool(
		deals,
		school.cid,
		school.region,
		members,
		distribution,
	);
	const cfpPayout = cfpForSchool(cfpDeal, school.cid, school.region, members, {
		...distribution,
		confMediaDeal: confDeal,
	});
	const deal: DealContext = {};
	if (mediaDeal && mediaPayout > 0) {
		deal.media = {
			kind: mediaDeal.kind,
			annualPayout: mediaPayout,
			endSeason: mediaDeal.endSeason,
		};
	}
	if (cfpDeal && cfpPayout > 0) {
		deal.cfp = {
			annualPayout: cfpPayout,
			endSeason: cfpDeal.endSeason,
		};
	}
	return deal;
};

const processInputs = (params: RouteParams<"teamFinances">) => {
	const show = validateOption(params.show, dropdownKeys.shows, "10");
	const tid = validateTeam(params.team);
	return { show, tid };
};

export default defineView({
	id: "teamFinances",
	processInputs,
	load: async ({ inputs, updateEvents, prevInputs }) => {
		if (
			updateEvents.has("firstRun") ||
			updateEvents.has("gameSim") ||
			updateEvents.has("playerMovement") ||
			updateEvents.has("teamFinances") ||
			inputs.tid !== prevInputs?.tid ||
			inputs.show !== prevInputs?.show
		) {
			const contractsRaw = await team.getContracts(inputs.tid);
			let payroll = await team.getPayroll(contractsRaw);
			const luxuryTaxAmount = finances.getLuxuryTaxAmount(payroll) / 1000;
			const minPayrollAmount = finances.getMinPayrollAmount(payroll) / 1000;
			payroll /= 1000;
			let nilPoolLimit: number | undefined;
			if (g.get("collegiateMode")) {
				nilPoolLimit =
					(await getNilSigningCap(inputs.tid, getPayrollSeason())) / 1000;
			}
			const budgetLimit = nilPoolLimit ?? g.get("salaryCap") / 1000;

			let showInt;

			if (inputs.show === "all") {
				showInt = g.get("season") - g.get("startingSeason") + 1;
			} else {
				showInt = Number.parseInt(inputs.show);
			}

			// Same season as payroll, so seasons that are already paid are not shown
			const season = getPayrollSeason();

			// How many seasons into the future are contracts?
			let maxContractExp = -Infinity;
			for (const contract of contractsRaw) {
				if (contract.exp > maxContractExp) {
					maxContractExp = contract.exp;
				}
			}
			const numSeasons = Math.max(
				g.get("maxContractLength"),
				maxContractExp - season + 1,
			);

			// Convert contract objects into table rows
			const contractTotals = Array(numSeasons).fill(0);
			const contracts = addFirstNameShort(
				contractsRaw.map((contract) => {
					const amounts: number[] = [];

					for (let i = season; i <= contract.exp; i++) {
						const amount = (getContractAmount(contract, i) ?? 0) / 1000;
						amounts.push(amount);
						if (contractTotals[i - season] !== undefined) {
							contractTotals[i - season] += amount;
						}
					}

					return {
						pid: contract.pid,
						firstName: contract.firstName,
						lastName: contract.lastName,
						skills: contract.skills,
						pos: contract.pos,
						injury: contract.injury,
						jerseyNumber: contract.jerseyNumber,
						watch: contract.watch,
						released: contract.released,
						amounts,
						capPct: (100 * contract.amount) / (budgetLimit * 1000),
					};
				}),
			);

			const salariesSeasons = [];
			for (let i = 0; i < numSeasons; i++) {
				salariesSeasons.push(season + i);
			}

			const teamSeasons = (
				await idb.merged.teamSeasons.getAll({ tid: inputs.tid })
			)
				.reverse() // Most recent season first
				.map((teamSeason) => {
					// Add in luxuryTaxShare if it's missing
					return {
						...teamSeason,
						revenues: {
							...teamSeason.revenues,
							luxuryTaxShare: teamSeason.revenues.luxuryTaxShare ?? 0,
						},
					};
				});

			const collegeFootball = isCollegeFootballStadiumLeague(
				g.get("collegiateMode"),
			);
			const formatRevenueExpenses = (teamSeason: TeamSeason) => {
				const output = {} as Record<
					| `expenses${Capitalize<keyof TeamSeason["expenses"]>}`
					| `revenues${Capitalize<keyof TeamSeason["revenues"]>}`,
					number
				>;
				for (const [key, value] of helpers.entries(teamSeason.revenues)) {
					const outputKey = `revenues${helpers.upperCaseFirstLetter(
						key,
					)}` as const;
					output[outputKey] = value ?? 0;
				}
				for (const [key, value] of helpers.entries(teamSeason.expenses)) {
					const outputKey = `expenses${helpers.upperCaseFirstLetter(
						key,
					)}` as const;
					output[outputKey] = value ?? 0;
				}
				const revenueDefaults = {
					revenuesConferenceTv: teamSeason.revenues.conferenceTv ?? 0,
					revenuesCfp: teamSeason.revenues.cfp ?? 0,
					revenuesDonations:
						(teamSeason.revenues.donations ?? 0) +
						(teamSeason.revenues.nilFunding ?? 0),
					revenuesNilFunding: 0,
					revenuesSubsidy: teamSeason.revenues.subsidy ?? 0,
					revenuesFederal: teamSeason.revenues.federal ?? 0,
					revenuesBowl: teamSeason.revenues.bowl ?? 0,
					revenuesGuarantee: teamSeason.revenues.guarantee ?? 0,
					revenuesAppearance: teamSeason.revenues.appearance ?? 0,
					...(collegeFootball
						? {
								revenuesPremium: teamSeason.revenues.premium ?? 0,
								revenuesConcession: teamSeason.revenues.concession ?? 0,
								revenuesParking: teamSeason.revenues.parking ?? 0,
							}
						: {}),
				};
				const expenseDefaults = {
					expensesScholarships: teamSeason.expenses.scholarships ?? 0,
					expensesOtherSports: teamSeason.expenses.otherSports ?? 0,
					expensesDebtService: teamSeason.expenses.debtService ?? 0,
					expensesNilUnused: teamSeason.expenses.nilUnused ?? 0,
					expensesGuarantee: teamSeason.expenses.guarantee ?? 0,
					...(collegeFootball
						? {
								expensesStadiumUpkeep: teamSeason.expenses.stadiumUpkeep ?? 0,
								expensesStadiumDebt: teamSeason.expenses.stadiumDebt ?? 0,
								expensesStadiumRent: teamSeason.expenses.stadiumRent ?? 0,
							}
						: {}),
				};
				return { ...output, ...revenueDefaults, ...expenseDefaults };
			};

			// Oldest season on the left. Real seasons only: a short history is not filled with $0 years.
			const barData = teamSeasons
				.slice(0, showInt)
				.reverse()
				.map((teamSeason) => {
					const att =
						teamSeason.gpHome > 0 ? teamSeason.att / teamSeason.gpHome : 0;

					const numPlayoffRounds = g.get(
						"numGamesPlayoffSeries",
						teamSeason.season,
					).length;

					const champ = teamSeason.playoffRoundsWon === numPlayoffRounds;
					const totals = operatingTotals(
						teamSeason.revenues,
						teamSeason.expenses,
					);

					const row = {
						season: teamSeason.season,
						champ,
						att,
						cash: teamSeason.cash / 1000, // convert to millions
						profit: totals.profit / 1000,
						won: teamSeason.won,
						hype: teamSeason.hype,
						pop: teamSeason.pop,
						...formatRevenueExpenses(teamSeason),
					};

					return row;
				});

			// Get stuff for the finances form
			const tTemp = await team.getFormatted({
				attrs: ["budget", "adjustForInflation", "autoTicketPrice"],
				seasonAttrs: ["expenses"],
				season: g.get("season"),
				tid: inputs.tid,
				addDummySeason: true,
			});

			if (!tTemp) {
				throw new Error("Team not found");
			}

			const t = tTemp as typeof tTemp & {
				autoTicketPrice: boolean;
				expenseLevelsLastThree: TeamSeason["expenseLevels"];
			};

			// undefined is true (for upgrades), and AI teams are always true
			t.autoTicketPrice =
				t.autoTicketPrice !== false || !g.get("userTids").includes(inputs.tid);

			// Undo reverse from above
			const teamSeasonsLastThree = teamSeasons.slice(0, 3).reverse();
			t.expenseLevelsLastThree = {
				coaching: await finances.getLevelLastThree("coaching", {
					tid: inputs.tid,
					teamSeasons: teamSeasonsLastThree,
				}),
				facilities: await finances.getLevelLastThree("facilities", {
					tid: inputs.tid,
					teamSeasons: teamSeasonsLastThree,
				}),
				health: await finances.getLevelLastThree("health", {
					tid: inputs.tid,
					teamSeasons: teamSeasonsLastThree,
				}),
				scouting: await finances.getLevelLastThree("scouting", {
					tid: inputs.tid,
					teamSeasons: teamSeasonsLastThree,
				}),
			};

			const maxStadiumCapacity = teamSeasons.reduce((max, teamSeason) => {
				if (teamSeason.stadiumCapacity > max) {
					return teamSeason.stadiumCapacity;
				}

				return max;
			}, 0);

			const autoTicketPrice = await getAutoTicketPriceByTid(inputs.tid);

			const otherTeamTicketPrices = [];
			const teams = await idb.cache.teams.getAll();
			for (const t of teams) {
				if (!t.disabled && t.tid !== inputs.tid) {
					if (t.autoTicketPrice) {
						otherTeamTicketPrices.push(await getAutoTicketPriceByTid(t.tid));
					} else {
						otherTeamTicketPrices.push(t.budget.ticketPrice);
					}
				}
			}
			otherTeamTicketPrices.sort((a, b) => b - a);

			let nilSummary:
				| {
						donorRevenue: number;
						pool: number;
						legacyDonorNil: boolean;
						budget: number;
						payroll: number;
						coverage: number;
						breakEven?: number;
						projectedProfit: number;
						cash: number;
						stadiumCapacity: number;
						stadiumDebt: number;
						tier: "P4" | "G6" | "FCS";
				  }
				| undefined;
			let ledger: TeamLedger | undefined;
			if (g.get("collegiateMode")) {
				const school = await idb.cache.teams.get(inputs.tid);
				const members = school
					? teams.filter((row) => !row.disabled && row.cid === school.cid)
							.length
					: 0;
				ledger = buildTeamLedger(
					teamSeasons.map((teamSeason) => ({
						season: teamSeason.season,
						revenues: teamSeason.revenues,
						expenses: teamSeason.expenses,
						cash: teamSeason.cash,
						won: teamSeason.won,
						lost: teamSeason.lost,
						tied: teamSeason.tied,
						otl: teamSeason.otl,
						hype: teamSeason.hype,
						att: teamSeason.att,
						gpHome: teamSeason.gpHome,
						stadiumCapacity: teamSeason.stadiumCapacity,
						prestige: teamSeason.prestige,
						alumniWealth: teamSeason.alumniWealth,
						boosterStrength: teamSeason.boosterStrength,
						nilPoolLimit: teamSeason.nilPoolLimit,
						stadiumDebt: teamSeason.stadiumDebt,
						realignmentDebt: teamSeason.realignmentDebt,
						collegiateAnnualPosted: teamSeason.collegiateAnnualPosted,
						collegiateTier: teamSeason.collegiateTier,
						expenseLevels: teamSeason.expenseLevels,
					})),
					{
						currentSeason: g.get("season"),
						phase: g.get("phase"),
						limit: showInt,
						football: __SPORT === "football",
						...(school ? { deal: currentDeal(school, members) } : {}),
					},
				);
				const seasonRow = teamSeasons.find(
					(row) => row.season === g.get("season"),
				);
				const tier = school?.collegiateTier;
				if (school && seasonRow && tier) {
					const prestige = seasonRow.prestige ?? 50;
					const pop = effectivePop(seasonRow.pop, tier, prestige);
					const pool = getTeamNilPoolLimit(school, seasonRow);
					const postedNil = seasonRow.revenues.nilFunding ?? 0;
					const payrollThousands = payroll * 1000;
					const posted = seasonRow.collegiateAnnualPosted === true;
					const legacyDonorNil = posted && postedNil > 0;
					const budgetAmount = school.budget.nil ?? pool;
					const conf = g
						.get("confs")
						.find((candidate) => candidate.cid === school.cid);
					const media = posted
						? (seasonRow.revenues.conferenceTv ?? 0)
						: (schoolMediaOverride(school.region) ??
							conferenceMediaPerSchool(
								conf?.name ?? "",
								conf?.collegiateTier ?? tier,
							));
					const cfpShare = posted
						? (seasonRow.revenues.cfp ?? 0)
						: school.region === "Notre Dame"
							? NOTRE_DAME_CFP_BASE
							: school.region === "UConn"
								? 1_000
								: cfpPerSchoolAmount(
										conf?.name ?? "",
										conf?.collegiateTier ?? tier,
									);
					const alumni = posted
						? (seasonRow.revenues.donations ?? 0)
						: alumniDonationsForTeam(
								school,
								seasonRow,
								g.get("season"),
								teamSeasons.find((row) => row.season === g.get("season") - 1),
							);
					const donorRevenue = legacyDonorNil
						? alumni + postedNil
						: posted
							? alumni
							: alumni + pool;
					const academy =
						school.region === "Air Force" ||
						school.region === "Army" ||
						school.region === "Navy";
					const federal = posted
						? (seasonRow.revenues.federal ?? 0)
						: academy
							? 15_000
							: 0;
					const tickets = Math.max(
						seasonRow.revenues.ticket ?? 0,
						projectedTicketRevenue(
							seasonRow.stadiumCapacity,
							collegiateFill(tier, seasonRow.hype, pop, prestige),
							collegiateTicketPrice(tier, seasonRow.hype, pop),
							Math.max(1, Math.round(g.get("numGames") / 2)),
						),
					);
					const snapshot = {
						conferenceTv: media,
						cfp: cfpShare,
						tickets,
						donations: legacyDonorNil ? alumni : donorRevenue,
						nilFunding: legacyDonorNil ? postedNil : 0,
						subsidy: academy
							? 0
							: posted
								? (seasonRow.revenues.subsidy ?? 0)
								: subsidyFor(
										tier,
										media + cfpShare + donorRevenue + tickets + federal,
									),
						federal,
						sponsor: seasonRow.revenues.sponsor ?? 0,
						merch: seasonRow.revenues.merch ?? 0,
						bowl: seasonRow.revenues.bowl ?? 0,
						premium: seasonRow.revenues.premium ?? 0,
						concession: seasonRow.revenues.concession ?? 0,
						parking: seasonRow.revenues.parking ?? 0,
						salary: payrollThousands,
						coaching: sliderAnnualCost(
							tier,
							school.budget.coaching,
							"coaching",
						),
						scouting: sliderAnnualCost(
							tier,
							school.budget.scouting,
							"scouting",
						),
						health: sliderAnnualCost(tier, school.budget.health, "health"),
						facilities: sliderAnnualCost(
							tier,
							school.budget.facilities,
							"facilities",
						),
						scholarships:
							seasonRow.expenses.scholarships ??
							scholarshipExpense(tier, school.region),
						otherSports:
							seasonRow.expenses.otherSports ??
							otherSportsExpense(tier, media, cfpShare),
						debtService: seasonRow.expenses.debtService ?? 0,
						stadiumUpkeep: seasonRow.expenses.stadiumUpkeep ?? 0,
						stadiumDebt: seasonRow.expenses.stadiumDebt ?? 0,
						stadiumRent: seasonRow.expenses.stadiumRent ?? 0,
					};
					const stadiumDebtValue =
						collegeFootball && school.stadium
							? totalBondDebt(school.stadium)
							: (seasonRow.stadiumDebt ?? 0);
					const breakEvenSpend = breakEvenNilSpend(snapshot);
					nilSummary = {
						donorRevenue: donorRevenue / 1000,
						pool: pool / 1000,
						legacyDonorNil,
						budget: budgetAmount / 1000,
						payroll,
						coverage: (budgetAmount - payrollThousands) / 1000,
						...(breakEvenSpend === undefined
							? {}
							: { breakEven: breakEvenSpend / 1000 }),
						projectedProfit: profitAtNilBudget(snapshot, budgetAmount) / 1000,
						cash: seasonRow.cash / 1000,
						stadiumCapacity: seasonRow.stadiumCapacity,
						stadiumDebt: stadiumDebtValue / 1000,
						tier,
					};
				}
			}

			return {
				autoTicketPrice,
				tid: inputs.tid,
				show: inputs.show,
				minPayrollAmount,
				nilPoolLimit,
				nilSummary,
				ledger,
				luxuryTaxAmount,
				maxStadiumCapacity,
				t,
				barData,
				payroll,
				contracts,
				contractTotals,
				salariesSeasons,
				otherTeamTicketPrices,
			};
		}
	},
});
