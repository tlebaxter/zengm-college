import genRatings from "./genRatings.ts";
import { g } from "../../util/index.ts";
import type {
	MinimalPlayerRatings,
	NonEmptyArray,
	PlayerWithoutKey,
	Race,
} from "../../../common/types.ts";
import genWeight from "./genWeight.ts";
import genMoodTraits from "./genMoodTraits.ts";
import { generateFace } from "../../util/face.ts";
import { createCrossLeagueKey } from "../../../common/crossLeagueKey.ts";
import { rollCollegiateRecruitProfile } from "../../../common/collegiateRecruitProfile.ts";
import { isSport } from "../../../common/sportFunctions.ts";

const generate = (
	tid: number,
	age: number,
	draftYear: number,
	newLeague: boolean,
	scoutingLevel: number,
	{
		college,
		country,
		firstName,
		lastName,
		race,
		lat,
		lon,
	}: {
		college: string;
		country: string;
		firstName: string;
		lastName: string;
		race: Race;
		lat?: number;
		lon?: number;
	} = {
		college: "College",
		country: "Country",
		firstName: "FirstName",
		lastName: "LastName",
		race: "asian",
	},
): PlayerWithoutKey => {
	const { heightInInches, ratings } = genRatings(
		newLeague ? g.get("startingSeason") : draftYear,
		scoutingLevel,
	);
	// lastName += `-${genPos}`;

	const weight = genWeight(ratings.hgt, (ratings as any).stre);

	let actualHeightInInches = g.get("heightFactor") * heightInInches;
	if (g.get("gender") === "female") {
		// Ratio comes from average USA stats
		actualHeightInInches *= 0.92;
	}
	actualHeightInInches = Math.round(actualHeightInInches);

	const ratingsArray: NonEmptyArray<MinimalPlayerRatings> = [ratings];

	const p: PlayerWithoutKey = {
		awards: [],
		born: {
			year: g.get("season") - age,
			loc: country,
			...(lat !== undefined ? { lat } : {}),
			...(lon !== undefined ? { lon } : {}),
		},
		college: g.get("collegiateMode") ? "" : college,
		contractDemand: {
			amount: g.get("collegiateMode") ? 0 : g.get("minContract"),
			exp: g.get("season") + 1,
		},
		contracts: [],
		draft: {
			round: 0,
			pick: 0,
			tid: -1,
			originalTid: -1,
			year: draftYear,
			pot: 0,
			ovr: 0,
			skills: [],
		},
		face: generateFace({ race }),
		firstName,
		gamesUntilTradable: 0,
		hgt: actualHeightInInches,
		imgURL: "",
		injury: {
			type: "Healthy",
			gamesRemaining: 0,
		},
		injuries: [],
		lastName,
		moodTraits: genMoodTraits(),
		numDaysFreeAgent: 0,
		ptModifier: 1,
		relatives: [],
		ratings: ratingsArray,
		retiredYear: Infinity,
		rosterOrder: 666, // Will be set later
		stats: [],
		statsTids: [],
		tid,
		transactions: [],
		weight,
		yearsFreeAgent: 0,

		// These should be set by updateValues after player is completely done (automatic in develop)
		value: 0,
		valueNoPot: 0,
		valueFuzz: 0,
		valueNoPotFuzz: 0,
	};

	if (g.get("collegiateMode")) {
		p.highSchoolClassYear = draftYear;
		p.crossLeagueKey = createCrossLeagueKey();
		p.proximityWeight = Math.random() * 3 - 1;
		p.developmentWeight = Math.random() * 2;
		if (isSport("football")) {
			const profile = rollCollegiateRecruitProfile({
				bornLoc: country,
			});
			p.recruitStars = profile.recruitStars;
			p.proCeiling = profile.proCeiling;
			p.collegeGrowthArchetype = profile.collegeGrowthArchetype;
			ratings.pot = profile.displayedPot;
		}
	}

	return p;
};

export default generate;
