import {
	getCollegiateGhostTransferBlockReason,
	getCollegiatePortalContractBlockReason,
	isCollegiateHsRecruit,
	isCollegiateInSeasonPhase,
} from "../../../common/collegiateEligibility.ts";
import { getServiceAcademyIncomingSignBlockReason } from "../../../common/collegiateServiceAcademy.ts";
import type { Phase } from "../../../common/types.ts";

type CollegiateSignablePlayer = {
	contract: {
		amount: number;
		exp: number;
	};
	draft: {
		year: number;
	};
	highSchoolClassYear?: number;
	collegiateSeasonsUsed?: number;
	stats?:
		| {
				gp?: number;
				playoffs?: boolean;
				season: number;
				tid?: number;
		  }[]
		| Record<string, unknown>;
};

export const isCollegiateSignableFreeAgent = (
	p: CollegiateSignablePlayer,
	tid: number,
	season: number,
	phase: Phase,
	teamRegion?: string,
) => {
	if (isCollegiateInSeasonPhase(phase) && isCollegiateHsRecruit(p, season)) {
		return false;
	}

	return (
		!getCollegiateGhostTransferBlockReason(p, tid, season, phase) &&
		!getCollegiatePortalContractBlockReason(
			p,
			p.contract.exp,
			season,
			phase,
			p.contract.amount,
		) &&
		!getServiceAcademyIncomingSignBlockReason(p, teamRegion, season)
	);
};
