import {
	getCollegiateEligibilityInfo,
	isCollegiateHsRecruit,
} from "./collegiateEligibility.ts";
import { uniformSeed } from "./random.ts";
import { roundContract } from "./roundContract.ts";
import type { Phase } from "./types.ts";

export const SERVICE_ACADEMY_REGIONS = ["Air Force", "Army", "Navy"] as const;

// Every recruit will take this share of a normal NIL ask to attend an academy.
export const SERVICE_ACADEMY_ASK_MULTIPLIER = 0.6;

// About one recruit in eight will play for an academy for no NIL, and only for an academy.
export const SERVICE_ACADEMY_MILITARY_FAMILY_RATE = 0.12;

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

type ServiceAcademyInterestPlayer = {
	pid?: number;
	firstName: string;
	lastName: string;
	born: {
		year: number;
		loc?: string;
	};
};

const hashInterestKey = (value: string) => {
	let hash = 0;
	for (let i = 0; i < value.length; i++) {
		hash = (Math.imul(hash, 31) + value.charCodeAt(i)) | 0;
	}
	return hash;
};

export const getServiceAcademyInterestSeed = (
	p: ServiceAcademyInterestPlayer,
) => {
	if (typeof p.pid === "number") {
		return p.pid + 7919;
	}

	return hashInterestKey(
		`${p.firstName}|${p.lastName}|${p.born.year}|${p.born.loc ?? ""}`,
	);
};

export const isServiceAcademyMilitaryFamily = (seed: number) => {
	return uniformSeed(seed) < SERVICE_ACADEMY_MILITARY_FAMILY_RATE;
};

// Academy asks are lower for everyone. Military-family recruits ask $0, and only from an academy.
export const getServiceAcademyContractAmount = (
	amount: number,
	player: ServiceAcademyInterestPlayer,
	teamRegion: string | undefined,
) => {
	if (!isServiceAcademy(teamRegion) || amount <= 0) {
		return amount;
	}

	if (isServiceAcademyMilitaryFamily(getServiceAcademyInterestSeed(player))) {
		return 0;
	}

	return roundContract(amount * SERVICE_ACADEMY_ASK_MULTIPLIER, 0);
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
