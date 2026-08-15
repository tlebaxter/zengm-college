import type { FeederDraftExport } from "../../../common/types.ts";

export const isFeederAwaitingCollegeResign = (
	status: FeederDraftExport["status"] | undefined,
): boolean => status === "pending" || status === "ingested";

export const isFeederDraftExportComplete = (
	status: FeederDraftExport["status"] | undefined,
): boolean => status === "complete";

export const exportStatusAfterPrepare = (
	status: FeederDraftExport["status"] | undefined,
): FeederDraftExport["status"] | undefined => {
	if (status === "pending") {
		return "ingested";
	}
	return status;
};

export const getFeederPausePhaseText = (): string => "pro draft";

export const getCollegeDraftLotteryPlayMenuKeys = (
	hasLinkedPro: boolean,
): ("watchProDraft" | "untilResignPlayers")[] => {
	if (hasLinkedPro) {
		return ["watchProDraft", "untilResignPlayers"];
	}
	return ["untilResignPlayers"];
};

export const getProAfterDraftPlayMenuKeys = (
	awaitingCollegeResign: boolean,
): ("returnToCollegeResign" | "untilResignPlayers")[] => {
	if (awaitingCollegeResign) {
		return ["returnToCollegeResign"];
	}
	return ["untilResignPlayers"];
};
