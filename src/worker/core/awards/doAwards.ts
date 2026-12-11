import type { Conditions, TeamFiltered } from "../../../common/types.ts";
import { g } from "../../util/index.ts";
import { idb } from "../../db/index.ts";
import { processAwards } from "./processAwards.ts";
import {
	getAwardsByPlayer,
	getLeagueLeaderAwards,
	updatePlayerAwards,
} from "./awardsByPlayer.ts";
import {
	ORDER_TEAMS_SEASON_ATTRS,
	ORDER_TEAMS_STATS,
	orderTeams,
} from "../../util/orderTeams.ts";
import { leaderAwardCategories } from "../../../common/awards.ts";
import { team } from "../index.ts";
import type { CollegiateSubdivision } from "../../../common/collegiateSubdivision.ts";
import { loadSubdivisionByTid } from "../../util/collegiateSubdivision.ts";
import { tidInSubdivision } from "../../../common/collegiateSubdivision.ts";

const teamAwards = async (
	teamsUnsorted: TeamFiltered<
		["tid"],
		typeof ORDER_TEAMS_SEASON_ATTRS,
		typeof ORDER_TEAMS_STATS,
		number
	>[],
	subdivisionByTid: ReadonlyMap<number, CollegiateSubdivision> | undefined,
) => {
	const bestTid = async (subset: typeof teamsUnsorted) => {
		if (subset.length === 0) {
			return undefined;
		}
		const ordered = await orderTeams(subset, teamsUnsorted);
		return ordered[0]?.tid;
	};

	const fbsTeams = subdivisionByTid
		? teamsUnsorted.filter((row) =>
				tidInSubdivision(row.tid, "fbs", subdivisionByTid),
			)
		: teamsUnsorted;
	const bestRecord =
		(await bestTid(fbsTeams)) ?? (await bestTid(teamsUnsorted));
	if (bestRecord === undefined) {
		throw new Error("No teams found");
	}
	const bestRecordFcs = subdivisionByTid
		? await bestTid(
				teamsUnsorted.filter((row) =>
					tidInSubdivision(row.tid, "fcs", subdivisionByTid),
				),
			)
		: undefined;

	const teams = await orderTeams(teamsUnsorted, teamsUnsorted);

	const bestRecordConfs: Record<number, number> = {};
	for (const conf of g.get("confs", "current")) {
		const teamsConf = await orderTeams(
			teams.filter((t2) => t2.seasonAttrs.cid === conf.cid),
			teams,
		);
		const t = teamsConf[0];
		if (t) {
			bestRecordConfs[conf.cid] = t.tid;
		}
	}

	const bestRecordDivs: Record<number, number> = {};
	for (const div of g.get("divs", "current")) {
		const teamsDiv = await orderTeams(
			teams.filter((t2) => t2.seasonAttrs.did === div.did),
			teams,
		);
		const t = teamsDiv[0];
		if (t) {
			bestRecordDivs[div.did] = t.tid;
		}
	}

	return {
		bestRecord,
		...(bestRecordFcs !== undefined ? { bestRecordFcs } : {}),
		bestRecordConfs,
		bestRecordDivs,
	};
};

const NUM_PLAYERS_TO_STORE_PER_INDIVIDUAL_AWARD = 5;

export const doAwards = async (conditions: Conditions) => {
	const season = g.get("season");

	const teams = await team.getFormattedAll({
		attrs: ["tid"],
		seasonAttrs: ORDER_TEAMS_SEASON_ATTRS,
		stats: ORDER_TEAMS_STATS,
		season,
		showNoStats: true,
	});
	const subdivisionByTid = await loadSubdivisionByTid();
	const bestRecords = await teamAwards(teams, subdivisionByTid);

	const { players, realizedAwards } = await processAwards({
		awards: g.get("awards"),
		numPlayersPerIndividualAward: NUM_PLAYERS_TO_STORE_PER_INDIVIDUAL_AWARD,
		season,
		statOverridesByMatchup: undefined,

		// For getLeagueLeaderAwards
		extraStatRanges: ["regularSeason"],
		extraStats: leaderAwardCategories.map((row) => row.stat),
	});
	const flatRealizedAwards = realizedAwards.flat();

	const leagueLeaderAwards = subdivisionByTid
		? (
				await Promise.all(
					(["fbs", "fcs"] as const).map(async (subdivision) => {
						const subset = players.filter((player) =>
							tidInSubdivision(
								player.currentStats.regularSeason?.tid ?? player.tid,
								subdivision,
								subdivisionByTid,
							),
						);
						const rows = await getLeagueLeaderAwards(subset, season);
						return rows.map((row) => ({
							...row,
							award: { ...row.award, subdivision },
						}));
					}),
				)
			).flat()
		: await getLeagueLeaderAwards(players, season);

	const awardsByPlayer = [
		...getAwardsByPlayer(flatRealizedAwards, players),
		...leagueLeaderAwards,
	];

	await updatePlayerAwards({
		awardsToDelete: [],
		awardsToSave: awardsByPlayer,
		logEventInfo: {
			conditions,
		},
		season: g.get("season"),
	});

	const awards = {
		season,
		...bestRecords,
		awards: flatRealizedAwards,
	};
	await idb.cache.awards.put(awards);
};
