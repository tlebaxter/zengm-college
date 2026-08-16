import { PLAYER } from "../../../common/constants.ts";
import { draft, player, season, team, league } from "../index.ts";
import { idb } from "../../db/index.ts";
import {
	achievement,
	g,
	helpers,
	local,
	toUI,
	logEvent,
} from "../../util/index.ts";
import type {
	Conditions,
	PhaseReturn,
	Player,
	LogEventType,
	GameAttributesLeague,
} from "../../../common/types.ts";
import setGameAttributes from "../league/setGameAttributes.ts";
import { doExpand, doRelocate } from "./relocateExpand.ts";
import addAward from "../player/addAward.ts";
import { analyticsEventLocal } from "../../../common/analyticsEventLocal.ts";
import { updateColaAfterPlayoffs } from "../draft/cola.ts";
import { last } from "../../../common/utils.ts";
import { randInt, shuffle, truncGauss } from "../../../common/random.ts";
import { genMessage } from "./genMessage.ts";
import { defaultGameAttributes } from "../../../common/defaultGameAttributes.ts";
import { env } from "../../util/env.ts";
import { orderTeams } from "../../util/orderTeams.ts";
import { updateAlumniWealth } from "../collegiate/updateAlumniWealth.ts";
import { computeStarBoosts } from "../collegiate/computeStarBoosts.ts";
import {
	clampCollegiateContractExp,
	syncCollegiateEligibilityFields,
} from "../../../common/collegiateEligibility.ts";
import { getServiceAcademyOutgoingPortalBlockReason } from "../../../common/collegiateServiceAcademy.ts";
import { setCollegiatePortalFromTid } from "../../../common/collegiateTransferFrom.ts";
import queueFeederDraftExport from "../feeder/exportCollegiateDraftClass.ts";
import { preparePlayerForFeederRetire } from "../feeder/retireForFeederDraft.ts";
import { hasLinkedProAttributes } from "../feeder/hasLinkedProLeague.ts";
import { getCollegiateChampionshipRounds } from "../../../common/collegiatePostseason.ts";

const INFLATION_GAME_ATTRIBUTES = [
	"salaryCap",
	"minContract",
	"maxContract",
	"minPayroll",
	"luxuryPayroll",
] as const;

const upcomingScheduledEventBlocksInflation = async () => {
	const scheduledEvents = await idb.getCopies.scheduledEvents(
		undefined,
		"noCopyCache",
	);
	return scheduledEvents.some((event) => {
		if (event.type === "gameAttributes") {
			for (const key of INFLATION_GAME_ATTRIBUTES) {
				if (Object.hasOwn(event.info, key)) {
					return true;
				}
			}
		}
	});
};

const doInflation = async (conditions: Conditions) => {
	if (g.get("collegiateMode")) {
		return;
	}

	if (await upcomingScheduledEventBlocksInflation()) {
		return;
	}

	const inflationMin = g.get("inflationMin");
	const inflationMax = g.get("inflationMax");
	const inflationAvg = g.get("inflationAvg");
	const inflationStd = g.get("inflationStd");

	let inflation;

	if (inflationMin === inflationMax) {
		inflation = inflationMin;
	} else if (inflationStd === 0) {
		inflation = helpers.bound(inflationAvg, inflationMin, inflationMax);
	} else {
		try {
			inflation = truncGauss(
				inflationAvg,
				inflationStd,
				inflationMin,
				inflationMax,
			);
		} catch {
			inflation = randInt(inflationMin, inflationMax);
		}
	}

	// Round to 0.1%
	inflation = Math.round(inflation * 10) / 10;

	if (inflation === 0) {
		return;
	}

	const updatedGameAttributes: Partial<GameAttributesLeague> = {};

	for (const key of INFLATION_GAME_ATTRIBUTES) {
		const oldValue = g.get(key);
		const newValue = helpers.roundContract(oldValue * (1 + inflation / 100));
		if (oldValue !== newValue) {
			updatedGameAttributes[key] = helpers.roundContract(
				g.get(key) * (1 + inflation / 100),
			);
		}
	}

	if (Object.keys(updatedGameAttributes).length > 0) {
		await league.setGameAttributes(updatedGameAttributes);

		logEvent(
			{
				type: "gameAttribute",
				text: `An inflation rate of ${inflation}% ${
					inflation > 0 ? "increased" : "decreased"
				} the salary cap to ${helpers.formatCurrency(
					g.get("salaryCap") / 1000,
					"M",
				)}.`,
				tids: [],
				persistent: true,
				hideInLiveGame: true,
				extraClass: "",
				score: 20,
			},
			conditions,
		);
	}
};

const setChampNoPlayoffs = async (conditions: Conditions) => {
	const teams = await idb.getCopies.teamsPlus(
		{
			attrs: ["tid"],
			seasonAttrs: [
				"cid",
				"did",
				"won",
				"lost",
				"tied",
				"otl",
				"winp",
				"pts",
				"wonDiv",
				"lostDiv",
				"tiedDiv",
				"otlDiv",
				"wonConf",
				"lostConf",
				"tiedConf",
				"otlConf",
			],
			stats: ["pts", "oppPts", "gp"],
			season: g.get("season"),
			showNoStats: true,
		},
		"noCopyCache",
	);

	const ordered = await orderTeams(teams, teams);

	const { tid } = ordered[0]!;

	const teamSeason = await idb.cache.teamSeasons.indexGet(
		"teamSeasonsByTidSeason",
		[tid, g.get("season")],
	);
	if (!teamSeason) {
		return;
	}

	teamSeason.playoffRoundsWon = 0;
	teamSeason.hype += 0.2;
	teamSeason.hype = helpers.bound(teamSeason.hype, 0, 1);

	logEvent(
		{
			type: "playoffs",
			text: `The <a href="${helpers.leagueUrl([
				"roster",
				`${g.get("teamInfoCache")[tid]?.abbrev}_${tid}`,
				g.get("season"),
			])}">${
				g.get("teamInfoCache")[tid]?.name
			}</a> finished in 1st place and are league champions!`,
			showNotification: true,
			hideInLiveGame: true,
			tids: [tid],
			score: 20,
			saveToDb: true,
		},
		conditions,
	);

	await idb.cache.teamSeasons.put(teamSeason);
};

const doThanosMode = async (conditions: Conditions) => {
	const thanosCooldownEnd = g.get("thanosCooldownEnd");
	if (
		(thanosCooldownEnd === undefined || g.get("season") >= thanosCooldownEnd) &&
		Math.random() < g.get("challengeThanosMode") / 100
	) {
		const activePlayers = await idb.cache.players.indexGetAll("playersByTid", [
			0,
			Infinity,
		]);
		shuffle(activePlayers);
		const snappedPlayers = activePlayers.slice(0, activePlayers.length / 2);

		const userSnappedPlayers = [];

		for (const p of snappedPlayers) {
			// Real players are retired players are  killed
			if (p.tid === g.get("userTid")) {
				userSnappedPlayers.push(p);
			}

			let action;
			let type: LogEventType;
			if (p.real) {
				action = "retired due to";
				type = "retired";
			} else {
				p.diedYear = g.get("season");
				action = "was killed in";
				type = "tragedy";
			}
			logEvent(
				{
					type,
					text: `<a href="${helpers.leagueUrl(["player", p.pid])}">${
						p.firstName
					} ${p.lastName}</a> ${action} a Thanos snap.`,
					showNotification: false,
					pids: [p.pid],
					tids: [p.tid],
					score: 20,
				},
				conditions,
			);

			await player.retire(p, conditions, {
				logRetiredEvent: false,
			});
			await idb.cache.players.put(p);
		}

		let text = "A Thanos event has occured! ";
		const numPlayers = userSnappedPlayers.length;
		if (numPlayers === 0) {
			text += "Somehow your team did not lose any players.";
		} else {
			text += `Your team lost ${numPlayers} ${helpers.plural(
				"player",
				numPlayers,
			)}: `;
			for (let i = 0; i < numPlayers; i++) {
				const p = userSnappedPlayers[i]!;
				if (i > 0 && numPlayers === 2) {
					text += " and ";
				} else if (i > 0 && i === numPlayers - 1) {
					text += ", and ";
				} else if (i > 0) {
					text += ", ";
				}

				text += `<a href="${helpers.leagueUrl(["player", p.pid])}">${
					p.firstName
				} ${p.lastName}</a>`;
			}
			text += ".";
		}
		logEvent(
			{
				type: "tragedy",
				text,
				showNotification: true,
				pids: [],
				tids: [g.get("userTid")],
				persistent: true,
			},
			conditions,
		);

		// Make sure another event won't happen within the next 2 seasons to prevent running out of players
		await league.setGameAttributes({
			thanosCooldownEnd: g.get("season") + 3,
		});
	}
};

const doSisyphusMode = async (conditions: Conditions) => {
	const { swappedTid } = await league.swapWorstRoster(true);
	let text = "Sisyphus Mode activated! ";
	const tids = [g.get("userTid")];
	if (swappedTid !== undefined) {
		const teamInfo = g.get("teamInfoCache")[swappedTid]!;
		text += `Your roster has been swapped with the worst team in the league, the ${teamInfo.region} ${teamInfo.name}.`;
		tids.push(swappedTid);
	} else {
		text +=
			"But somehow your roster is already the worst in the league, so it didn't do anything.";
	}

	logEvent(
		{
			type: "sisyphusTeam",
			text,
			showNotification: true,
			hideInLiveGame: true,
			pids: [],
			tids,
			persistent: true,
			score: 20,
		},
		conditions,
	);
};

const updateCollegiateMetrics = async (conditions: Conditions) => {
	if (!g.get("collegiateMode")) {
		return;
	}

	const season = g.get("season");
	const teams = await idb.cache.teams.getAll();
	const activePlayers = await idb.cache.players.indexGetAll("playersByTid", [
		PLAYER.FREE_AGENT,
		Infinity,
	]);
	const awards = await idb.cache.awards.get(season);

	const maxPop = Math.max(...teams.map((t) => t.pop));
	const numPlayoffRounds = g.get("numGamesPlayoffSeries", "current").length;

	for (const t of teams) {
		if (t.collegiateTier === undefined) {
			continue;
		}

		const ts = await idb.cache.teamSeasons.indexGet("teamSeasonsByTidSeason", [
			t.tid,
			season,
		]);
		if (!ts) {
			continue;
		}

		const prevTs = await idb.cache.teamSeasons.indexGet(
			"teamSeasonsByTidSeason",
			[t.tid, season - 1],
		);
		const prevPrevTs = await idb.cache.teamSeasons.indexGet(
			"teamSeasonsByTidSeason",
			[t.tid, season - 2],
		);

		ts.historyUEFA = prevTs?.historyUEFA ? [...prevTs.historyUEFA] : [];
		ts.historyDraft = prevTs?.historyDraft ? [...prevTs.historyDraft] : [];
		ts.alumniWealth =
			prevTs?.alumniWealth !== undefined
				? prevTs.alumniWealth
				: (() => {
						if (t.collegiateTier === "P4") {
							return randInt(65, 90);
						}
						if (t.collegiateTier === "G6") {
							return randInt(40, 60);
						}
						return randInt(20, 45);
					})();

		// A. SUCCESS SCORE (UEFA STYLE)
		const winp =
			ts.won + ts.lost + ts.tied + ts.otl > 0
				? ts.won / (ts.won + ts.lost + ts.tied + ts.otl)
				: 0.5;
		let currentSeasonSuccessPoints = winp * 10;

		const madePostseason =
			ts.playoffRoundsWon >= 0 && (ts.won >= 6 || ts.playoffRoundsWon > 0);
		if (madePostseason) {
			currentSeasonSuccessPoints += 5;
		}

		if (ts.playoffRoundsWon > 0) {
			currentSeasonSuccessPoints += ts.playoffRoundsWon * 10;
		}

		const wonTitle =
			ts.playoffRoundsWon >= g.get("numGamesPlayoffSeries", "current").length;
		if (wonTitle && ts.playoffRoundsWon > 0) {
			currentSeasonSuccessPoints += 25;
		}

		ts.historyUEFA.push(currentSeasonSuccessPoints);
		if (ts.historyUEFA.length > 5) {
			ts.historyUEFA.shift();
		}

		const rollingUEFA = ts.historyUEFA.reduce((sum, val) => sum + val, 0);
		const successScore = Math.min(100, rollingUEFA / 1.5);
		ts.uefaCoefficient = successScore;

		// B. DRAFT PIPELINE SCORE
		let currentSeasonDraftPoints = 0;
		const teamName = `${t.region} ${t.name}`;
		for (const p of activePlayers) {
			if (
				p.college === teamName &&
				p.draft &&
				p.draft.year === season &&
				p.draft.round > 0
			) {
				if (p.draft.round === 1) {
					currentSeasonDraftPoints += 5;
				} else if (p.draft.round === 2) {
					currentSeasonDraftPoints += 2;
				} else {
					currentSeasonDraftPoints += 1;
				}
			}
		}

		ts.historyDraft.push(currentSeasonDraftPoints);
		if (ts.historyDraft.length > 5) {
			ts.historyDraft.shift();
		}

		const rollingDraftPoints = ts.historyDraft.reduce(
			(sum, val) => sum + val,
			0,
		);
		const draftScore = Math.min(100, rollingDraftPoints * 4);
		ts.draftPipeline = draftScore;

		// C. SCHOOL & CITY SIZE (MARKET WEIGHT)
		const cityWeight =
			maxPop > 0
				? Math.min(100, Math.max(0, (Math.log(t.pop) / Math.log(maxPop)) * 100))
				: 50;

		ts.schoolSize = ts.schoolSize || randInt(15, 45) * 1000;
		ts.alumniSize = ts.alumniSize || ts.schoolSize * 10;
		const schoolWeight = Math.min(100, (ts.schoolSize / 65000) * 100);

		// D. ALUMNI WEALTH (10-year rolling, gradual drift)
		const alumniUpdate = updateAlumniWealth({
			alumniWealth: ts.alumniWealth,
			alumniWealthBaseline:
				prevTs?.alumniWealthBaseline ?? ts.alumniWealthBaseline,
			historyAlumniSuccess: prevTs?.historyAlumniSuccess,
			initialAlumniWealth: ts.alumniWealth,
			seasonScore: successScore,
		});
		ts.alumniWealth = alumniUpdate.alumniWealth;
		ts.alumniWealthBaseline = alumniUpdate.alumniWealthBaseline;
		ts.historyAlumniSuccess = alumniUpdate.historyAlumniSuccess;

		// E. RESOLVE PRESTIGE (decoupled from alumni wealth)
		const prestige =
			0.35 * successScore +
			0.25 * draftScore +
			0.2 * cityWeight +
			0.2 * schoolWeight;
		ts.prestige = Math.round(helpers.bound(prestige, 15, 99));
		ts.boosterStrength = computeStarBoosts({
			team: t,
			teamSeason: ts,
			players: activePlayers,
			awards,
			season,
			numPlayoffRounds,
			recentTeamSeasons: [prevTs, prevPrevTs].filter(
				(prev): prev is NonNullable<typeof prev> => prev !== undefined,
			),
		});

		await idb.cache.teamSeasons.put(ts);
	}
};

const newPhaseBeforeDraft = async (
	conditions: Conditions,
	liveGameInProgress: boolean = false,
): Promise<PhaseReturn> => {
	// In case some weird situation results in games still in the schedule, clear them
	await idb.cache.schedule.clear();

	if (g.get("numGamesPlayoffSeries").length === 0) {
		// Set champ of the league!
		await setChampNoPlayoffs(conditions);
	}

	await season.doAwards(conditions);
	const teams = await idb.getCopies.teamsPlus(
		{
			attrs: ["tid"],
			seasonAttrs: ["playoffRoundsWon"],
			season: g.get("season"),
			active: true,
		},
		"noCopyCache",
	);

	// Give award to all players on the championship team
	const numPlayoffRounds = g.get("collegiateMode")
		? getCollegiateChampionshipRounds(
				await idb.cache.playoffSeries.get(g.get("season")),
				g.get("numGamesPlayoffSeries", "current"),
			)
		: g.get("numGamesPlayoffSeries", "current").length;
	const t = teams.find(
		(t2) => t2.seasonAttrs.playoffRoundsWon === numPlayoffRounds,
	);

	if (t !== undefined) {
		const players = await idb.cache.players.indexGetAll("playersByTid", t.tid);

		for (const p of players) {
			addAward(p, {
				season: g.get("season"),
				type: "Won Championship",
			});
			await idb.cache.players.put(p);
		}
	}

	// Check here after adding awards, for run_it_back
	await achievement.check("afterPlayoffs", conditions);

	if (g.get("challengeLoseBestPlayer")) {
		const tids = g.get("userTids");
		for (const tid of tids) {
			const players = await idb.cache.players.indexGetAll("playersByTid", tid);

			let bestOvr = 0;
			let bestPlayer: Player | undefined;
			for (const p of players) {
				const ovr = last(p.ratings).ovr;
				if (ovr > bestOvr) {
					bestOvr = ovr;
					bestPlayer = p;
				}
			}

			if (bestPlayer) {
				// Kill/retire player, depending on if he's a real player or not
				if (bestPlayer.real) {
					await player.retire(bestPlayer, conditions);
					await idb.cache.players.put(bestPlayer);

					// Similar to the tragic death notification
					logEvent(
						{
							type: "tragedy",
							text: `<a href="${helpers.leagueUrl([
								"player",
								bestPlayer.pid,
							])}">${bestPlayer.firstName} ${
								bestPlayer.lastName
							}</a> decided to retire in the prime of ${helpers.pronoun(
								g.get("gender"),
								"his",
							)} career.`,
							showNotification: true,
							pids: [bestPlayer.pid],
							tids: [tid],
							persistent: true,
							score: 20,
						},
						conditions,
					);
				} else {
					await player.killOne(conditions, bestPlayer);
				}
			}
		}
	}

	await doThanosMode(conditions);

	if (g.get("challengeSisyphusMode") && t?.tid === g.get("userTid")) {
		await doSisyphusMode(conditions);
	}

	const repeatSeasonType = g.get("repeatSeason")?.type;

	if (repeatSeasonType !== "playersAndRosters") {
		// Do annual tasks for each player, like checking for retirement
		const players = await idb.cache.players.indexGetAll("playersByTid", [
			PLAYER.FREE_AGENT,
			Infinity,
		]);

		const allTeams = await idb.cache.teams.getAll();

		await updateCollegiateMetrics(conditions);

		const retiredPlayersByTeam = new Map<number, Player[]>();
		const feederDraftPlayers: Player[] = [];
		const feederEnabled = hasLinkedProAttributes();
		const feederProLid = g.get("feederProLid");

		for (const p of players) {
			let update = false;

			let isCollegePlayer = false;
			if (g.get("collegiateMode") && p.tid >= 0) {
				const t2 = allTeams.find((team) => team.tid === p.tid);
				if (t2 && t2.collegiateTier !== undefined) {
					isCollegePlayer = true;
				}
			}

			if (isCollegePlayer) {
				update = true;
			}

			if (!repeatSeasonType) {
				if (await player.shouldRetire(p)) {
					if (feederEnabled && isCollegePlayer && feederProLid !== undefined) {
						if (p.tid >= 0) {
							const retiredPlayers = retiredPlayersByTeam.getOrInsert(
								p.tid,
								[],
							);
							retiredPlayers.push(p);
						}
						preparePlayerForFeederRetire(p, feederProLid);
						await player.retire(p, conditions, { logRetiredEvent: false });
						feederDraftPlayers.push(p);
						update = true;
					} else {
						if (p.tid >= 0) {
							const retiredPlayers = retiredPlayersByTeam.getOrInsert(
								p.tid,
								[],
							);
							retiredPlayers.push(p);
						}
						await player.retire(p, conditions);
						update = true;
					}
				} else if (p.tid === PLAYER.FREE_AGENT) {
					p.yearsFreeAgent += 1;
					update = true;
				} else if (p.tid >= 0 && p.yearsFreeAgent > 0) {
					p.yearsFreeAgent = 0;
					update = true;
				}

				if (isCollegePlayer && p.tid >= 0) {
					const currentStats = p.stats.find(
						(row) => row.season === g.get("season") && !row.playoffs,
					);
					const eligibilityInfo = syncCollegiateEligibilityFields(
						p,
						g.get("season"),
					);
					const mood = await player.moodInfo(p, p.tid);
					const lowPlayingTime = currentStats && currentStats.gp < 3;
					const isGradTransfer =
						eligibilityInfo.seasonsUsed === 4 && p.stats.length >= 4;

					const academyPortalBlocked =
						getServiceAcademyOutgoingPortalBlockReason(
							p,
							allTeams.find((team) => team.tid === p.tid)?.region,
							g.get("season"),
							g.get("phase"),
						) !== undefined;

					if (
						!academyPortalBlocked &&
						!eligibilityInfo.outOfEligibility &&
						(mood.probWilling < 0.3 ||
							lowPlayingTime ||
							(isGradTransfer && Math.random() < 0.7))
					) {
						setCollegiatePortalFromTid(p);
						p.tid = PLAYER.FREE_AGENT;
						const amount = g.get("minContract");
						const clampedExp = clampCollegiateContractExp(
							p,
							g.get("season") + 1,
							g.get("season"),
							g.get("phase"),
							amount,
						);
						p.contract = {
							amount,
							exp: clampedExp ?? g.get("season") + 1,
						};
						update = true;

						logEvent(
							{
								type: "playerMovement",
								text: `<a href="${helpers.leagueUrl(["player", p.pid])}">${p.firstName} ${p.lastName}</a> has entered the Transfer Portal${isGradTransfer ? " as a Graduate Transfer" : ""}.`,
								showNotification: p.tid === g.get("userTid"),
								pids: [p.pid],
								tids: [p.tid],
							},
							conditions,
						);
					}
				}
			}

			// Heal injures - this happens for repeatSeasonType === "players" too!
			if (p.injury.gamesRemaining > 0 || p.injury.type !== "Healthy") {
				const numGames = defaultGameAttributes.numGames[0].value;
				if (p.injury.gamesRemaining <= numGames) {
					p.injury = {
						type: "Healthy",
						gamesRemaining: 0,
					};
				} else {
					p.injury.gamesRemaining -= numGames;
				}

				update = true;
			}

			if (update) {
				await idb.cache.players.put(p);
			}
		}

		for (const [tid, retiredPlayers] of retiredPlayersByTeam) {
			const text = retiredPlayers
				.map(
					(p) =>
						`<a href="${helpers.leagueUrl(["player", p.pid])}">${p.firstName} ${
							p.lastName
						}</a> ${feederEnabled ? "declared for the pro draft." : "retired."}`,
				)
				.join("<br>");
			logEvent(
				{
					type: "retiredList",
					text,
					showNotification: tid === g.get("userTid"),
					pids: retiredPlayers.map((p) => p.pid),
					tids: [tid],
					saveToDb: false,
				},
				conditions,
			);
		}

		if (
			feederEnabled &&
			feederProLid !== undefined &&
			feederDraftPlayers.length > 0
		) {
			await queueFeederDraftExport({
				collegeLid: g.get("lid"),
				players: feederDraftPlayers,
				proLid: feederProLid,
				season: g.get("season"),
			});
			logEvent(
				{
					type: "playerMovement",
					text: `${feederDraftPlayers.length} college player${
						feederDraftPlayers.length === 1 ? "" : "s"
					} entered the linked pro draft class.`,
					showNotification: feederDraftPlayers.some((p) =>
						p.statsTids.includes(g.get("userTid")),
					),
					pids: feederDraftPlayers.map((p) => p.pid),
					tids: [g.get("userTid")],
					saveToDb: false,
				},
				conditions,
			);
		}

		const releasedPlayers = await idb.cache.releasedPlayers.getAll();

		for (const rp of releasedPlayers) {
			if (rp.contract.exp <= g.get("season") && typeof rp.rid === "number") {
				await idb.cache.releasedPlayers.delete(rp.rid);
			}
		}

		await team.updateStrategies();
		await achievement.check("afterAwards", conditions);
		const response = await season.updateOwnerMood();
		if (response) {
			await genMessage(response.deltas, response.cappedDeltas);
		}

		if (!repeatSeasonType && !g.get("collegiateMode")) {
			if (
				g.get("draftType") === "noLottery" ||
				g.get("draftType") === "noLotteryReverse" ||
				g.get("draftType") === "random"
			) {
				await draft.genOrder(false, conditions);
			}
		}
	}

	if (g.get("gameOver")) {
		await achievement.check("afterFired", conditions);
	}

	await doInflation(conditions);

	await updateColaAfterPlayoffs();

	// Randomize order of doRelocate and doExpand, because we want one to block the other but not always the same one
	if (Math.random() > 0.5) {
		const relocated = await doRelocate();
		if (!relocated) {
			await doExpand();
		}
	} else {
		const expanded = await doExpand();
		if (!expanded) {
			await doRelocate();
		}
	}

	// Don't redirect if we're viewing a live game now
	let redirect;
	if (!liveGameInProgress) {
		redirect = {
			url: helpers.leagueUrl(["history"]),
			text: "View season summary",
		};
	} else {
		local.unviewedSeasonSummary = true;
	}

	await setGameAttributes({
		riggedLottery: undefined,
	});

	if (env.enableLogging) {
		toUI(
			"analyticsEvent",
			[
				"completed_season",
				{
					season: g.get("season"),
					league_id: g.get("lid"),
				},
			],
			conditions,
		);
		analyticsEventLocal("completed_season");
	}

	return {
		redirect,
		updateEvents: ["playerMovement"],
	};
};

export default newPhaseBeforeDraft;
