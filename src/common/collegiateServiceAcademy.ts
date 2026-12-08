import {
	getCollegiateEligibilityInfo,
	isCollegiateHsRecruit,
} from "./collegiateEligibility.ts";
import type { Phase } from "./types.ts";

export const SERVICE_ACADEMY_REGIONS = ["Air Force", "Army", "Navy"] as const;

const SERVICE_ACADEMY_REGION_SET: ReadonlySet<string> = new Set(
	SERVICE_ACADEMY_REGIONS,
);

type ServiceAcademyPlayer = {
	draft: {
		year: number;
	};
	highSchoolClassYear?: number;
	collegiatePreLeagueSeasonsUsed?: number;
	collegiateSeasonsUsed?: number;
	collegiatePortalFromTid?: number;
	stats?:
		| {
				gp?: number;
				playoffs?: boolean | "combined";
				season: number;
				tid?: number;
		  }[]
		| Record<string, unknown>;
};

const hasPriorCollegeTeam = (p: ServiceAcademyPlayer) => {
	if (p.collegiatePortalFromTid !== undefined) {
		return true;
	}

	if (!Array.isArray(p.stats)) {
		return false;
	}

	return p.stats.some((row) => typeof row.tid === "number" && row.tid >= 0);
};

export const isServiceAcademy = (region: string | undefined) => {
	return region !== undefined && SERVICE_ACADEMY_REGION_SET.has(region);
};

export const canServiceAcademyPlayerEnterPortal = (
	p: ServiceAcademyPlayer,
	season: number,
	phase?: Phase,
) => {
	const { collegiateClass } = getCollegiateEligibilityInfo(p, season, phase);
	return (
		collegiateClass === "HS" ||
		collegiateClass === "Fr" ||
		collegiateClass === "So"
	);
};

export const getServiceAcademyIncomingSignBlockReason = (
	p: ServiceAcademyPlayer,
	teamRegion: string | undefined,
	season: number,
) => {
	if (!isServiceAcademy(teamRegion)) {
		return;
	}

	if (isCollegiateHsRecruit(p, season) || !hasPriorCollegeTeam(p)) {
		return;
	}

	return "Service academies cannot sign transfer portal players.";
};

export const getServiceAcademyOutgoingPortalBlockReason = (
	p: ServiceAcademyPlayer,
	teamRegion: string | undefined,
	season: number,
	phase?: Phase,
) => {
	if (!isServiceAcademy(teamRegion)) {
		return;
	}

	if (canServiceAcademyPlayerEnterPortal(p, season, phase)) {
		return;
	}

	return "Service academy juniors, seniors, and graduates cannot enter the transfer portal.";
};
