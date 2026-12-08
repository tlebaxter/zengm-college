import { PLAYER } from "../../../common/constants.ts";
import { player, team } from "../index.ts";
import getBest from "./getBest.ts";
import { getContractDemand } from "../contract/index.ts";
import { idb } from "../../db/index.ts";
import { g } from "../../util/index.ts";
import { orderBy } from "../../../common/utils.ts";
import { shuffle } from "../../../common/random.ts";
import { getTeamNilPoolLimit } from "../../../common/collegiateNilPool.ts";
import {
	getServiceAcademyContractAmount,
	isServiceAcademy,
} from "../../../common/collegiateServiceAcademy.ts";
import { isCollegiateSignableFreeAgent } from "./isCollegiateSignableFreeAgent.ts";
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

		let probSkip;
		if (__SPORT === "basketball") {
			probSkip = t.strategy === "rebuilding" ? 0.9 : 0.75;
		} else {
			probSkip = 0.5;
		}

		// Academies pursue anyone willing to play for $0 on every recruiting day.
		// Other teams still skip sometimes, except college teams under the floor.
		if (
			!isServiceAcademy(t.region) &&
			!underMinRoster &&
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
		const payroll = await team.getPayroll(t.tid);
		let salaryCapOverride: number | undefined;
		if (g.get("collegiateMode")) {
			const ts = await idb.cache.teamSeasons.indexGet(
				"teamSeasonsByTidSeason",
				[t.tid, g.get("season")],
			);
			salaryCapOverride = getTeamNilPoolLimit(t, ts);
		}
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
		const p = getBest(
			playersOnRoster,
			playersSortedForTeam,
			payroll,
			salaryCapOverride,
			t.region,
		);
		if (p) {
			// Remove from list of free agents
			playersSorted = playersSorted.filter((p2) => p2 !== p);

			const demand = getContractDemand(p);
			await player.sign(
				p,
				t.tid,
				{
					...demand,
					amount: getServiceAcademyContractAmount(demand.amount, p, t.region),
				},
				g.get("phase"),
			);
			await idb.cache.players.put(p);
			await team.rosterAutoSort(t.tid);
		}
	}
};

export default autoSign;
