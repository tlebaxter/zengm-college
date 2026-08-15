import { PLAYER } from "../../../common/constants.ts";
import { createCrossLeagueKey } from "../../../common/crossLeagueKey.ts";
import type {
	FeederDraftExport,
	FeederDraftExportPlayer,
	Player,
} from "../../../common/types.ts";
import { last } from "../../../common/utils.ts";
import { appendToFeederDraftExport } from "../../db/feederDraftExports.ts";
import { g } from "../../util/index.ts";

const getCollegeName = (tid: number, fallbackCollege: string): string => {
	try {
		const teamInfo = g.get("teamInfoCache")[tid];
		if (teamInfo) {
			return `${teamInfo.region} ${teamInfo.name}`;
		}
	} catch {
		// g not initialized in unit tests
	}
	return fallbackCollege;
};

export const playerToFeederDraftExport = (
	p: Player,
	season: number,
): FeederDraftExportPlayer => {
	const crossLeagueKey = p.crossLeagueKey ?? createCrossLeagueKey();
	const ratingsRow = last(p.ratings);

	return {
		awards: p.awards,
		born: p.born,
		college: getCollegeName(p.tid, p.college) || p.college,
		collegePid: p.pid,
		crossLeagueKey,
		draft: {
			...p.draft,
			round: 0,
			pick: 0,
			tid: -1,
			originalTid: -1,
			year: season,
			pot: ratingsRow.pot,
			ovr: ratingsRow.ovr,
			skills: ratingsRow.skills,
		},
		face: p.face,
		firstName: p.firstName,
		hgt: p.hgt,
		imgURL: p.imgURL,
		injury: p.injury,
		injuries: p.injuries,
		lastName: p.lastName,
		pos: ratingsRow.pos,
		ratings: [ratingsRow],
		real: p.real,
		relatives: p.relatives,
		srID: p.srID,
		stats: p.stats,
		tid: PLAYER.UNDRAFTED,
		weight: p.weight,
	};
};

export const queueFeederDraftExport = async ({
	collegeLid,
	proLid,
	season,
	players,
}: {
	collegeLid: number;
	proLid: number;
	season: number;
	players: Player[];
}): Promise<FeederDraftExport | undefined> => {
	if (players.length === 0) {
		return;
	}

	const exportPlayers = players.map((p) =>
		playerToFeederDraftExport(p, season),
	);

	return appendToFeederDraftExport(collegeLid, proLid, season, exportPlayers);
};

export default queueFeederDraftExport;
