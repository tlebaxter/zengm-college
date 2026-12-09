import {
	getFreeAgencyPhaseText,
	PLAYER,
	POSITION_COUNTS,
} from "../../../common/constants.ts";
import {
	clampCollegiateContractExp,
	getCollegiatePortalContractBlockReason,
	getCollegiatePreferredContractExp,
	getCollegiateWalkOnMaxContractExp,
} from "../../../common/collegiateEligibility.ts";
import { isCollegiateSignableFreeAgent } from "../freeAgents/isCollegiateSignableFreeAgent.ts";
import type { CollegiateMarketSchool } from "../../../common/collegiatePortalMarket.ts";
import {
	buildCollegiatePortalSnapshot,
	collegiateOfferForSchool,
	noteCollegiateSigning,
} from "../freeAgents/collegiateOffer.ts";
import { player, freeAgents } from "../index.ts";
import rosterAutoSort from "./rosterAutoSort.ts";
import { idb } from "../../db/index.ts";
import { g, helpers } from "../../util/index.ts";
import type { Player } from "../../../common/types.ts";
import { KEY_POSITIONS_NEEDED } from "../freeAgents/getBest.ts";
import { getContractDemand } from "../contract/index.ts";
import { bySport } from "../../../common/sportFunctions.ts";
import { last } from "../../../common/utils.ts";
import { userControlsTeam } from "../../util/userControlsTeam.ts";

const dropPlayers = async (players: Player[], numToDrop: number) => {
	// Automatically drop lowest value players until we reach g.get("maxRosterSize")

	// Only drop player from a position there is an excess of (no dropping your only kicker)
	let counts: typeof POSITION_COUNTS | undefined;
	let countsHealthyKey: Record<string, number> | undefined;
	if (
		bySport({
			baseball: true,
			basketball: false,
			football: true,
			hockey: true,
		})
	) {
		counts = { ...POSITION_COUNTS };
		for (const pos of Object.keys(counts)) {
			counts[pos] = 0;
		}

		if (KEY_POSITIONS_NEEDED) {
			countsHealthyKey = {};
			for (const pos of Object.keys(KEY_POSITIONS_NEEDED)) {
				countsHealthyKey[pos] = 0;
			}
		}

		for (const p of players) {
			const pos = last(p.ratings).pos;

			if (counts[pos] !== undefined) {
				counts[pos] += 1;
			}

			if (
				countsHealthyKey?.[pos] !== undefined &&
				p.injury.gamesRemaining === 0
			) {
				countsHealthyKey[pos] += 1;
			}
		}

		let validPositions = [];
		for (const [pos, count] of Object.entries(counts)) {
			if (count > POSITION_COUNTS[pos]!) {
				validPositions.push(pos);
			}
		}

		// Should be impossible, but just in case, include all players except K/P
		if (validPositions.length === 0) {
			validPositions = Object.keys(POSITION_COUNTS).filter(
				(pos) => pos !== "K" && pos !== "P",
			);
		}
	}

	players.sort((a, b) => a.value - b.value); // Lowest first

	const releasedPIDs = [];
	for (const p of players) {
		if (
			counts &&
			bySport({
				baseball: true,
				basketball: false,
				football: true,
				hockey: true,
			})
		) {
			const pos = last(p.ratings).pos;

			if (countsHealthyKey) {
				// If this is a key position and there is only one healthy player, keep the healthy player
				if (
					countsHealthyKey[pos]! <= (KEY_POSITIONS_NEEDED?.[pos] ?? 1) &&
					p.injury.gamesRemaining === 0
				) {
					continue;
				}
			}

			// Use 1 as fallback limit rather than POSITION_COUNTS[pos], just to be sure it's not some weird league where POSITION_COUNTS don't apply
			if (counts[pos]! <= (KEY_POSITIONS_NEEDED?.[pos] ?? 1)) {
				continue;
			}

			counts[pos]! -= 1;

			if (countsHealthyKey?.[pos] !== undefined) {
				countsHealthyKey[pos] -= 1;
			}
		}

		await player.release(p, false);
		releasedPIDs.push(p.pid);

		if (releasedPIDs.length >= numToDrop) {
			break;
		}
	}

	return releasedPIDs;
};

/**
 * Check roster size limits
 *
 * If any AI team is over the maximum roster size, cut their worst players.
 * If any AI team is under the minimum roster size, sign minimum contract
 * players until the limit is reached. If the user's team is breaking one of
 * these roster size limits, display a warning.
 *
 * @memberOf core.team
 * @return {Promise.?string} Resolves to null if there is no error, or a string with the error message otherwise.
 */
const checkRosterSizes = async (
	userOrOther: "user" | "other",
): Promise<string | undefined> => {
	const minFreeAgents: Player[] = [];
	const portalWalkOns: Player[] = [];
	let portalSchools: CollegiateMarketSchool[] = [];
	let userTeamSizeError: string | undefined;

	const offerToSchool = (candidate: Player, schoolTid: number) => {
		const amount = candidate.contractDemand?.amount ?? 0;
		if (!g.get("collegiateMode")) {
			return amount;
		}
		return collegiateOfferForSchool(
			candidate,
			portalSchools.find((school) => school.tid === schoolTid),
			portalSchools,
			amount,
		);
	};

	const releasedPIDs: number[] = [];

	const checkRosterSize = async (tid: number, userTeamAndActive: boolean) => {
		const t = await idb.cache.teams.get(tid);
		const teamRegion = t?.region;
		const players = await idb.cache.players.indexGetAll("playersByTid", tid);
		let numPlayersOnRoster = players.length;

		if (numPlayersOnRoster > g.get("maxRosterSize")) {
			if (userTeamAndActive) {
				if (g.get("userTids").length <= 1) {
					userTeamSizeError = "Your team has ";
				} else {
					userTeamSizeError = `The ${g.get("teamInfoCache")[tid]?.region} ${
						g.get("teamInfoCache")[tid]?.name
					} have `;
				}

				userTeamSizeError += `more than the maximum number of players (${g.get(
					"maxRosterSize",
				)}). You must remove players (by <a href="${helpers.leagueUrl([
					"roster",
				])}">releasing them from your roster</a> or through <a href="${helpers.leagueUrl(
					["trade"],
				)}">trades</a>) before continuing.`;
			} else {
				const releasedPIDsTemp = await dropPlayers(
					players,
					numPlayersOnRoster - g.get("maxRosterSize"),
				);
				releasedPIDs.push(...releasedPIDsTemp);
			}
		} else if (numPlayersOnRoster < g.get("minRosterSize")) {
			if (userTeamAndActive) {
				if (g.get("userTids").length <= 1) {
					userTeamSizeError = "Your team has ";
				} else {
					userTeamSizeError = `The ${g.get("teamInfoCache")[tid]?.region} ${
						g.get("teamInfoCache")[tid]?.name
					} have `;
				}

				userTeamSizeError += `less than the minimum number of players (${g.get(
					"minRosterSize",
				)}). You must add players (through <a href="${helpers.leagueUrl([
					"free_agents",
				])}">${getFreeAgencyPhaseText(g.get("collegiateMode"))}</a> or <a href="${helpers.leagueUrl(
					["trade"],
				)}">trades</a>) before continuing.<br><br>Reminder: you can always sign free agents to ${helpers.formatCurrency(
					g.get("collegiateMode") ? 0 : g.get("minContract") / 1000,
					"M",
					2,
				)}/yr contracts, even if you're over the cap!`;
			} else {
				// Auto-add players
				let generatedAttempts = 0;
				while (numPlayersOnRoster < g.get("minRosterSize")) {
					// See also core.phase
					let p: Player | undefined;
					if (g.get("collegiateMode")) {
						const minIndex = minFreeAgents.findIndex(
							(candidate) =>
								candidate.contractDemand !== undefined &&
								offerToSchool(candidate, tid) <=
									candidate.contractDemand.amount &&
								isCollegiateSignableFreeAgent(
									candidate as Parameters<
										typeof isCollegiateSignableFreeAgent
									>[0],
									tid,
									g.get("season"),
									g.get("phase"),
									teamRegion,
								),
						);
						if (minIndex >= 0) {
							p = minFreeAgents.splice(minIndex, 1)[0];
						}
					} else {
						p = minFreeAgents.shift();
					}
					let generated = false;

					if (!p && g.get("collegiateMode")) {
						const heldForOtherSchools: Player[] = [];
						while (portalWalkOns.length > 0) {
							const candidate = portalWalkOns.shift();
							if (!candidate || candidate.contractDemand === undefined) {
								continue;
							}
							if (offerToSchool(candidate, tid) > 0) {
								heldForOtherSchools.push(candidate);
								continue;
							}
							if (
								!isCollegiateSignableFreeAgent(
									candidate as Parameters<
										typeof isCollegiateSignableFreeAgent
									>[0],
									tid,
									g.get("season"),
									g.get("phase"),
									teamRegion,
								)
							) {
								continue;
							}

							const amount = 0;
							const preferredExp = getCollegiatePreferredContractExp(
								g.get("season"),
								g.get("phase"),
							);
							const clampedExp =
								clampCollegiateContractExp(
									candidate,
									preferredExp,
									g.get("season"),
									g.get("phase"),
									amount,
								) ??
								clampCollegiateContractExp(
									candidate,
									getCollegiateWalkOnMaxContractExp(
										g.get("season"),
										g.get("phase"),
									),
									g.get("season"),
									g.get("phase"),
									amount,
								);
							if (clampedExp === undefined) {
								continue;
							}
							candidate.contractDemand = {
								amount,
								exp: clampedExp,
							};
							p = candidate;
							break;
						}
						if (heldForOtherSchools.length > 0) {
							portalWalkOns.unshift(...heldForOtherSchools);
						}
					}

					if (!p) {
						if (g.get("collegiateMode") && generatedAttempts >= 20) {
							break;
						}
						generatedAttempts += 1;
						generated = true;
						p = await player.genRandomFreeAgent();
					}

					if (g.get("collegiateMode")) {
						const clampedExp = clampCollegiateContractExp(
							p,
							p.contractDemand!.exp,
							g.get("season"),
							g.get("phase"),
							p.contractDemand!.amount,
						);
						if (clampedExp === undefined) {
							if (generated) {
								const walkOnExp = getCollegiateWalkOnMaxContractExp(
									g.get("season"),
									g.get("phase"),
								);
								p.contractDemand!.amount = 0;
								const forcedExp = clampCollegiateContractExp(
									p,
									walkOnExp,
									g.get("season"),
									g.get("phase"),
									0,
								);
								if (forcedExp === undefined) {
									continue;
								}
								p.contractDemand!.exp = forcedExp;
							} else {
								continue;
							}
						} else {
							p.contractDemand!.exp = clampedExp;
						}
					}

					const signedDemand = getContractDemand(p);
					await player.sign(p, tid, signedDemand, g.get("phase"));
					await idb.cache.players.put(p);
					noteCollegiateSigning(portalSchools, tid, signedDemand.amount);
					numPlayersOnRoster += 1;
				}
			}
		}

		// Auto sort rosters (except player's team)
		// This will sort all AI rosters before every game. Excessive? It could change some times, but usually it won't
		if (!userTeamAndActive || (t && t.keepRosterSorted)) {
			await rosterAutoSort(tid);
		}
	};

	const players = await idb.cache.players.indexGetAll(
		"playersByTid",
		PLAYER.FREE_AGENT,
	);

	// List of free agents looking for minimum contracts, sorted by value. This is used to bump teams up to the minimum roster size.
	const minContract = g.get("minContract");
	for (const p of players) {
		const isMinContractFa = g.get("collegiateMode")
			? p.contractDemand!.amount <= minContract
			: getContractDemand(p).amount === minContract;

		if (
			g.get("collegiateMode") &&
			getCollegiatePortalContractBlockReason(
				p,
				p.contractDemand!.exp,
				g.get("season"),
				g.get("phase"),
				p.contractDemand!.amount,
			)
		) {
			continue;
		}

		if (isMinContractFa) {
			minFreeAgents.push(p);
		} else if (g.get("collegiateMode")) {
			portalWalkOns.push(p);
		}
	}

	minFreeAgents.sort((a, b) => b.value - a.value);
	portalWalkOns.sort((a, b) => b.value - a.value);

	const teams = await idb.cache.teams.getAll();
	if (g.get("collegiateMode")) {
		portalSchools = await buildCollegiatePortalSnapshot(teams);
	}
	for (const t of teams) {
		if (t.disabled) {
			continue;
		}

		const userTeamAndActive = userControlsTeam(t.tid);

		if (
			(userTeamAndActive && userOrOther === "user") ||
			(!userTeamAndActive && userOrOther === "other")
		) {
			await checkRosterSize(t.tid, userTeamAndActive);
		}

		if (userTeamSizeError) {
			break;
		}
	}

	if (releasedPIDs.length > 0) {
		await freeAgents.normalizeContractDemands({
			type: "dummyExpiringContracts",
			pids: releasedPIDs,
		});
	}

	return userTeamSizeError;
};

export default checkRosterSizes;
