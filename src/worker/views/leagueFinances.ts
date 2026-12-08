import { idb } from "../db/index.ts";
import { g } from "../util/index.ts";
import { defineView } from "../util/defineView.ts";
import { validateSeasonOnly } from "../util/processInputs.ts";
import { team } from "../core/index.ts";
import { getTeamNilPoolLimit } from "../../common/collegiateNilPool.ts";

export default defineView({
	id: "leagueFinances",
	processInputs: validateSeasonOnly,
	load: async ({ inputs, updateEvents, prevInputs }) => {
		if (
			updateEvents.has("firstRun") ||
			(inputs.season === g.get("season") &&
				(updateEvents.has("gameSim") || updateEvents.has("newPhase"))) ||
			prevInputs?.season !== inputs.season
		) {
			const players = await idb.cache.players.indexGetAll("playersByTid", [
				0,
				Infinity,
			]);

			const teams = (
				await team.getFormattedAll({
					attrs: ["tid", "budget", "strategy", "collegiateTier"],
					seasonAttrs: [
						"att",
						"revenue",
						"profit",
						"cash",
						"payrollOrSalaryPaid",
						"pop",
						"abbrev",
						"tid",
						"region",
						"name",
						"imgURL",
						"imgURLSmall",
						"expenseLevels",
						"alumniWealth",
						"prestige",
						"boosterStrength",
						"nilPoolBase",
						"nilPoolLimit",
					],
					season: inputs.season,
				})
			).map((t) => {
				const rosterSpots =
					g.get("maxRosterSize") -
					players.filter((p) => p.tid === t.tid).length;

				return {
					...t,
					nilPoolLimit: getTeamNilPoolLimit(
						{
							region: t.seasonAttrs.region,
							collegiateTier: t.collegiateTier,
						},
						t.seasonAttrs,
					),
					rosterSpots,
				};
			});
			return {
				season: inputs.season,
				teams,
			};
		}
	},
});
