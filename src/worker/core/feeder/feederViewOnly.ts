import { PHASE } from "../../../common/constants.ts";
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

// Watching the pro draft. These do not assign a team or edit the league.
const DRAFT_WATCH_PLAY_MENU = new Set(["onePick", "untilEnd"]);

const watchingProDraft = (): boolean =>
	Object.hasOwn(g, "phase") && g.get("phase") === PHASE.DRAFT;

export const feederViewOnlyAllowsApi = (
	type: string,
	name: string,
): boolean => {
	if (!isFeederViewOnlyLeague()) {
		return true;
	}

	if (type === "playMenu") {
		if (READ_PLAY_MENU.has(name)) {
			return true;
		}
		return watchingProDraft() && DRAFT_WATCH_PLAY_MENU.has(name);
	}

	if (type === "actions" && name === "untilPick") {
		return watchingProDraft();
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
