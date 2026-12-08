import { PHASE } from "../../../common/constants.ts";
import type { Conditions, Phase } from "../../../common/types.ts";
import { g, local, lock, toUI } from "../../util/index.ts";
import runOnLeague from "../../util/runOnLeague.ts";
import { hasLinkedProAttributes } from "./hasLinkedProLeague.ts";
import {
	holdLinkedProSimGate,
	releaseLinkedProSimGate,
} from "./linkedProSimGate.ts";

// phase/game/draft/freeAgents/season stay dynamic. A static import would cycle
// through newPhase -> runFeederProOffseason -> this module.
const loadProSim = async () => {
	const [
		{ default: draft },
		{ default: freeAgents },
		{ default: game },
		{ default: phase },
		{ default: season },
	] = await Promise.all([
		import("../draft/index.ts"),
		import("../freeAgents/index.ts"),
		import("../game/index.ts"),
		import("../phase/index.ts"),
		import("../season/index.ts"),
	]);

	return { draft, freeAgents, game, phase, season };
};

let syncingLinkedPro = false;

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

// College auto play and phase redirects must not follow the pro league while it
// is being simulated in the background.
export const withLinkedProSim = async <T>(fn: () => Promise<T>): Promise<T> => {
	const savedAutoPlayUntil = local.autoPlayUntil;
	const savedSkipPhaseRedirect = local.skipPhaseRedirect;
	const savedSuppressToUI = local.suppressToUI;
	local.autoPlayUntil = undefined;
	local.skipPhaseRedirect = true;
	local.suppressToUI = true;

	holdLinkedProSimGate();

	try {
		return await withReleasedPhaseLock(fn);
	} finally {
		local.autoPlayUntil = savedAutoPlayUntil;
		local.skipPhaseRedirect = savedSkipPhaseRedirect;
		local.suppressToUI = savedSuppressToUI;
		releaseLinkedProSimGate();
	}
};

const proReached = (targetSeason: number, targetPhase: Phase): boolean => {
	const seasonNow = g.get("season");
	const phaseNow = g.get("phase");
	if (seasonNow > targetSeason) {
		return true;
	}
	return seasonNow === targetSeason && phaseNow >= targetPhase;
};

// Walk the pro league forward. Caller must already be inside that league, with
// college auto play isolated.
export const advanceProLeagueTo = async (
	targetSeason: number,
	targetPhase: Phase,
	conditions: Conditions,
) => {
	const { draft, freeAgents, game, phase, season } = await loadProSim();
	let steps = 0;

	while (!proReached(targetSeason, targetPhase)) {
		steps += 1;
		if (steps > 48) {
			throw new Error(
				`Linked pro league did not reach season ${targetSeason} phase ${targetPhase} (stuck at ${g.get("season")} / ${g.get("phase")})`,
			);
		}

		const phaseNow = g.get("phase");
		if (phaseNow === PHASE.PRESEASON) {
			await phase.newPhase(PHASE.REGULAR_SEASON, conditions);
		} else if (
			phaseNow === PHASE.REGULAR_SEASON ||
			phaseNow === PHASE.AFTER_TRADE_DEADLINE
		) {
			const days = await season.getDaysLeftSchedule();
			await game.play(Math.max(days, 1), conditions);
		} else if (phaseNow === PHASE.PLAYOFFS) {
			await game.play(100, conditions);
			if (g.get("phase") === PHASE.PLAYOFFS) {
				await game.play(1, conditions);
			}
		} else if (phaseNow === PHASE.DRAFT_LOTTERY) {
			await phase.newPhase(PHASE.DRAFT, conditions);
		} else if (phaseNow === PHASE.DRAFT) {
			await draft.runPicks({ type: "untilEnd" }, conditions);
		} else if (phaseNow === PHASE.AFTER_DRAFT) {
			await phase.newPhase(PHASE.RESIGN_PLAYERS, conditions);
		} else if (phaseNow === PHASE.RESIGN_PLAYERS) {
			await phase.newPhase(PHASE.FREE_AGENCY, conditions);
		} else if (phaseNow === PHASE.FREE_AGENCY) {
			await freeAgents.play(Math.max(g.get("daysLeft"), 1), conditions);
		} else {
			throw new Error(
				`Cannot advance linked pro league from phase ${phaseNow}`,
			);
		}
	}
};

// Mirror a slice of the college season so the pro league has games to look at
// while the user is still playing college.
export const syncLinkedProWithCollege = async (
	numDays: number,
	conditions: Conditions,
) => {
	if (syncingLinkedPro || numDays <= 0 || !hasLinkedProAttributes()) {
		return;
	}

	const collegePhase = g.get("phase");
	if (
		collegePhase < PHASE.REGULAR_SEASON ||
		collegePhase >= PHASE.DRAFT_LOTTERY
	) {
		return;
	}

	const proLid = g.get("feederProLid");
	if (proLid === undefined) {
		return;
	}

	const collegeSeason = g.get("season");
	syncingLinkedPro = true;

	try {
		const { game, phase } = await loadProSim();
		await withLinkedProSim(async () => {
			await runOnLeague(
				proLid,
				async () => {
					if (g.get("season") !== collegeSeason) {
						return;
					}
					if (g.get("phase") >= PHASE.DRAFT_LOTTERY) {
						return;
					}
					if (g.get("phase") === PHASE.PRESEASON) {
						await phase.newPhase(PHASE.REGULAR_SEASON, conditions);
					}
					if (
						g.get("phase") === PHASE.REGULAR_SEASON ||
						g.get("phase") === PHASE.AFTER_TRADE_DEADLINE ||
						g.get("phase") === PHASE.PLAYOFFS
					) {
						await game.play(numDays, conditions);
					}
				},
				conditions,
			);
		});
		// The college page may have rendered pro data if a refresh slipped through.
		await toUI("realtimeUpdate", [[]], conditions);
	} catch (error) {
		console.error(error);
	} finally {
		syncingLinkedPro = false;
	}
};
