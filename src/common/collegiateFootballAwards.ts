import type { AwardSettingIndividual, AwardSettings } from "./types.ts";
import {
	fcsSpecificAwards,
	nationalAwardSkippedForFcs,
} from "./defaultGameAttributes.ts";

const quarterback =
	"1.1*(0.04*pssYds+4*pssTD-2.5*pssInt)+0.5*(0.125*rusYds+6*rusTD-2*fmbLost)";

const runningBack = "0.125*rusYds+6*rusTD-2*fmbLost+0.0975*recYds+6*recTD";

const receiving = "0.0975*recYds+6*recTD";

const linebacker =
	"5*defSk+0.8*defTckLoss+0.35*defTckAst+0.6*defTckSolo+3*defFmbFrc+3*defFmbRec+4*defInt+2*defPssDef";

const defensiveBack =
	"2*defSk+0.2*defTckLoss+0.15*defTckAst+0.25*defTckSolo+2*defFmbFrc+2*defFmbRec+8*defInt+4*defPssDef";

const defensiveLine =
	"8*defSk+1.2*defTckLoss+0.15*defTckAst+0.25*defTckSolo+3*defFmbFrc+3*defFmbRec+2*defInt+defPssDef";

const placekicker =
	"fg0+2*fg20+3*fg30+4*fg40+5*fg50+0.25*xp-1.5*(fga0+fga20+fga30+fga40+fga50-fg0-fg20-fg30-fg40-fg50)-0.4*(xpa-xp)";

const punter = "pntYds/(0.1+pnt)*(pnt)^(1/2)+10*pntIn20+5*pntTB-20*pntBlk";

const returner = "krYds+prYds+40*(krTD+prTD)";

const forPositions = (
	positions: readonly string[],
	formula: string,
): Pick<AwardSettingIndividual, "formula" | "formulaByPos"> => ({
	formula: "0",
	formulaByPos: Object.fromEntries(positions.map((pos) => [pos, formula])),
});

const positional = (
	shortName: string,
	name: string,
	positions: readonly string[],
	formula: string,
	showStats: AwardSettingIndividual["showStats"],
): AwardSettingIndividual => ({
	shortName,
	name,
	showStats,
	...forPositions(positions, formula),
});

// FBS trophies. A league without FCS uses these names with no subdivision label.
export const fbsCollegiateAwards: AwardSettingIndividual[] = [
	positional("OBRIEN", "Davey O'Brien Award", ["QB"], quarterback, "overall"),
	positional("WALKER", "Doak Walker Award", ["RB"], runningBack, "overall"),
	positional("BILET", "Fred Biletnikoff Award", ["WR"], receiving, "overall"),
	positional("MACKEY", "John Mackey Award", ["TE"], receiving, "overall"),
	positional("BUTKUS", "Dick Butkus Award", ["LB"], linebacker, "defense"),
	positional(
		"THORPE",
		"Jim Thorpe Award",
		["CB", "S"],
		defensiveBack,
		"defense",
	),
	positional(
		"DLIN",
		"Defensive Lineman of the Year",
		["DL"],
		defensiveLine,
		"defense",
	),
	positional("GROZA", "Lou Groza Award", ["K"], placekicker, "kicking"),
	positional("GUY", "Ray Guy Award", ["P"], punter, "punting"),
	{
		shortName: "JET",
		name: "Jet Award",
		formula: returner,
		showStats: "returns",
	},
];

// FCS has no separate Groza, Guy, O'Brien, or Thorpe. The job still gets an
// award, under a name that describes it, scored only against FCS players.
export const fcsPositionalAwards: AwardSettingIndividual[] = [
	positional(
		"QBPOY",
		"Quarterback of the Year",
		["QB"],
		quarterback,
		"overall",
	),
	positional(
		"RBPOY",
		"Running Back of the Year",
		["RB"],
		runningBack,
		"overall",
	),
	positional(
		"WRPOY",
		"Wide Receiver of the Year",
		["WR"],
		receiving,
		"overall",
	),
	positional("TEPOY", "Tight End of the Year", ["TE"], receiving, "overall"),
	positional("LBPOY", "Linebacker of the Year", ["LB"], linebacker, "defense"),
	positional(
		"DBPOY",
		"Defensive Back of the Year",
		["CB", "S"],
		defensiveBack,
		"defense",
	),
	positional(
		"FDL",
		"Defensive Lineman of the Year",
		["DL"],
		defensiveLine,
		"defense",
	),
	positional("KPOY", "Placekicker of the Year", ["K"], placekicker, "kicking"),
	positional("PPOY", "Punter of the Year", ["P"], punter, "punting"),
	{
		shortName: "RPOY",
		name: "Return Specialist of the Year",
		formula: returner,
		showStats: "returns",
	},
];

const fbsOnlyShortNames = new Set(
	fbsCollegiateAwards.map((award) => award.shortName),
);
const fcsOnlyShortNames = new Set(
	[...fcsSpecificAwards, ...fcsPositionalAwards].map(
		(award) => award.shortName,
	),
);

const isFinalsOrTeam = (award: AwardSettings[number]) =>
	award.numTeams !== undefined ||
	award.shortName === "FMVP" ||
	award.name === "Finals MVP" ||
	award.name === "National Championship MVP";

export const awardsForSubdivision = (
	nationalAwards: AwardSettings,
	subdivision: "fbs" | "fcs",
): AwardSettings => {
	const belongs = nationalAwards.filter((award) => {
		if (fcsOnlyShortNames.has(award.shortName)) {
			return subdivision === "fcs";
		}
		if (fbsOnlyShortNames.has(award.shortName)) {
			return subdivision === "fbs";
		}
		if (subdivision === "fcs" && nationalAwardSkippedForFcs(award)) {
			return false;
		}
		return true;
	});
	const present = new Set(belongs.map((award) => award.shortName));
	const extras = (
		subdivision === "fcs"
			? [...fcsSpecificAwards, ...fcsPositionalAwards]
			: fbsCollegiateAwards
	).filter((award) => !present.has(award.shortName));
	const head = belongs.filter((award) => !isFinalsOrTeam(award));
	const tail = belongs.filter((award) => isFinalsOrTeam(award));
	return [...head, ...extras, ...tail];
};

const conferenceCopy = (
	source: AwardSettings[number] | undefined,
	shortName: string,
	name: string,
): AwardSettings[number] | undefined => {
	if (source?.numTeams === undefined) {
		return undefined;
	}
	const { group: _group, ...rest } = source;
	return {
		...rest,
		shortName,
		name,
		group: "conf",
	};
};

// One all-conference team per conference. The conference is already FBS or FCS,
// so these are not split into a second copy.
export const withAllConferenceAwards = (
	awards: AwardSettings,
): AwardSettings => {
	const present = new Set(awards.map((award) => award.shortName));
	const extras = [
		conferenceCopy(
			awards.find((award) => award.shortName === "ALL"),
			"ALLCONF",
			"All-Conference",
		),
		conferenceCopy(
			awards.find((award) => award.shortName === "ALR"),
			"ALRCONF",
			"All-Conference Freshman",
		),
	].filter(
		(award): award is AwardSettings[number] =>
			award !== undefined && !present.has(award.shortName),
	);
	return extras.length === 0 ? awards : [...awards, ...extras];
};
