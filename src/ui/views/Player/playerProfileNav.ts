import type { DropdownOption } from "../../hooks/useDropdownOptions.tsx";
import { helpers } from "../../util/helpers.ts";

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
		{ key: "overview", value: "Overview" },
		{ key: "gameLog", value: "Game Log" },
	];
	if (showCollegeCareer) {
		options.push({ key: "collegeCareer", value: "College Career" });
	}
	if (showProCareer) {
		options.push({ key: "proCareer", value: "Pro Career" });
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
	gameLogSeason: number | string;
	feederCareer?: { lid: number; pid?: number };
	collegiateMode: boolean;
}): (number | string)[] | string => {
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
