export const isPlayerFromLinkedCollege = (
	college: string | undefined,
	collegeTeamLabel: string | undefined,
) => !!college && !!collegeTeamLabel && college === collegeTeamLabel;
