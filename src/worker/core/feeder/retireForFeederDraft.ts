import type { Conditions, Player } from "../../../common/types.ts";
import { player } from "../index.ts";
import { g } from "../../util/index.ts";
import { playerToFeederDraftExport } from "./exportCollegiateDraftClass.ts";
import { createCrossLeagueKey } from "../../../common/crossLeagueKey.ts";
import { idb } from "../../db/index.ts";

export const preparePlayerForFeederRetire = (
	p: Player,
	proLid: number,
): ReturnType<typeof playerToFeederDraftExport> => {
	if (!p.crossLeagueKey) {
		p.crossLeagueKey = createCrossLeagueKey();
	}
	p.feederCareer = { lid: proLid };
	return playerToFeederDraftExport(p, g.get("season"));
};

export const retirePlayersForFeederDraft = async (
	players: Player[],
	proLid: number,
	conditions?: Conditions,
) => {
	for (const p of players) {
		preparePlayerForFeederRetire(p, proLid);
		await player.retire(p, conditions, { logRetiredEvent: false });
		await idb.cache.players.put(p);
	}
};
