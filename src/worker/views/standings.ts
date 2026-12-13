import { PHASE } from "../../common/constants.ts";
import { cfpRankingsAreAvailable } from "../../common/collegiatePolls.ts";
import { g, helpers } from "../util/index.ts";
import type { ByConf } from "../../common/types.ts";
import { defineView } from "../util/defineView.ts";
import {
	ORDER_TEAMS_SEASON_ATTRS,
	ORDER_TEAMS_STATS,
	getTiebreakers,
	orderTeams,
} from "../util/orderTeams.ts";
import { season, team } from "../core/index.ts";
import type { RouteParams } from "../../ui/router/types.ts";
import { bySport } from "../../common/sportFunctions.ts";
import { validateSeason } from "../util/processInputs.ts";
import {
	assignSubdivisionStandings,
	everyConferenceHasOneDivision,
	resolveStandingsType,
	type StandingsType,
} from "../../common/collegiateStandings.ts";
import { loadSubdivisionByTid } from "../util/collegiateSubdivision.ts";
import { loadCollegiatePollSnapshot } from "../core/season/loadCollegiatePolls.ts";

const requestedStandingsType = (
	type: string | undefined,
): StandingsType | undefined => {
	if (type === "conf" || type === "div" || type === "league") {
		return type;
	}
	return undefined;
};

const processInputs = (params: RouteParams<"standings">) => {
	const season = validateSeason(params.season);
	const sportDefault: StandingsType =
		g.get("numGamesPlayoffSeries").length === 0
			? "league"
			: bySport({
					baseball: "div",
					basketball: "conf",
					football: "div",
					hockey: "div",
				});

	return {
		season,
		type: resolveStandingsType({
			collegiateMode: g.get("collegiateMode"),
			singleDivisionConferences: everyConferenceHasOneDivision(
				g.get("confs", season),
				g.get("divs", season),
			),
			requestedType: requestedStandingsType(params.type),
			sportDefault,
		}),
	};
};

export const getMaxPlayoffSeed = async (
	playoffSeason: number,
	playoffsByConf: ByConf,
) => {
	const { numPlayoffTeams, numPlayInTeams } =
		await season.getNumPlayoffTeams(playoffSeason);
	const numTotalPlayoffs = numPlayoffTeams + numPlayInTeams;

	const maxPlayoffSeed =
		playoffsByConf !== false
			? numTotalPlayoffs / playoffsByConf
			: numTotalPlayoffs;
	const maxPlayoffSeedNoPlayIn =
		maxPlayoffSeed -
		2 *
			(playoffsByConf !== false
				? numPlayInTeams / playoffsByConf
				: numPlayInTeams);

	return {
		maxPlayoffSeed,
		maxPlayoffSeedNoPlayIn,
	};
};

export default defineView({
	id: "standings",
	processInputs,
	load: async ({ inputs, updateEvents, prevInputs }) => {
		if (
			updateEvents.has("firstRun") ||
			(inputs.season === g.get("season") && updateEvents.has("gameSim")) ||
			inputs.season !== prevInputs?.season ||
			inputs.type !== prevInputs?.type
		) {
			const confs = g.get("confs", inputs.season);
			const divs = g.get("divs", inputs.season);

			const playoffsByConf = await season.getPlayoffsByConf(inputs.season);
			const numPlayoffByes = season.getNumPlayoffByes({
				numPlayoffByes: g.get("numPlayoffByes", inputs.season),
				byConf: playoffsByConf,
			});

			const { maxPlayoffSeed, maxPlayoffSeedNoPlayIn } =
				await getMaxPlayoffSeed(inputs.season, playoffsByConf);

			const pointsFormula = g.get("pointsFormula", inputs.season);
			const usePts = pointsFormula !== "";

			const subdivisionByTid = await loadSubdivisionByTid();
			const teams = (
				await team.getFormattedAll({
					attrs: ["tid"],
					seasonAttrs: [
						...ORDER_TEAMS_SEASON_ATTRS,
						"ptsPct",
						"wonHome",
						"lostHome",
						"tiedHome",
						"otlHome",
						"wonAway",
						"lostAway",
						"tiedAway",
						"otlAway",
						"lastTen",
						"streak",
						"abbrev",
						"region",
						"name",
						"clinchedPlayoffs",
						"imgURL",
						"imgURLSmall",
					],
					stats: ORDER_TEAMS_STATS,
					season: inputs.season,
					showNoStats: true,
				})
			).map((t) => ({
				...t,
				subdivision: subdivisionByTid?.get(t.tid),
				gb: {
					league: 0,
					conf: 0,
					div: 0,
					subdivision: 0,
				},
				rank: {
					playoffs: 0,
					league: 0,
					conf: 0,
					div: 0,
					subdivision: 0,
				},
			}));

			const orderTeamsOptions = {
				addTiebreakersField: true,
				season: inputs.season,
			};

			const rankingGroups = {
				league: [await orderTeams(teams, teams, orderTeamsOptions)],
				conf: await Promise.all(
					confs.map((conf) =>
						orderTeams(
							teams.filter((t) => t.seasonAttrs.cid === conf.cid),
							teams,
							orderTeamsOptions,
						),
					),
				),
				div: await Promise.all(
					divs.map((div) =>
						orderTeams(
							teams.filter((t) => t.seasonAttrs.did === div.did),
							teams,
							orderTeamsOptions,
						),
					),
				),
			};

			for (const [type, groups] of helpers.entries(rankingGroups)) {
				for (const group of groups) {
					for (const [i, t] of group.entries()) {
						if (!usePts) {
							t.gb[type] =
								i === 0 ? 0 : helpers.gb(group[0]!.seasonAttrs, t.seasonAttrs);
						}
						t.rank[type] = i + 1;
					}
				}
			}

			for (const t of teams) {
				t.rank.playoffs = playoffsByConf ? t.rank.conf : t.rank.league;
				if (t.rank.playoffs > maxPlayoffSeed) {
					t.rank.playoffs = -1;
				}
			}

			const leagueStandings = rankingGroups.league[0];
			if (leagueStandings) {
				assignSubdivisionStandings(leagueStandings, subdivisionByTid, usePts);
			}

			// Don't show tiebreakers when everyone is tied 0-0
			let showTiebreakers = false;
			for (const t of teams) {
				if (
					t.seasonAttrs.won > 0 ||
					t.seasonAttrs.lost > 0 ||
					t.seasonAttrs.tied > 0 ||
					t.seasonAttrs.otl > 0
				) {
					showTiebreakers = true;
					break;
				}
			}

			let ties = false;
			let otl = false;
			for (const t of teams) {
				if (t.seasonAttrs.tied > 0) {
					ties = true;
				}
				if (t.seasonAttrs.otl > 0) {
					otl = true;
				}
				if (ties && otl) {
					break;
				}
			}

			const playIn =
				inputs.season === g.get("season")
					? g.get("playIn")
					: rankingGroups.league[0]!.some(
							(t) => t.seasonAttrs.clinchedPlayoffs === "w",
						);

			const polls = (await loadCollegiatePollSnapshot(inputs.season))?.polls;
			let nextWeek: number | undefined;
			if (
				inputs.season === g.get("season") &&
				(g.get("phase") === PHASE.REGULAR_SEASON ||
					g.get("phase") === PHASE.AFTER_TRADE_DEADLINE)
			) {
				const upcoming = await season.getSchedule();
				nextWeek = upcoming[0]?.day;
			}
			const cfpAvailable = cfpRankingsAreAvailable({
				currentSeason: g.get("season"),
				nextWeek,
				phase: g.get("phase"),
				season: inputs.season,
			});

			return {
				cfpAvailable,
				polls,
				confs,
				divs,
				maxPlayoffSeed,
				maxPlayoffSeedNoPlayIn,
				numPlayoffByes,
				playIn,
				playoffsByConf,
				pointsFormula,
				rankingGroups,
				season: inputs.season,
				showTiebreakers,
				ties: season.hasTies(inputs.season) || ties,
				otl: g.get("otl", inputs.season) || otl,
				tiebreakers: getTiebreakers(inputs.season),
				type: inputs.type,
				usePts,
			};
		}
	},
});
