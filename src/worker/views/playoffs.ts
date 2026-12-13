import { officialBowlName } from "../../common/collegiateBowls2026.ts";
import { season, team } from "../core/index.ts";
import { InvalidPlayoffSettingsError } from "../core/season/genPlayoffSeries.ts";
import {
	getFcsSelectionShow,
	getSelectionShow,
} from "../core/season/bowlSelection.ts";
import { idb } from "../db/index.ts";
import { g, helpers } from "../util/index.ts";
import type { BowlMatchup, PlayoffSeries } from "../../common/types.ts";
import { defineView } from "../util/defineView.ts";
import {
	ORDER_TEAMS_SEASON_ATTRS,
	ORDER_TEAMS_STATS,
	orderTeams,
} from "../util/orderTeams.ts";
import { validateSeasonOnly } from "../util/processInputs.ts";

type TeamToEdit = {
	tid: number;
	cid: number;
	region: string;
	name: string;
	seed: number | undefined;
	imgURL: string | undefined;
	imgURLSmall: string | undefined;
	record: string;
};

export default defineView({
	id: "playoffs",
	processInputs: validateSeasonOnly,
	load: async ({
		inputs,
		updateEvents,
		prevInputs,
	}): Promise<
		| {
				canEdit: boolean;
				confNames: string[];
				conferences: { cid: number; name: string }[];
				finalMatchups: boolean;
				matchups: {
					matchup: [number, number];
					rowspan: number;
				}[][];
				numGamesPlayoffSeries: number[];
				numGamesToWinSeries: number[];
				playIns: Awaited<ReturnType<typeof helpers.augmentPlayIns>> | undefined;
				playoffsByConf: number | false;
				season: number;
				series: Awaited<ReturnType<typeof helpers.augmentSeries>>;
				extraSeries?: Awaited<ReturnType<typeof helpers.augmentSeries>>;
				bowls?: {
					bowlId?: string;
					name: string;
					city?: string;
					dateLabel?: string;
					tieIn?: string;
					payout?: number;
					done?: boolean;
					homeScore?: number;
					awayScore?: number;
					celebration?: boolean;
					home: Awaited<
						ReturnType<typeof helpers.augmentSeries>
					>[number][number]["home"];
					away: NonNullable<
						Awaited<
							ReturnType<typeof helpers.augmentSeries>
						>[number][number]["away"]
					>;
				}[];
				selectionShow?: Awaited<ReturnType<typeof getSelectionShow>>;
				fcsSelectionShow?: Awaited<ReturnType<typeof getFcsSelectionShow>>;
				mainSubdivision: "fbs" | "fcs";
				teamsToEdit: TeamToEdit[];
		  }
		| { errorMessage: string }
		| undefined
	> => {
		if (
			updateEvents.has("firstRun") ||
			updateEvents.has("playoffs") ||
			inputs.season !== prevInputs?.season ||
			(inputs.season === g.get("season") && updateEvents.has("gameSim"))
		) {
			let finalMatchups = false;
			let series: PlayoffSeries["series"];
			let playIns: PlayoffSeries["playIns"];
			let bowlsSource: BowlMatchup[] | undefined;
			let extraSource: PlayoffSeries["extraSeries"];
			let selectionShow:
				| Awaited<ReturnType<typeof getSelectionShow>>
				| undefined;
			let fcsSelectionShow:
				| Awaited<ReturnType<typeof getFcsSelectionShow>>
				| undefined;
			let mainSubdivision: "fbs" | "fcs" = "fbs";

			const playoffSeries = await idb.merged.playoffSeries.get(inputs.season);

			if (playoffSeries) {
				series = playoffSeries.series;
				playIns = playoffSeries.playIns;
				bowlsSource = playoffSeries.bowls;
				extraSource = playoffSeries.extraSeries;
				finalMatchups = true;
				if (playoffSeries.selection) {
					selectionShow = await getSelectionShow(playoffSeries);
				}
				if (playoffSeries.fcsSelection) {
					fcsSelectionShow = await getFcsSelectionShow(playoffSeries);
					const fcsTids = new Set(
						playoffSeries.fcsSelection.seeds.map((seed) => seed.tid),
					);
					const mainIsFcs = (playoffSeries.series[0] ?? []).some(
						(game) =>
							fcsTids.has(game.home.tid) ||
							(game.away !== undefined && fcsTids.has(game.away.tid)),
					);
					if (mainIsFcs) {
						mainSubdivision = "fcs";
					}
				}
			} else {
				let result;
				try {
					result = await season.genPlayoffSeries();
				} catch (error) {
					if (error instanceof InvalidPlayoffSettingsError) {
						return {
							errorMessage: `Invalid playoff settings: ${error.message}`,
						};
					}
					throw error;
				}
				series = result.series;
				playIns = result.playIns;
				bowlsSource = result.bowls;
				extraSource = result.extraSeries;
			}

			const series2 = await helpers.augmentSeries(series, inputs.season);
			const extraSeries = extraSource
				? await helpers.augmentSeries(extraSource, inputs.season)
				: undefined;
			const augmentedBowls = bowlsSource
				? await helpers.augmentSeries(
						[bowlsSource.map((bowl) => ({ home: bowl.home, away: bowl.away }))],
						inputs.season,
					)
				: undefined;
			const bowls = bowlsSource?.flatMap((bowl, index) => {
				const augmented = augmentedBowls?.[0]?.[index];
				if (!augmented?.away) {
					return [];
				}
				return [
					{
						...bowl,
						name: officialBowlName(bowl.bowlId, bowl.name),
						home: augmented.home,
						away: augmented.away,
					},
				];
			});
			const playIns2 = playIns
				? await helpers.augmentPlayIns(playIns, inputs.season)
				: undefined;

			// Formatting for the table in playoffs.html
			const matchups: {
				rowspan: number;
				matchup: [number, number];
			}[][] = [];

			for (let i = 0; i < 2 ** (series.length - 2); i++) {
				matchups[i] = [];
			}

			// Fill in with each round. Good lord, this is confusing, due to having to assemble it for an HTML table with rowspans.
			for (let i = 0; i < series.length; i++) {
				let numGamesInSide = 2 ** (series.length - i - 2);

				if (numGamesInSide < 1) {
					numGamesInSide = 1;
				}

				const rowspan = 2 ** i;

				for (let j = 0; j < numGamesInSide; j++) {
					matchups[j * rowspan]!.splice(i, 0, {
						rowspan,
						matchup: [i, j],
					});

					if (series.length !== i + 1) {
						matchups[j * rowspan]!.splice(i, 0, {
							rowspan,
							matchup: [i, numGamesInSide + j],
						});
					}
				}
			}

			const seasonConfs = g.get("confs", inputs.season);
			const confNames = seasonConfs.map((conf) => conf.name); // Display the current or archived playoffs
			const conferences = seasonConfs.map((conf) => ({
				cid: conf.cid,
				name: conf.name,
			}));

			const numGamesPlayoffSeries = g.get(
				"numGamesPlayoffSeries",
				inputs.season,
			);

			const playoffsByConf = await season.getPlayoffsByConf(inputs.season);

			let canEdit =
				finalMatchups && g.get("godMode") && inputs.season === g.get("season");
			if (playIns) {
				for (const playIn of playIns) {
					if (playIn.length > 2) {
						// Play-in tournament started
						canEdit = false;
					}
				}
			}
			if (series.length === 0) {
				canEdit = false;
			} else {
				for (const matchup of series[0]!) {
					if (matchup.home.won > 0 || (matchup.away && matchup.away.won > 0)) {
						canEdit = false;
					}
				}
			}

			let teamsToEdit: TeamToEdit[] = [];
			if (canEdit) {
				const teamsUnsorted = await team.getFormattedAll({
					attrs: ["tid", "region", "name", "imgURL", "imgURLSmall"],
					seasonAttrs: ORDER_TEAMS_SEASON_ATTRS,
					stats: ORDER_TEAMS_STATS,
					season: g.get("season"),
					active: true,
					showNoStats: true,
				});

				// Sort teams by normal playoff order
				let teams: typeof teamsUnsorted;
				if (playoffsByConf !== false) {
					teams = [];
					const teamsByConf = Map.groupBy(
						teamsUnsorted,
						(t) => t.seasonAttrs.cid,
					);
					for (const teamsConf of teamsByConf.values()) {
						teams.push(...(await orderTeams(teamsConf, teamsUnsorted)));
					}
				} else {
					teams = await orderTeams(teamsUnsorted, teamsUnsorted);
				}

				// All first round matchups
				const matchupsToCheck = [
					...series[0]!,
					...(playIns ? playIns.flatMap((playIn) => playIn.slice(0, 2)) : []),
				];

				const seedsByTid = new Map();
				for (const matchup of matchupsToCheck) {
					seedsByTid.set(matchup.home.tid, matchup.home.seed);
					if (matchup.away && !matchup.away.pendingPlayIn) {
						seedsByTid.set(matchup.away.tid, matchup.away.seed);
					}
				}

				teamsToEdit = teams.map((t) => ({
					tid: t.tid,
					cid: t.seasonAttrs.cid,
					region: t.region,
					name: t.name,
					seed: seedsByTid.get(t.tid),
					imgURL: t.imgURL,
					imgURLSmall: t.imgURLSmall,
					record: helpers.formatRecord(t.seasonAttrs),
				}));
			}

			return {
				canEdit,
				confNames,
				conferences,
				finalMatchups,
				matchups,
				numGamesPlayoffSeries,
				numGamesToWinSeries: numGamesPlayoffSeries.map((numGames, round) =>
					helpers.numGamesToWinRound(round, inputs.season),
				),
				playIns: playIns2,
				playoffsByConf,
				season: inputs.season,
				series: series2,
				extraSeries,
				bowls,
				selectionShow,
				fcsSelectionShow,
				mainSubdivision,
				teamsToEdit,
			};
		}
	},
});
