import type { DropdownOption } from "../../hooks/useDropdownOptions.tsx";
import { helpers } from "../../util/helpers.ts";
import type { LeagueUrlParts } from "../../router/types.ts";

export const hasLinkedCollegeCareer = (
	feederCareer: { lid?: number; pid?: number } | undefined,
	collegiateMode: boolean,
) => !collegiateMode && feederCareer?.pid !== undefined;

export const hasLinkedProCareer = (
	feederCareer: { lid?: number; pid?: number } | undefined,
	collegiateMode: boolean,
) => collegiateMode && feederCareer?.pid !== undefined;

export const getPlayerProfileOptions = ({
	showCollegeCareer,
	showProCareer,
}: {
	showCollegeCareer: boolean;
	showProCareer: boolean;
}): DropdownOption[] | undefined => {
	if (!showCollegeCareer && !showProCareer) {
		return undefined;
	}

	const options: DropdownOption[] = [
		{ key: "overview", label: "Overview" },
		{ key: "gameLog", label: "Game Log" },
	];
	if (showCollegeCareer) {
		options.push({ key: "collegeCareer", label: "College Career" });
	}
	if (showProCareer) {
		options.push({ key: "proCareer", label: "Pro Career" });
	}
	return options;
};

export const getPlayerProfilePath = ({
	playerProfile,
	pid,
	gameLogSeason,
	feederCareer,
	collegiateMode,
}: {
	playerProfile: string;
	pid: number;
	gameLogSeason: number;
	feederCareer?: { lid: number; pid?: number };
	collegiateMode: boolean;
}): LeagueUrlParts | string => {
	if (playerProfile === "gameLog") {
		return ["player_game_log", pid, gameLogSeason];
	}

	if (playerProfile === "collegeCareer" && !collegiateMode) {
		return ["player_college_career", pid];
	}

	if (
		playerProfile === "proCareer" &&
		collegiateMode &&
		feederCareer?.pid !== undefined
	) {
		return `/l/${feederCareer.lid}/player/${feederCareer.pid}`;
	}

	return ["player", pid];
};

export const getPlayerProfileUrl = (
	args: Parameters<typeof getPlayerProfilePath>[0],
) => {
	const path = getPlayerProfilePath(args);
	if (typeof path === "string") {
		return path;
	}
	return helpers.leagueUrl(path);
};
