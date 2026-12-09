import type { TeamSeasonWithoutKey } from "./types.ts";
import { COLLEGIATE_BUDGET_MAP } from "./collegeBudgets.ts";
import { isServiceAcademy } from "./collegiateServiceAcademy.ts";
import { isSport } from "./sportFunctions.ts";

type CollegiateTier = "P4" | "G6" | "FCS";

type TeamLike = {
	region: string;
	collegiateTier?: CollegiateTier;
};

type NilSport = "football" | "basketball" | "baseball" | "hockey";

export type NilPoolInput = {
	nilPoolBase: number;
	prestige: number;
	alumniWealth: number;
	boosterStrength: number;
};

export const DEFAULT_PRESTIGE = 50;
export const DEFAULT_ALUMNI_WEALTH = 50;
export const DEFAULT_BOOSTER_STRENGTH = 0;

const TIER_DEFAULT_SPEND: Record<CollegiateTier, number> = {
	P4: 20,
	G6: 5,
	FCS: 1,
};

const bound = (value: number, min: number, max: number) =>
	Math.max(min, Math.min(max, value));

const getCurrentSport = (): NilSport | undefined => {
	if (isSport("football")) {
		return "football";
	}
	if (isSport("basketball")) {
		return "basketball";
	}
	if (isSport("baseball")) {
		return "baseball";
	}
	if (isSport("hockey")) {
		return "hockey";
	}
};

export const getTeamNilPoolBase = (
	team: TeamLike,
	sport = getCurrentSport(),
): number => {
	const mapped = COLLEGIATE_BUDGET_MAP[team.region];
	if (mapped) {
		let sportSpend: number | null | undefined;
		if (sport === "football") {
			sportSpend = mapped.football;
		} else if (sport === "basketball") {
			sportSpend = mapped.basketball;
		} else if (sport === "baseball") {
			sportSpend = mapped.baseball;
		} else if (sport === "hockey") {
			sportSpend = mapped.hockey;
		}

		if (sportSpend === null || sportSpend === undefined) {
			sportSpend = mapped.total;
		}

		if (sportSpend !== null && sportSpend !== undefined) {
			return sportSpend * 1000;
		}
	}

	if (team.collegiateTier !== undefined) {
		return TIER_DEFAULT_SPEND[team.collegiateTier] * 1000;
	}

	return TIER_DEFAULT_SPEND.G6 * 1000;
};

export const computeNilPoolLimit = ({
	nilPoolBase,
	prestige,
	alumniWealth,
	boosterStrength,
}: NilPoolInput): number => {
	const prestigeMult = 0.6 + (bound(prestige, 15, 99) / 100) * 0.8;
	const alumniMult = 0.88 + (bound(alumniWealth, 10, 100) / 100) * 0.24;
	const boosterMult = 1 + bound(boosterStrength, 0, 100) / 200;

	return Math.round(nilPoolBase * prestigeMult * alumniMult * boosterMult);
};

// Same decay genSeasonRow applies when it freezes next season's pool.
export const nextBoosterStrength = (boosterStrength: number | undefined) => {
	return Math.floor((boosterStrength ?? DEFAULT_BOOSTER_STRENGTH) * 0.85);
};

// The pool a contract signed for next season has to fit, before that season's
// row exists. Matches the limit genSeasonRow will freeze.
export const projectNextNilPoolLimit = (
	team: TeamLike,
	teamSeason?: Pick<
		TeamSeasonWithoutKey,
		"nilPoolBase" | "prestige" | "alumniWealth" | "boosterStrength"
	>,
	sport = getCurrentSport(),
): number => {
	if (isServiceAcademy(team.region)) {
		return 0;
	}

	return computeNilPoolLimit({
		nilPoolBase: teamSeason?.nilPoolBase ?? getTeamNilPoolBase(team, sport),
		prestige: teamSeason?.prestige ?? DEFAULT_PRESTIGE,
		alumniWealth: teamSeason?.alumniWealth ?? DEFAULT_ALUMNI_WEALTH,
		boosterStrength: nextBoosterStrength(teamSeason?.boosterStrength),
	});
};

export const getTeamNilPoolLimit = (
	team: TeamLike,
	teamSeason?: Pick<
		TeamSeasonWithoutKey,
		| "nilPoolBase"
		| "nilPoolLimit"
		| "prestige"
		| "alumniWealth"
		| "boosterStrength"
	>,
): number => {
	if (isServiceAcademy(team.region)) {
		return 0;
	}

	if (teamSeason?.nilPoolLimit !== undefined) {
		return teamSeason.nilPoolLimit;
	}

	const nilPoolBase = teamSeason?.nilPoolBase ?? getTeamNilPoolBase(team);
	return computeNilPoolLimit({
		nilPoolBase,
		prestige: teamSeason?.prestige ?? DEFAULT_PRESTIGE,
		alumniWealth: teamSeason?.alumniWealth ?? DEFAULT_ALUMNI_WEALTH,
		boosterStrength: teamSeason?.boosterStrength ?? DEFAULT_BOOSTER_STRENGTH,
	});
};
