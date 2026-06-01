import { idb } from "../../db/index.ts";
import { g, helpers, local } from "../../util/index.ts";
import { POSITIONS } from "../../../common/constants.football.ts";
import type { Position } from "../../../common/types.football.ts";
import type { Player, PlayerFiltered } from "../../../common/types.ts";
import { last } from "../../../common/utils.ts";
import { shouldPreserveCollegiateEligibility } from "../../../common/collegiateEligibility.ts";

const ELIGIBILITY_PRESERVATION_SCORE_MARGIN = 15;

type DepthPlayer = PlayerFiltered & {
	preserveEligibility?: boolean;
};

const score = (p: DepthPlayer, pos: Position) => {
	let tempScore = p.ratings.ovrs[pos];

	if (p.ratings.pos === pos) {
		tempScore += 15;
	}

	return tempScore;
};

export const comparePlayersForFootballDepth = (
	a: DepthPlayer,
	b: DepthPlayer,
	pos: Position,
	preserveEligibility: boolean,
) => {
	const aScore = score(a, pos);
	const bScore = score(b, pos);
	const diff = bScore - aScore;

	if (
		preserveEligibility &&
		a.preserveEligibility !== b.preserveEligibility &&
		Math.abs(diff) <= ELIGIBILITY_PRESERVATION_SCORE_MARGIN
	) {
		return a.preserveEligibility ? 1 : -1;
	}

	if (diff === 0) {
		// Deterministic order
		return b.pid - a.pid;
	}
	return diff;
};

const genDepth = async (
	playersRaw: Player[],
	initialDepth: {
		QB: number[];
		RB: number[];
		WR: number[];
		TE: number[];
		OL: number[];
		DL: number[];
		LB: number[];
		CB: number[];
		S: number[];
		K: number[];
		P: number[];
		KR: number[];
		PR: number[];
	},
	onlyNewPlayers?: boolean,
	pos?: Position,
	preserveEligibility?: boolean,
) => {
	if (initialDepth === undefined) {
		throw new Error("Missing depth");
	}
	const depth = helpers.deepCopy(initialDepth);

	let players: DepthPlayer[];
	const preserveEligibilityByPid =
		preserveEligibility === true
			? new Map(
					playersRaw.map((p) => [
						p.pid,
						shouldPreserveCollegiateEligibility(p, g.get("season")),
					]),
				)
			: undefined;

	// Can't use getCopies in exhibition game, and also want to ignore fuzz, so just keep these two code paths
	if (local.exhibitionGamePlayers) {
		players = playersRaw.map((p) => {
			const ratings = last(p.ratings);
			return {
				pid: p.pid,
				preserveEligibility: preserveEligibilityByPid?.get(p.pid),
				ratings: {
					pos: ratings.pos,
					ovrs: ratings.ovrs,
				},
			};
		});
	} else {
		const playersFromDb = await idb.getCopies.playersPlus(playersRaw, {
			attrs: ["pid"],
			ratings: ["pos", "ovrs"],
			season: g.get("season"),
			showNoStats: true,
			showRookies: true,
			fuzz: true,
		});
		players = playersFromDb.map((p) => ({
			...p,
			preserveEligibility: preserveEligibilityByPid?.get(p.pid),
		}));
	}
	const positions = pos ? [pos] : POSITIONS;

	for (const pos2 of positions) {
		if (onlyNewPlayers) {
			// Identify players not currently in the depth chart, and add them to the depth chart above any player worse
			// than them without otherwise disturbing the order of the depth chart. This is useful for adding free agents to
			// the user's team - start them if they're better, but otherwise don't fuck with the user's depth chart.
			const playersNotInDepth = players.filter(
				(p) => !depth[pos2].includes(p.pid),
			);

			for (const p of playersNotInDepth) {
				let added = false;

				for (let i = 0; i < depth[pos2].length; i++) {
					const p2 = players.find((p3) => p3.pid === depth[pos2][i]);

					if (
						!p2 ||
						comparePlayersForFootballDepth(
							p,
							p2,
							pos2,
							preserveEligibility === true,
						) < 0
					) {
						depth[pos2].splice(i, 0, p.pid);
						added = true;
						break;
					}
				}

				if (!added) {
					depth[pos2].push(p.pid);
					added = true;
				}
			}
		} else {
			// Sort everything from scratch
			players.sort((a, b) => {
				return comparePlayersForFootballDepth(
					a,
					b,
					pos2,
					preserveEligibility === true,
				);
			});
			depth[pos2] = players.map((p) => p.pid);
		}
	}

	return depth;
};

export default genDepth;
