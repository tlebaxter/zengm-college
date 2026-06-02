import { COLLEGIATE_CONFS } from "./collegeDefaultData.ts";
import type { Conf, Div, Team } from "./types.ts";

export const FCS_CONF_CIDS = COLLEGIATE_CONFS.filter(
	(c) => c.collegiateTier === "FCS",
).map((c) => c.cid);

type TeamWithCollegiateTier = {
	collegiateTier?: Team["collegiateTier"];
	disabled?: boolean;
};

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
): T[] => {
	return teams.map((t) => {
		if (!isFcsTeam(t)) {
			return t;
		}
		return {
			...t,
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
