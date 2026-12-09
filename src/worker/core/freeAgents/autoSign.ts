import {
	COLLEGIATE_FOOTBALL_POSITION_COUNTS,
	PLAYER,
} from "../../../common/constants.ts";
import { player, team } from "../index.ts";
import getBest from "./getBest.ts";
import { getContractDemand } from "../contract/index.ts";
import { idb } from "../../db/index.ts";
import { g } from "../../util/index.ts";
import { last, orderBy } from "../../../common/utils.ts";
import { shuffle } from "../../../common/random.ts";
import { getContractStartSeason } from "../../util/getContractStartSeason.ts";
import { getNilSigningCap } from "../team/nilPoolHardCap.ts";
import {
	clampCollegiateContractExp,
	getCollegiateDevelopmentContract,
	getCollegiateEligibilityInfo,
} from "../../../common/collegiateEligibility.ts";
import {
	getServiceAcademyContractAmount,
	isServiceAcademy,
} from "../../../common/collegiateServiceAcademy.ts";
import { isCollegiateSignableFreeAgent } from "./isCollegiateSignableFreeAgent.ts";
import {
	buildCollegiatePortalSnapshot,
	collegiateOfferForSchool,
	noteCollegiateSigning,
} from "./collegiateOffer.ts";
import { userControlsTeam } from "../../util/userControlsTeam.ts";

/**
 * AI teams sign free agents.
 *
 * Each team (in random order) will sign free agents up to their salary cap or roster size limit. This should eventually be made smarter
 *
 * @memberOf core.freeAgents
 * @return {Promise}
 */
const autoSign = async () => {
	const players = await idb.cache.players.indexGetAll(
		"playersByTid",
		PLAYER.FREE_AGENT,
	);

	if (players.length === 0) {
		return;
	}

	// List of free agents, sorted by value
	let playersSorted = orderBy(players, "value", "desc");

	// Randomly order teams
	const teams = await idb.cache.teams.getAll();
	shuffle(teams);
	const portalSchools = g.get("collegiateMode")
		? await buildCollegiatePortalSnapshot(teams)
		: [];

	for (const t of teams) {
		// Skip the user's team
		if (userControlsTeam(t.tid)) {
			continue;
		}

		if (t.disabled) {
			continue;
		}

		const playersOnRoster = await idb.cache.players.indexGetAll(
			"playersByTid",
			t.tid,
		);

		const underMinRoster =
			g.get("collegiateMode") &&
			playersOnRoster.length < g.get("minRosterSize");
		const positionCounts = new Map<string, number>();
		if (g.get("collegiateMode") && __SPORT === "football") {
			for (const rosterPlayer of playersOnRoster) {
				const pos = last(rosterPlayer.ratings).pos;
				positionCounts.set(pos, (positionCounts.get(pos) ?? 0) + 1);
			}
		}
		const shortACollegePosition =
			g.get("collegiateMode") &&
			__SPORT === "football" &&
			Object.entries(COLLEGIATE_FOOTBALL_POSITION_COUNTS).some(
				([pos, needed]) => (positionCounts.get(pos) ?? 0) < needed,
			);

		let probSkip;
		if (__SPORT === "basketball") {
			probSkip = t.strategy === "rebuilding" ? 0.9 : 0.75;
		} else {
			probSkip = 0.5;
		}

		// Academies pursue anyone willing to play for $0 on every recruiting day.
		// A college team that is short at a position does not skip the day.
		if (
			!isServiceAcademy(t.region) &&
			!underMinRoster &&
			!shortACollegePosition &&
			Math.random() < probSkip
		) {
			continue;
		}

		// With forceHistoricalRosters, only sign FAs if we have to
		if (
			playersOnRoster.length >= g.get("minRosterSize") &&
			g.get("forceHistoricalRosters")
		) {
			continue;
		}

		// Ignore roster size, will drop bad player if necessary in checkRosterSizes, and getBest won't sign min contract player unless under the roster limit
		const paidSeason = getContractStartSeason();
		const payroll = await team.getPayroll(t.tid, paidSeason);
		let salaryCapOverride: number | undefined;
		if (g.get("collegiateMode")) {
			salaryCapOverride = await getNilSigningCap(t.tid, paidSeason);
		}
		const school = portalSchools.find((row) => row.tid === t.tid);
		const offerFor = (candidate: (typeof playersSorted)[number]) =>
			g.get("collegiateMode")
				? collegiateOfferForSchool(
						candidate,
						school,
						portalSchools,
						getContractDemand(candidate).amount,
					)
				: getContractDemand(candidate).amount;
		const playersSortedForTeam = g.get("collegiateMode")
			? playersSorted.filter((p) =>
					isCollegiateSignableFreeAgent(
						p,
						t.tid,
						g.get("season"),
						g.get("phase"),
						t.region,
					),
				)
			: playersSorted;
		const lastPortalDay = g.get("collegiateMode") && g.get("daysLeft") <= 1;
		const maxSignings = !g.get("collegiateMode")
			? 1
			: lastPortalDay
				? Number.POSITIVE_INFINITY
				: 3;
		const nilLeft =
			salaryCapOverride === undefined
				? undefined
				: Math.max(0, salaryCapOverride - payroll);
		const daySpendCap =
			salaryCapOverride === undefined || lastPortalDay || nilLeft === undefined
				? undefined
				: payroll + Math.floor(nilLeft / 5);
		let signings = 0;
		let payrollAfterSignings = payroll;
		while (signings < maxSignings) {
			const rosterIsFull =
				g.get("collegiateMode") &&
				playersOnRoster.length >= g.get("maxRosterSize");
			const candidates = rosterIsFull
				? playersSortedForTeam.filter((candidate) => offerFor(candidate) > 0)
				: playersSortedForTeam;
			const p = getBest(
				playersOnRoster,
				candidates,
				payrollAfterSignings,
				daySpendCap ?? salaryCapOverride,
				t.region,
				g.get("collegiateMode") ? offerFor : undefined,
			);
			if (!p) {
				break;
			}

			playersSorted = playersSorted.filter((p2) => p2 !== p);
			const demandIndex = playersSortedForTeam.indexOf(p);
			if (demandIndex >= 0) {
				playersSortedForTeam.splice(demandIndex, 1);
			}

			const demand = getContractDemand(p);
			let amount = getServiceAcademyContractAmount(offerFor(p), p, t.region);
			let exp = demand.exp;
			if (g.get("collegiateMode") && amount > 0) {
				const eligibility = getCollegiateEligibilityInfo(
					p,
					g.get("season"),
					g.get("phase"),
				);
				const developed = getCollegiateDevelopmentContract({
					amount,
					collegiateClass: eligibility.collegiateClass,
					exp,
					maxAmount: g.get("maxContract"),
					ovr: last(p.ratings).ovr,
					pos: last(p.ratings).pos,
					pot: last(p.ratings).pot,
				});
				const ceiling = daySpendCap ?? salaryCapOverride;
				const developedFits =
					ceiling === undefined ||
					developed.amount + payrollAfterSignings <= ceiling;
				if (developedFits) {
					amount = developed.amount;
					exp = developed.exp;
				}
				const clampedExp = clampCollegiateContractExp(
					p,
					exp,
					g.get("season"),
					g.get("phase"),
					amount,
				);
				if (clampedExp === undefined) {
					continue;
				}
				exp = clampedExp;
			}
			await player.sign(
				p,
				t.tid,
				{
					...demand,
					amount,
					exp,
				},
				g.get("phase"),
			);
			await idb.cache.players.put(p);
			playersOnRoster.push(p);
			noteCollegiateSigning(portalSchools, t.tid, amount);
			payrollAfterSignings += amount;
			signings += 1;
			await team.rosterAutoSort(t.tid);
		}
	}
};

export default autoSign;
