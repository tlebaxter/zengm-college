import {
	gamesForTeam,
	isResumeTier,
	recordWinPct,
	resumeScore,
	type ResumeTier,
} from "../../../common/collegiateResume.ts";
import { selectPac12FlexGames } from "../../../common/pac12Flex.ts";
import { isSport } from "../../../common/sportFunctions.ts";
import { idb } from "../../db/index.ts";
import { g } from "../../util/index.ts";

const tierOfCid = (cid: number): ResumeTier => {
	const tier = g.get("confs").find((conf) => conf.cid === cid)?.collegiateTier;
	if (isResumeTier(tier)) {
		return tier;
	}
	return "FCS";
};

// Once the round robin is finished, and before the flex Saturday, replace
// the road teams. Homes stay. Running this again is a no-op because the
// choice is deterministic.
export const reselectPac12FlexIfReady = async () => {
	if (
		!Object.hasOwn(g, "collegiateMode") ||
		!g.get("collegiateMode") ||
		!isSport("football")
	) {
		return;
	}
	const schedule = await idb.cache.schedule.getAll();
	const flexGames = schedule.filter((game) => game.flex === true);
	if (flexGames.length !== 4) {
		return;
	}
	const participants = new Set(
		flexGames.flatMap((game) => [game.homeTid, game.awayTid]),
	);
	const conferenceLeft = schedule.some(
		(game) =>
			game.flex !== true &&
			participants.has(game.homeTid) &&
			participants.has(game.awayTid),
	);
	if (conferenceLeft) {
		return;
	}

	const season = g.get("season");
	const [played, headToHead, teamSeasons] = await Promise.all([
		idb.cache.games.getAll(),
		idb.cache.headToHeads.get(season),
		idb.cache.teamSeasons.indexGetAll("teamSeasonsBySeasonTid", [
			[season],
			[season, "Z"],
		]),
	]);
	const visitedHome = new Map<number, Set<number>>();
	for (const game of played) {
		if (game.season !== season || game.flex === true) {
			continue;
		}
		const home = game.teams[0]?.tid;
		const away = game.teams[1]?.tid;
		if (
			home === undefined ||
			away === undefined ||
			!participants.has(home) ||
			!participants.has(away)
		) {
			continue;
		}
		const seen = visitedHome.get(away) ?? new Set<number>();
		seen.add(home);
		visitedHome.set(away, seen);
	}

	const seasonByTid = new Map(
		teamSeasons
			.filter((row) => row.season === season)
			.map((row) => [row.tid, row]),
	);
	const winPctByTid = new Map(
		[...seasonByTid].map(([tid, row]) => [tid, recordWinPct(row)]),
	);
	const cidByTid = new Map(
		[...seasonByTid].map(([tid, row]) => [tid, row.cid]),
	);
	const lookup = (opponentTid: number) => ({
		tier: tierOfCid(cidByTid.get(opponentTid) ?? -1),
		winPct: winPctByTid.get(opponentTid) ?? 0,
	});
	const resume = new Map<number, number>();
	for (const tid of participants) {
		const games = headToHead
			? gamesForTeam(tid, headToHead.regularSeason, lookup)
			: [];
		resume.set(tid, resumeScore(games));
	}

	const homes = flexGames.map((game) => game.homeTid);
	const roads = flexGames.map((game) => game.awayTid);
	const selected = selectPac12FlexGames({
		homes,
		roads,
		visitedHome,
		resume,
	});
	const awayByHome = new Map(selected.map(([home, away]) => [home, away]));
	for (const game of flexGames) {
		const awayTid = awayByHome.get(game.homeTid);
		if (awayTid === undefined || awayTid === game.awayTid) {
			continue;
		}
		await idb.cache.schedule.put({
			...game,
			awayTid,
		});
	}
};
