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

type PlayoffBracketGame = {
	home: { tid: number };
	away?: { tid: number };
};

type PlayoffBracket = readonly (readonly PlayoffBracketGame[])[];

const bracketHasTid = (
	bracket: PlayoffBracket | undefined,
	tids: ReadonlySet<number>,
) => {
	if (!bracket || tids.size === 0) {
		return false;
	}
	for (const round of bracket) {
		for (const game of round) {
			if (tids.has(game.home.tid) || (game.away && tids.has(game.away.tid))) {
				return true;
			}
		}
	}
	return false;
};

const uniqueBracketTids = (bracket: PlayoffBracket | undefined) => {
	const tids = new Set<number>();
	if (!bracket) {
		return tids;
	}
	for (const round of bracket) {
		for (const game of round) {
			tids.add(game.home.tid);
			if (game.away) {
				tids.add(game.away.tid);
			}
		}
	}
	return tids;
};

const mostlyFcs = (
	bracket: PlayoffBracket,
	subdivisionOfTid: (tid: number) => CollegiateSubdivision,
) => {
	const tids = uniqueBracketTids(bracket);
	if (tids.size === 0) {
		return false;
	}
	let fcs = 0;
	for (const tid of tids) {
		if (subdivisionOfTid(tid) === "fcs") {
			fcs++;
		}
	}
	return fcs * 2 > tids.size;
};

// The CFP is the FBS national championship. An FCS team that reaches it is
// still playing for that trophy. When the user plays an FCS team, the CFP is
// stored on extraSeries, so the bracket is identified from CFP seeds rather
// than from which side of the title game is home.
export const collegiatePlayoffBrackets = <T extends PlayoffBracket>({
	series,
	extraSeries,
	cfpSeedTids,
	subdivisionOfTid,
}: {
	series: T;
	extraSeries?: T;
	cfpSeedTids: ReadonlySet<number>;
	subdivisionOfTid?: (tid: number) => CollegiateSubdivision;
}): { fbs: T; fcs: T | undefined } => {
	if (cfpSeedTids.size > 0) {
		const mainIsFbs = bracketHasTid(series, cfpSeedTids);
		const fbs = mainIsFbs ? series : (extraSeries ?? series);
		const fcs = mainIsFbs ? extraSeries : series;
		return { fbs, fcs: fcs === fbs ? undefined : fcs };
	}

	if (subdivisionOfTid && extraSeries) {
		const mainFcs = mostlyFcs(series, subdivisionOfTid);
		const extraFcs = mostlyFcs(extraSeries, subdivisionOfTid);
		if (mainFcs && !extraFcs) {
			return { fbs: extraSeries, fcs: series };
		}
		if (!mainFcs && extraFcs) {
			return { fbs: series, fcs: extraSeries };
		}
	}

	return { fbs: series, fcs: extraSeries };
};
