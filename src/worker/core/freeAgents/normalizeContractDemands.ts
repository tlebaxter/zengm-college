import { idb } from "../../db/index.ts";
import { PLAYER, PHASE } from "../../../common/constants.ts";
import { team, player, draft } from "../index.ts";
import { g, helpers } from "../../util/index.ts";
import { getContractStartSeason } from "../../util/getContractStartSeason.ts";
import type { Player } from "../../../common/types.ts";
import { TOO_MANY_TEAMS_TOO_SLOW } from "../season/getInitialNumGamesConfDivSettings.ts";
import { countBy, last, orderBy } from "../../../common/utils.ts";
import { bySport } from "../../../common/sportFunctions.ts";
import { randInt, shuffle, uniform } from "../../../common/random.ts";
import {
	clampCollegiateContractExp,
	getCollegiatePreferredContractExp,
} from "../../../common/collegiateEligibility.ts";
import { getCumulativeWeights } from "./getCumulativeWeights.ts";
import { getInSeasonContractExp } from "./decreaseDemands.ts";
import { getContractSummaryOrThrow } from "../contract/index.ts";
import { getCollegiateWalkOnDecision } from "../player/collegiateWalkOn.ts";

const TEMP = 0.35;
const LEARNING_RATE = 0.5;
const DEFAULT_ROUNDS = 60;

const getExpiration = (
	p: Player,
	randomizeExp: boolean,
	contractStartSeason: number,
) => {
	const { ovr, pot } = last(p.ratings);

	// pot is predictable via age+ovr with R^2=0.94, so skip it b/c wasn't in data
	const age = g.get("season") - p.born.year;
	let years =
		1 +
		0.001629 * (age * age) -
		0.003661 * (age * ovr) +
		0.002178 * (ovr * ovr) +
		0 * pot;
	years = Math.round(years);

	// Randomize expiration for contracts generated at beginning of new game
	if (randomizeExp) {
		years = randInt(1, years);
		years = helpers.bound(years, 1, g.get("maxContractLength"));
	} else {
		years = helpers.bound(
			years,
			g.get("minContractLength"),
			g.get("maxContractLength"),
		);
	}

	if (g.get("collegiateMode")) {
		return getCollegiatePreferredContractExp(g.get("season"), g.get("phase"));
	}

	return contractStartSeason + years - 1;
};

// "includeExpiringContracts" - use this at the start of re-signing phase
// "freeAgentsOnly" - use this at the start of free agency phase
// "dummyExpiringContracts" - use this at beginning of regular season, or during season (like when releasing a player)
export const normalizeContractDemands = async ({
	type,
	pids,
	nextSeason,
}: {
	type:
		| "newLeague"
		| "freeAgentsOnly"
		| "includeExpiringContracts"
		| "dummyExpiringContracts";
	pids?: number[];
	nextSeason?: boolean;
}) => {
	if (pids && pids.length === 0) {
		return;
	}

	const pidsSet = pids ? new Set(pids) : undefined;

	// Higher means more unequal salaries
	const PARAM = bySport({
		baseball: 1,
		basketball: 0.5 * (type === "newLeague" ? 5 : 15),
		football: 1,
		hockey: 2.5,
	});

	const maxContract = g.get("maxContract");
	const minContract = g.get("minContract");
	const minDemand = g.get("collegiateMode") ? 0 : minContract;
	const salaryCap = g.get("salaryCap");
	const season = g.get("season");

	let numRounds = DEFAULT_ROUNDS;

	// 0 for FBGM because we don't actually do bidding there, it had too much variance. Instead, use the old genContract formula. Same if minContract and maxContract are the same, no point in doing auction.
	// Releasing specific players also skips the auction. The only saved output is those players' asks, and a college league is too big to bid the whole pool for that.
	const releaseSpecificPlayers =
		type === "dummyExpiringContracts" && pids !== undefined;
	if (
		bySport({
			baseball: true,
			basketball: releaseSpecificPlayers,
			football: true,
			hockey: releaseSpecificPlayers,
		}) ||
		minContract === maxContract ||
		g.get("numActiveTeams") >= TOO_MANY_TEAMS_TOO_SLOW
	) {
		numRounds = 0;
	}

	// See selectPlayer.ts - for hard cap, players are not auto signed, so special logic here
	let rookieSalaries: number[] | undefined;
	if (g.get("draftPickAutoContract") && g.get("salaryCapType") === "hard") {
		rookieSalaries = draft.getRookieSalaries();
	}

	// nextSeason is for newPhasePreseason, where season has already been incremented but phase has not been updated yet
	const contractStartSeason = getContractStartSeason(
		nextSeason ? PHASE.PRESEASON : undefined,
	);
	const minNewContractExp =
		contractStartSeason + g.get("minContractLength") - 1;

	const writeContractDemands = async (
		playerInfosToUpdate: {
			contractAmount: number;
			p: Player;
		}[],
	) => {
		for (const info of playerInfosToUpdate) {
			const p = info.p;

			let exp =
				rookieSalaries && p.draft.year === season
					? g.get("season") + draft.getRookieContractLength(p.draft.round)
					: getExpiration(p, type === "newLeague", contractStartSeason);

			// During regular season, should only look for short contracts that teams will actually sign
			const inSeasonShortContract =
				type === "dummyExpiringContracts" &&
				info.contractAmount >= maxContract / 4;
			if (inSeasonShortContract) {
				info.contractAmount = (info.contractAmount + maxContract / 4) / 2;
			}

			let amount = info.contractAmount;

			// HACK - assume within first 3 years it is a rookie contract. Only need to check players with draftPickAutoContract disabled, because otherwise there is other code handling rookie contracts.
			let labelAsRookieContract = rookieSalaries && p.draft.year === season;
			if (
				type === "newLeague" &&
				p.draft.round > 0 &&
				!g.get("draftPickAutoContract")
			) {
				if (g.get("season") <= p.draft.year + 3) {
					labelAsRookieContract = true;

					// Decrease salary by 50%, like in newPhaseResignPlayers
					amount /= 2;
				}
			}

			amount = helpers.bound(
				helpers.roundContract(amount),
				minDemand,
				maxContract,
			);

			if (inSeasonShortContract) {
				exp = getInSeasonContractExp(amount, contractStartSeason);
			}

			// Make sure to remove "temp" flag!
			p.contractDemand = {
				amount,
				exp,
			};
			if (
				p.tid === PLAYER.FREE_AGENT &&
				p.contractDemand.exp < minNewContractExp
			) {
				p.contractDemand.exp = minNewContractExp;
			}

			if (g.get("collegiateMode")) {
				const clampedExp = clampCollegiateContractExp(
					p,
					p.contractDemand.exp,
					g.get("season"),
					g.get("phase"),
					amount,
				);
				if (clampedExp !== undefined) {
					p.contractDemand.exp = clampedExp;
				}
			}

			if (labelAsRookieContract) {
				p.contractDemand.rookie = true;
			}
		}

		await idb.cache.players.putAll(playerInfosToUpdate.map((info) => info.p));
	};

	// A collegiate release only needs a new ask for that player. genContract does not look at other teams, so return before the league-wide scan. Other specific releases with numRounds 0 use the narrower load below. An auction still runs when numRounds is above 0.
	if (
		g.get("collegiateMode") &&
		type === "dummyExpiringContracts" &&
		pidsSet &&
		numRounds === 0
	) {
		const released: {
			contractAmount: number;
			p: Player;
		}[] = [];
		for (const pid of pids ?? []) {
			const p = await idb.cache.players.get(pid);
			if (!p) {
				continue;
			}
			if (
				p.tid !== PLAYER.FREE_AGENT &&
				getContractSummaryOrThrow(p).exp > season
			) {
				continue;
			}

			const contractAmount =
				rookieSalaries && p.draft.year === season
					? draft.getRookieSalary(p.draft, rookieSalaries)
					: player.genContract(p, false).amount;
			released.push({ contractAmount, p });
		}

		await writeContractDemands(released);
		return;
	}

	// Lower number results in higher bids (more players being selected, and therefore having increases) but seems to be too much in hypothetical FAs (everything except freeAgentsOnly) because we don't know that all these players are actually going to be available
	const NUM_BIDS_BEFORE_REMOVED = 2;

	// With no auction, a specific-player release only writes those players. Loading every roster and free agent first is wasted work.
	const playersAll =
		numRounds === 0 && pids
			? (
					await Promise.all(pids.map((pid) => idb.cache.players.get(pid)))
				).filter((p) => p !== undefined)
			: await idb.cache.players.indexGetAll("playersByTid", [
					PLAYER.FREE_AGENT,
					Infinity,
				]);
	let players;
	if (type === "newLeague") {
		players = playersAll;
	} else if (type === "freeAgentsOnly") {
		players = playersAll.filter((p) => p.tid === PLAYER.FREE_AGENT);
	} else {
		players = playersAll.filter(
			(p) =>
				p.tid === PLAYER.FREE_AGENT ||
				getContractSummaryOrThrow(p).exp <= season,
		);
	}

	// Store contracts here, so they can be edited without editing player object (for including dummy players in pool)
	const playerInfos = players.map((p) => {
		let dummy = false;
		if (pidsSet) {
			dummy = !pidsSet.has(p.pid);
		} else if (
			type === "dummyExpiringContracts" &&
			p.tid !== PLAYER.FREE_AGENT
		) {
			dummy = true;
		}

		const value = (p.value < 0 ? -1 : 1) * p.value ** 2;

		return {
			pid: p.pid,
			dummy,
			value,
			softmaxValue: value * TEMP,
			numBids: 0,
			contractAmount: helpers.bound(
				getContractSummaryOrThrow(p).amount,
				minDemand,
				maxContract,
			),
			p,
		};
	});

	let playerInfosCurrent: typeof playerInfos;
	if (type === "newLeague") {
		// For performance, especially for FBGM, just assume the bottom X% of the league will be min contracts
		const cutoff = Math.round(0.75 * playerInfos.length);
		const ordered = orderBy(playerInfos, "value", "desc");
		playerInfosCurrent = ordered.slice(0, cutoff);
	} else {
		playerInfosCurrent = playerInfos;
	}

	// Payroll is only read by the auction and by pro-football free agency, which scales asks to league cap space. A specific-player release does neither.
	const usesProFootballCapSpace =
		__SPORT === "football" &&
		!g.get("collegiateMode") &&
		numRounds === 0 &&
		maxContract !== minContract &&
		type === "freeAgentsOnly";
	const loadTeamPayrolls = async () => {
		const activeTeams = (await idb.cache.teams.getAll())
			.filter((t) => !t.disabled)
			.map((t) => ({
				...t,
				payroll: 0,
			}));
		for (const t of activeTeams) {
			const contracts = (await team.getContracts(t.tid)).filter((contract) => {
				if (pidsSet?.has(contract.pid)) {
					return false;
				}

				if (type === "newLeague" || type === "freeAgentsOnly") {
					return true;
				}

				return contract.exp > season;
			});
			t.payroll = await team.getPayroll(contracts);
		}
		return activeTeams;
	};
	const teams =
		numRounds > 0 || usesProFootballCapSpace ? await loadTeamPayrolls() : [];

	//console.time("foo");
	const updatedPIDs = new Set<number>();
	const randTeams = [...teams];
	for (let i = 0; i < numRounds; i++) {
		const OFFSET = LEARNING_RATE * (1 / (1 + i / numRounds) ** 4);
		const SCALE_UP = 1.0 + OFFSET;
		const SCALE_DOWN = 1.0 - OFFSET;

		for (const p of playerInfosCurrent) {
			p.numBids = 0;
		}
		shuffle(randTeams);
		for (const t of randTeams) {
			let capSpace = salaryCap - t.payroll;
			if (type === "newLeague") {
				if (g.get("salaryCapType") !== "hard") {
					// Simulating that teams could have gone over the cap to sign players with bird rights
					capSpace += salaryCap;
				} else {
					// Not sure why lol
					capSpace += 0.5 * salaryCap;
				}
			}

			const availablePlayers = playerInfosCurrent.filter(
				(p) =>
					p.contractAmount <= capSpace && p.numBids < NUM_BIDS_BEFORE_REMOVED,
			);
			while (capSpace > minDemand && availablePlayers.length > 0) {
				const weights = getCumulativeWeights(availablePlayers, PARAM);
				const draw = Math.random() * weights.at(-1)!;
				const p =
					availablePlayers[weights.findIndex((weight) => weight >= draw)]!;

				p.numBids += 1;
				capSpace -= p.contractAmount;
				if (capSpace > minDemand) {
					// Preserve the order used by weighted choice while removing unavailable players.
					let count = 0;
					for (const candidate of availablePlayers) {
						if (candidate !== p && !(candidate.contractAmount > capSpace)) {
							availablePlayers[count++] = candidate;
						}
					}
					availablePlayers.length = count;
				}
			}
		}

		// Players adjust expectations
		for (const p of playerInfosCurrent) {
			const playerBids = p.numBids;
			if (playerBids === 0) {
				// Got 0 bids - decrease demands
				if (p.contractAmount >= minDemand) {
					p.contractAmount = helpers.bound(
						p.contractAmount * SCALE_DOWN,
						minDemand,
						maxContract,
					);
					updatedPIDs.add(p.pid);
				}
			} else if (playerBids > 1) {
				// Got multiple bids - increase demands
				if (p.contractAmount <= maxContract) {
					p.contractAmount = helpers.bound(
						p.contractAmount * SCALE_UP,
						minDemand,
						maxContract,
					);
					updatedPIDs.add(p.pid);
				}
			}
		}
	}
	//console.timeEnd("foo");

	// For includeExpiringContracts, every player needs a new contract demand, even if his amount didn't change, because his exp is from his expiring contract
	const playerInfosToUpdate = playerInfos.filter((info) => {
		return (
			(type === "freeAgentsOnly" ||
				type === "newLeague" ||
				type === "includeExpiringContracts" ||
				numRounds === 0 ||
				updatedPIDs.has(info.pid)) &&
			!info.dummy
		);
	});

	// Set contract amounts to final values, especially for numRounds=0
	for (const info of playerInfosToUpdate) {
		const p = info.p;
		if (rookieSalaries && p.draft.year === season) {
			info.contractAmount = draft.getRookieSalary(p.draft, rookieSalaries);
		} else if (numRounds === 0) {
			info.contractAmount = player.genContract(p, type === "newLeague").amount;
		} else if (type === "newLeague") {
			info.contractAmount *= uniform(0.4, 1.1);
		}
	}
	const collegeDemandPass =
		g.get("collegiateMode") &&
		(type === "freeAgentsOnly" || type === "includeExpiringContracts");
	if (
		__SPORT === "football" &&
		numRounds === 0 &&
		maxContract !== minContract &&
		(type === "freeAgentsOnly" || collegeDemandPass)
	) {
		let totalCapSpace = 0;
		if (!g.get("collegiateMode")) {
			for (const t of teams) {
				totalCapSpace += helpers.bound(salaryCap - t.payroll, 0, Infinity);
			}
		}

		if (g.get("collegiateMode")) {
			// The chart is the ask. A small wobble keeps identical players from
			// posting the same number. Unspent NIL does not multiply the list.
			const playersToWobble =
				type === "includeExpiringContracts"
					? playerInfosToUpdate.filter(
							(info) => info.p.tid !== PLAYER.FREE_AGENT,
						)
					: playerInfosToUpdate;
			for (const info of playersToWobble) {
				info.contractAmount = Math.min(
					maxContract,
					Math.max(
						minDemand,
						helpers.roundContract(info.contractAmount * uniform(0.95, 1.05)),
					),
				);
			}
		} else if (totalCapSpace === 0) {
			// No cap space, min contracts for everyone
			for (const info of playerInfosToUpdate) {
				info.contractAmount = minDemand;
			}
		} else {
			const playerInfosToUpdateSorted = orderBy(
				playerInfosToUpdate,
				"value",
				"desc",
			);

			let numOpenRosterSpots = 0;
			const numPlayersByTid = countBy(playersAll, (p) => p.tid);
			for (const t of teams) {
				const numPlayers = numPlayersByTid[t.tid] ?? 0;
				numOpenRosterSpots += Math.max(0, g.get("maxRosterSize") - numPlayers);
			}

			// Pro FA: only the top free agents up to open roster spots keep a real ask
			const playersToScale = [];
			for (const [i, info] of playerInfosToUpdateSorted.entries()) {
				if (i + 1 < numOpenRosterSpots) {
					playersToScale.push(info);
				} else {
					info.contractAmount = minDemand;
				}
			}

			let topPlayersAmountSum = 0;
			for (const info of playersToScale) {
				topPlayersAmountSum += info.contractAmount;
			}

			// Adjust contracts of top players - bound is so it's not too crazy, especially in a new league
			const fraction =
				topPlayersAmountSum <= 0
					? 1
					: helpers.bound(totalCapSpace / topPlayersAmountSum, 0.6, 1.4);
			for (const info of playersToScale) {
				info.contractAmount =
					minDemand +
					(info.contractAmount - minDemand) * fraction * uniform(0.75, 1);
			}
		}
	}

	if (
		g.get("collegiateMode") &&
		__SPORT === "football" &&
		type === "includeExpiringContracts"
	) {
		for (const info of playerInfosToUpdate) {
			if (info.p.tid < 0) {
				continue;
			}
			const decision = await getCollegiateWalkOnDecision(info.p, info.p.tid);
			if (decision.oneYearWalkOn) {
				info.contractAmount = 0;
			}
		}
	}

	await writeContractDemands(playerInfosToUpdate);
};
