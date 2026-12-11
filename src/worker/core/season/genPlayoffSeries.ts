import { g } from "../../util/index.ts";
import type {
	TeamFiltered,
	PlayoffSeries,
	PlayoffSeriesTeam,
	PlayInTournament,
	ByConf,
	BowlSelectionState,
	FcsSelectionState,
} from "../../../common/types.ts";
import buildCollegiateFootballPostseason from "./genCollegiateFootballPostseason.ts";
import genPlayoffSeeds from "./genPlayoffSeeds.ts";
import { getPlayoffsByConf } from "./getPlayoffsByConf.ts";
import validatePlayoffSettings from "./validatePlayoffSettings.ts";
import { range } from "../../../common/utils.ts";
import { getNumPlayoffByes } from "./getNumPlayoffByes.ts";
import {
	ORDER_TEAMS_SEASON_ATTRS,
	ORDER_TEAMS_STATS,
	orderTeams,
} from "../../util/orderTeams.ts";
import { isSport } from "../../../common/sportFunctions.ts";
import {
	getFcsCids,
	getG5Cids,
	getP4Cids,
} from "../../../common/collegiateLeagueSetup.ts";
import {
	buildFcsFirstRound,
	type BracketGame,
} from "../../../common/collegiateCfp.ts";
import { team } from "../index.ts";

const PLAYOFF_SEASON_ATTRS = [
	...ORDER_TEAMS_SEASON_ATTRS,
	"confChampion",
] as const;

type MyTeam = TeamFiltered<
	["tid"],
	typeof ORDER_TEAMS_SEASON_ATTRS,
	typeof ORDER_TEAMS_STATS,
	number
>;

// The playoff settings don't work for the teams. Settings are validated when they change, but this can still happen, like if teams are removed later, or for hypothetical playoffs (see getFirstRoundSlotProbs). This is not logged here, it's up to the caller to handle it, like by showing the message to the user.
export class InvalidPlayoffSettingsError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "InvalidPlayoffSettingsError";
	}
}

type MinimalTeam = TeamFiltered<["tid"], ["cid", "winp"], any, number>;

const genTeam = (t: MinimalTeam, seed: number): PlayoffSeriesTeam => {
	return {
		tid: t.tid,
		cid: t.seasonAttrs.cid,
		seed,
		won: 0,
	};
};

// In a byConf playoff, this should be called once for each conference
export const makeMatchups = (
	teams: MinimalTeam[],
	numPlayoffTeams: number,
	numPlayoffByes: number,
) => {
	const seeds = genPlayoffSeeds(numPlayoffTeams, numPlayoffByes);

	const round = seeds.map((matchup) => {
		const home = genTeam(teams[matchup[0]]!, matchup[0] + 1);
		const away =
			matchup[1] !== undefined
				? genTeam(teams[matchup[1]]!, matchup[1] + 1)
				: undefined;

		return {
			home,
			away,
		};
	});

	let playIn: PlayInTournament | undefined;
	if (g.get("playIn")) {
		// Find the 2 last teams in the playoffs, and the 2 first teams out
		const playInTeams = teams.slice(numPlayoffTeams - 2, numPlayoffTeams + 2);

		if (playInTeams.length < 4) {
			throw new InvalidPlayoffSettingsError(
				"Not enough teams found for play-in tournament",
			);
		}

		playIn = [
			{
				home: genTeam(playInTeams[0]!, numPlayoffTeams - 1),
				away: genTeam(playInTeams[1]!, numPlayoffTeams),
			},
			{
				home: genTeam(playInTeams[2]!, numPlayoffTeams + 1),
				away: genTeam(playInTeams[3]!, numPlayoffTeams + 2),
			},
		];
	}

	return {
		round,
		playIn,
	};
};

export const getTidPlayIns = (playIns: PlayInTournament[]) => {
	const tids = [];
	for (const playIn of playIns) {
		for (const matchup of playIn) {
			tids.push(matchup.home.tid);
			if (matchup.away !== undefined) {
				tids.push(matchup.away.tid);
			}
		}
	}

	return tids;
};

const getTidPlayoffs = (series: PlayoffSeries["series"]) => {
	const tids = [];
	for (const matchup of series[0]!) {
		tids.push(matchup.home.tid);
		if (matchup.away !== undefined) {
			tids.push(matchup.away.tid);
		}
	}

	return tids;
};

const myValidatePlayoffSettings = ({
	numRounds,
	numPlayoffByes,
	numTeams,
	byConf,
}: Pick<
	Parameters<typeof validatePlayoffSettings>[0],
	"numRounds" | "numPlayoffByes" | "byConf"
> & {
	numTeams: number;
}) => {
	try {
		validatePlayoffSettings({
			numRounds,
			numPlayoffByes,
			numActiveTeams: numTeams,
			playIn: g.get("playIn"),
			byConf,
		});
	} catch (error) {
		// We need to stop executing because otherwise it will somehow have some other error due to invalid settings
		throw new InvalidPlayoffSettingsError(error.message);
	}
};

export const genPlayoffSeriesFromTeams = async (
	teams: MyTeam[],
	{
		byConf: byConfOverride,
		divisionRanks,
		season = g.get("season"),
		skipTiebreakers,
	}: {
		// Pass this to skip looking it up, for when this is called many times
		byConf?: ByConf;

		// See orderTeams
		divisionRanks?: Map<number, number>;

		// Use the playoff settings from this season. Teams are whatever is in `teams`, so they need to be the teams for this season too.
		season?: number;

		skipTiebreakers?: boolean;
	} = {},
): Promise<{
	byConf: ByConf;
	playIns?: PlayoffSeries["playIns"];
	series: PlayoffSeries["series"];
	tidPlayIn: number[];
	tidPlayoffs: number[];
}> => {
	const numRounds = g.get("numGamesPlayoffSeries", season).length;
	const confs = g.get("confs", season);
	const numTeams = teams.length;

	if (numRounds === 0) {
		return {
			byConf: false,
			series: [],
			tidPlayIn: [],
			tidPlayoffs: [],
		};
	}

	let playoffsByConf = byConfOverride ?? (await getPlayoffsByConf(season));

	const orderTeamsOptions = { divisionRanks, season, skipTiebreakers };

	let series: PlayoffSeries["series"] = range(numRounds).map(() => []);

	let playIns: PlayoffSeries["playIns"] = [];

	// We need enough playoff teams to have at least one per conference
	if (playoffsByConf !== false) {
		const numPlayoffByes = getNumPlayoffByes({
			numPlayoffByes: g.get("numPlayoffByes", season),
			byConf: playoffsByConf,
		});

		// Mostly for TypeScript to know this never changes to false
		const byConf = playoffsByConf;

		myValidatePlayoffSettings({
			numRounds,
			numPlayoffByes,
			numTeams,
			byConf,
		});

		const numPlayoffTeams = 2 ** numRounds - numPlayoffByes;
		const numPlayoffAndPlayInTeams =
			numPlayoffTeams + (g.get("playIn") ? 2 : 0);

		const teamsByCid = Map.groupBy(teams, (t) => t.seasonAttrs.cid);

		const numRoundsNeeded = Math.log2(byConf);

		if (numRounds === numRoundsNeeded) {
			// Special case - we have just enough teams, meaning every team in the playoffs is a 1 seed from their conference (like 2 conferences with 1 round, or 4 conferences and 2 rounds, or 8 and 3, etc.)
			let teamsMatchup = [];
			for (const conf of confs) {
				const teamsConf = teamsByCid.get(conf.cid);

				if (teamsConf && teamsConf.length >= 1) {
					// This sort determines conference champ. Sort inside makeMatchups call will determine home court advantage
					const sorted = await orderTeams(teamsConf, teams, orderTeamsOptions);
					teamsMatchup.push(sorted[0]!);

					if (teamsMatchup.length === 2) {
						const { round } = makeMatchups(
							await orderTeams(teamsMatchup, teams, orderTeamsOptions),
							numPlayoffTeams / byConf,
							numPlayoffByes / byConf,
						);
						series[0]!.push(...round);
						teamsMatchup = [];
					}
				} else {
					// Not enough teams in conference for playoff bracket
					playoffsByConf = false;
					break;
				}
			}
		} else if (numRounds > numRoundsNeeded) {
			for (const conf of confs) {
				const teamsConf = teamsByCid.get(conf.cid);

				if (
					teamsConf &&
					teamsConf.length >= numPlayoffAndPlayInTeams / byConf
				) {
					const { round, playIn } = makeMatchups(
						await orderTeams(teamsConf, teams, orderTeamsOptions),
						numPlayoffTeams / byConf,
						numPlayoffByes / byConf,
					);
					series[0]!.push(...round);
					if (playIn) {
						playIns.push(playIn);
					}
				} else {
					// Not enough teams in conference for playoff bracket
					playoffsByConf = false;
					playIns = [];
					break;
				}
			}
		} else {
			playoffsByConf = false;
		}
	}

	// Not an "else" because if the (playoffsByConf) branch fails it sets it to false and runs this as backup
	if (playoffsByConf === false) {
		const numPlayoffByes = getNumPlayoffByes({
			numPlayoffByes: g.get("numPlayoffByes", season),
			byConf: playoffsByConf,
		});

		myValidatePlayoffSettings({
			numRounds,
			numPlayoffByes,
			numTeams,
			byConf: playoffsByConf,
		});

		const numPlayoffTeams = 2 ** numRounds - numPlayoffByes;

		// Reset, in case it was partially set in prior branch
		series = range(numRounds).map(() => []);

		const { round, playIn } = makeMatchups(
			await orderTeams(teams, teams, orderTeamsOptions),
			numPlayoffTeams,
			numPlayoffByes,
		);
		series[0]!.push(...round);
		if (playIn) {
			playIns.push(playIn);
		}
	}

	const tidPlayIn = getTidPlayIns(playIns);
	const tidPlayoffs = getTidPlayoffs(series).filter(
		(tid) => !tidPlayIn.includes(tid),
	);

	for (const matchup of series[0]!) {
		for (const type of ["home", "away"] as const) {
			const t = matchup[type];
			if (t && tidPlayIn.includes(t.tid)) {
				t.pendingPlayIn = true;
			}
		}
	}

	if (playIns.length > 0) {
		return {
			byConf: playoffsByConf,
			playIns,
			series,
			tidPlayIn,
			tidPlayoffs,
		};
	}

	return {
		byConf: playoffsByConf,
		series,
		tidPlayIn,
		tidPlayoffs,
	};
};

const toFcsMatchup = (game: BracketGame) => ({
	home: {
		tid: game.home.tid,
		cid: game.home.cid,
		seed: game.home.seed,
		won: 0,
	},
	away: {
		tid: game.away.tid,
		cid: game.away.cid,
		seed: game.away.seed,
		won: 0,
	},
	name: game.name,
	dateLabel: game.dateLabel,
	postseasonOrder: game.postseasonOrder,
	neutralSite: false as const,
});

const genFcsPlayoffs = async (
	fcsEligible: any[],
	teams: any[],
	numRounds: number,
): Promise<{
	series: PlayoffSeries["series"];
	fcsSelection?: FcsSelectionState;
}> => {
	const sortedFcs = await orderTeams(fcsEligible, teams);
	if (isSport("football") || numRounds === 5) {
		const top24Fcs = sortedFcs.slice(0, 24);
		const series: PlayoffSeries["series"] = range(5).map(() => []);
		series[0] = buildFcsFirstRound(
			top24Fcs.map((team) => ({
				tid: team.tid,
				cid: team.seasonAttrs.cid,
			})),
		).map(toFcsMatchup);
		return {
			series,
			fcsSelection: {
				cursor: 0,
				loggedThrough: 0,
				done: top24Fcs.length === 0,
				seeds: top24Fcs.map((team, index) => ({
					seed: index + 1,
					tid: team.tid,
					cid: team.seasonAttrs.cid,
				})),
			},
		};
	}
	const numTeams = Math.pow(2, numRounds);
	const topTeams = sortedFcs.slice(0, numTeams);
	const { round } = makeMatchups(topTeams, numTeams, 0);
	const series: PlayoffSeries["series"] = range(numRounds).map(() => []);
	series[0] = round;
	return { series };
};

const genFbsPlayoffs = async (fbsTeams: any[], teams: any[]) => {
	const confs = g.get("confs");
	const p4Cids = getP4Cids(confs);
	const p4Leaders: any[] = [];
	for (const cid of p4Cids) {
		const confTeams = fbsTeams.filter((t) => t.seasonAttrs.cid === cid);
		if (confTeams.length > 0) {
			const sorted = await orderTeams(confTeams, teams);
			p4Leaders.push(sorted[0]);
		}
	}

	const g5Cids = getG5Cids(confs);
	const g5Teams = fbsTeams.filter((t) => g5Cids.has(t.seasonAttrs.cid));
	let topG5: any = null;
	if (g5Teams.length > 0) {
		const sortedG5 = await orderTeams(g5Teams, teams);
		topG5 = sortedG5[0];
	}

	const guaranteedTids = new Set<number>();
	for (const t of p4Leaders) {
		if (t) {
			guaranteedTids.add(t.tid);
		}
	}
	if (topG5) {
		guaranteedTids.add(topG5.tid);
	}

	const atLargeEligible = fbsTeams.filter((t) => !guaranteedTids.has(t.tid));
	const sortedAtLarge = await orderTeams(atLargeEligible, teams);

	const numGuaranteed = p4Leaders.length + (topG5 ? 1 : 0);
	const numAtLargeNeeded = Math.max(0, 24 - numGuaranteed);
	const selectedAtLarge = sortedAtLarge.slice(0, numAtLargeNeeded);

	const sortedP4Leaders = await orderTeams(p4Leaders, teams);

	const remaining20 = [];
	if (topG5) {
		remaining20.push(topG5);
	}
	remaining20.push(...selectedAtLarge);

	if (sortedP4Leaders.length + remaining20.length < 24) {
		const currentTids = new Set([
			...sortedP4Leaders.map((t) => t.tid),
			...remaining20.map((t) => t.tid),
		]);
		const extraAtLarge = sortedAtLarge.filter((t) => !currentTids.has(t.tid));
		remaining20.push(
			...extraAtLarge.slice(
				0,
				24 - (sortedP4Leaders.length + remaining20.length),
			),
		);
	}

	const sortedRemaining20 = await orderTeams(remaining20, teams);

	const finalPlayoffTeams = [...sortedP4Leaders, ...sortedRemaining20].slice(
		0,
		24,
	);

	const { round } = await makeMatchups(finalPlayoffTeams, 24, 8);

	const series: PlayoffSeries["series"] = range(5).map(() => []);
	series[0] = round;

	const tidPlayIn: number[] = [];
	const tidPlayoffs = finalPlayoffTeams.map((t) => t.tid);

	return {
		byConf: false as any,
		series,
		tidPlayIn,
		tidPlayoffs,
	};
};

const genPlayoffSeries = async (): Promise<{
	byConf: ByConf;
	playIns?: PlayInTournament[];
	series: PlayoffSeries["series"];
	tidPlayIn: number[];
	tidPlayoffs: number[];
	bowls?: any[];
	extraSeries?: PlayoffSeries["series"];
	selection?: BowlSelectionState;
	fcsSelection?: FcsSelectionState;
}> => {
	const teams = await team.getFormattedAll({
		attrs: ["tid", "region", "collegiateTier"],
		seasonAttrs: PLAYOFF_SEASON_ATTRS,
		stats: ORDER_TEAMS_STATS,
		season: g.get("season"),
		showNoStats: true,
	});

	const collegiateIncludeFcs = g.get("collegiateIncludeFcs") ?? true;

	if (g.get("collegiateMode")) {
		const fcsCids = getFcsCids(g.get("confs"));
		const isFcs = (t: MyTeam) => fcsCids.has(t.seasonAttrs.cid);
		const isFbs = (t: MyTeam) => !fcsCids.has(t.seasonAttrs.cid);

		const userTid = g.get("userTid");
		const userTeam = teams.find((t) => t.tid === userTid);
		const userIsFcs = userTeam ? isFcs(userTeam) : false;

		const numRounds = g.get("numGamesPlayoffSeries", "current").length;

		if (isSport("football")) {
			const football = await buildCollegiateFootballPostseason(
				teams.filter(isFbs),
				teams,
			);
			const cfpTids = new Set(football.tidPlayoffs);
			const fcsBracketTeams = teams.filter(
				(t) => isFcs(t) && !cfpTids.has(t.tid),
			);
			if (userIsFcs && !cfpTids.has(userTid)) {
				const fcs = await genFcsPlayoffs(fcsBracketTeams, teams, numRounds);
				return {
					byConf: false,
					series: fcs.series,
					tidPlayIn: [],
					tidPlayoffs: getTidPlayoffs(fcs.series),
					bowls: football.bowls,
					extraSeries: football.series,
					selection: football.selection,
					...(fcs.fcsSelection ? { fcsSelection: fcs.fcsSelection } : {}),
				};
			}
			const fcs = collegiateIncludeFcs
				? await genFcsPlayoffs(fcsBracketTeams, teams, numRounds)
				: undefined;
			return {
				byConf: false,
				series: football.series,
				tidPlayIn: [],
				tidPlayoffs: football.tidPlayoffs,
				bowls: football.bowls,
				extraSeries: fcs?.series,
				selection: football.selection,
				...(fcs?.fcsSelection ? { fcsSelection: fcs.fcsSelection } : {}),
			};
		}

		const BOWL_NAMES = [
			"Rose Bowl",
			"Sugar Bowl",
			"Orange Bowl",
			"Cotton Bowl",
			"Fiesta Bowl",
			"Peach Bowl",
			"Citrus Bowl",
			"ReliaQuest Bowl",
			"Gator Bowl",
			"Alamo Bowl",
			"Sun Bowl",
			"Liberty Bowl",
			"Holiday Bowl",
			"Las Vegas Bowl",
			"Pinstripe Bowl",
			"Fenway Bowl",
			"Military Bowl",
			"Duke's Mayo Bowl",
			"Texas Bowl",
			"Independence Bowl",
			"Guaranteed Rate Bowl",
			"Quick Lane Bowl",
			"Boca Raton Bowl",
			"Frisco Bowl",
			"Myrtle Beach Bowl",
			"Los Angeles Bowl",
			"New Mexico Bowl",
			"Cure Bowl",
			"Bahamas Bowl",
			"Famous Idaho Potato Bowl",
			"Camellia Bowl",
			"Hawaii Bowl",
			"Gasparilla Bowl",
			"First Responder Bowl",
			"Armed Forces Bowl",
			"Arizona Bowl",
			"68 Ventures Bowl",
			"New Orleans Bowl",
		];

		if (userIsFcs) {
			const fcsEligible = teams.filter(isFcs);
			const fcs = await genFcsPlayoffs(fcsEligible, teams, numRounds);
			const series = fcs.series;

			const tidPlayoffs = getTidPlayoffs(series);

			const fbsEligible = teams.filter(
				(t) => isFbs(t) && t.seasonAttrs.won >= 6,
			);
			const sortedFbs = await orderTeams(fbsEligible, teams);

			// Extra bracket: FBS Playoffs
			const fbsTeams = teams.filter(isFbs);
			const fbsPlayoffRes = isSport("football")
				? await genFbsPlayoffs(fbsTeams, teams)
				: await genPlayoffSeriesFromTeams(fbsTeams);
			const extraSeries = fbsPlayoffRes.series;

			const bowls: any[] = [];
			for (let i = 0; i < sortedFbs.length - 1; i += 2) {
				const homeTeam = sortedFbs[i]!;
				const awayTeam = sortedFbs[i + 1]!;
				const name =
					BOWL_NAMES[Math.floor(i / 2)] ?? `Bowl Game ${Math.floor(i / 2) + 1}`;
				bowls.push({
					name,
					home: {
						tid: homeTeam.tid,
						cid: homeTeam.seasonAttrs.cid,
						seed: i + 1,
						won: 0,
					},
					away: {
						tid: awayTeam.tid,
						cid: awayTeam.seasonAttrs.cid,
						seed: i + 2,
						won: 0,
					},
				});
			}

			return {
				byConf: false as any,
				series,
				tidPlayIn: [] as number[],
				tidPlayoffs,
				bowls,
				extraSeries,
			};
		} else {
			const fbsTeams = teams.filter(isFbs);
			const playoffRes = isSport("football")
				? await genFbsPlayoffs(fbsTeams, teams)
				: await genPlayoffSeriesFromTeams(fbsTeams);

			// Extra bracket: FCS Playoffs
			const fcs = collegiateIncludeFcs
				? await genFcsPlayoffs(teams.filter(isFcs), teams, numRounds)
				: undefined;
			const extraSeries = fcs?.series;

			const fbsPlayoffTids = [
				...playoffRes.tidPlayoffs,
				...playoffRes.tidPlayIn,
			];
			const fbsBowlEligible = fbsTeams.filter(
				(t) => t.seasonAttrs.won >= 6 && !fbsPlayoffTids.includes(t.tid),
			);
			const sortedFbsBowls = await orderTeams(fbsBowlEligible, teams);

			const bowls: any[] = [];
			for (let i = 0; i < sortedFbsBowls.length - 1; i += 2) {
				const homeTeam = sortedFbsBowls[i]!;
				const awayTeam = sortedFbsBowls[i + 1]!;
				const name =
					BOWL_NAMES[Math.floor(i / 2)] ?? `Bowl Game ${Math.floor(i / 2) + 1}`;
				bowls.push({
					name,
					home: {
						tid: homeTeam.tid,
						cid: homeTeam.seasonAttrs.cid,
						seed: i + 1,
						won: 0,
					},
					away: {
						tid: awayTeam.tid,
						cid: awayTeam.seasonAttrs.cid,
						seed: i + 2,
						won: 0,
					},
				});
			}

			return {
				byConf: playoffRes.byConf,
				playIns:
					"playIns" in playoffRes
						? (playoffRes.playIns as PlayInTournament[] | undefined)
						: undefined,
				series: playoffRes.series,
				tidPlayIn: playoffRes.tidPlayIn,
				tidPlayoffs: playoffRes.tidPlayoffs,
				bowls,
				extraSeries,
			};
		}
	}

	return genPlayoffSeriesFromTeams(teams);
};

export default genPlayoffSeries;
