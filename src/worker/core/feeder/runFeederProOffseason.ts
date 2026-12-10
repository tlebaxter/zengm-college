import { PHASE } from "../../../common/constants.ts";
import { helpers as commonHelpers } from "../../../common/helpers.ts";
import type {
	Conditions,
	FeederDraftResult,
	Player,
} from "../../../common/types.ts";
import { league, phase } from "../index.ts";
import importDraftClassPlayers from "../draft/importDraftClassPlayers.ts";
import {
	getFeederDraftExport,
	updateFeederDraftExport,
} from "../../db/feederDraftExports.ts";
import { idb } from "../../db/index.ts";
import { g, helpers, logEvent, toUI } from "../../util/index.ts";
import { beforeLeague } from "../../util/beforeView.ts";
import runOnLeague from "../../util/runOnLeague.ts";
import { resolveFeederLeagueIds } from "../../util/updateFeederLinkToUI.ts";
import {
	exportStatusAfterPrepare,
	isFeederDraftExportComplete,
} from "./feederDraftPhase.ts";

// Dynamic so game.play can also import this module without a static cycle.
const loadProAdvance = async () => {
	const { advanceProLeagueTo, withLinkedProSim } =
		await import("./syncLinkedProWithCollege.ts");
	return { advanceProLeagueTo, withLinkedProSim };
};

const syncFeederDraftResultsToCollege = async ({
	collegeLid,
	proLid,
	draftResults,
}: {
	collegeLid: number;
	proLid: number;
	draftResults: FeederDraftResult[];
}) => {
	if (draftResults.length === 0) {
		return;
	}

	await runOnLeague(collegeLid, async () => {
		const teamInfoCache = g.get("teamInfoCache");
		const userTid = g.get("userTid");
		let notify = false;

		for (const result of draftResults) {
			const proTeam = teamInfoCache[result.proTid];
			const applyResult = (p: Player) => {
				p.feederCareer = { lid: proLid, pid: result.proPid };
				p.feederProSummary = {
					pick: result.pick,
					proAbbrev: proTeam?.abbrev,
					proTid: result.proTid,
					round: result.round,
				};
			};

			// Graduates are retired before the pro draft, so they are written to
			// disk and then dropped from the active-player cache.
			const cached = await idb.cache.players.get(result.collegePid);
			const stored =
				cached ?? (await idb.league.get("players", result.collegePid));
			if (!stored) {
				continue;
			}
			applyResult(stored);
			if (cached) {
				await idb.cache.players.put(stored);
			} else {
				await idb.league.put("players", stored);
			}

			if (stored.statsTids.includes(userTid)) {
				notify = true;
			}
		}

		logEvent({
			type: "playerMovement",
			text: `Linked pro draft completed for ${draftResults.length} alum${
				draftResults.length === 1 ? "" : "ni"
			}. <a href="${helpers.leagueUrl(["feeder_alumni"])}">View alumni board</a>.`,
			showNotification: notify,
			pids: draftResults.map((result) => result.collegePid),
			tids: [userTid],
			saveToDb: false,
		});
	});
};

export const signedProTid = (proPlayer: {
	draft: { tid: number };
	tid: number;
}) => {
	return proPlayer.tid >= 0 ? proPlayer.tid : proPlayer.draft.tid;
};

export const feederDraftResultForExport = (
	season: number,
	exportPlayer: { collegePid: number; crossLeagueKey: string },
	proPlayers: readonly {
		crossLeagueKey?: string;
		draft: { pick: number; round: number; tid: number; year: number };
		pid: number;
		tid: number;
	}[],
): FeederDraftResult | undefined => {
	const proPlayer = proPlayers.find(
		(p) =>
			p.crossLeagueKey === exportPlayer.crossLeagueKey &&
			p.draft.year === season,
	);
	if (!proPlayer) {
		return undefined;
	}

	return {
		collegePid: exportPlayer.collegePid,
		crossLeagueKey: exportPlayer.crossLeagueKey,
		pick: proPlayer.draft.pick,
		proPid: proPlayer.pid,
		proTid: signedProTid(proPlayer),
		round: proPlayer.draft.round,
	};
};

const collectFeederDraftResults = async (
	season: number,
	exportPlayers: { crossLeagueKey: string; collegePid: number }[],
): Promise<FeederDraftResult[]> => {
	const players = await idb.cache.players.indexGetAll(
		"playersByDraftYearRetiredYear",
		[[season], [season, Infinity]],
	);
	const results: FeederDraftResult[] = [];
	for (const exportPlayer of exportPlayers) {
		const result = feederDraftResultForExport(season, exportPlayer, players);
		if (result) {
			results.push(result);
		}
	}
	return results;
};

const importPendingExport = async ({
	collegeLid,
	season,
}: {
	collegeLid: number;
	season: number;
}) => {
	const exportRow = await getFeederDraftExport(collegeLid, season);
	if (!exportRow || exportRow.status !== "pending") {
		return exportRow;
	}

	await importDraftClassPlayers({
		collegeLid,
		draftYear: season,
		keepStats: false,
		players: exportRow.players,
		topOffClass: true,
		uploadedSeason: season,
	});

	const nextStatus = exportStatusAfterPrepare(exportRow.status);
	if (nextStatus !== undefined) {
		exportRow.status = nextStatus;
	}
	await updateFeederDraftExport(exportRow);
	return exportRow;
};

const enterProDraft = async (conditions: Conditions) => {
	if (g.get("phase") === PHASE.DRAFT_LOTTERY) {
		await phase.newPhase(PHASE.DRAFT, conditions);
	}
};

export const prepareFeederProDraft = async ({
	collegeLid,
	proLid,
	season,
	conditions,
}: {
	collegeLid: number;
	proLid: number;
	season: number;
	conditions?: Conditions;
}) => {
	const proMeta = await idb.meta.get("leagues", proLid);
	if (proMeta === undefined) {
		return;
	}

	const { advanceProLeagueTo, withLinkedProSim } = await loadProAdvance();
	await withLinkedProSim(async () => {
		await runOnLeague(
			proLid,
			async () => {
				await advanceProLeagueTo(season, PHASE.DRAFT_LOTTERY, conditions ?? {});
				await importPendingExport({ collegeLid, season });
				await enterProDraft(conditions ?? {});
				await toUI("realtimeUpdate", [["playerMovement"]]);
			},
			conditions ?? {},
		);
	});
};

export const finishFeederProOffseason = async ({
	collegeLid,
	proLid,
	season,
	conditions,
}: {
	collegeLid: number;
	proLid: number;
	season: number;
	conditions?: Conditions;
}) => {
	const exportRow = await getFeederDraftExport(collegeLid, season);
	if (isFeederDraftExportComplete(exportRow?.status)) {
		return;
	}

	const proMeta = await idb.meta.get("leagues", proLid);
	if (proMeta === undefined) {
		return;
	}

	let draftResults: FeederDraftResult[] = [];

	const { advanceProLeagueTo, withLinkedProSim } = await loadProAdvance();
	await withLinkedProSim(async () => {
		await runOnLeague(
			proLid,
			async () => {
				await advanceProLeagueTo(season, PHASE.DRAFT_LOTTERY, conditions ?? {});
				const ingested = await importPendingExport({
					collegeLid,
					season,
				});
				await enterProDraft(conditions ?? {});
				await advanceProLeagueTo(season + 1, PHASE.PRESEASON, conditions ?? {});

				if (ingested) {
					draftResults = await collectFeederDraftResults(
						season,
						ingested.players,
					);
					ingested.draftResults = draftResults;
					ingested.status = "complete";
					await updateFeederDraftExport(ingested);
				}

				await toUI("realtimeUpdate", [["playerMovement"]]);
			},
			conditions ?? {},
		);
	});

	await syncFeederDraftResultsToCollege({
		collegeLid,
		draftResults,
		proLid,
	});
};

export const returnToCollegeResign = async (conditions: Conditions) => {
	const currentLid = g.get("lid");
	const currentMeta = await idb.meta.get("leagues", currentLid);
	const ids = resolveFeederLeagueIds({
		currentLid,
		currentMeta,
		feederEnabled: g.get("feederEnabled"),
		feederProLid: g.get("feederProLid"),
	});
	if (ids === undefined) {
		return;
	}

	const exportRow =
		(await getFeederDraftExport(ids.collegeLid, g.get("season"))) ??
		(await getFeederDraftExport(ids.collegeLid, g.get("season") - 1));
	const season = exportRow?.season ?? g.get("season");

	await finishFeederProOffseason({
		collegeLid: ids.collegeLid,
		conditions,
		proLid: ids.proLid,
		season,
	});

	if (g.get("lid") !== ids.collegeLid) {
		await league.close();
		await beforeLeague(ids.collegeLid, conditions);
	}

	if (g.get("phase") === PHASE.DRAFT_LOTTERY) {
		await phase.newPhase(PHASE.RESIGN_PLAYERS, conditions);
		return;
	}

	await toUI(
		"realtimeUpdate",
		[[], commonHelpers.leagueUrlBase(ids.collegeLid, ["negotiation"])],
		conditions,
	);
};

const runFeederProOffseason = async (args: {
	collegeLid: number;
	proLid: number;
	season: number;
	conditions?: Conditions;
}) => {
	await finishFeederProOffseason(args);
};

export default runFeederProOffseason;
