import { PLAYER } from "../../../common/constants.ts";
import {
	getLastCollegeTid,
	playerClearsNflCamp,
	type CollegiateTier,
} from "../../../common/collegeToProRatings.ts";
import { getCollegiateEligibilityInfo } from "../../../common/collegiateEligibility.ts";
import { isSport } from "../../../common/sportFunctions.ts";
import type { Conditions, Phase, Player } from "../../../common/types.ts";
import { idb } from "../../db/index.ts";
import { g, helpers, logEvent } from "../../util/index.ts";
import queueFeederDraftExport from "../feeder/exportCollegiateDraftClass.ts";
import { hasLinkedProAttributes } from "../feeder/hasLinkedProLeague.ts";
import { preparePlayerForFeederRetire } from "../feeder/retireForFeederDraft.ts";
import retire from "./retire.ts";

export const getCollegiateCollegeTid = (
	p: Pick<Player, "tid" | "stats" | "collegiatePortalFromTid">,
) => {
	if (p.tid >= 0) {
		return p.tid;
	}
	if (
		p.collegiatePortalFromTid !== undefined &&
		p.collegiatePortalFromTid >= 0
	) {
		return p.collegiatePortalFromTid;
	}
	return getLastCollegeTid(p.stats, p.tid);
};

export const isCollegiateOutOfEligibility = (
	p: Parameters<typeof getCollegiateEligibilityInfo>[0],
	season: number = g.get("season"),
	phase: Phase = g.get("phase"),
) => {
	return getCollegiateEligibilityInfo(p, season, phase).outOfEligibility;
};

export type GraduateIneligibleResult = {
	collegeTid?: number;
	feederPlayer?: Player;
};

const collegeTierForPlayer = async (
	p: Player,
): Promise<CollegiateTier | undefined> => {
	const lastTid = getLastCollegeTid(p.stats, p.tid);
	if (lastTid === undefined) {
		return undefined;
	}
	try {
		const team = await idb.cache.teams.get(lastTid);
		return team?.collegiateTier;
	} catch {
		return undefined;
	}
};

const declaresForProDraft = async (p: Player) => {
	if (!isSport("football")) {
		return true;
	}
	const season = g.get("season");
	const { collegiateClass } = getCollegiateEligibilityInfo(p, season);
	return playerClearsNflCamp(
		{ ...p, collegiateClass },
		season,
		await collegeTierForPlayer(p),
	);
};

export const graduateIneligibleCollegiatePlayer = async (
	p: Player,
	conditions?: Conditions,
): Promise<GraduateIneligibleResult> => {
	const collegeTid = getCollegiateCollegeTid(p);
	const feederProLid = g.get("feederProLid");
	if (
		hasLinkedProAttributes() &&
		feederProLid !== undefined &&
		(await declaresForProDraft(p))
	) {
		preparePlayerForFeederRetire(p, feederProLid);
		await retire(p, conditions, { logRetiredEvent: false });
		return { collegeTid, feederPlayer: p };
	}

	await retire(p, conditions);
	return { collegeTid };
};

export const exportGraduatedFeederPlayers = async (
	players: Player[],
	conditions?: Conditions,
) => {
	if (players.length === 0) {
		return;
	}

	const feederProLid = g.get("feederProLid");
	if (!hasLinkedProAttributes() || feederProLid === undefined) {
		return;
	}

	await queueFeederDraftExport({
		collegeLid: g.get("lid"),
		players,
		proLid: feederProLid,
		season: g.get("season"),
	});

	if (!conditions) {
		return;
	}

	logEvent(
		{
			type: "playerMovement",
			text: `${players.length} college player${
				players.length === 1 ? "" : "s"
			} entered the linked pro draft class.`,
			showNotification: players.some((p) =>
				p.statsTids.includes(g.get("userTid")),
			),
			pids: players.map((p) => p.pid),
			tids: [g.get("userTid")],
			saveToDb: false,
		},
		conditions,
	);
};

export const graduateAndExportIneligibleCollegiatePlayer = async (
	p: Player,
	conditions?: Conditions,
) => {
	const result = await graduateIneligibleCollegiatePlayer(p, conditions);
	if (result.feederPlayer) {
		await exportGraduatedFeederPlayers([result.feederPlayer], conditions);
	}
	return result;
};

export const graduateIneligibleCollegiateFreeAgents = async (
	conditions?: Conditions,
) => {
	if (!g.get("collegiateMode")) {
		return;
	}

	const players = await idb.cache.players.indexGetAll(
		"playersByTid",
		PLAYER.FREE_AGENT,
	);
	const feederPlayers: Player[] = [];

	for (const p of players) {
		if (!isCollegiateOutOfEligibility(p, g.get("season"), g.get("phase"))) {
			continue;
		}

		const result = await graduateIneligibleCollegiatePlayer(p, conditions);
		await idb.cache.players.put(p);
		if (result.feederPlayer) {
			feederPlayers.push(result.feederPlayer);
		}
	}

	await exportGraduatedFeederPlayers(feederPlayers, conditions);
};

export const logCollegiateGraduationList = (
	retiredPlayersByTeam: Map<number, Player[]>,
	feederEnabled: boolean,
	conditions?: Conditions,
) => {
	for (const [tid, retiredPlayers] of retiredPlayersByTeam) {
		const text = retiredPlayers
			.map(
				(p) =>
					`<a href="${helpers.leagueUrl(["player", p.pid])}">${p.firstName} ${
						p.lastName
					}</a> ${
						feederEnabled && p.feederCareer !== undefined
							? "declared for the pro draft."
							: "retired."
					}`,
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
};
