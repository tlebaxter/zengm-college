import { bySport, isSport } from "./sportFunctions.ts";

export type HonorTeamSectionKey =
	| "allLeague"
	| "allDefensive"
	| "allRookie"
	| "allConference";

export const getHonorTeamSectionTitle = (
	key: HonorTeamSectionKey,
	collegiateMode: boolean,
): string => {
	if (collegiateMode) {
		if (key === "allLeague") {
			return "All-American Teams";
		}
		if (key === "allDefensive") {
			return "All-Defensive All-American Teams";
		}
		if (key === "allRookie") {
			return "All-Freshman Team";
		}
		if (key === "allConference") {
			return "All-Conference Teams";
		}
	}

	if (key === "allLeague") {
		return "All-League Teams";
	}
	if (key === "allDefensive") {
		return "All-Defensive Teams";
	}
	if (key === "allRookie") {
		return "All-Rookie Team";
	}
	if (key === "allConference") {
		return "All-Conference Teams";
	}

	return key;
};

export const getHonorTeamTierLabel = (
	levelTitle: string,
	key: HonorTeamSectionKey,
	collegiateMode: boolean,
): string => {
	const baseType = bySport({
		baseball: "All-League",
		basketball:
			key === "allDefensive"
				? "All-Defensive"
				: key === "allRookie"
					? "All-Rookie Team"
					: "All-League",
		football: key === "allRookie" ? "All-Rookie Team" : "All-League",
		hockey: key === "allRookie" ? "All-Rookie Team" : "All-League",
	});

	if (key === "allRookie") {
		return collegiateMode ? "All-Freshman Team" : baseType;
	}

	const fullType = collegiateMode ? getCollegiateAwardName(baseType) : baseType;

	return `${levelTitle} ${fullType}`;
};

export const getAllConferenceSectionTitle = (confName: string) =>
	`${confName} All-Conference`;

export const getAllConferenceTierLabel = (
	levelTitle: string,
	confName: string,
) => `${levelTitle} All-${confName}`;

export const CONFERENCE_FRESHMAN_AWARD_NAME = "All-Freshman";

const LEGACY_CONFERENCE_FRESHMAN_AWARD_NAME = "All-Conference Freshman";

// Leagues already store the old name on player and season awards. Display
// keeps the short code ALRCONF, which stats and formulas still key off.
export const displayConferenceFreshmanAwardName = (name: string) =>
	name === LEGACY_CONFERENCE_FRESHMAN_AWARD_NAME
		? CONFERENCE_FRESHMAN_AWARD_NAME
		: name;

export function getCollegiateAwardName(type: string): string {
	let mapped = type;

	if (isSport("football")) {
		if (type === "Most Valuable Player") {
			mapped = "Heisman Trophy";
		} else if (type === "Defensive Player of the Year") {
			mapped = "Bronko Nagurski Trophy";
		} else if (type === "Protector of the Year") {
			mapped = "Outland Trophy";
		} else if (type === "Offensive Rookie of the Year") {
			mapped = "Freshman Offensive Player of the Year";
		} else if (type === "Defensive Rookie of the Year") {
			mapped = "Freshman Defensive Player of the Year";
		} else if (type === "Rookie of the Year") {
			mapped = "Freshman of the Year";
		} else if (type === "Finals MVP") {
			mapped = "National Championship MVP";
		} else if (type === "All-League") {
			mapped = "All-American";
		} else if (type === "First Team All-League") {
			mapped = "First Team All-American";
		} else if (type === "Second Team All-League") {
			mapped = "Second Team All-American";
		} else if (type === "Third Team All-League") {
			mapped = "Third Team All-American";
		} else if (type === "All-Rookie" || type === "All-Rookie Team") {
			mapped = type === "All-Rookie" ? "All-Freshman" : "All-Freshman Team";
		}
		mapped = displayConferenceFreshmanAwardName(mapped);
	} else if (isSport("basketball")) {
		if (type === "Most Valuable Player") {
			mapped = "Naismith Trophy";
		} else if (type === "Rookie of the Year") {
			mapped = "Freshman of the Year";
		} else if (type === "Defensive Player of the Year") {
			mapped = "Naismith Defensive Player of the Year";
		} else if (type === "Sixth Man of the Year") {
			mapped = "Sixth Man of the Year";
		} else if (type === "Most Improved Player") {
			mapped = "Most Improved Player";
		} else if (type === "Finals MVP") {
			mapped = "Tournament Most Outstanding Player";
		} else if (type === "Semifinals MVP") {
			mapped = "Regional Most Outstanding Player";
		} else if (type === "All-League") {
			mapped = "All-American";
		} else if (type === "First Team All-League") {
			mapped = "First Team All-American";
		} else if (type === "Second Team All-League") {
			mapped = "Second Team All-American";
		} else if (type === "Third Team All-League") {
			mapped = "Third Team All-American";
		} else if (type === "All-Defensive") {
			mapped = "All-Defensive All-American";
		} else if (type === "First Team All-Defensive") {
			mapped = "First Team All-Defensive All-American";
		} else if (type === "Second Team All-Defensive") {
			mapped = "Second Team All-Defensive All-American";
		} else if (type === "Third Team All-Defensive") {
			mapped = "Third Team All-Defensive All-American";
		} else if (type === "All-Rookie Team") {
			mapped = "All-Freshman Team";
		} else if (type === "Slam Dunk Contest Winner") {
			mapped = "College Slam Dunk Champion";
		} else if (type === "Three-Point Contest Winner") {
			mapped = "College Three-Point Champion";
		}
	} else if (isSport("baseball")) {
		if (type === "Most Valuable Player") {
			mapped = "Golden Spikes Award";
		} else if (type === "Rookie of the Year") {
			mapped = "Freshman of the Year";
		} else if (type === "Defensive Player of the Year") {
			mapped = "Defensive Player of the Year";
		} else if (type === "Most Improved Player") {
			mapped = "Most Improved Player";
		} else if (type === "Finals MVP") {
			mapped = "College World Series MOP";
		} else if (type === "All-League") {
			mapped = "All-American";
		} else if (type === "First Team All-League") {
			mapped = "First Team All-American";
		} else if (type === "Second Team All-League") {
			mapped = "Second Team All-American";
		} else if (type === "Third Team All-League") {
			mapped = "Third Team All-American";
		} else if (type === "All-Rookie Team") {
			mapped = "All-Freshman Team";
		}
	} else if (isSport("hockey")) {
		if (type === "Most Valuable Player") {
			mapped = "Hobey Baker Award";
		} else if (type === "Rookie of the Year") {
			mapped = "Freshman of the Year";
		} else if (type === "Defensive Player of the Year") {
			mapped = "Defensive Player of the Year";
		} else if (type === "Most Improved Player") {
			mapped = "Most Improved Player";
		} else if (type === "Finals MVP") {
			mapped = "Frozen Four MOP";
		} else if (type === "All-League") {
			mapped = "All-American";
		} else if (type === "First Team All-League") {
			mapped = "First Team All-American";
		} else if (type === "Second Team All-League") {
			mapped = "Second Team All-American";
		} else if (type === "Third Team All-League") {
			mapped = "Third Team All-American";
		} else if (type === "All-Rookie Team") {
			mapped = "All-Freshman Team";
		}
	}

	return mapped;
}

// The Heisman and the Outland Trophy are single college awards. FCS players
// can win either. The offensive and defensive player awards are different
// trophies with the same job in each subdivision.
export const footballAwardOpenToBothSubdivisions = (award: {
	actAs?: string;
	name: string;
	shortName: string;
}) =>
	award.actAs === "mvp" ||
	award.shortName === "MVP" ||
	award.name === "Most Valuable Player" ||
	award.name === "Heisman Trophy" ||
	award.shortName === "POY" ||
	award.name === "Protector of the Year" ||
	award.name === "Outland Trophy";

export const collegiateSplitAwardName = (
	award: { name: string; shortName?: string },
	subdivision: "fbs" | "fcs",
) => {
	const key = award.shortName ?? award.name;
	if (
		key === "OPOY" ||
		award.name === "Offensive Player of the Year" ||
		award.name === "Maxwell Award"
	) {
		// Maxwell is a player-of-the-year award, the same job as the Heisman.
		// This formula is offensive production, which is the Walter Payton Award in FCS.
		return subdivision === "fcs"
			? "Walter Payton Award"
			: "Offensive Player of the Year";
	}
	if (
		key === "DPOY" ||
		award.name === "Defensive Player of the Year" ||
		award.name === "Bronko Nagurski Trophy" ||
		award.name === "Buck Buchanan Award"
	) {
		// Nagurski is the FBS defensive player award. Buchanan is the FCS one.
		return subdivision === "fcs"
			? "Buck Buchanan Award"
			: "Bronko Nagurski Trophy";
	}
	if (key === "OROY" || award.name === "Offensive Rookie of the Year") {
		return "Freshman Offensive Player of the Year";
	}
	if (key === "DROY" || award.name === "Defensive Rookie of the Year") {
		return "Freshman Defensive Player of the Year";
	}
	if (key === "FMVP" || award.name === "Finals MVP") {
		return "National Championship MVP";
	}
	return getCollegiateAwardName(award.name);
};

export const formatAllConferenceAwardType = (
	levelTitle: string,
	confName: string,
) => `${levelTitle} All-${confName}`;

const AWARD_RECORDS_DROPDOWN_LABELS: Record<string, string> = {
	first_team: "First Team All-League",
	second_team: "Second Team All-League",
	third_team: "Third Team All-League",
	all_league: "All-League",
	first_def: "First Team All-Defensive",
	second_def: "Second Team All-Defensive",
	third_def: "Third Team All-Defensive",
	all_def: "All-Defensive",
	roy: "Rookie of the Year",
	all_rookie: "All-Rookie Team",
	all_conference: "All-Conference",
};

export const getAwardRecordsDropdownLabel = (
	key: string,
	collegiateMode: boolean,
): string | undefined => {
	const proLabel = AWARD_RECORDS_DROPDOWN_LABELS[key];
	if (proLabel === undefined) {
		return undefined;
	}

	if (!collegiateMode) {
		return proLabel;
	}

	return getCollegiateAwardName(proLabel);
};

export const isAllConferenceAwardType = (type: string) =>
	/^(First|Second|Third) Team All-/.test(type) &&
	!type.includes("All-American") &&
	!type.includes("All-League") &&
	!type.includes("All-Defensive") &&
	!type.includes("All-Rookie") &&
	!type.includes("All-Freshman");

export const awardTypeMatchesStored = (playerType: string, proType: string) =>
	playerType === proType ||
	playerType === getCollegiateAwardName(proType) ||
	(proType === "All-Rookie Team" &&
		playerType === "Freshman All-American Team");
