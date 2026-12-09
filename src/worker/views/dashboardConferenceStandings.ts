// How many teams to keep when the dashboard is showing the whole league.
// Conference tables are shown in full, because a conference is the race the
// team is actually in and it is short enough to fit.
export const LEAGUE_DASHBOARD_STANDINGS_LIMIT = 16;

// A national bracket (college) still leaves conference standings as the race
// on the dashboard. A one-conference league is the league, so it stays a
// league table. If the selected team has no conference, fall back to the league
// rather than rendering an empty table.
export const dashboardShowsConference = ({
	numConferences,
	userCid,
}: {
	numConferences: number;
	userCid: number | undefined;
}): boolean => numConferences > 1 && userCid !== undefined;

export const teamsInDashboardStandings = <
	T extends {
		seasonAttrs: {
			cid: number;
		};
	},
>(
	teams: readonly T[],
	conferenceStandings: boolean,
	userCid: number | undefined,
): T[] => {
	if (!conferenceStandings || userCid === undefined) {
		return [...teams];
	}

	return teams.filter((team) => team.seasonAttrs.cid === userCid);
};

// Keep the top of the table, and always keep the selected team. When that team
// is outside the top, drop one team just above the cutoff so the user still
// fits in the same number of rows.
export const takeDashboardStandings = <
	T extends {
		rank: number;
		tid: number;
	},
>(
	rankedTeams: readonly T[],
	userTid: number,
	limit: number | undefined,
): T[] => {
	if (limit === undefined) {
		return [...rankedTeams];
	}

	let seenUser = false;
	return rankedTeams.filter((team) => {
		if (team.tid === userTid) {
			seenUser = true;
			return true;
		}

		if (seenUser) {
			return team.rank <= limit;
		}

		return team.rank < limit;
	});
};
