import { COLLEGIATE_CONFS } from "./collegeDefaultData.ts";
import { getCollegeMarket } from "./collegeMarkets.ts";
import type { Conf, Div, Team } from "./types.ts";

export const FCS_CONF_CIDS = COLLEGIATE_CONFS.filter(
	(c) => c.collegiateTier === "FCS",
).map((c) => c.cid);

type TeamWithCollegiateTier = {
	region?: string;
	pop?: number;
	stadiumCapacity?: number;
	collegiateTier?: Team["collegiateTier"];
	disabled?: boolean;
};

type ConfWithCollegiateTier = {
	cid: number;
	collegiateTier?: Conf["collegiateTier"];
};

// Leagues created before conference tiers were stored (and unit tests using pro conferences) have
// no tier on any conference, so fall back to the collegiate defaults.
const withCollegiateTiers = (confs: readonly ConfWithCollegiateTier[]) =>
	confs.some((c) => c.collegiateTier !== undefined) ? confs : COLLEGIATE_CONFS;

const getCidsByTier = (
	confs: readonly ConfWithCollegiateTier[],
	matches: (tier: Conf["collegiateTier"]) => boolean,
) =>
	new Set(
		withCollegiateTiers(confs)
			.filter((c) => matches(c.collegiateTier))
			.map((c) => c.cid),
	);

// Conferences without a tier are treated as FBS so they still get a schedule and postseason.
export const getFcsCids = (confs: readonly ConfWithCollegiateTier[]) =>
	getCidsByTier(confs, (tier) => tier === "FCS");

export const getP4Cids = (confs: readonly ConfWithCollegiateTier[]) =>
	getCidsByTier(confs, (tier) => tier === "P4");

export const getG5Cids = (confs: readonly ConfWithCollegiateTier[]) =>
	getCidsByTier(confs, (tier) => tier === "G6");

export const isFcsTeam = (team: TeamWithCollegiateTier) =>
	team.collegiateTier === "FCS";

export const filterCollegiateConfs = <T extends Conf>(
	confs: readonly T[],
	includeFcs: boolean,
): T[] => {
	if (includeFcs) {
		return [...confs];
	}
	return confs.filter((c) => c.collegiateTier !== "FCS");
};

export const filterCollegiateDivs = <T extends Div>(
	divs: readonly T[],
	includeFcs: boolean,
): T[] => {
	if (includeFcs) {
		return [...divs];
	}
	return divs.filter((d) => !FCS_CONF_CIDS.includes(d.cid));
};

export const applyCollegiateFcsToTeams = <T extends TeamWithCollegiateTier>(
	teams: readonly T[],
	includeFcs: boolean,
): (T & { disabled?: boolean })[] => {
	return teams.map((t) => {
		const market =
			t.region === undefined ? undefined : getCollegeMarket(t.region);
		const withMarket =
			market === undefined
				? t
				: {
						...t,
						pop: market.metro,
						stadiumCapacity: market.stadium,
					};
		if (!isFcsTeam(withMarket)) {
			return withMarket;
		}
		return {
			...withMarket,
			disabled: !includeFcs,
		};
	});
};

export const countActiveCollegiateTeams = (
	teams: readonly { disabled?: boolean }[],
) => teams.filter((t) => !t.disabled).length;

export const applyCollegiateFcsLeagueSetup = <
	T extends TeamWithCollegiateTier,
	C extends Conf,
	D extends Div,
>({
	teams,
	confs,
	divs,
	includeFcs,
}: {
	teams: readonly T[];
	confs: readonly C[];
	divs: readonly D[];
	includeFcs: boolean;
}) => {
	const filteredConfs = filterCollegiateConfs(confs, includeFcs);
	const filteredDivs = filterCollegiateDivs(divs, includeFcs);

	return {
		teams: applyCollegiateFcsToTeams(teams, includeFcs),
		confs: filteredConfs as [C, ...C[]],
		divs: filteredDivs as [D, ...D[]],
	};
};
