import { PLAYER } from "../../../common/constants.ts";
import { createCrossLeagueKey } from "../../../common/crossLeagueKey.ts";
import {
	getLastCollegeTid,
	translateCollegeToPro,
	type CollegiateTier,
} from "../../../common/collegeToProRatings.ts";
import { helpers } from "../../../common/helpers.ts";
import { isSport } from "../../../common/sportFunctions.ts";
import type {
	FeederDraftExport,
	FeederDraftExportPlayer,
	Player,
} from "../../../common/types.ts";
import { last } from "../../../common/utils.ts";
import { appendToFeederDraftExport } from "../../db/feederDraftExports.ts";
import { idb } from "../../db/index.ts";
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
	tier?: CollegiateTier,
): FeederDraftExportPlayer => {
	const collegeTid =
		getLastCollegeTid(p.stats, p.tid) ??
		(p.collegiatePortalFromTid !== undefined && p.collegiatePortalFromTid >= 0
			? p.collegiatePortalFromTid
			: undefined);
	const crossLeagueKey = p.crossLeagueKey ?? createCrossLeagueKey();
	const campusRatings = last(p.ratings);
	const translated = isSport("football")
		? translateCollegeToPro(p, { season, tier })
		: undefined;
	const ratingsRow = (
		translated
			? {
					...campusRatings,
					...translated.ratings,
					ovr: translated.proOvr,
					pot: translated.proPot,
				}
			: helpers.deepCopy(campusRatings)
	) as typeof campusRatings;

	return {
		awards: p.awards,
		born: p.born,
		college:
			collegeTid !== undefined
				? getCollegeName(collegeTid, p.college) || p.college
				: p.college,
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
		proCeiling: p.proCeiling,
		ratings: [ratingsRow],
		real: p.real,
		relatives: p.relatives,
		srID: p.srID,
		stats: p.stats,
		tid: PLAYER.UNDRAFTED,
		weight: p.weight,
		...(p.frameWeight !== undefined ? { frameWeight: p.frameWeight } : {}),
		...(p.physicalOutlier ? { physicalOutlier: true } : {}),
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

	const exportPlayers = [];
	for (const p of players) {
		let tier: CollegiateTier | undefined;
		const lastTid = getLastCollegeTid(p.stats, p.tid);
		if (lastTid !== undefined) {
			try {
				const t = await idb.cache.teams.get(lastTid);
				tier = t?.collegiateTier;
			} catch {
				// Tests and offline export may not have a team cache
			}
		}
		exportPlayers.push(playerToFeederDraftExport(p, season, tier));
	}

	return appendToFeederDraftExport(collegeLid, proLid, season, exportPlayers);
};

export default queueFeederDraftExport;
