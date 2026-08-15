import { finances } from "../index.ts";
import { PHASE, PLAYER } from "../../../common/constants.ts";
import { facilitiesEffectMood } from "../../../common/budgetLevels.ts";
import type { MoodComponents, Player } from "../../../common/types.ts";
import { idb } from "../../db/index.ts";
import { g, helpers, local } from "../../util/index.ts";
import { getNegotiationPids } from "../../views/negotiationList.ts";
import { getNumPlayersTradedAwayNormalized } from "./getNumPlayersTradedAwayNormalized.ts";
import { isSport } from "../../../common/sportFunctions.ts";
import { defaultGameAttributes } from "../../../common/defaultGameAttributes.ts";

const getMinFractionDiff = async (pid: number, tid: number) => {
	if (!isSport("basketball")) {
		return 0;
	}

	if (!local.minFractionDiffs) {
		const season = g.get("season");
		const playersAll = await idb.cache.players.getAll();

		const players = [];
		for (const p of playersAll) {
			let stats;
			for (let i = p.stats.length - 1; i >= 0; i--) {
				if (p.stats[i].season === season && !p.stats[i].playoffs) {
					stats = p.stats[i];
				} else if (p.stats[i] < season) {
					break;
				}
			}

			if (stats) {
				if (stats.minAvailable !== undefined && stats.minAvailable > 500) {
					players.push({
						pid: p.pid,
						tid: stats.tid,
						value: p.valueNoPot,

						// Fraction of available minutes that this player played
						fraction: stats.min / stats.minAvailable,
					});
				}
			}
		}

		players.sort((a, b) => b.value - a.value);

		local.minFractionDiffs = {};

		if (players.length < 100) {
			return 0;
		}

		// Logistic regression would be better than binning to find expected value, but no good library
		const BIN_SIZE = 20;
		const numBins = Math.ceil(players.length / BIN_SIZE);
		for (let i = 0; i < numBins; i++) {
			const binPlayers = players.slice(i * BIN_SIZE, (i + 1) * BIN_SIZE);
			let average = 0;
			for (const p of binPlayers) {
				average += p.fraction;
			}
			average /= binPlayers.length;
			for (const p of binPlayers) {
				local.minFractionDiffs[p.pid] = {
					tid: p.tid,
					diff: p.fraction - average,
				};
			}
		}
	}

	const p = local.minFractionDiffs[pid];
	if (!p || p.tid !== tid) {
		return 0;
	}

	return p.diff;
};

// Make components -2 to 2, then scale with traits to -5 to 5
const moodComponents = async (
	p: Player,
	tid: number,
): Promise<MoodComponents> => {
	const season = g.get("season");
	const phase = g.get("phase");

	const teamSeasons = await idb.cache.teamSeasons.indexGetAll(
		"teamSeasonsByTidSeason",
		[
			[tid, season - 2],
			[tid, season],
		],
	);
	const currentTeamSeason = teamSeasons.findLast((ts) => ts.season === season);

	const teams = helpers.addPopRank(await idb.cache.teams.getAll());
	const t = teams.find((t) => t.tid === tid);
	if (!t) {
		throw new Error(`tid ${tid} not found`);
	}

	const components: MoodComponents = {
		marketSize: 0,
		facilities: 0,
		teamPerformance: 0,
		hype: 0,
		loyalty: 0,
		trades: 0,
		playingTime: 0,
		rookieContract: 0,
		difficulty: 0,
		relatives: 0,
		hometown: 0,
		development: 0,
	};

	if (p.customMoodItems) {
		for (const row of p.customMoodItems) {
			if (row.tid === undefined || row.tid === tid) {
				if (!components.custom) {
					components.custom = [];
				}

				components.custom.push({
					amount: row.amount,
					text: row.text,
				});
			}
		}
	}

	if (g.get("collegiateMode") && t.collegiateTier !== undefined) {
		if (p.proximityWeight === undefined) {
			p.proximityWeight = Math.random() * 3 - 1; // uniform(-1, 2)
		}
		if (p.developmentWeight === undefined) {
			p.developmentWeight = Math.random() * 2; // uniform(0, 2)
		}

		if (p.proximityWeight !== 0 || p.developmentWeight !== 0) {
			const stateMap: Record<string, string> = {
				Boston: "MA",
				"New York": "NY",
				Brooklyn: "NY",
				Philadelphia: "PA",
				Toronto: "Canada",
				Chicago: "IL",
				Cleveland: "OH",
				Detroit: "MI",
				Indiana: "IN",
				Milwaukee: "WI",
				Atlanta: "GA",
				Charlotte: "NC",
				Miami: "FL",
				Orlando: "FL",
				Washington: "DC",
				Denver: "CO",
				Minnesota: "MN",
				"Oklahoma City": "OK",
				Portland: "OR",
				Utah: "UT",
				"Golden State": "CA",
				"Los Angeles": "CA",
				Phoenix: "AZ",
				Sacramento: "CA",
				Seattle: "WA",
				Dallas: "TX",
				Houston: "TX",
				Memphis: "TN",
				"New Orleans": "LA",
				"San Antonio": "TX",
			};
			const tState = stateMap[t.region] || "Other";
			const isSameState = p.born.loc === tState;

			const REGION_MAP: Record<string, string> = {
				TX: "South",
				LA: "South",
				OK: "South",
				AR: "South",
				GA: "South",
				FL: "South",
				SC: "South",
				NC: "South",
				TN: "South",
				AL: "South",
				VA: "South",
				KY: "South",
				MS: "South",
				OH: "Midwest",
				MI: "Midwest",
				IL: "Midwest",
				IN: "Midwest",
				WI: "Midwest",
				MN: "Midwest",
				IA: "Midwest",
				MO: "Midwest",
				KS: "Midwest",
				NE: "Midwest",
				CA: "West",
				OR: "West",
				WA: "West",
				NV: "West",
				AZ: "West",
				UT: "West",
				CO: "West",
				NY: "Northeast",
				PA: "Northeast",
				NJ: "Northeast",
				MA: "Northeast",
				CT: "Northeast",
				Other: "Other",
			};
			const ADJACENT: Record<string, string[]> = {
				TX: ["LA", "OK", "AR", "NM"],
				GA: ["FL", "SC", "NC", "TN", "AL"],
				FL: ["GA", "AL"],
				OH: ["MI", "IN", "KY", "WV", "PA"],
				PA: ["NY", "NJ", "DE", "MD", "WV", "OH"],
				NY: ["PA", "NJ", "CT", "MA", "VT"],
				MI: ["OH", "IN", "WI"],
				IL: ["WI", "IN", "IA", "MO"],
				NC: ["VA", "TN", "GA", "SC"],
				VA: ["MD", "WV", "NC", "TN", "KY"],
				AL: ["GA", "FL", "MS", "TN"],
				SC: ["NC", "GA"],
				TN: ["KY", "VA", "NC", "GA", "AL", "MS", "AR", "MO"],
				UT: ["WY", "CO", "NV", "ID", "AZ", "NM"],
				CO: ["WY", "NE", "KS", "OK", "NM", "AZ", "UT"],
				WY: ["MT", "SD", "NE", "CO", "UT", "ID"],
				ID: ["MT", "WY", "UT", "NV", "OR", "WA"],
				NV: ["OR", "ID", "UT", "AZ", "CA"],
				AZ: ["CA", "NV", "UT", "CO", "NM"],
				NM: ["AZ", "UT", "CO", "OK", "TX"],
				OR: ["WA", "ID", "NV", "CA"],
				WA: ["ID", "OR"],
				CA: ["OR", "NV", "AZ"],
				MT: ["ND", "SD", "WY", "ID"],
				ND: ["MN", "SD", "MT"],
				SD: ["ND", "MN", "IA", "NE", "WY", "MT"],
				NE: ["SD", "IA", "MO", "KS", "CO", "WY"],
				KS: ["NE", "MO", "OK", "CO"],
				OK: ["KS", "MO", "AR", "TX", "NM", "CO"],
				AR: ["MO", "TN", "MS", "LA", "TX", "OK"],
				LA: ["TX", "AR", "MS"],
				MS: ["LA", "AR", "TN", "AL"],
				KY: ["IL", "IN", "OH", "WV", "VA", "TN", "MO"],
				WV: ["OH", "PA", "MD", "VA", "KY"],
				MD: ["PA", "DE", "VA", "WV"],
				DE: ["PA", "NJ", "MD"],
				NJ: ["NY", "PA", "DE"],
				CT: ["NY", "MA", "RI"],
				MA: ["NY", "VT", "NH", "RI", "CT"],
				VT: ["NY", "MA", "NH"],
				NH: ["ME", "MA", "VT"],
				ME: ["NH"],
				RI: ["MA", "CT"],
				IA: ["MN", "WI", "IL", "MO", "NE", "SD"],
				WI: ["MI", "MN", "IA", "IL"],
				MN: ["ND", "SD", "IA", "WI", "MI"],
				IN: ["MI", "OH", "KY", "IL"],
				MO: ["IA", "IL", "KY", "TN", "AR", "OK", "KS", "NE"],
				Canada: ["NY", "VT", "NH", "ME", "MI", "MN", "ND", "MT", "WA", "ID"],
			};

			let proximityScore = 0;
			if (isSameState) proximityScore = 2.5;
			else if (ADJACENT[tState]?.includes(p.born.loc)) proximityScore = 1.5;
			else if (
				REGION_MAP[tState] === REGION_MAP[p.born.loc] &&
				REGION_MAP[tState] !== "Other"
			)
				proximityScore = 0.75;

			const recentSeasons = teamSeasons.filter((ts) => ts.season >= season - 2);
			let devScore = 0;
			if (recentSeasons.length > 0) {
				const avgPlayoffRounds =
					recentSeasons.reduce(
						(sum, ts) => sum + (ts.playoffRoundsWon || 0),
						0,
					) / recentSeasons.length;
				devScore = Math.min(2, avgPlayoffRounds * 1.5);
			} else {
				// Year 1 fallback: Baseline development appeal based on collegiate tier
				if (t.collegiateTier === "Power 4") devScore = 1.5;
				else if (t.collegiateTier === "G5") devScore = 1.0;
				else if (t.collegiateTier === "FCS") devScore = 0.75;
			}

			if (!components.custom) {
				components.custom = [];
			}

			if (p.proximityWeight > 0 && proximityScore > 0) {
				components.hometown += proximityScore * (p.proximityWeight / 2);
				components.custom.push({
					amount: proximityScore * (p.proximityWeight / 2),
					text: "Desires to play close to home",
				});
			} else if (p.proximityWeight < 0 && proximityScore > 0) {
				components.hometown -=
					proximityScore * (Math.abs(p.proximityWeight) / 2);
				components.custom.push({
					amount: -proximityScore * (Math.abs(p.proximityWeight) / 2),
					text: "Wants to play far from home state",
				});
			}

			if (p.developmentWeight > 0 && devScore > 0) {
				components.development += devScore * (p.developmentWeight / 2);
				components.custom.push({
					amount: devScore * (p.developmentWeight / 2),
					text: "Values program's recent developmental success",
				});
			}
		}
	}

	{
		// MARKET SIZE: -2 to 2, based on population rank
		const marketSize0to1 = (teams.length - t.popRank) / (teams.length - 1);
		components.marketSize = -2 + marketSize0to1 * 4;
	}

	{
		// FACILITIES: -2 to 2, based on facilities level
		const facilitiesLevel = await finances.getLevelLastThree("facilities", {
			t,
			teamSeasons,
		});
		components.facilities = facilitiesEffectMood(facilitiesLevel);
	}

	{
		// TEAM PERFORMANCE: -2 means no playoffs and 25% winning percentage. +2 means championship and 60% winning percentage, or 75% winning percentage
		if (currentTeamSeason) {
			const projectedRecord = {
				won: currentTeamSeason.won,
				lost: currentTeamSeason.lost,
				tied: currentTeamSeason.tied,
				otl: currentTeamSeason.otl,
			};

			// If a custom league file starts after the regular season, don't assume all teams have 0 winning percentage
			const leagueFileFromAfterSeason =
				g.get("phase") >= PHASE.PLAYOFFS &&
				projectedRecord.won === 0 &&
				projectedRecord.lost === 0 &&
				projectedRecord.tied === 0 &&
				projectedRecord.otl === 0;
			if (!leagueFileFromAfterSeason) {
				let wonTitle = false;

				// If season ongoing, project record and playoff success based on last year
				if (phase < PHASE.PLAYOFFS) {
					const previousSeason = teamSeasons.find(
						(ts) => ts.season === season - 1,
					);
					const previousRecord = {
						won: previousSeason ? previousSeason.won : 0,
						lost: previousSeason ? previousSeason.lost : 0,
						tied: previousSeason ? previousSeason.tied : 1,
						otl: previousSeason ? previousSeason.otl : 0,
					};

					const fractionComplete =
						(projectedRecord.won +
							projectedRecord.lost +
							projectedRecord.tied +
							projectedRecord.otl) /
						g.get("numGames");

					const currentGames =
						projectedRecord.won +
						projectedRecord.lost +
						projectedRecord.tied +
						projectedRecord.otl;
					const previousGames =
						previousRecord.won +
						previousRecord.lost +
						previousRecord.tied +
						previousRecord.otl;

					const remainingGames = helpers.bound(
						g.get("numGames") - currentGames,
						0,
						Infinity,
					);

					for (const key of ["won", "lost", "tied", "otl"] as const) {
						const currentFraction =
							currentGames > 0 ? projectedRecord[key] / currentGames : 0;
						const previousFraction =
							previousGames > 0 ? previousRecord[key] / previousGames : 0;

						projectedRecord[key] +=
							(currentFraction * fractionComplete +
								previousFraction * (1 - fractionComplete)) *
							remainingGames;
					}

					if (previousSeason) {
						wonTitle =
							previousSeason.playoffRoundsWon >=
							g.get("numGamesPlayoffSeries", season - 1).length;
					}
				} else {
					wonTitle =
						currentTeamSeason.playoffRoundsWon >=
						g.get("numGamesPlayoffSeries", "current").length;
				}

				let winp = helpers.calcWinp(projectedRecord);
				if (wonTitle) {
					// If won title, equivalent to extra 15%, so 60% winp and title maxes it out
					winp += 0.15;
				}

				if (isSport("hockey")) {
					// 40% to 60% -> -2 to 2
					components.teamPerformance = -2 + ((winp - 0.4) * 4) / 0.2;
				} else {
					// 25% to 75% -> -2 to 2
					components.teamPerformance = -2 + ((winp - 0.25) * 4) / 0.5;
				}

				// Negative matters more
				if (isSport("basketball") && components.teamPerformance < 0) {
					components.teamPerformance *= 2;
				}

				// Set upper bound, in case went over due to playoff bonus
				components.teamPerformance = helpers.bound(
					components.teamPerformance,
					-Infinity,
					2,
				);
			}
		}
	}

	{
		// HYPE
		if (currentTeamSeason) {
			components.hype = -2 + 4 * currentTeamSeason.hype;
		}
	}

	{
		// LOYALTY
		const numSeasonsWithTeam = p.stats.filter((row) => row.tid === tid).length;
		components.loyalty = numSeasonsWithTeam / 8;

		let wantsToReSign = p.tid === tid;
		if (
			!wantsToReSign &&
			p.tid === PLAYER.FREE_AGENT &&
			phase === PHASE.RESIGN_PLAYERS
		) {
			// Is this a free agent that a user team can re-sign? If so, apply bonus only for that team.
			const negotiationPids = await getNegotiationPids(tid);
			wantsToReSign = negotiationPids.has(p.pid);
		}

		if (wantsToReSign) {
			components.loyalty += isSport("football") ? 5 : 2;
		}
	}

	{
		// TRADES
		let numPlayersTradedAwayNormalized;
		if (p.tid === PLAYER.FREE_AGENT) {
			numPlayersTradedAwayNormalized = p.numPlayersTradedAwayNormalized?.[tid];
		}
		if (numPlayersTradedAwayNormalized === undefined) {
			numPlayersTradedAwayNormalized = getNumPlayersTradedAwayNormalized(
				teamSeasons,
				season,
			);
		}

		components.trades = helpers.bound(
			-(numPlayersTradedAwayNormalized - 5) / 4,
			-Infinity,
			0,
		);
	}

	{
		// PLAYING TIME
		const diff = await getMinFractionDiff(p.pid, tid);
		components.playingTime = diff * 10;
	}

	{
		// ROOKIE CONTRACT
		if (
			p.contract.rookieResign ||
			p.contract.rookie ||
			p.tid === PLAYER.UNDRAFTED
		) {
			components.rookieContract = 8;
		}
	}

	{
		// Relatives
		if (p.relatives.length > 0) {
			const relativePids = new Set(p.relatives.map((relative) => relative.pid));
			const players = await idb.cache.players.indexGetAll("playersByTid", tid);
			const teamPids = new Set(players.map((p) => p.pid));
			const relativesOnTeam = teamPids.intersection(relativePids);
			components.relatives = 2 * relativesOnTeam.size;
		}
	}

	// Apply difficulty modulation
	const difficulty = g.get("spectator")
		? defaultGameAttributes.difficulty
		: g.get("difficulty");
	if (g.get("userTids").includes(tid) && !g.get("spectator")) {
		if (difficulty !== 0) {
			for (const key of helpers.keys(components)) {
				if (key === "custom") {
					continue;
				}

				// Higher difficulty should result in lower mood, but we don't want to swap signs because that'd make for weird output (like complaining about team success when you won the title... but it's okay to just have it at 0 and say nothing)
				if (difficulty > 0) {
					if (components[key] > 0) {
						components[key] /= 1 + difficulty;
					} else {
						components[key] *= 1 + difficulty;
					}
				} else {
					if (components[key] > 0) {
						components[key] *= 1 - difficulty;
					} else {
						components[key] /= 1 - difficulty;
					}
				}
			}
		}
	} else {
		// At default difficulty, make players more likely to refuse. Decrease this, and players will be more likely to enter free agency
		const amount = 0.5 - helpers.bound(difficulty / 2, -0.25, 0.25);
		for (const key of helpers.keys(components)) {
			if (key === "custom") {
				continue;
			}

			if (amount > 0) {
				if (components[key] > 0) {
					components[key] /= 1 + amount;
				} else {
					components[key] *= 1 + amount;
				}
			} else {
				if (components[key] > 0) {
					components[key] *= 1 - amount;
				} else {
					components[key] /= 1 - amount;
				}
			}
		}
	}

	// Bound all components - they don't all have the same bounds!
	components.marketSize = helpers.bound(components.marketSize, -2, 2);
	components.facilities = helpers.bound(components.facilities, -2, 2);
	components.teamPerformance = helpers.bound(
		components.teamPerformance,
		-Infinity,
		2,
	);
	components.hype = helpers.bound(components.hype, -2, 2);
	components.loyalty = helpers.bound(components.loyalty, 0, Infinity);
	components.trades = helpers.bound(components.trades, -Infinity, 0);
	components.playingTime = helpers.bound(components.playingTime, -Infinity, 2);
	components.rookieContract = helpers.bound(
		components.rookieContract,
		0,
		Infinity,
	);

	// Apply traits modulation
	if (g.get("playerMoodTraits")) {
		if (p.moodTraits.includes("F")) {
			components.marketSize *= 2.5;
			components.hype *= 2.5;
			components.playingTime *= 2.5;
		}
		if (p.moodTraits.includes("L")) {
			components.marketSize *= 0.5;
			components.loyalty *= 2.5;
			components.trades *= 2.5;
		}
		if (p.moodTraits.includes("$")) {
			components.facilities *= 1.5;
			components.marketSize *= 0.5;
			components.teamPerformance *= 0.5;
		}
		if (p.moodTraits.includes("W")) {
			components.marketSize *= 0.5;
			components.playingTime *= 0.5;
			components.teamPerformance *= 2.5;
		}
		if (p.moodTraits.includes("H")) {
			components.hometown *= 2.5;
		}
		if (p.moodTraits.includes("D")) {
			components.development *= 2.5;
		}
	}

	return components;
};

export default moodComponents;
