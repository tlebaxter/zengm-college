import { draft, player, freeAgents } from "../../index.ts";
import {
	COLLEGIATE_FOOTBALL_POSITION_COUNTS,
	PHASE,
	PLAYER,
	POSITION_COUNTS,
} from "../../../../common/constants.ts";
import { groupByUnique, last, orderBy } from "../../../../common/utils.ts";
import type {
	PlayerWithoutKey,
	FlatContractInfo,
	Team,
	TeamSeasonWithoutKey,
} from "../../../../common/types.ts";
import { g, helpers } from "../../../util/index.ts";
import { shuffle } from "../../../../common/random.ts";
import { getTeamNilPoolLimit } from "../../../../common/collegiateNilPool.ts";
import { zeroCurrentAndFutureNil } from "../../../../common/collegiateServiceAcademy.ts";
import { syncCollegiateEligibilityFields } from "../../../../common/collegiateEligibility.ts";
import {
	COLLEGIATE_NIL_MAX_CONTRACT,
	getCollegiateMarketAsk,
} from "../../../../common/collegiateNilAsk.ts";
import {
	getCollegiateProgramProfiles,
	getCollegiateRosterOrder,
} from "../../../../common/collegiateProgramProfile.ts";
import { isSport } from "../../../../common/sportFunctions.ts";
import {
	getFootballJerseyNumberSide,
	usesSplitJerseyPools,
} from "../../player/genJerseyNumber.ts";
import { fitCollegiateRosterToBands } from "../../player/fitCollegiateRosterToBands.ts";

export const getNumPlayersPerTeam = () => {
	if (g.get("collegiateMode") && isSport("football")) {
		return g.get("maxRosterSize");
	}

	// 13 for basketball
	return Math.max(g.get("maxRosterSize") - 2, g.get("minRosterSize"));
};

type NilRosterRatings = {
	ovr: number;
	pot?: number;
	pos?: string;
};

type NilRosterPlayer = Pick<PlayerWithoutKey, "contractDemand" | "value"> & {
	contracts?: PlayerWithoutKey["contracts"];
	ratings?: readonly NilRosterRatings[];
	recruitStars?: 2 | 3 | 4 | 5;
};

export const getCollegiateFootballPositionCounts = () =>
	COLLEGIATE_FOOTBALL_POSITION_COUNTS;

const getNilPlayerOvr = (p: NilRosterPlayer) => {
	const ratings = p.ratings;
	if (ratings && ratings.length > 0) {
		return ratings.at(-1)!.ovr;
	}
	return p.value;
};

const getNilPlayerPos = (p: NilRosterPlayer) => {
	const ratings = p.ratings;
	if (ratings && ratings.length > 0) {
		return ratings.at(-1)!.pos;
	}
	return undefined;
};

const getNilPlayerAsk = (p: NilRosterPlayer) => {
	return getCollegiateMarketAsk({
		ovr: getNilPlayerOvr(p),
		pos: getNilPlayerPos(p),
		retention: true,
	});
};

const getMaxNilShare = (nilPoolLimit: number) => {
	if (nilPoolLimit <= 1000) {
		return 0.65;
	}
	if (nilPoolLimit <= 5000) {
		return 0.55;
	}
	if (nilPoolLimit <= 15000) {
		return 0.45;
	}
	return 0.35;
};

export const assignGeneratedNilContractsToRoster = <T extends NilRosterPlayer>(
	roster: T[],
	nilPoolLimit: number,
	options: {
		contractExp?: number;
		random?: () => number;
	} = {},
) => {
	for (const p of roster) {
		p.contractDemand ??= { amount: 0, exp: options.contractExp ?? 0 };
		p.contractDemand.amount = 0;
		if (options.contractExp !== undefined) {
			p.contractDemand.exp = options.contractExp;
		}
	}

	if (roster.length === 0 || nilPoolLimit <= 0) {
		return;
	}

	const spendLimit = Math.floor(nilPoolLimit * 0.75);
	if (spendLimit <= 0) {
		return;
	}

	const maxPlayerAmount = Math.floor(
		nilPoolLimit * getMaxNilShare(nilPoolLimit),
	);
	const paidPlayers = orderBy(
		roster.filter((p) => getNilPlayerAsk(p) > 0),
		(p) => getNilPlayerAsk(p),
		"desc",
	);
	let spent = 0;
	for (const p of paidPlayers) {
		const ask = Math.min(
			maxPlayerAmount,
			COLLEGIATE_NIL_MAX_CONTRACT,
			getCollegiateMarketAsk({
				ovr: getNilPlayerOvr(p),
				pos: getNilPlayerPos(p),
				retention: true,
			}),
		);
		const amount = helpers.roundContract(ask);
		if (amount <= 0 || spent + amount > spendLimit) {
			break;
		}
		p.contractDemand!.amount = amount;
		spent += amount;
	}

	const payroll = roster.reduce((sum, p) => sum + p.contractDemand!.amount, 0);
	if (payroll > nilPoolLimit) {
		keepRosterWithinNilPool(roster, nilPoolLimit);
	}
};

export const keepRosterWithinNilPool = <T extends NilRosterPlayer>(
	roster: T[],
	nilPoolLimit: number,
) => {
	// Finalize already turned the demand into a contract and deleted the demand.
	// A $0 pool has to clear those contract rows, or the roster still shows the pay.
	if (nilPoolLimit <= 0) {
		const season = g.get("season");
		for (const p of roster) {
			zeroCurrentAndFutureNil(p, season);
		}
		return;
	}

	let payroll = roster.reduce(
		(sum, p) => sum + (p.contractDemand?.amount ?? 0),
		0,
	);
	if (payroll <= 0 || payroll <= nilPoolLimit) {
		return;
	}

	const scale = (nilPoolLimit * 0.95) / payroll;
	for (const p of roster) {
		if (!p.contractDemand || p.contractDemand.amount <= 0) {
			continue;
		}

		p.contractDemand.amount = Math.max(
			0,
			helpers.roundContract(p.contractDemand.amount * scale),
		);
	}

	payroll = roster.reduce((sum, p) => sum + (p.contractDemand?.amount ?? 0), 0);
	if (payroll <= nilPoolLimit) {
		return;
	}

	for (const p of orderBy(
		roster.filter((p) => (p.contractDemand?.amount ?? 0) > 0),
		[
			(player) => getNilPlayerOvr(player),
			(player) => player.contractDemand!.amount,
		],
		["asc", "asc"],
	)) {
		payroll -= p.contractDemand!.amount;
		p.contractDemand!.amount = 0;

		if (payroll <= nilPoolLimit) {
			break;
		}
	}
};

export const createRandomPlayers = async ({
	activeTids,
	onlyFreeAgents,
	scoutingLevel,
	teams,
	teamSeasons,
}: {
	activeTids: number[];
	onlyFreeAgents: boolean;
	scoutingLevel: number;
	teams: (Pick<Team, "tid"> &
		Partial<
			Pick<Team, "retiredJerseyNumbers" | "region" | "collegiateTier">
		>)[];
	teamSeasons?: Pick<
		TeamSeasonWithoutKey,
		| "tid"
		| "nilPoolBase"
		| "nilPoolLimit"
		| "prestige"
		| "alumniWealth"
		| "boosterStrength"
	>[];
}) => {
	const players: PlayerWithoutKey[] = [];

	// Generate past 20 years of draft classes, unless forceRetireSeasons/forceRetireAge/draftAges make that infeasible
	let seasonsSimmed = 20;
	let seasonOffset = g.get("phase") >= PHASE.RESIGN_PLAYERS ? -1 : 0;
	const draftAges = (
		g.get("collegiateMode") ? [18, 19] : g.get("draftAges")
	) as [number, number];

	if (g.get("collegiateMode")) {
		seasonsSimmed = 5;
		seasonOffset = -1;
	} else {
		const forceRetireAge = g.get("forceRetireAge");
		const forceRetireSeasons = g.get("forceRetireSeasons");
		const averageDraftAge = Math.round((draftAges[0] + draftAges[1]) / 2);
		const forceRetireAgeDiff = forceRetireAge - averageDraftAge;
		let forceRetireDiff;
		if (forceRetireSeasons > 0 && forceRetireAgeDiff > 0) {
			forceRetireDiff = Math.min(forceRetireSeasons, forceRetireAgeDiff);
		} else {
			forceRetireDiff = Math.max(forceRetireSeasons, forceRetireAgeDiff);
		}
		if (forceRetireDiff > 0 && forceRetireDiff < seasonsSimmed) {
			seasonsSimmed = forceRetireDiff;
		} else {
			// Maybe add some extra seasons, for leagues when players start young
			const estimatedRetireAge = forceRetireDiff > 0 ? forceRetireAge : 35;
			const estimatedRetireAgeDiff = estimatedRetireAge - averageDraftAge;
			if (estimatedRetireAgeDiff > seasonsSimmed) {
				seasonsSimmed = estimatedRetireAgeDiff;
			}
		}
	}

	const NUM_PAST_SEASONS = seasonsSimmed + seasonOffset;

	// Keep synced with Dropdown.js seasonsAndOldDrafts and addRelatives
	const rookieSalaries = draft.getRookieSalaries();
	let keptPlayers: PlayerWithoutKey[] = [];
	const hsSigningClassPlayers: PlayerWithoutKey[] = [];
	const collegiateProgramProfiles = g.get("collegiateMode")
		? getCollegiateProgramProfiles(
				teams.filter(
					(
						t,
					): t is Pick<Team, "tid" | "region"> & {
						collegiateTier: NonNullable<Team["collegiateTier"]>;
					} => t.region !== undefined && t.collegiateTier !== undefined,
				),
			)
		: undefined;

	for (
		let numYearsAgo = NUM_PAST_SEASONS;
		numYearsAgo > seasonOffset;
		numYearsAgo--
	) {
		const playerClassYear = g.get("season") - numYearsAgo;
		let draftClass = await draft.genPlayersWithoutSaving(
			g.get("season"),
			scoutingLevel,
			[],
		);

		// value is needed for ordering the historical draft class. This is value AT THE TIME OF THE DRAFT! Will be regenerated below for subsequent use.
		for (const p of draftClass) {
			p.value = player.value(p, {
				ovrMean: 47,
				ovrStd: 10,
			});
		}

		// Very rough simulation of a draft
		draftClass = orderBy(draftClass, "value", "desc");
		const tids = collegiateProgramProfiles
			? getCollegiateRosterOrder(
					activeTids,
					collegiateProgramProfiles,
					numYearsAgo,
				)
			: [...activeTids];
		if (!collegiateProgramProfiles) {
			shuffle(tids);
		}

		for (const [i, p] of draftClass.entries()) {
			let round = 0;
			let pick = 0;
			const roundTemp = Math.floor(i / activeTids.length) + 1;

			if (roundTemp <= g.get("numDraftRounds")) {
				round = roundTemp;
				pick = (i % activeTids.length) + 1;
			}

			// Save these for later, because player.develop will overwrite them

			const pot = p.ratings[0].pot;
			const ovr = p.ratings[0].ovr;
			const skills = p.ratings[0].skills;

			// Develop player and see if he is still non-retired

			if (g.get("collegiateMode")) {
				p.highSchoolClassYear = playerClassYear;
			}

			await player.develop(p, numYearsAgo, true);

			if (g.get("collegiateMode")) {
				p.stats = [];
				if (numYearsAgo > 0) {
					p.collegiatePreLeagueSeasonsUsed = numYearsAgo;
				}
			}

			// Do this before developing, to save ratings
			if (g.get("collegiateMode")) {
				p.draft = {
					round: 0,
					pick: 0,
					tid: -1,
					year: playerClassYear,
					originalTid: -1,
					pot,
					ovr,
					skills,
				};
			} else {
				p.draft = {
					round,
					pick,
					tid: round === 0 ? -1 : tids[pick - 1]!,
					year: playerClassYear,
					originalTid: round === 0 ? -1 : tids[pick - 1]!,
					pot,
					ovr,
					skills,
				};
			}

			if (round === 0) {
				// Guaranteed contracts for undrafted players are overwritten below
				p.contractDemand!.exp = -Infinity;
			} else {
				let years;
				if (g.get("draftPickAutoContract")) {
					years = draft.getRookieContractLength(round);
				} else {
					// 2 years for 2nd round, 3 years for 1st round;
					years = Math.min(4 - round, 2);
				}

				const contract: FlatContractInfo = {
					amount: draft.getRookieSalary({ round, pick }, rookieSalaries),
					exp: g.get("season") - numYearsAgo + years,
				};
				if (g.get("draftPickAutoContract")) {
					contract.rookie = true;
				}

				player.setContractDemand(p, contract);
			}
			p.contractDemand!.temp = true;

			if (g.get("collegiateMode") && numYearsAgo === 0) {
				hsSigningClassPlayers.push(p);
			} else {
				keptPlayers.push(p);
			}
		}
	}

	// (g.get("maxRosterSize") + 1) for wiggle room (need min contract FAs sometimes)
	if (keptPlayers.length < (g.get("maxRosterSize") + 1) * activeTids.length) {
		throw new Error("Not enough players!");
	}

	const numPlayerPerTeam = getNumPlayersPerTeam();
	const maxNumFreeAgents = Math.round(
		(activeTids.length / 3) * g.get("maxRosterSize"),
	); // 150 for basketball

	// Needed for sorting the keptPlayers array and inside getBest (only if DRAFT_BY_TEAM_OVR)
	for (const p of keptPlayers) {
		p.value = player.value(p, {
			ovrMean: 47,
			ovrStd: 10,
		});
	}
	keptPlayers.sort((a, b) => b.value - a.value);

	// Keep track of number of players on each team
	const numPlayersByTid: Record<number, number> = {};

	for (const tid2 of activeTids) {
		numPlayersByTid[tid2] = 0;
	}

	const teamJerseyNumbersBySide: Record<
		number,
		{
			offense: string[];
			defense: string[];
		}
	> = {};

	const teamsByTid = groupByUnique(teams, "tid");
	const teamSeasonsByTid = teamSeasons ? groupByUnique(teamSeasons, "tid") : {};

	const addPlayerToTeam = async (p: PlayerWithoutKey, tid2: number) => {
		const occupiedBySide = teamJerseyNumbersBySide[tid2] ?? {
			offense: [],
			defense: [],
		};
		teamJerseyNumbersBySide[tid2] = occupiedBySide;

		const t = teamsByTid[tid2];
		const retiredJerseyNumbers =
			t?.retiredJerseyNumbers?.map((row) => row.number) ?? [];
		const side = getFootballJerseyNumberSide(last(p.ratings).pos);
		const occupiedJerseyNumbers = usesSplitJerseyPools()
			? occupiedBySide[side]
			: [...occupiedBySide.offense, ...occupiedBySide.defense];

		numPlayersByTid[tid2]! += 1;
		p.tid = tid2;
		if (
			g.get("collegiateMode") &&
			(p.highSchoolClassYear ?? p.draft.year) === g.get("season")
		) {
			p.transactions.push({
				season: g.get("season"),
				phase: g.get("phase"),
				tid: tid2,
				type: "freeAgent",
			});
		}
		player.setJerseyNumber(
			p,
			await player.genJerseyNumber(
				p,
				occupiedJerseyNumbers,
				retiredJerseyNumbers,
			),
		);

		if (p.jerseyNumber !== undefined) {
			occupiedBySide[side].push(p.jerseyNumber);
		}

		// Keep rookie contract, or no?
		if (
			p.contractDemand!.exp >= g.get("season") &&
			g.get("draftPickAutoContract")
		) {
			delete p.contractDemand!.temp;
		}

		players.push(p);
	};

	const probStillOnDraftTeam = (p: PlayerWithoutKey) => {
		let prob = 0; // Probability a player is still on his draft team

		const numYearsAgo =
			g.get("season") - (p.highSchoolClassYear ?? p.draft.year);

		if (typeof p.draft.round === "number") {
			if (numYearsAgo < 8) {
				prob = (8 - numYearsAgo) / 8; // 87.5% for last year, 75% for 2 years ago, etc
			} else {
				prob = 0.125;
			}

			if (p.draft.round > 1) {
				prob *= 0.75;
			}

			if (p.draft.round > 3) {
				prob *= 0.75;
			}

			if (p.draft.round > 5) {
				prob *= 0.75;
			}

			if (p.draft.round > 7) {
				prob *= 0.75;
			}
		}

		return prob;
	};

	// The current class starts enrolled. It is not a preseason signing pool.
	if (g.get("collegiateMode") && hsSigningClassPlayers.length > 0) {
		const freshmenPerTeam = Math.min(
			numPlayerPerTeam,
			Math.floor(hsSigningClassPlayers.length / activeTids.length),
		);
		for (const p of hsSigningClassPlayers) {
			player.setContractDemand(p, {
				amount: 0,
				exp: g.get("season"),
				temp: true,
			});
			p.value = player.value(p, {
				ovrMean: 47,
				ovrStd: 10,
			});
		}
		hsSigningClassPlayers.sort((a, b) => b.value - a.value);
		let freshmanPool = hsSigningClassPlayers;
		for (let i = 0; i < freshmenPerTeam; i++) {
			const tids = collegiateProgramProfiles
				? getCollegiateRosterOrder(activeTids, collegiateProgramProfiles, i)
				: [...activeTids];
			if (!collegiateProgramProfiles) {
				shuffle(tids);
			}
			for (const currentTid of tids) {
				if (numPlayersByTid[currentTid]! >= numPlayerPerTeam) {
					continue;
				}
				const currentTeam = teams.find((team) => team.tid === currentTid);
				const p = freeAgents.getBest(
					players.filter((p2) => p2.tid === currentTid),
					freshmanPool,
					undefined,
					undefined,
					currentTeam?.region,
				);
				if (!p) {
					continue;
				}
				freshmanPool = freshmanPool.filter((p2) => p2 !== p);
				await addPlayerToTeam(p, currentTid);
			}
		}
	}

	// Drafted players kept with own team, with some probability
	const playersStayedOnOwnTeam = new Set<PlayerWithoutKey>();
	for (let i = 0; i < numPlayerPerTeam * activeTids.length; i++) {
		const p = keptPlayers[i]!;

		if (
			p.draft.tid >= 0 &&
			Math.random() < probStillOnDraftTeam(p) &&
			numPlayersByTid[p.draft.tid]! < numPlayerPerTeam
		) {
			await addPlayerToTeam(p, p.draft.tid);
			playersStayedOnOwnTeam.add(p);
		}
	}
	keptPlayers = keptPlayers.filter((p) => !playersStayedOnOwnTeam.has(p));

	// Then add other players, up to the limit
	let rosterFillRound = 0;
	while (true) {
		const tids = collegiateProgramProfiles
			? getCollegiateRosterOrder(
					activeTids,
					collegiateProgramProfiles,
					rosterFillRound,
				)
			: [...activeTids];
		if (!collegiateProgramProfiles) {
			// Random order tids, so no team is a superpower
			shuffle(tids);
		}
		rosterFillRound += 1;
		let numTeamsDone = 0;

		for (const currentTid of tids) {
			if (numPlayersByTid[currentTid]! >= numPlayerPerTeam) {
				numTeamsDone += 1;
				continue;
			}

			const currentTeam = teams.find((team) => team.tid === currentTid);
			const p = freeAgents.getBest(
				players.filter((p2) => p2.tid === currentTid),
				keptPlayers,
				undefined,
				undefined,
				currentTeam?.region,
			);

			if (p) {
				keptPlayers = keptPlayers.filter((p2) => p2 !== p);
				await addPlayerToTeam(p, currentTid);
			} else {
				console.log(currentTid, "can't find player");
				numTeamsDone += 1;
			}
		}

		if (numTeamsDone === activeTids.length) {
			break;
		}
	}

	if (g.get("collegiateMode") && !onlyFreeAgents) {
		const programProfiles = isSport("football")
			? getCollegiateProgramProfiles(
					teams.filter(
						(
							t,
						): t is typeof t & {
							region: string;
							collegiateTier: NonNullable<Team["collegiateTier"]>;
						} => t.region !== undefined && t.collegiateTier !== undefined,
					),
				)
			: undefined;
		for (const tid of activeTids) {
			const t = teamsByTid[tid];
			if (!t || t.region === undefined) {
				continue;
			}

			const roster = players.filter((p) => p.tid === tid);
			const thresholds = programProfiles?.get(tid)?.rosterThresholds;
			if (thresholds && roster.length > 0) {
				fitCollegiateRosterToBands(roster, thresholds);
				// Cache is still empty during league creation, so this cannot use
				// updateValues, which reads every player from the cache.
				for (const p of roster) {
					p.value = player.value(p, {
						ovrMean: 47,
						ovrStd: 10,
					});
				}
			}
			assignGeneratedNilContractsToRoster(
				roster,
				getTeamNilPoolLimit(
					{
						region: t.region,
						collegiateTier: t.collegiateTier,
					},
					teamSeasonsByTid[tid],
				),
				{
					contractExp: g.get("season"),
				},
			);
			for (const p of roster) {
				delete p.contractDemand!.temp;
			}
		}
	}

	// Assume this is all 0 for a new league
	const numPlayersTradedAwayNormalized: Record<number, number> = {};
	for (const tid of activeTids) {
		numPlayersTradedAwayNormalized[tid] = 0;
	}

	const addToFreeAgents = async (p: PlayerWithoutKey | undefined) => {
		// TEMP DISABLE WITH ESLINT 9 UPGRADE eslint-disable-next-line @typescript-eslint/strict-boolean-expressions
		if (p) {
			// So half will be eligible to retire after the first season
			p.yearsFreeAgent = Math.random() > 0.5 ? 1 : 0;

			player.setContractDemand(p, {
				amount: g.get("collegiateMode") ? 0 : g.get("minContract"),
				exp: g.get("season"),
				temp: true,
			});
			await player.addToFreeAgents(
				p,
				numPlayersTradedAwayNormalized,
				"noContractToEnd",
			);
			players.push(p);
		}
	};

	// Finally, free agents. College leftovers are already a balanced mix, so the
	// position quota would throw away the spare class the portal is supposed to hold.
	if (g.get("collegiateMode")) {
		for (const p of keptPlayers.slice(0, maxNumFreeAgents)) {
			await addToFreeAgents(p);
		}
	} else if (Object.keys(POSITION_COUNTS).length === 0) {
		for (let i = 0; i < maxNumFreeAgents; i++) {
			await addToFreeAgents(keptPlayers[i]);
		}
	} else {
		// POSITION_COUNTS exists, so use it to keep a balanced list of free agents
		let positionCountsSum = 0;
		for (const positionCount of Object.values(POSITION_COUNTS)) {
			positionCountsSum += positionCount;
		}

		const groupedPlayers = Object.groupBy(keptPlayers, (p) => p.ratings[0].pos);

		for (const pos of Object.keys(groupedPlayers)) {
			const limit = Math.round(
				(maxNumFreeAgents * POSITION_COUNTS[pos]!) / positionCountsSum,
			);

			for (let i = 0; i < limit; i++) {
				await addToFreeAgents(groupedPlayers[pos]![i]);
			}
		}
	}

	if (g.get("collegiateMode")) {
		for (const p of players) {
			syncCollegiateEligibilityFields(p, g.get("season"), g.get("phase"));
		}
	}

	if (onlyFreeAgents) {
		// Okay, then why did we create the other players in the first place? Because this ensures the distribution of talent in the free agent pool is the same as in normal leagues.
		return players.filter((p) => p.tid === PLAYER.FREE_AGENT);
	}

	return players;
};
