export const getExhibitionGameName = (collegiateMode?: boolean) =>
	collegiateMode ? "Senior Bowl" : "All-Star Game";

export const getExhibitionAwardType = (collegiateMode?: boolean) =>
	collegiateMode ? "Senior Bowl" : "All-Star";

export const getExhibitionMvpAwardType = (collegiateMode?: boolean) =>
	collegiateMode ? "Senior Bowl MVP" : "All-Star MVP";

export const getExhibitionTeamNamesDefault = (
	collegiateMode?: boolean,
): [string, string] =>
	collegiateMode ? ["American", "National"] : ["All-Stars 1", "All-Stars 2"];

export const isExhibitionGameTids = (homeTid: number, awayTid: number) =>
	homeTid === -1 && awayTid === -2;
