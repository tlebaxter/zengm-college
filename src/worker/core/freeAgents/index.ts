import autoSign from "./autoSign.ts";
import applyCollegiatePreseasonFreeAgentDiscounts from "./applyCollegiatePreseasonFreeAgentDiscounts.ts";
import decreaseDemands from "./decreaseDemands.ts";
import ensureEnoughPlayers from "./ensureEnoughPlayers.ts";
import fillCollegiateRostersToCap from "./fillCollegiateRostersToCap.ts";
import getBest from "./getBest.ts";
import { lowerContractDemandsForHardCap } from "./lowerContractDemandsForHardCap.ts";
import { normalizeContractDemands } from "./normalizeContractDemands.ts";
import play from "./play.ts";

export default {
	autoSign,
	applyCollegiatePreseasonFreeAgentDiscounts,
	decreaseDemands,
	ensureEnoughPlayers,
	fillCollegiateRostersToCap,
	getBest,
	lowerContractDemandsForHardCap,
	normalizeContractDemands,
	play,
};
