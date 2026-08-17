import { PLAYER } from "../../../common/constants.ts";
import type { FeederDraftExportPlayer, Player } from "../../../common/types.ts";
import { draft, finances, player } from "../index.ts";
import { idb } from "../../db/index.ts";
import { g } from "../../util/index.ts";

export const applyFeederCollegeFromExport = (
	proPlayer: Pick<Player, "college">,
	exportCollege: string,
) => {
	if (exportCollege) {
		proPlayer.college = exportCollege;
	}
};

const importDraftClassPlayers = async ({
	players,
	draftYear,
	uploadedSeason,
	leagueFileVersion,
	keepStats,
	collegeLid,
	topOffClass = true,
}: {
	players: (FeederDraftExportPlayer | Record<string, unknown>)[];
	draftYear: number;
	uploadedSeason?: number;
	leagueFileVersion?: number;
	keepStats: boolean;
	collegeLid?: number;
	topOffClass?: boolean;
}) => {
	const scoutingLevel = await finances.getLevelLastThree("scouting", {
		tid: g.get("userTid"),
	});

	const oldPlayers = await idb.cache.players.indexGetAll(
		"playersByDraftYearRetiredYear",
		[[draftYear], [draftYear, Infinity]],
	);

	const toRemove = [];
	for (const p of oldPlayers) {
		if (p.tid === PLAYER.UNDRAFTED) {
			toRemove.push(p.pid);
		}
	}
	await player.remove(toRemove);

	for (const p of players) {
		p.ratings[0].season = draftYear;

		const noDraftProperty = !p.draft;
		if (noDraftProperty) {
			p.draft = {
				round: 0,
				pick: 0,
				tid: -1,
				originalTid: -1,
				year: draftYear,
				pot: 0,
				ovr: 0,
				skills: [],
			};
		}

		if (uploadedSeason !== undefined) {
			p.born.year = draftYear - (uploadedSeason - p.born.year);
		} else if (noDraftProperty) {
			p.born.year = draftYear - 19;
		}

		delete p.numPlayersTradedAwayNormalized;
		p.numDaysFreeAgent = 0;
		p.gamesUntilTradable = 0;
		p.ptModifier = 1;

		if (!keepStats) {
			delete p.stats;
		}

		const p2 = await player.augmentPartialPlayer(
			p,
			scoutingLevel,
			leagueFileVersion,
		);
		p2.draft.year = draftYear;
		p2.ratings.at(-1)!.season = draftYear;
		p2.tid = PLAYER.UNDRAFTED;

		if (collegeLid !== undefined) {
			const exportPlayer = p as FeederDraftExportPlayer;
			p2.crossLeagueKey = exportPlayer.crossLeagueKey;
			p2.feederCareer = {
				lid: collegeLid,
				pid: exportPlayer.collegePid,
			};
			applyFeederCollegeFromExport(p2, exportPlayer.college);
			if (exportPlayer.proCeiling !== undefined) {
				p2.proCeiling = exportPlayer.proCeiling;
			}
			if (keepStats && exportPlayer.awards) {
				p2.awards = exportPlayer.awards;
			}
			const exportedRatings = exportPlayer.ratings[0];
			const latest = p2.ratings.at(-1);
			if (exportedRatings && latest) {
				latest.pot = exportedRatings.pot;
				if (exportedRatings.pots) {
					latest.pots = exportedRatings.pots;
				}
				p2.draft.pot = exportedRatings.pot;
				p2.draft.ovr = exportedRatings.ovr;
			}
		}

		if (Object.hasOwn(p2, "pid")) {
			// @ts-expect-error
			delete p2.pid;
		}

		await player.updateValues(p2);
		await idb.cache.players.add(p2);
	}

	if (topOffClass) {
		await draft.genPlayers(draftYear, scoutingLevel);
	}
};

export default importDraftClassPlayers;
