import { PLAYER } from "../../common/constants.ts";
import type { Player, TeamBasic } from "../../common/types.ts";
import { idb } from "../db/index.ts";
import { g } from "./index.ts";
import runOnLeague from "./runOnLeague.ts";

export const matchCollegeTeamTid = (
	collegeName: string,
	teamInfoCache:
		| Record<number, TeamBasic>
		| readonly { region: string; name: string }[],
): number | undefined => {
	const normalized = collegeName.trim().toLowerCase();
	if (!normalized) {
		return undefined;
	}

	for (const [tidStr, team] of Object.entries(teamInfoCache)) {
		const tid = Number(tidStr);
		if (!Number.isFinite(tid) || tid < 0) {
			continue;
		}

		const region = team.region.trim().toLowerCase();
		const fullName = `${team.region} ${team.name}`.trim().toLowerCase();

		if (
			normalized === fullName ||
			normalized === region ||
			fullName.startsWith(`${normalized} `) ||
			normalized.startsWith(`${region} `)
		) {
			return tid;
		}
	}

	return undefined;
};

export const getCollegeTeamTidFromName = (
	collegeName: string,
): number | undefined => {
	return matchCollegeTeamTid(
		collegeName,
		g.get("teamInfoCache") as unknown as Record<number, TeamBasic>,
	);
};

const getCollegePlayerTid = (collegePlayer: Player): number | undefined => {
	if (collegePlayer.tid >= 0) {
		return collegePlayer.tid;
	}

	for (let i = collegePlayer.stats.length - 1; i >= 0; i--) {
		const row = collegePlayer.stats[i]!;
		if (row.tid >= 0 && row.tid !== PLAYER.TOT) {
			return row.tid;
		}
	}

	for (let i = collegePlayer.statsTids.length - 1; i >= 0; i--) {
		const tid = collegePlayer.statsTids[i]!;
		if (tid >= 0) {
			return tid;
		}
	}

	return undefined;
};

const getCollegeRosterUrl = async (
	p: Player,
	collegeName: string,
): Promise<string | undefined> => {
	if (g.get("collegiateMode") || !collegeName || collegeName === "None") {
		return undefined;
	}

	let collegeLid = p.feederCareer?.lid;
	if (collegeLid === undefined) {
		const leagueMeta = await idb.meta.get("leagues", g.get("lid"));
		collegeLid = leagueMeta?.linkedCollegeLid;
	}

	if (collegeLid === undefined) {
		return undefined;
	}

	return runOnLeague(collegeLid, async () => {
		let tid: number | undefined;

		if (p.feederCareer?.pid !== undefined) {
			const collegePlayer = await idb.cache.players.get(p.feederCareer.pid);
			if (collegePlayer) {
				tid = getCollegePlayerTid(collegePlayer);
			}
		}

		if (tid === undefined) {
			tid = getCollegeTeamTidFromName(collegeName);
		}

		if (tid === undefined) {
			return undefined;
		}

		const abbrev = g.get("teamInfoCache")[tid]?.abbrev;
		if (!abbrev) {
			return undefined;
		}

		return `/l/${collegeLid}/roster/${abbrev}_${tid}`;
	});
};

export default getCollegeRosterUrl;
