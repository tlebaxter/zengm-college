import { FEEDER_VIEW_ONLY_MESSAGE } from "../../../common/feederViewOnly.ts";
import { g } from "../../util/index.ts";

export { FEEDER_VIEW_ONLY_MESSAGE };

export const isFeederViewOnlyLeague = (): boolean => {
	if (!Object.hasOwn(g, "feederViewOnly")) {
		return false;
	}

	return g.get("feederViewOnly") === true;
};

const READ_MAIN = new Set([
	"advancedPlayerSearch",
	"beforeView",
	"checkAccount",
	"checkParticipationAchievement",
	"createLeague",
	"dunkGetProjected",
	"exportDraftClass",
	"exportPlayerAveragesCsv",
	"exportPlayerGamesCsv",
	"generateFace",
	"generateJerseyFace",
	"getAutoPos",
	"getBornLoc",
	"getDefaultInjuries",
	"getDefaultJerseyNumbers",
	"getDefaultNewLeagueSettings",
	"getDefaultTragicDeaths",
	"getDiamondInfo",
	"getExportFilename",
	"getJerseyNumberConflict",
	"getLeagueInfo",
	"getLeagueName",
	"getLeagues",
	"getLocal",
	"getNegotiationProps",
	"getNumPlayoffTeams",
	"getPlayerBioInfoDefaults",
	"getPlayerGraphStat",
	"getPlayerRangeFooterStats",
	"getPlayerWatch",
	"getPlayersCommandPalette",
	"getPlayersForScheduledEvents",
	"getProjectedAttendance",
	"getRandomCollege",
	"getRandomCountry",
	"getRandomInjury",
	"getRandomJerseyNumber",
	"getRandomName",
	"getRandomRatings",
	"getRandomTeams",
	"getSavedTrade",
	"getTeamGraphStat",
	"getTradingBlockOffers",
	"getUntilFreeAgencyWarning",
	"idbCacheFlush",
	"importPlayersGetReal",
	"init",
	"initGold",
	"loadRetiredPlayers",
	"ovr",
	"ping",
	"prefetchRealPlayerStats",
	"ratingsStatsPopoverInfo",
	"realtimeUpdate",
	"runBeforeGlobal",
	"runBeforeLeague",
	"setAutoSave",
	"updateDefaultSettingsOverrides",
	"updateKeyboardShortcuts",
	"upgrade65Estimate",
	"validatePlayoffSettings",
	"validatePointsFormula",
]);

// Continuing college from the pro draft page sims the pro draft, then leaves.
// It is not a way to control a pro team.
const READ_PLAY_MENU = new Set(["returnToCollegeResign", "stop"]);

export const feederViewOnlyAllowsApi = (
	type: string,
	name: string,
): boolean => {
	if (!isFeederViewOnlyLeague()) {
		return true;
	}

	if (type === "playMenu") {
		return READ_PLAY_MENU.has(name);
	}

	if (type === "main") {
		return name.startsWith("get") || READ_MAIN.has(name);
	}

	return false;
};

export const assertFeederViewOnlyAllowsApi = (
	type: string,
	name: string,
): void => {
	if (feederViewOnlyAllowsApi(type, name)) {
		return;
	}

	throw new Error(FEEDER_VIEW_ONLY_MESSAGE);
};
