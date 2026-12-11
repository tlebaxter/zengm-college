import { isSport } from "./sportFunctions.ts";
import { isFcsTeam } from "./collegiateLeagueSetup.ts";
import type { Team } from "./types.ts";

export type CollegiateSubdivision = "fbs" | "fcs";

export const COLLEGIATE_SUBDIVISIONS = ["fbs", "fcs"] as const;

export const subdivisionLabel = (
	subdivision: CollegiateSubdivision,
): "FBS" | "FCS" => (subdivision === "fcs" ? "FCS" : "FBS");

// Conferences and teams without a tier stay FBS, matching the schedule.
export const teamSubdivision = (team: {
	collegiateTier?: Team["collegiateTier"];
}): CollegiateSubdivision => (isFcsTeam(team) ? "fcs" : "fbs");

export const honorsSplitBySubdivision = ({
	collegiateMode,
	collegiateIncludeFcs,
}: {
	collegiateMode: boolean | undefined;
	collegiateIncludeFcs: boolean | undefined;
}) =>
	isSport("football") &&
	collegiateMode === true &&
	collegiateIncludeFcs !== false;

export const tidInSubdivision = (
	tid: number | undefined,
	subdivision: CollegiateSubdivision,
	byTid: ReadonlyMap<number, CollegiateSubdivision>,
) => {
	if (tid === undefined) {
		return false;
	}
	return (byTid.get(tid) ?? "fbs") === subdivision;
};

export const championshipAwardTargets = ({
	split,
	bracketWinnerTids,
	subdivisionOfTid,
	fallbackTid,
}: {
	split: boolean;
	bracketWinnerTids: readonly number[];
	subdivisionOfTid: (tid: number) => CollegiateSubdivision;
	fallbackTid: number | undefined;
}): { tid: number; subdivision?: CollegiateSubdivision }[] => {
	if (split && bracketWinnerTids.length > 0) {
		return bracketWinnerTids.map((tid) => ({
			tid,
			subdivision: subdivisionOfTid(tid),
		}));
	}

	if (fallbackTid === undefined) {
		return [];
	}

	return [{ tid: fallbackTid }];
};

export const splitAwardDefinitions = <T extends { group?: unknown }>(
	awards: readonly T[],
) => ({
	national: awards.filter((award) => !award.group),
	grouped: awards.filter((award) => !!award.group),
});

export const tagAwards = <T extends object>(
	awards: readonly T[],
	subdivision: CollegiateSubdivision,
) => awards.map((award) => ({ ...award, subdivision }));
