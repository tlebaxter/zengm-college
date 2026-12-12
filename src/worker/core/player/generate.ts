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
	const generatedRatings = genRatings(
		newLeague ? g.get("startingSeason") : draftYear,
		scoutingLevel,
	);
	const { heightInInches, ratings } = generatedRatings;
	const footballBody = generatedRatings.footballBody;
	// lastName += `-${genPos}`;

	const bodyScale =
		g.get("weightFactor") * (g.get("gender") === "female" ? 0.75 : 1);
	const strength =
		"stre" in ratings && typeof ratings.stre === "number"
			? ratings.stre
			: undefined;
	const weight =
		footballBody === undefined
			? genWeight(ratings.hgt, strength)
			: Math.round(footballBody.weight * bodyScale);
	const frameWeight =
		footballBody === undefined
			? undefined
			: Math.round(footballBody.frameWeight * bodyScale);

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
		...(frameWeight !== undefined ? { frameWeight } : {}),
		...(footballBody?.physicalOutlier ? { physicalOutlier: true } : {}),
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
				frameFit: footballBody?.frameFit,
				physicalOutlier: footballBody?.physicalOutlier,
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
