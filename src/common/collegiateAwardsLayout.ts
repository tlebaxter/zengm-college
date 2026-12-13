import {
	fbsCollegiateAwards,
	fcsPositionalAwards,
} from "./collegiateFootballAwards.ts";
import {
	conferenceStandingsTier,
	groupConferencesByTier,
	type StandingsTier,
} from "./collegiateStandings.ts";
import type { CollegiateSubdivision } from "./collegiateSubdivision.ts";
import type { Conf, Div } from "./types.ts";

export type AwardLayoutKind = "individual" | "allLeague" | "allConference";

type AwardGroup =
	| { type: "conf"; cid: number }
	| { type: "div"; did: number }
	| { type: "playoffSeries" };

export type LayoutAward = {
	group?: AwardGroup;
	numTeams?: number;
	shortName: string;
	subdivision?: CollegiateSubdivision;
};

const positionalShortNames = new Set(
	[...fbsCollegiateAwards, ...fcsPositionalAwards].map(
		(award) => award.shortName,
	),
);

// The season summary and award races use this layout only for college leagues.
// Pro pages keep their columns and tables.
export const showCollegiateAwardsLayout = (collegiateMode: boolean) =>
	collegiateMode === true;

export const awardLayoutKind = <
	T extends { group?: { type: string }; numTeams?: number },
>(
	award: T,
): AwardLayoutKind => {
	if (award.numTeams === undefined) {
		return "individual";
	}
	if (award.group?.type === "conf") {
		return "allConference";
	}
	return "allLeague";
};

export const isPositionalCollegiateAward = (shortName: string) =>
	positionalShortNames.has(shortName);

export const splitIndividualAwards = <T extends { shortName: string }>(
	awards: readonly T[],
) => {
	const major: T[] = [];
	const positional: T[] = [];
	for (const award of awards) {
		if (isPositionalCollegiateAward(award.shortName)) {
			positional.push(award);
		} else {
			major.push(award);
		}
	}
	return { major, positional };
};

export const splitAwardsByLayout = <T extends LayoutAward>(
	awards: readonly T[],
) => {
	const individual: T[] = [];
	const allLeague: T[] = [];
	const allConference: T[] = [];
	for (const award of awards) {
		const kind = awardLayoutKind(award);
		if (kind === "individual") {
			individual.push(award);
		} else if (kind === "allConference") {
			allConference.push(award);
		} else {
			allLeague.push(award);
		}
	}
	return { individual, allLeague, allConference };
};

type ConferenceForLayout = Pick<Conf, "cid" | "name" | "collegiateTier">;

export const conferenceInSubdivision = (
	conf: Pick<Conf, "name" | "collegiateTier">,
	selected: CollegiateSubdivision | undefined,
) => {
	if (selected === undefined) {
		return true;
	}
	const tier = conferenceStandingsTier(conf);
	return selected === "fcs" ? tier === "FCS" : tier !== "FCS";
};

const conferenceForGroup = (
	award: Pick<LayoutAward, "group">,
	confs: readonly ConferenceForLayout[],
	divs: readonly Pick<Div, "cid" | "did">[],
) => {
	const group = award.group;
	if (group?.type === "conf") {
		return confs.find((conf) => conf.cid === group.cid);
	}
	if (group?.type === "div") {
		const div = divs.find((row) => row.did === group.did);
		return confs.find((conf) => conf.cid === div?.cid);
	}
	return undefined;
};

// Awards with a subdivision follow that subdivision. Conference awards follow
// the conference tier. An award with neither stays visible on both.
export const awardMatchesSubdivision = <
	T extends {
		group?: AwardGroup;
		subdivision?: CollegiateSubdivision;
	},
>(
	award: T,
	selected: CollegiateSubdivision | undefined,
	confs: readonly ConferenceForLayout[],
	divs: readonly Pick<Div, "cid" | "did">[] = [],
) => {
	if (selected === undefined) {
		return true;
	}
	if (award.subdivision) {
		return award.subdivision === selected;
	}
	const conf = conferenceForGroup(award, confs, divs);
	if (!conf) {
		return true;
	}
	return conferenceInSubdivision(conf, selected);
};

export const filterAwardsForSubdivision = <T extends LayoutAward>(
	awards: readonly T[],
	selected: CollegiateSubdivision | undefined,
	confs: readonly ConferenceForLayout[],
	divs: readonly Pick<Div, "cid" | "did">[] = [],
) =>
	awards.filter((award) =>
		awardMatchesSubdivision(award, selected, confs, divs),
	);

export const conferenceAwardTitle = (
	name: string,
	conf: { abbrev?: string; name: string },
) => {
	const prefixes = [conf.abbrev, conf.name].filter(
		(prefix): prefix is string => prefix !== undefined && prefix.length > 0,
	);
	for (const prefix of prefixes) {
		const labeled = `${prefix} `;
		if (name.startsWith(labeled)) {
			return name.slice(labeled.length);
		}
	}
	return name;
};

export const groupConferenceAwards = <
	T extends { group?: { type: string; cid?: number } },
>(
	awards: readonly T[],
) => {
	const byCid = new Map<number, T[]>();
	for (const award of awards) {
		if (award.group?.type !== "conf" || award.group.cid === undefined) {
			continue;
		}
		const cid = award.group.cid;
		const rows = byCid.get(cid);
		if (rows) {
			rows.push(award);
		} else {
			byCid.set(cid, [award]);
		}
	}
	return byCid;
};

export const conferenceSectionsForAwards = <T extends ConferenceForLayout>(
	confs: readonly T[],
	cids: readonly number[],
	userCid: number | undefined,
	selected: CollegiateSubdivision | undefined,
): { tier: StandingsTier; label: string; confs: T[] }[] => {
	const wanted = new Set(cids);
	const visible = confs.filter(
		(conf) => wanted.has(conf.cid) && conferenceInSubdivision(conf, selected),
	);
	return groupConferencesByTier(visible, userCid);
};
