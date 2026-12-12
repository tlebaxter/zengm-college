import { g } from "../../util/index.ts";
import type {
	Team,
	TeamBasic,
	TeamSeasonWithoutKey,
} from "../../../common/types.ts";
import { DEFAULT_JERSEY } from "../../../common/constants.ts";
import {
	computeNilPoolLimit,
	getTeamNilPoolBase,
	nextBoosterStrength,
	projectNextNilPoolLimit,
} from "../../../common/collegiateNilPool.ts";
import { isServiceAcademy } from "../../../common/collegiateServiceAcademy.ts";
import {
	getCollegiateProgramProfiles,
	getInitialAlumniWealth,
} from "../../../common/collegiateProgramProfile.ts";
import {
	blendHypeToPrestige,
	initialHype,
	startingCash,
} from "../../../common/collegiateFinance.ts";

const genSeasonRow = (
	t: Team | TeamBasic,
	prevSeason?: TeamSeasonWithoutKey,
	season: number = g.get("season"),
	defaultStadiumCapacity: number = g.get("defaultStadiumCapacity"),
	initialPrestige?: number,
) => {
	const newSeason: TeamSeasonWithoutKey = {
		tid: t.tid,
		cid: t.cid,
		did: t.did,
		region: t.region,
		name: t.name,
		abbrev: t.abbrev,
		imgURL: t.imgURL,
		colors: t.colors,
		jersey: t.jersey ?? DEFAULT_JERSEY,
		season,
		gpHome: 0,
		att: 0,
		cash: 10000,
		won: 0,
		lost: 0,
		tied: 0,
		otl: 0,
		wonHome: 0,
		lostHome: 0,
		tiedHome: 0,
		otlHome: 0,
		wonAway: 0,
		lostAway: 0,
		tiedAway: 0,
		otlAway: 0,
		wonDiv: 0,
		lostDiv: 0,
		tiedDiv: 0,
		otlDiv: 0,
		wonConf: 0,
		lostConf: 0,
		tiedConf: 0,
		otlConf: 0,
		lastTen: [],
		streak: 0,
		playoffRoundsWon: -1, // -1: didn't make playoffs. 0: lost in first round. ... N: won championship
		hype: Math.random(),
		pop: 1,
		stadiumCapacity: defaultStadiumCapacity,
		revenues: {
			luxuryTaxShare: 0,
			merch: 0,
			sponsor: 0,
			ticket: 0,
			nationalTv: 0,
			localTv: 0,
		},
		expenses: {
			salary: 0,
			luxuryTax: 0,
			minTax: 0,
			scouting: 0,
			coaching: 0,
			health: 0,
			facilities: 0,
		},
		expenseLevels: {
			scouting: 0,
			coaching: 0,
			health: 0,
			facilities: 0,
		},
		payrollEndOfSeason: -1,
		ownerMood: {
			wins: 0,
			playoffs: 0,
			money: 0,
		},
		numPlayersTradedAway: 0,
	};

	if (typeof t.pop === "number") {
		newSeason.pop = t.pop;
	}

	if (typeof t.imgURLSmall === "string") {
		newSeason.imgURLSmall = t.imgURLSmall;
	}

	if ("stadiumCapacity" in t && typeof t.stadiumCapacity === "number") {
		newSeason.stadiumCapacity = t.stadiumCapacity;
	}

	if (prevSeason) {
		// New season, carrying over some values from the previous season
		newSeason.hype = prevSeason.hype;
		newSeason.cash = prevSeason.cash;
		if (t.pop === undefined) {
			newSeason.pop = prevSeason.pop;
		}
		if (!("stadiumCapacity" in t) || t.stadiumCapacity === undefined) {
			newSeason.stadiumCapacity = prevSeason.stadiumCapacity;
		}

		if (g.get("userTid") === t.tid) {
			if (prevSeason.ownerMood) {
				newSeason.ownerMood = prevSeason.ownerMood;
			} else if ((g as any).ownerMood) {
				newSeason.ownerMood = (g as any).ownerMood;
			}
		}

		if (t.collegiateTier !== undefined) {
			newSeason.alumniWealth = prevSeason.alumniWealth;
			newSeason.alumniWealthBaseline =
				prevSeason.alumniWealthBaseline ?? prevSeason.alumniWealth;
			newSeason.boosterStrength = nextBoosterStrength(
				prevSeason.boosterStrength,
			);
			newSeason.draftPipeline = prevSeason.draftPipeline;
			newSeason.historyAlumniSuccess = prevSeason.historyAlumniSuccess
				? [...prevSeason.historyAlumniSuccess]
				: undefined;
			newSeason.historyDraft = prevSeason.historyDraft
				? [...prevSeason.historyDraft]
				: undefined;
			newSeason.historyUEFA = prevSeason.historyUEFA
				? [...prevSeason.historyUEFA]
				: undefined;
			newSeason.nilPoolBase = prevSeason.nilPoolBase ?? getTeamNilPoolBase(t);
			newSeason.prestige = prevSeason.prestige;
			newSeason.uefaCoefficient = prevSeason.uefaCoefficient;
			newSeason.nilPoolLimit = projectNextNilPoolLimit(t, {
				nilPoolBase: newSeason.nilPoolBase,
				prestige: newSeason.prestige,
				alumniWealth: newSeason.alumniWealth,
				boosterStrength: prevSeason.boosterStrength,
			});
		}
	}

	if (t.collegiateTier !== undefined && newSeason.nilPoolLimit === undefined) {
		newSeason.alumniWealth ??= getInitialAlumniWealth(t);
		newSeason.alumniWealthBaseline ??= newSeason.alumniWealth;
		newSeason.boosterStrength ??= 0;
		newSeason.historyAlumniSuccess ??= [];
		newSeason.nilPoolBase ??= getTeamNilPoolBase(t);
		newSeason.prestige ??=
			initialPrestige ??
			t.initialPrestige ??
			getCollegiateProgramProfiles([t]).get(t.tid)?.initialPrestige ??
			50;
		newSeason.nilPoolLimit = computeNilPoolLimit({
			nilPoolBase: newSeason.nilPoolBase,
			prestige: newSeason.prestige,
			alumniWealth: newSeason.alumniWealth,
			boosterStrength: newSeason.boosterStrength,
		});
	}

	// A carried-forward Air Force base from the old $3.5M budget would keep
	// writing a real pool. Academies never store one.
	if (isServiceAcademy(t.region)) {
		newSeason.nilPoolBase = 0;
		newSeason.nilPoolLimit = 0;
	}

	if (t.collegiateTier !== undefined) {
		const prestige = newSeason.prestige ?? 50;
		newSeason.hype = prevSeason
			? blendHypeToPrestige(prevSeason.hype, prestige)
			: initialHype(prestige);
		if (!prevSeason) {
			newSeason.cash = startingCash(t.collegiateTier, prestige);
		} else {
			if (prevSeason.stadiumDebt !== undefined) {
				newSeason.stadiumDebt = prevSeason.stadiumDebt;
			}
			if (
				prevSeason.realignmentDebt !== undefined &&
				prevSeason.realignmentDebt > 0
			) {
				const remaining = Math.max(
					0,
					Math.round(prevSeason.realignmentDebt * 0.85),
				);
				if (remaining > 50) {
					newSeason.realignmentDebt = remaining;
				}
			}
		}
	}

	return newSeason;
};

export default genSeasonRow;
