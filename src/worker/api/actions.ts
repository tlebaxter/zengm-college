import { PHASE } from "../../common/constants.ts";
import { draft, game, season, trade } from "../core/index.ts";
import { idb } from "../db/index.ts";
import {
	g,
	helpers,
	toUI,
	toUIWithoutWaiting,
	updatePlayMenu,
	updateStatus,
} from "../util/index.ts";
import {
	advanceBowlSelection,
	pickCfpBowlPath,
	skipBowlSelection,
} from "../core/season/bowlSelection.ts";
import newSchedulePlayoffsDay from "../core/season/newSchedulePlayoffsDay.ts";
import type { Conditions, TradeTeams } from "../../common/types.ts";
import { assertFeederViewOnlyAllowsApi } from "../core/feeder/feederViewOnly.ts";

type TradeForOptions = {
	dpid?: number;
	pid?: number;
	otherDpids?: number[];
	otherPids?: number[];
	tid?: number;
	userDpids?: number[];
	userPids?: number[];
};

const tradeFor = async (arg: TradeForOptions, conditions: Conditions) => {
	if (g.get("collegiateMode")) {
		return;
	}

	let teams: TradeTeams | undefined;

	if (arg.pid !== undefined) {
		const p = await idb.cache.players.get(arg.pid);

		if (!p || p.tid < 0) {
			return;
		}

		// Start new trade for a single player, like a Trade For button
		teams = [
			{
				tid: g.get("userTid"),
				pids: [],
				pidsExcluded: [],
				dpids: [],
				dpidsExcluded: [],
			},
			{
				tid: p.tid,
				pids: [arg.pid],
				pidsExcluded: [],
				dpids: [],
				dpidsExcluded: [],
			},
		];
	} else if (arg.dpid !== undefined) {
		const dp = await idb.cache.draftPicks.get(arg.dpid);

		if (!dp) {
			return;
		}

		// Start new trade for a single player, like a Trade For button
		teams = [
			{
				tid: g.get("userTid"),
				pids: [],
				pidsExcluded: [],
				dpids: [],
				dpidsExcluded: [],
			},
			{
				tid: dp.tid,
				pids: [],
				pidsExcluded: [],
				dpids: [arg.dpid],
				dpidsExcluded: [],
			},
		];
	} else if (
		arg.userPids &&
		arg.userDpids &&
		arg.otherPids &&
		arg.otherDpids &&
		arg.tid !== undefined
	) {
		// Start a new trade with everything specified, from the trading block
		teams = [
			{
				tid: g.get("userTid"),
				pids: arg.userPids,
				pidsExcluded: [],
				dpids: arg.userDpids,
				dpidsExcluded: [],
			},
			{
				tid: arg.tid,
				pids: arg.otherPids,
				pidsExcluded: [],
				dpids: arg.otherDpids,
				dpidsExcluded: [],
			},
		];
	} else if (arg.tid !== undefined) {
		// Start trade with team, like from League Finances
		teams = [
			{
				tid: g.get("userTid"),
				pids: [],
				pidsExcluded: [],
				dpids: [],
				dpidsExcluded: [],
			},
			{
				tid: arg.tid,
				pids: [],
				pidsExcluded: [],
				dpids: [],
				dpidsExcluded: [],
			},
		];
	}

	// Start a new trade based on a list of pids and dpids, like from the trading block
	if (teams) {
		await trade.create(teams);
		toUIWithoutWaiting(
			"realtimeUpdate",
			[[], helpers.leagueUrl(["trade"])],
			conditions,
		);
	}
};

export const runDraft = async (
	action: Parameters<typeof draft.runPicks>[0],
	conditions: Conditions,
) => {
	if (g.get("collegiateMode")) {
		return;
	}

	if (
		g.get("phase") === PHASE.DRAFT ||
		g.get("phase") === PHASE.FANTASY_DRAFT ||
		g.get("phase") === PHASE.EXPANSION_DRAFT
	) {
		await updateStatus("Draft in progress...");
		await draft.runPicks(action, conditions);
	}
};

const untilPick = async (dpid: number, conditions: Conditions) => {
	await runDraft({ type: "untilPick", dpid }, conditions);
};

const addToTradingBlock = (
	// Require at least one of pids or dpids
	param:
		| {
				pids: number[];
				dpids?: number[];
		  }
		| {
				pids?: number[];
				dpids: number[];
		  },
	conditions: Conditions,
) => {
	if (g.get("collegiateMode")) {
		return;
	}

	toUIWithoutWaiting(
		"realtimeUpdate",
		[[], helpers.leagueUrl(["trading_block"]), param],
		conditions,
	);
};

const liveGame = async (gid: number, conditions: Conditions) => {
	await toUI(
		"realtimeUpdate",
		[
			[],
			helpers.leagueUrl(["live_game"]),
			{
				fromAction: true,
			},
		],
		conditions,
	);
	game.play(1, conditions, gid, true);
};

const simGame = async (gid: number, conditions: Conditions) => {
	await game.play(1, conditions, gid);
};

const simToGame = async (gid: number, conditions: Conditions) => {
	const numDays = await season.getDaysLeftSchedule(gid);
	await updateStatus("Playing..."); // For quick UI updating, before game.play
	await game.play(numDays, conditions);
};

const subdivisionFrom = (param: unknown): "fbs" | "fcs" => {
	if (
		typeof param === "object" &&
		param !== null &&
		"subdivision" in param &&
		param.subdivision === "fcs"
	) {
		return "fcs";
	}
	return "fbs";
};

const revealsDone = async () => {
	const playoffSeries = await idb.cache.playoffSeries.get(g.get("season"));
	if (!playoffSeries) {
		return true;
	}
	const fbsDone = !playoffSeries.selection || playoffSeries.selection.done;
	const fcsDone =
		!playoffSeries.fcsSelection || playoffSeries.fcsSelection.done;
	return fbsDone && fcsDone;
};

const advanceBowlSelectionAction = async (
	param: unknown,
	conditions: Conditions,
) => {
	const finished = await advanceBowlSelection(
		conditions,
		subdivisionFrom(param),
	);
	if (finished && (await revealsDone())) {
		await newSchedulePlayoffsDay();
		await updatePlayMenu();
		await toUI("realtimeUpdate", [["playoffs"]], conditions);
	}
};

const skipBowlSelectionAction = async (
	param: unknown,
	conditions: Conditions,
) => {
	await skipBowlSelection(conditions, subdivisionFrom(param));
	if (await revealsDone()) {
		await newSchedulePlayoffsDay();
		await updatePlayMenu();
		await toUI("realtimeUpdate", [["playoffs"]], conditions);
	}
};

const pickCfpBowlAction = async (
	pick: { quarterfinalId?: unknown; semifinalId?: unknown },
	conditions: Conditions,
) => {
	if (typeof pick?.quarterfinalId !== "string") {
		throw new Error("Choose a quarterfinal bowl");
	}
	await pickCfpBowlPath(
		{
			quarterfinalId: pick.quarterfinalId,
			semifinalId:
				typeof pick.semifinalId === "string" ? pick.semifinalId : undefined,
		},
		conditions,
	);
};

const actionFns = {
	addToTradingBlock,
	advanceBowlSelection: advanceBowlSelectionAction,
	liveGame,
	pickCfpBowl: pickCfpBowlAction,
	simGame,
	simToGame,
	skipBowlSelection: skipBowlSelectionAction,
	tradeFor,
	untilPick,
};

type ActionName = keyof typeof actionFns;

const actions = {} as typeof actionFns;
const actionsWrapped = actions as Record<
	ActionName,
	(param: unknown, conditions: Conditions) => Promise<unknown>
>;
for (const name of Object.keys(actionFns) as ActionName[]) {
	const fn = actionFns[name] as (
		param: unknown,
		conditions: Conditions,
	) => Promise<unknown>;
	actionsWrapped[name] = async (param, conditions) => {
		assertFeederViewOnlyAllowsApi("actions", name);
		return await fn(param, conditions);
	};
}

export default actions;
