import { PHASE } from "../../../common/constants.ts";
import { helpers as commonHelpers } from "../../../common/helpers.ts";
import type { Conditions, FeederDraftResult } from "../../../common/types.ts";
import { league, phase } from "../index.ts";
import importDraftClassPlayers from "../draft/importDraftClassPlayers.ts";
import {
	getFeederDraftExport,
	updateFeederDraftExport,
} from "../../db/feederDraftExports.ts";
import { idb } from "../../db/index.ts";
import { g, helpers, local, lock, logEvent, toUI } from "../../util/index.ts";
import { beforeLeague } from "../../util/beforeView.ts";
import runOnLeague from "../../util/runOnLeague.ts";
import { resolveFeederLeagueIds } from "../../util/updateFeederLinkToUI.ts";
import {
	exportStatusAfterPrepare,
	isFeederDraftExportComplete,
} from "./feederDraftPhase.ts";

const withReleasedPhaseLock = async <T>(fn: () => Promise<T>): Promise<T> => {
	const wasLocked = lock.get("newPhase");
	if (wasLocked) {
		await lock.set("newPhase", false);
	}
	try {
		return await fn();
	} finally {
		if (wasLocked) {
			await lock.set("newPhase", true);
		}
	}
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
			const p = await idb.cache.players.get(result.collegePid);
			if (!p) {
				continue;
			}

			p.feederCareer = { lid: proLid, pid: result.proPid };
			const proTeam = teamInfoCache[result.proTid];
			p.feederProSummary = {
				pick: result.pick,
				proAbbrev: proTeam?.abbrev,
				proTid: result.proTid,
				round: result.round,
			};
			await idb.cache.players.put(p);

			if (p.statsTids.includes(userTid)) {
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

const collectFeederDraftResults = async (
	season: number,
	exportPlayers: { crossLeagueKey: string; collegePid: number }[],
): Promise<FeederDraftResult[]> => {
	const results: FeederDraftResult[] = [];
	const players = await idb.cache.players.indexGetAll(
		"playersByDraftYearRetiredYear",
		[[season], [season, Infinity]],
	);

	for (const exportPlayer of exportPlayers) {
		const proPlayer = players.find(
			(p) =>
				p.crossLeagueKey === exportPlayer.crossLeagueKey &&
				p.draft.year === season &&
				p.draft.round > 0,
		);
		if (!proPlayer) {
			continue;
		}

		results.push({
			collegePid: exportPlayer.collegePid,
			crossLeagueKey: exportPlayer.crossLeagueKey,
			pick: proPlayer.draft.pick,
			proPid: proPlayer.pid,
			proTid: proPlayer.draft.tid,
			round: proPlayer.draft.round,
		});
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
		keepStats: true,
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

const alignProToLottery = async (season: number, conditions: Conditions) => {
	if (g.get("season") !== season) {
		await league.setGameAttributes({ season });
	}

	if (g.get("phase") < PHASE.DRAFT_LOTTERY) {
		await phase.newPhase(PHASE.DRAFT_LOTTERY, conditions);
	} else if (g.get("phase") > PHASE.FREE_AGENCY) {
		await league.setGameAttributes({ phase: PHASE.DRAFT_LOTTERY });
		await phase.newPhase(PHASE.DRAFT_LOTTERY, conditions);
	}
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

	await withReleasedPhaseLock(async () => {
		local.skipPhaseRedirect = true;
		try {
			await runOnLeague(
				proLid,
				async () => {
					await alignProToLottery(season, conditions ?? {});
					await importPendingExport({ collegeLid, season });
					await enterProDraft(conditions ?? {});
					await toUI("realtimeUpdate", [["playerMovement"]]);
				},
				conditions ?? {},
			);
		} finally {
			local.skipPhaseRedirect = false;
		}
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

	await withReleasedPhaseLock(async () => {
		const savedAutoPlayUntil = local.autoPlayUntil;
		local.skipPhaseRedirect = true;
		try {
			await runOnLeague(
				proLid,
				async () => {
					await alignProToLottery(season, conditions ?? {});
					const ingested = await importPendingExport({
						collegeLid,
						season,
					});
					await enterProDraft(conditions ?? {});

					local.autoPlayUntil = {
						...Promise.withResolvers<void>(),
						phase: PHASE.PRESEASON,
						season,
						start: Date.now(),
					};
					try {
						await league.autoPlay(conditions ?? {});
					} finally {
						local.autoPlayUntil = savedAutoPlayUntil;
					}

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
		} finally {
			local.skipPhaseRedirect = false;
			local.autoPlayUntil = savedAutoPlayUntil;
		}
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
