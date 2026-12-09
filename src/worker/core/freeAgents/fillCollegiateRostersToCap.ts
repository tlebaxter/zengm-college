import { PLAYER } from "../../../common/constants.ts";
import {
	clampCollegiateContractExp,
	getCollegiatePreferredContractExp,
	getCollegiateWalkOnMaxContractExp,
} from "../../../common/collegiateEligibility.ts";
import { getContractStartSeason } from "../../util/getContractStartSeason.ts";
import { getNilSigningCap } from "../team/nilPoolHardCap.ts";
import { getServiceAcademyContractAmount } from "../../../common/collegiateServiceAcademy.ts";
import { player, team } from "../index.ts";
import getBest from "./getBest.ts";
import { isCollegiateSignableFreeAgent } from "./isCollegiateSignableFreeAgent.ts";
import {
	buildCollegiatePortalSnapshot,
	collegiateOfferForSchool,
	noteCollegiateSigning,
} from "./collegiateOffer.ts";
import { idb } from "../../db/index.ts";
import { g, local } from "../../util/index.ts";
import { orderBy } from "../../../common/utils.ts";
import { shuffle } from "../../../common/random.ts";
import type { Player } from "../../../common/types.ts";

const MAX_GENERATED_ATTEMPTS = 20;

const applyWalkOnContract = (p: Player) => {
	const season = g.get("season");
	const phase = g.get("phase");
	const amount = 0;
	const preferredExp = getCollegiatePreferredContractExp(season, phase);
	const clampedExp = clampCollegiateContractExp(
		p,
		preferredExp,
		season,
		phase,
		amount,
	);
	if (clampedExp !== undefined) {
		p.contractDemand = {
			amount,
			exp: clampedExp,
		};
		return true;
	}

	const walkOnExp = getCollegiateWalkOnMaxContractExp(season, phase);
	const forcedExp = clampCollegiateContractExp(
		p,
		walkOnExp,
		season,
		phase,
		amount,
	);
	if (forcedExp === undefined) {
		return false;
	}

	p.contractDemand = {
		amount,
		exp: forcedExp,
	};
	return true;
};

const fillCollegiateRostersToCap = async () => {
	if (!g.get("collegiateMode")) {
		return;
	}

	let playersSorted = orderBy(
		await idb.cache.players.indexGetAll("playersByTid", PLAYER.FREE_AGENT),
		"value",
		"desc",
	);

	const teams = await idb.cache.teams.getAll();
	shuffle(teams);
	const portalSchools = await buildCollegiatePortalSnapshot(teams);

	const maxRosterSize = g.get("maxRosterSize");
	const season = g.get("season");
	const phase = g.get("phase");

	for (const t of teams) {
		if (t.disabled) {
			continue;
		}

		if (
			g.get("userTids").includes(t.tid) &&
			!local.autoPlayUntil &&
			!g.get("spectator")
		) {
			continue;
		}

		const playersOnRoster = await idb.cache.players.indexGetAll(
			"playersByTid",
			t.tid,
		);
		const paidSeason = getContractStartSeason();
		let payroll = await team.getPayroll(t.tid, paidSeason);
		const salaryCapOverride = await getNilSigningCap(t.tid, paidSeason);

		const school = portalSchools.find((row) => row.tid === t.tid);
		const offerFor = (candidate: Player) =>
			collegiateOfferForSchool(
				candidate,
				school,
				portalSchools,
				candidate.contractDemand?.amount ?? 0,
			);

		let generatedAttempts = 0;
		while (playersOnRoster.length < maxRosterSize) {
			const eligible = playersSorted.filter((p) =>
				isCollegiateSignableFreeAgent(p, t.tid, season, phase, t.region),
			);
			let p = getBest(
				playersOnRoster,
				eligible,
				payroll,
				salaryCapOverride,
				t.region,
				offerFor,
			);
			let pricedFromOffer = p !== undefined;

			// Only a player whose offer to this school is already $0 can be cut to
			// a walk-on. Anyone who still costs money stays in the portal.
			if (!p) {
				const walkOn = eligible.find((candidate) => offerFor(candidate) <= 0);
				if (walkOn) {
					p = walkOn;
					pricedFromOffer = false;
					if (!applyWalkOnContract(p)) {
						playersSorted = playersSorted.filter((p2) => p2 !== p);
						continue;
					}
				}
			}

			if (!p) {
				if (generatedAttempts >= MAX_GENERATED_ATTEMPTS) {
					break;
				}
				generatedAttempts += 1;
				p = await player.genRandomFreeAgent();
				pricedFromOffer = false;
				if (!applyWalkOnContract(p)) {
					continue;
				}
			}

			const demand = p.contractDemand!;
			const signedAmount = getServiceAcademyContractAmount(
				pricedFromOffer ? offerFor(p) : demand.amount,
				p,
				t.region,
			);
			await player.sign(
				p,
				t.tid,
				{
					...demand,
					amount: signedAmount,
				},
				phase,
			);
			await idb.cache.players.put(p);
			playersSorted = playersSorted.filter((p2) => p2 !== p);
			playersOnRoster.push(p);
			noteCollegiateSigning(portalSchools, t.tid, signedAmount);
			payroll += signedAmount;
		}

		await team.rosterAutoSort(t.tid);
	}
};

export default fillCollegiateRostersToCap;
