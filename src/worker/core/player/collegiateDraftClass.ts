import { PLAYER } from "../../../common/constants.ts";
import { getCollegiateMarketAsk } from "../../../common/collegiateNilAsk.ts";
import { getCollegiateEligibilityInfo } from "../../../common/collegiateEligibility.ts";
import {
	clearsNflCamp,
	getCollegiateDraftStock,
	getLastCollegeTid,
	projectCollegiateDraftSlots,
	translateCollegeToPro,
	type CollegiateTier,
	type DraftClassEntrant,
} from "../../../common/collegeToProRatings.ts";
import type { Player, Team } from "../../../common/types.ts";
import { last } from "../../../common/utils.ts";

let activeSlots: Map<number, number> | undefined;

export const setCollegiateDraftSlots = (
	slots: Map<number, number> | undefined,
) => {
	activeSlots = slots;
};

export const getCollegiateDraftSlot = (pid: number) => {
	return activeSlots?.get(pid);
};

export const buildCollegiateDraftSlots = (
	players: readonly Player[],
	teams: readonly Pick<Team, "tid" | "collegiateTier">[],
	season: number,
) => {
	const tierByTid = new Map<number, CollegiateTier | undefined>();
	for (const team of teams) {
		tierByTid.set(team.tid, team.collegiateTier);
	}

	const entrants: DraftClassEntrant[] = [];
	for (const p of players) {
		const eligibility = getCollegiateEligibilityInfo(p, season);
		const mustLeave = eligibility.outOfEligibility;
		const optional =
			(p.tid >= 0 || p.tid === PLAYER.FREE_AGENT) &&
			(eligibility.collegiateClass === "Jr" ||
				eligibility.collegiateClass === "Sr");
		if (!mustLeave && !optional) {
			continue;
		}

		const lastTid = getLastCollegeTid(p.stats, p.tid);
		const tier = lastTid === undefined ? undefined : tierByTid.get(lastTid);
		const translated = translateCollegeToPro(
			{ ...p, collegiateClass: eligibility.collegiateClass },
			{ season, tier },
		);
		if (!clearsNflCamp(translated, season - p.born.year)) {
			continue;
		}
		const { proOvr, proPot } = translated;
		const campus = last(p.ratings);
		entrants.push({
			mustLeave,
			nilAsk: getCollegiateMarketAsk({
				eligibilityRemaining: eligibility.eligibilityRemaining,
				ovr: campus.ovr,
				pos: campus.pos,
			}),
			pid: p.pid,
			stock: getCollegiateDraftStock(proOvr, proPot, season - p.born.year),
		});
	}

	const slots = new Map<number, number>();
	for (const projection of projectCollegiateDraftSlots(entrants)) {
		slots.set(projection.pid, projection.pick);
	}
	return slots;
};
