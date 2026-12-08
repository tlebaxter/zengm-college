import {
	getCollegiateGhostTransferBlockReason,
	getCollegiatePortalContractBlockReason,
	isCollegiateHsRecruit,
	isCollegiateInSeasonPhase,
} from "../../../common/collegiateEligibility.ts";
import { getServiceAcademyIncomingSignBlockReason } from "../../../common/collegiateServiceAcademy.ts";
import type { Phase } from "../../../common/types.ts";

type CollegiateSignablePlayer = {
	contractDemand?: {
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
				playoffs?: boolean | "combined";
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
	if (!p.contractDemand) {
		return false;
	}
	if (isCollegiateInSeasonPhase(phase) && isCollegiateHsRecruit(p, season)) {
		return false;
	}

	return (
		!getCollegiateGhostTransferBlockReason(p, tid, season, phase) &&
		!getCollegiatePortalContractBlockReason(
			p,
			p.contractDemand.exp,
			season,
			phase,
			p.contractDemand.amount,
		) &&
		!getServiceAcademyIncomingSignBlockReason(p, teamRegion, season)
	);
};
