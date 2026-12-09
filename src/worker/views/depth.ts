import { player, team } from "../core/index.ts";
import { idb } from "../db/index.ts";
import { g } from "../util/index.ts";
import { posRatings } from "../../common/posRatings.ts";
import type { PlayerRatingKey, PlayerStatAttr } from "../../common/types.ts";
import { defineView, keepType } from "../util/defineView.ts";
import { bySport } from "../../common/sportFunctions.ts";
import {
	NUM_LINES,
	NUM_PLAYERS_PER_LINE,
} from "../../common/constants.hockey.ts";
import addFirstNameShort from "../util/addFirstNameShort.ts";
import { DEPTH_CHART_DEFAULT_POS } from "../../common/constants.ts";
import type { RouteParams } from "../../ui/router/types.ts";
import { helpers } from "../util/index.ts";
import { validateTeam } from "../util/processInputs.ts";
import { validateSeasonType, type SeasonType } from "../util/processInputs.ts";

const processInputs = (params: RouteParams<"depth">) => {
	// Fix broken links
	if (params.team === "FA" || params.team === "FA_-1") {
		// https://stackoverflow.com/a/59923262/786644
		const returnValue = {
			redirectUrl: helpers.leagueUrl(["free_agents"]),
		};
		return returnValue;
	}

	if (params.team === "DP" || params.team === "DP_-2") {
		// https://stackoverflow.com/a/59923262/786644
		const returnValue = {
			redirectUrl: helpers.leagueUrl(["draft_scouting"]),
		};
		return returnValue;
	}

	const tid = validateTeam(params.team);
	const pos = params.pos ?? DEPTH_CHART_DEFAULT_POS;

	return { playoffs: validateSeasonType(params.playoffs), pos, tid };
};

const defenseStats: PlayerStatAttr[] = [
	"defTckSolo",
	"defTckAst",
	"defTck",
	"defTckLoss",
	"defSk",
	"defSft",
	"defPssDef",
	"defInt",
	"defIntYds",
	"defIntTD",
	"defIntLng",
	"defFmbFrc",
	"defFmbRec",
	"defFmbYds",
	"defFmbTD",
];

const baseballLineupStats: PlayerStatAttr[] = [
	"war",
	"ab",
	"h",
	"hr",
	"ba",
	"r",
	"rbi",
	"sb",
	"obp",
	"slg",
	"ops",
];

export const buffOvrDH = (p: {
	ratings: {
		ovrs: {
			DH: number;
		};
		pots: {
			DH: number;
		};
	};
}) => {
	// For roster auto sort to work, it's best if DH is only the offensive component, so it is directly comparable to other positions. Otherwise you could wind up with a better offensive+defensive player winding up at DH, when you'd rather have him in the field. But then, displayed ovrs for DHs are really low. So adjust it with this.
	for (const key of ["ovrs", "pots"] as const) {
		if (p.ratings?.[key]?.DH !== undefined) {
			p.ratings[key].DH = player.limitRating((0.95 / 0.7) * p.ratings[key].DH);
		}
	}
};

type DepthViewPlayer = {
	pid: number;
	firstName: string;
	lastName: string;
};

const samePidSet = (previous: { pid: number }[], roster: { pid: number }[]) => {
	if (previous.length !== roster.length) {
		return false;
	}

	const pids = new Set(previous.map((p) => p.pid));
	if (pids.size !== previous.length) {
		return false;
	}

	return roster.every((p) => pids.has(p.pid));
};

const getMultiplePositionsWarning = (
	depthPlayers: Record<string, DepthViewPlayer[]>,
	rosterLength: number,
) => {
	if (__SPORT !== "hockey" || rosterLength < g.get("minRosterSize")) {
		return;
	}

	const playerInfoByPid = new Map<
		number,
		{
			name: string;
			positions: string[];
		}
	>();

	for (const [position, posPlayers] of Object.entries(depthPlayers)) {
		const numStarters =
			NUM_LINES[position as keyof typeof NUM_LINES] *
			NUM_PLAYERS_PER_LINE[position as keyof typeof NUM_PLAYERS_PER_LINE];

		for (let i = 0; i < numStarters; i++) {
			const p = posPlayers[i];
			if (!p) {
				break;
			}

			const { firstName, lastName, pid } = p;
			let info = playerInfoByPid.get(pid);
			if (!info) {
				info = {
					name: `${firstName} ${lastName}`,
					positions: [],
				};
				playerInfoByPid.set(pid, info);
			}
			info.positions.push(position);
		}
	}

	const playersAtMultiplePositions = [];
	for (const { name, positions } of playerInfoByPid.values()) {
		if (positions.length > 1) {
			playersAtMultiplePositions.push(`${name} (${positions.join("/")})`);
		}
	}

	if (playersAtMultiplePositions.length > 0) {
		return `Some players are in the rotation at multiple positions, which may lead to erratic substitution patterns: ${playersAtMultiplePositions.join(
			", ",
		)}.`;
	}
};

// Reorder the rows already on screen when only the depth order changed. Signing,
// cutting, or a different set of players still needs a full format.
const reorderShownDepthPlayers = async (
	tid: number,
	pos: string,
	prevPlayers: DepthViewPlayer[],
) => {
	const t = await idb.cache.teams.get(tid);
	if (!t?.depth) {
		return;
	}

	const roster = await idb.cache.players.indexGetAll("playersByTid", tid);
	if (!samePidSet(prevPlayers, roster)) {
		return;
	}

	const depthPlayers = team.getDepthPlayers(t.depth, prevPlayers);
	const players = depthPlayers[pos] ?? [];
	if (!samePidSet(players, roster)) {
		return;
	}

	return {
		keepRosterSorted: t.keepRosterSorted,
		multiplePositionsWarning: getMultiplePositionsWarning(
			depthPlayers,
			roster.length,
		),
		players,
	};
};

// Every field the page renders. A depth reorder returns the same object with a new
// player order, so the view type stays the full page rather than a partial update.
const keepPrevOutput = {
	editable: keepType<boolean>(),
	keepRosterSorted: keepType<boolean>(),
	multiplePositionsWarning: keepType<string | undefined>(),
	playoffs: keepType<SeasonType>(),
	pos: keepType<string>(),
	players: keepType<any[]>(),
	ratings: keepType<PlayerRatingKey[]>(),
	showDH: keepType<"noDH" | "dh" | "both" | undefined>(),
	stats: keepType<string[]>(),
	tid: keepType<number>(),
};

const stats = bySport<Record<string, PlayerStatAttr[]>>({
	baseball: {
		L: baseballLineupStats,
		LP: baseballLineupStats,
		D: baseballLineupStats,
		DP: baseballLineupStats,
		P: ["war", "w", "l", "era", "gpPit", "gsPit", "sv", "ip", "soPit", "whip"],
	},
	basketball: {},
	football: {
		QB: [
			"pssCmp",
			"pss",
			"cmpPct",
			"pssYds",
			"pssTD",
			"pssInt",
			"pssSk",
			"pssSkYds",
			"qbRat",
			"fmbLost",
		],
		RB: [
			"rus",
			"rusYds",
			"rusYdsPerAtt",
			"rusLng",
			"rusTD",
			"tgt",
			"rec",
			"recYds",
			"recYdsPerRec",
			"recTD",
			"recLng",
			"fmbLost",
		],
		WR: ["tgt", "rec", "recYds", "recYdsPerRec", "recTD", "recLng", "fmbLost"],
		TE: ["tgt", "rec", "recYds", "recYdsPerRec", "recTD", "recLng", "fmbLost"],
		OL: ["pbw", "pba", "pbwr", "rbw", "rba", "rbwr", "skAlw", "skAlwPct"],
		DL: defenseStats,
		LB: defenseStats,
		CB: defenseStats,
		S: defenseStats,
		K: [
			"fg",
			"fga",
			"fgPct",
			"fgLng",
			"xp",
			"xpa",
			"xpPct",
			"kickingPts",
			"ko",
			"koYds",
			"koYdsPerAtt",
			"koTB",
			"koTBPct",
			"ok",
			"okRec",
			"okRecPct",
		],
		P: [
			"pnt",
			"pntYdsPerAtt",
			"pntLng",
			"pntTB",
			"pntTBPct",
			"pntIn20",
			"pntIn20Pct",
			"pntBlk",
		],
		KR: ["kr", "krYds", "krYdsPerAtt", "krLng", "krTD"],
		PR: ["pr", "prYds", "prYdsPerAtt", "prLng", "prTD"],
	},
	hockey: {
		F: ["gp", "amin", "g", "a", "ops", "dps", "ps"],
		D: ["gp", "amin", "g", "a", "ops", "dps", "ps"],
		G: ["gp", "gaa", "svPct", "gps"],
	},
});

export default defineView({
	id: "depth",
	processInputs,
	keepPrevOutput,
	load: async ({
		inputs: { playoffs, pos, tid },
		updateEvents,
		prevInputs,
		prevOutput,
	}) => {
		if (
			__SPORT !== "baseball" &&
			__SPORT !== "football" &&
			__SPORT !== "hockey"
		) {
			throw new Error("Not implemented");
		}

		if (
			updateEvents.has("firstRun") ||
			updateEvents.has("gameSim") ||
			updateEvents.has("playerMovement") ||
			updateEvents.has("gameAttributes") ||
			updateEvents.has("team") ||
			pos !== prevInputs?.pos ||
			playoffs !== prevInputs?.playoffs ||
			tid !== prevInputs?.tid
		) {
			let showDH: "noDH" | "dh" | "both" | undefined;
			let pos2 = pos;
			if (__SPORT === "baseball") {
				const dh = g.get("dh");
				if (dh === "none") {
					showDH = "noDH";
				} else if (dh === "all") {
					showDH = "dh";
				} else {
					const confs = g.get("confs");
					const filteredConfs = confs.filter((conf) => dh.includes(conf.cid));
					if (confs.length === filteredConfs.length) {
						showDH = "dh";
					} else if (filteredConfs.length === 0) {
						showDH = "noDH";
					} else {
						showDH = "both";
					}
				}

				if (showDH === "noDH") {
					if (pos === "L") {
						pos2 = "LP";
					} else if (pos === "D") {
						pos2 = "DP";
					}
				} else if (showDH === "dh") {
					if (pos === "LP") {
						pos2 = "L";
					} else if (pos === "DP") {
						pos2 = "D";
					}
				}
			}

			const sameView =
				updateEvents.has("playerMovement") &&
				!updateEvents.has("firstRun") &&
				!updateEvents.has("gameSim") &&
				!updateEvents.has("gameAttributes") &&
				!updateEvents.has("team") &&
				prevInputs?.pos === pos &&
				prevInputs?.playoffs === playoffs &&
				prevInputs?.tid === tid;

			if (
				sameView &&
				prevOutput.players &&
				prevOutput.ratings &&
				prevOutput.stats &&
				prevOutput.playoffs !== undefined &&
				prevOutput.pos !== undefined &&
				prevOutput.tid !== undefined &&
				prevOutput.editable !== undefined &&
				prevOutput.keepRosterSorted !== undefined
			) {
				const reordered = await reorderShownDepthPlayers(
					tid,
					pos2,
					prevOutput.players,
				);
				if (reordered) {
					return {
						editable: prevOutput.editable,
						keepRosterSorted: reordered.keepRosterSorted,
						multiplePositionsWarning: reordered.multiplePositionsWarning,
						playoffs: prevOutput.playoffs,
						pos: prevOutput.pos,
						players: reordered.players as any[],
						ratings: prevOutput.ratings,
						showDH: prevOutput.showDH,
						stats: prevOutput.stats,
						tid: prevOutput.tid,
					};
				}
			}

			const editable = tid === g.get("userTid") && !g.get("spectator");
			const ratings: PlayerRatingKey[] = [
				...(__SPORT === "baseball"
					? pos2 === "P"
						? []
						: (["hgt", "spd"] as const)
					: (["hgt", "stre", "spd", "endu"] as const)),
				...posRatings(pos2),
			];
			const playersAll = await idb.cache.players.indexGetAll(
				"playersByTid",
				tid,
			);
			const players = addFirstNameShort(
				await player.formatAll(playersAll, {
					attrs: ["pid", "firstName", "lastName", "age", "injury", "watch"],
					ratings: ["skills", "pos", "ovr", "pot", "ovrs", "pots", ...ratings],
					seasonType: playoffs,
					stats: [...stats[pos2]!, "jerseyNumber"],
					season: g.get("season"),
					showNoStats: true,
					showRookies: true,
					fuzz: true,
				}),
			);

			// Sort players based on current depth chart
			const t = await idb.cache.teams.get(tid);

			if (!t || !t.depth) {
				throw new Error("Missing depth");
			}

			const depthPlayers = team.getDepthPlayers(t.depth, players);

			const stats2: string[] = stats[pos2] ?? [];

			const players2: any[] = depthPlayers[pos2] ?? [];

			const multiplePositionsWarning = getMultiplePositionsWarning(
				depthPlayers,
				players.length,
			);

			if (__SPORT === "baseball") {
				for (const p of players2) {
					buffOvrDH(p);
				}
			}

			return {
				editable,
				keepRosterSorted: t.keepRosterSorted,
				multiplePositionsWarning,
				pos: pos2,
				players: players2,
				playoffs,
				ratings,
				showDH,
				stats: stats2,
				tid,
			};
		}
	},
});
