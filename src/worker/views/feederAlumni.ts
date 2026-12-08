import { PLAYER } from "../../common/constants.ts";
import { getFeederDraftExport } from "../db/feederDraftExports.ts";
import { idb } from "../db/index.ts";
import { g, helpers } from "../util/index.ts";
import { defineView } from "../util/defineView.ts";
export default defineView({
	id: "feederAlumni",
	load: async () => {
		if (!g.get("feederEnabled")) {
			return {
				alumni: [],
				exportStatus: undefined,
				proLid: undefined,
				season: g.get("season"),
			};
		}

		const season = g.get("season");
		const collegeLid = g.get("lid");
		const userTid = g.get("userTid");
		const proLid = g.get("feederProLid");

		let exportRow =
			(await getFeederDraftExport(collegeLid, season)) ??
			(await getFeederDraftExport(collegeLid, season - 1));

		const alumni: {
			pid: number;
			name: string;
			round: number;
			pick: number;
			proAbbrev: string | undefined;
			proLid: number | undefined;
			proPid: number | undefined;
			nilTotal: number;
			status: string;
		}[] = [];

		if (exportRow) {
			const draftResultsByCollegePid = new Map(
				(exportRow.draftResults ?? []).map((result) => [
					result.collegePid,
					result,
				]),
			);

			for (const exportPlayer of exportRow.players) {
				const p = await idb.cache.players.get(exportPlayer.collegePid);
				if (!p || !p.statsTids.includes(userTid)) {
					continue;
				}

				const draftResult = draftResultsByCollegePid.get(
					exportPlayer.collegePid,
				);
				const nilTotal = p.contracts.reduce(
					(sum, contract) => sum + contract.amounts.reduce((a, b) => a + b, 0),
					0,
				);

				alumni.push({
					name: `${p.firstName} ${p.lastName}`,
					nilTotal,
					pid: p.pid,
					pick: draftResult?.pick ?? 0,
					proAbbrev: p.feederProSummary?.proAbbrev,
					proLid,
					proPid: draftResult?.proPid ?? p.feederCareer?.pid,
					round: draftResult?.round ?? 0,
					status:
						exportRow.status === "complete" && draftResult
							? `Round ${draftResult.round}, Pick ${draftResult.pick}`
							: exportRow.status === "pending"
								? "Awaiting pro draft"
								: "In pro draft pool",
				});
			}
		}

		// Also show retired alums from user school with feeder career even if not in latest export
		const retiredPlayers = await idb.cache.players.indexGetAll(
			"playersByTid",
			PLAYER.RETIRED,
		);
		for (const p of retiredPlayers) {
			if (!p.statsTids.includes(userTid) || !p.feederCareer) {
				continue;
			}
			if (alumni.some((row) => row.pid === p.pid)) {
				continue;
			}

			const nilTotal = p.contracts.reduce(
				(sum, contract) => sum + contract.amounts.reduce((a, b) => a + b, 0),
				0,
			);
			alumni.push({
				name: `${p.firstName} ${p.lastName}`,
				nilTotal,
				pid: p.pid,
				pick: p.feederProSummary?.pick ?? 0,
				proAbbrev: p.feederProSummary?.proAbbrev,
				proLid: p.feederCareer.lid,
				proPid: p.feederCareer.pid,
				round: p.feederProSummary?.round ?? 0,
				status: p.feederCareer.pid
					? p.feederProSummary
						? `Round ${p.feederProSummary.round}, Pick ${p.feederProSummary.pick}`
						: "Pro career linked"
					: "Awaiting pro draft",
			});
		}

		return {
			alumni: helpers.deepCopy(alumni),
			exportStatus: exportRow?.status,
			proLid,
			season: exportRow?.season ?? season,
		};
	},
});
