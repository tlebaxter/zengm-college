import { PHASE, PLAYER } from "../../../common/constants.ts";
import { g, helpers } from "../../util/index.ts";
import moodComponents from "./moodComponents.ts";
import { getContractSummaryOrThrow } from "../contract/index.ts";
import type { Player } from "../../../common/types.ts";
import { bySport } from "../../../common/sportFunctions.ts";
import { last } from "../../../common/utils.ts";
import { uniformSeed } from "../../../common/random.ts";
import { isCollegiateHsRecruit } from "../../../common/collegiateEligibility.ts";
import { getCollegiateNilRetentionMultiplier } from "../../../common/collegiateNilAsk.ts";
import {
	getCollegiateProximityAskMultiplier,
	getHometownCampusMiles,
} from "../../../common/collegiateProximity.ts";
import {
	getServiceAcademyAskKind,
	getServiceAcademyContractAmount,
	getServiceAcademyInterestSeed,
	isServiceAcademy,
} from "../../../common/collegiateServiceAcademy.ts";
import { collegiateOfferForSchool } from "../freeAgents/collegiateOffer.ts";
import {
	getMoodNegotiations,
	getMoodPortalSchools,
	getMoodTeam,
} from "./moodContext.ts";
import { getCollegiateWalkOnDecision } from "./collegiateWalkOn.ts";

const hasActiveNegotiation = async (tid: number, pid: number) => {
	const negotiations = await getMoodNegotiations();
	return negotiations.some(
		(negotiation) => negotiation.tid === tid && negotiation.pid === pid,
	);
};

const moodInfo = async (
	p: Player,
	tid: number,
	overrides: {
		contractAmount?: number;
	} = {},
) => {
	const components = await moodComponents(p, tid);
	let probWilling = 0;

	// What he's asking for, or his current contract if he's not asking for anything
	const contract = getContractSummaryOrThrow(p);

	const phase = g.get("phase");
	const season = g.get("season");

	const resigning = phase === PHASE.RESIGN_PLAYERS;
	const rookie =
		phase >= PHASE.DRAFT &&
		phase <= PHASE.RESIGN_PLAYERS &&
		p.draft.year === season &&
		!(g.get("collegiateMode") && isCollegiateHsRecruit(p, season));

	let firstSeasonAfterExpansionOverride = false;
	if (
		(contract.exp === season &&
			phase >= PHASE.PLAYOFFS &&
			phase <= PHASE.RESIGN_PLAYERS) ||
		(phase === PHASE.RESIGN_PLAYERS && p.tid === PLAYER.FREE_AGENT)
	) {
		const t = await getMoodTeam(tid);
		if (
			t &&
			t.firstSeasonAfterExpansion !== undefined &&
			t.firstSeasonAfterExpansion - 1 === season
		) {
			firstSeasonAfterExpansionOverride = true;
		}
	}

	let sumComponents = 0;
	for (const key of helpers.keys(components)) {
		if (key === "custom") {
			for (const row of components.custom!) {
				sumComponents += row.amount;
			}
		} else {
			sumComponents += components[key];
		}
	}

	// Add some based on how long free agency has lasted and how good/bad the player is
	let sumAndStuff = sumComponents - 0.5;
	if (p.tid === PLAYER.FREE_AGENT) {
		sumAndStuff += helpers.bound(p.numDaysFreeAgent, 0, 30) / 3;
	}

	let valueDiff =
		(p.value -
			bySport({ baseball: 75, basketball: 65, football: 85, hockey: 75 })) /
		2;

	// It's annoying to root against your player improving, but you do that for very good players sometimes. This prevents that from happening by capping valueDiff, but only when you're re-signing your own player
	const MAX_RESIGNING_VALUE_DIFF = 4;
	if (valueDiff > MAX_RESIGNING_VALUE_DIFF) {
		// Is player really re-signing? Otherwise do nothing.
		if (
			p.tid === tid ||
			(resigning &&
				p.tid === PLAYER.FREE_AGENT &&
				(await hasActiveNegotiation(tid, p.pid)))
		) {
			valueDiff = MAX_RESIGNING_VALUE_DIFF;
		}
	}

	sumAndStuff -= valueDiff > 0 ? Math.sqrt(valueDiff) : valueDiff;

	const thisIsAUserTeam = g.get("userTids").includes(tid);

	// More AI players testing free agency
	if (!thisIsAUserTeam) {
		sumAndStuff -= 3;
	}

	let contractAmount = overrides.contractAmount ?? contract.amount;
	const minDemand = g.get("collegiateMode") ? 0 : g.get("minContract");

	// A portal ask that has fallen to $0 is a walk-on for the next season. Do not
	// put the chart or a drop-down add-on back on top of it.
	const portalWalkOnDemand =
		g.get("collegiateMode") &&
		phase === PHASE.FREE_AGENCY &&
		!resigning &&
		p.tid === PLAYER.FREE_AGENT &&
		p.contractDemand?.amount === 0;

	let oneYearWalkOn = false;
	if (portalWalkOnDemand) {
		contractAmount = 0;
	} else if (g.get("collegiateMode") && __SPORT === "football") {
		const decision = await getCollegiateWalkOnDecision(p, tid);
		oneYearWalkOn = decision.oneYearWalkOn;
		// A demand saved while he was buried is not what a school that would
		// play him has to pay. The chart is that price.
		if (!oneYearWalkOn && contractAmount <= 0 && decision.chartAsk > 0) {
			contractAmount = decision.chartAsk;
		}
	}

	if (g.get("collegiateMode") && contractAmount > 0) {
		const school = await getMoodTeam(tid);
		if (school) {
			contractAmount *= getCollegiateProximityAskMultiplier({
				miles: getHometownCampusMiles(p.born, school.region),
				isHsRecruit: isCollegiateHsRecruit(p, season),
				pot: last(p.ratings).pot,
				proximityWeight: p.proximityWeight ?? 0,
				hometownTrait: g.get("playerMoodTraits") && p.moodTraits.includes("H"),
			});
		}

		const retainingSchool =
			p.tid === tid ||
			(resigning &&
				p.tid === PLAYER.FREE_AGENT &&
				(await hasActiveNegotiation(tid, p.pid)));
		if (retainingSchool) {
			const stayScore =
				components.loyalty +
				components.playingTime +
				components.teamPerformance +
				components.development +
				components.relatives +
				components.trades;
			contractAmount *= getCollegiateNilRetentionMultiplier({
				stayScore,
				moneyFirst: g.get("playerMoodTraits") && p.moodTraits.includes("$"),
			});
		}
	}

	if (g.get("collegiateMode") && !portalWalkOnDemand) {
		const staying =
			p.tid === tid ||
			(resigning &&
				p.tid === PLAYER.FREE_AGENT &&
				(await hasActiveNegotiation(tid, p.pid)));
		const schools = await getMoodPortalSchools();
		contractAmount = collegiateOfferForSchool(
			p,
			schools.find((school) => school.tid === tid),
			schools,
			contractAmount,
			staying,
			oneYearWalkOn,
		);
	}

	// Up to 50% penalty for bad mood, except if this is a rookie contract
	const autoRookieContract =
		components.rookieContract > 0 && g.get("draftPickAutoContract");
	if (
		!g.get("collegiateMode") &&
		!autoRookieContract &&
		contractAmount > g.get("minContract")
	) {
		const minMultiplier = g.get("collegiateMode") ? 0.5 : 1;
		contractAmount *= helpers.bound(
			1 + (0.5 * -sumComponents) / 10,
			minMultiplier,
			1.5,
		);
	}

	contractAmount = helpers.bound(
		helpers.roundContract(contractAmount),
		minDemand,
		g.get("maxContract"),
	);

	let willing = false;
	if (
		!g.get("playersRefuseToNegotiate") ||
		rookie ||
		firstSeasonAfterExpansionOverride ||
		(contractAmount === minDemand && p.tid === PLAYER.FREE_AGENT)
	) {
		probWilling = 1;
		willing = true;
	} else if (components.rookieContract > 0 && !g.get("rookiesCanRefuse")) {
		probWilling = 1;
		willing = true;
	} else {
		// Decrease that 0.7 to make players less likely to be at extremes (1% or 99%) in mood
		probWilling = 1 / (1 + Math.exp(-0.7 * sumAndStuff));

		let seed =
			tid +
			p.pid +
			p.stats.length +
			last(p.ratings).ovr +
			(p.stats.at(-1)?.min ?? 0);

		if (__SPORT === "baseball") {
			// Since min is 0 in baseball
			seed += (p.stats.at(-1)?.pa ?? 0) + (p.stats.at(-1)?.outs ?? 0);
		}

		const rand = uniformSeed(seed);
		willing = rand < probWilling;
	}

	// Outside the above if/else so it plays nice with any branch
	if (
		g.get("challengeNoFreeAgents") &&
		!resigning &&
		contractAmount * 0.99 > minDemand
	) {
		willing = false;
	}

	if (g.get("collegiateMode")) {
		const negotiatingTeam = await getMoodTeam(tid);
		if (isServiceAcademy(negotiatingTeam?.region)) {
			const adjusted = getServiceAcademyContractAmount(
				contractAmount,
				p,
				negotiatingTeam?.region,
			);
			const askKind = getServiceAcademyAskKind(
				getServiceAcademyInterestSeed(p),
			);
			// $0 asks (already $0, or the rare academy-only $0) can be signed whenever.
			if (adjusted === 0 || askKind === "discount") {
				contractAmount = adjusted;
				willing = true;
				probWilling = 1;
			}
		}
	}

	return {
		components,
		traits: g.get("playerMoodTraits") ? p.moodTraits : [],
		probWilling,
		willing,
		contractAmount,
	};
};

export default moodInfo;
