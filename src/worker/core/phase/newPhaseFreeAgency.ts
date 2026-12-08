import { contractNegotiation, draft, freeAgents, player } from "../index.ts";
import { g, helpers } from "../../util/index.ts";
import { getFreeAgencyPhaseText } from "../../../common/constants.ts";
import type { Conditions, PhaseReturn } from "../../../common/types.ts";
import { idb } from "../../db/index.ts";
import { PLAYER } from "../../../common/constants.ts";
import { clampCollegiateContractExp } from "../../../common/collegiateEligibility.ts";
import { getNumPlayersTradedAwayNormalizedAll } from "../player/getNumPlayersTradedAwayNormalized.ts";

const generateCollegiateSigningClass = async () => {
	const season = g.get("season");
	const freeAgentsNow = await idb.cache.players.indexGetAll(
		"playersByTid",
		PLAYER.FREE_AGENT,
	);
	const undraftedProspects = (
		await idb.cache.players.indexGetAll("playersByTid", PLAYER.UNDRAFTED)
	).filter((p) => p.draft.year === season);
	const alreadyGenerated =
		freeAgentsNow.some(
			(p) => p.draft.year === season && season - p.born.year <= 20,
		) || undraftedProspects.length > 0;

	if (!alreadyGenerated) {
		await draft.genPlayers(season);
	}

	const prospects =
		undraftedProspects.length > 0
			? undraftedProspects
			: (
					await idb.cache.players.indexGetAll("playersByTid", PLAYER.UNDRAFTED)
				).filter((p) => p.draft.year === season);
	const numPlayersTradedAwayNormalized =
		await getNumPlayersTradedAwayNormalizedAll();
	for (const p of prospects) {
		await player.addToFreeAgents(p, numPlayersTradedAwayNormalized, undefined);
		const amount = g.get("minContract");
		const clampedExp = clampCollegiateContractExp(
			p,
			season + 1,
			season,
			g.get("phase"),
			amount,
		);
		p.contractDemand = {
			amount,
			exp: clampedExp ?? season + 1,
		};
		p.yearsFreeAgent = 0;
		await idb.cache.players.put(p);
	}
};

const newPhaseFreeAgency = async (
	conditions?: Conditions,
): Promise<PhaseReturn> => {
	// In case some weird situation results in games still in the schedule, clear them
	await idb.cache.schedule.clear();

	// Delete all current negotiations to resign players
	await contractNegotiation.cancelAll();

	if (g.get("collegiateMode")) {
		await generateCollegiateSigningClass();
	} else {
		await freeAgents.ensureEnoughPlayers();
	}

	await freeAgents.normalizeContractDemands({ type: "freeAgentsOnly" });

	// For any players who were free agents last year too, reset numPlayersTradedAwayNormalized
	const numPlayersTradedAwayNormalized =
		await getNumPlayersTradedAwayNormalizedAll();
	const players = (
		await idb.cache.players.indexGetAll("playersByTid", PLAYER.FREE_AGENT)
	).filter((p) => p.yearsFreeAgent > 0);
	for (const p of players) {
		if (p.yearsFreeAgent > 0) {
			await player.addToFreeAgents(
				p,
				numPlayersTradedAwayNormalized,
				"noContractToEnd",
			);
		}
	}
	await idb.cache.players.putAll(players);

	return {
		redirect: {
			url: helpers.leagueUrl(["free_agents"]),
			text: g.get("collegiateMode")
				? `View ${getFreeAgencyPhaseText(true)}`
				: "View free agents",
		},
		updateEvents: ["playerMovement"],
	};
};

export default newPhaseFreeAgency;
