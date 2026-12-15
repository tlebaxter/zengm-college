import { season, team } from "../index.ts";
import { idb } from "../../db/index.ts";
import {
	g,
	helpers,
	local,
	logEvent,
	toUIWithoutWaiting,
} from "../../util/index.ts";
import type { Conditions, Game, PhaseReturn } from "../../../common/types.ts";
import {
	EMAIL_ADDRESS,
	FACEBOOK_USERNAME,
	GAME_NAME,
	SUBREDDIT_NAME,
	TWITTER_HANDLE,
} from "../../../common/constants.ts";
import { getMetaAttribute, putMetaAttribute } from "../../db/metaAttributes.ts";
import { isAllStarGame } from "../../../common/specialGames.ts";
import { postCollegiateAnnual } from "../finances/collegiateLedger.ts";
import { isSport } from "../../../common/sportFunctions.ts";
import {
	isNeutralConferencePair,
	pairKey,
} from "../../../common/oocScheduling.ts";
import { loadRecentConferenceMeetings } from "../season/recentConferenceMeetings.ts";
import { flexKeysFor } from "../season/newSchedule.ts";

class GameHasYourTeamCache {
	cache: Record<number, boolean> = {};
	userTidCache: Record<number, number> = {};

	getUserTid(season: number) {
		let userTid = this.userTidCache[season];
		if (userTid === undefined) {
			userTid = g.get("userTid", season);
			this.userTidCache[season] = userTid;
		}

		return userTid;
	}

	check(game: Game) {
		const cached = this.cache[game.gid];
		if (cached !== undefined) {
			return cached;
		}

		const userTid = this.getUserTid(game.season);

		const value =
			game.teams[0].tid === userTid || game.teams[1].tid === userTid;
		this.cache[game.gid] = value;

		return value;
	}
}

const deleteOldBoxScores = async () => {
	const saveOldBoxScores = g.get("saveOldBoxScores");
	if (
		saveOldBoxScores.pastSeasons === "all" &&
		saveOldBoxScores.pastSeasonsType === "all"
	) {
		// Not deleting anything
	} else {
		// Extra flush before reading games from IndexedDB, in case there is a game in memory with an added/deleted note
		await idb.cache.flush(["games"]);

		// readwrite index is slow here in Firefox unless we iterate using openKeyCursor, but that means it's difficult to apply complex logic to deciding when to delete a game. So iterate with full objects in a readonly cursor, and save the deleting for later (happens at the end of phase change, so very soon) because just deleting a bunch of games by their primary key is fast (well, kind of... if you have like 100k games or something it's fairly slow, but that shouldn't happen unless the user does something weird).
		const gameIndex = idb.league.transaction("games").store.index("season");

		let range;
		if (
			saveOldBoxScores.pastSeasonsType === "all" &&
			saveOldBoxScores.pastSeasons !== "all" &&
			saveOldBoxScores.pastSeasons > 0
		) {
			// If we're saving all box scores in the past N seasons, we can use an IDBKeyRange to avoid event looking at those box scores
			range = IDBKeyRange.upperBound(
				g.get("season") - saveOldBoxScores.pastSeasons,
				true,
			);
		}

		// For performance, not sure how much it actually matters
		const gameHasYourTeamCache = new GameHasYourTeamCache();

		const saveIfMeetsConditions = (
			type: Exclude<keyof typeof saveOldBoxScores, "pastSeasons">,
			game: Game,
		) => {
			return (
				saveOldBoxScores[type] === "all" ||
				(saveOldBoxScores[type] === "your" && gameHasYourTeamCache.check(game))
			);
		};

		for await (const { value: game } of gameIndex.iterate(range)) {
			if (saveIfMeetsConditions("pastSeasonsType", game)) {
				if (
					saveOldBoxScores.pastSeasons === "all" ||
					game.season >= g.get("season") - saveOldBoxScores.pastSeasons
				) {
					continue;
				}
			}
			if (saveIfMeetsConditions("note", game)) {
				if (game.noteBool) {
					continue;
				}
			}
			if (saveIfMeetsConditions("playoffs", game)) {
				if (game.playoffs) {
					continue;
				}
			}
			if (saveIfMeetsConditions("finals", game)) {
				if (game.finals) {
					continue;
				}
			}
			if (saveIfMeetsConditions("playerFeat", game)) {
				const userTid = gameHasYourTeamCache.getUserTid(game.season);
				if (
					game.teams.some(
						(t) =>
							t.playerFeat &&
							(saveOldBoxScores.playerFeat === "all" || t.tid === userTid),
					)
				) {
					continue;
				}
			}
			if (saveIfMeetsConditions("clutchPlays", game)) {
				if (game.clutchPlays && game.clutchPlays.length > 0) {
					continue;
				}
			}
			if (saveIfMeetsConditions("allStar", game)) {
				if (isAllStarGame(game.teams[0].tid, game.teams[1].tid)) {
					continue;
				}
			}

			// If we made it this far, game is not to be saved
			await idb.cache.games.delete(game.gid);
		}
	}
};

const placedSlate = (
	locked: {
		seriesId: string;
		homeTid: number;
		awayTid: number;
		week?: number;
	}[],
) => {
	const ranked = [
		...locked.filter(
			(contract) =>
				!contract.seriesId.startsWith("slate-") &&
				contract.week !== undefined &&
				contract.week >= 1 &&
				contract.week <= 13,
		),
		...locked.filter((contract) => /^slate-\d+$/.test(contract.seriesId)),
		...locked.filter((contract) => contract.seriesId.endsWith("-open")),
	];
	const used = new Set<string>();
	const dated: { homeTid: number; awayTid: number; day: number }[] = [];
	for (const game of ranked) {
		if (game.week === undefined || game.week < 1 || game.week > 13) {
			continue;
		}
		const homeKey = `${game.homeTid}-${game.week}`;
		const awayKey = `${game.awayTid}-${game.week}`;
		if (used.has(homeKey) || used.has(awayKey)) {
			continue;
		}
		used.add(homeKey);
		used.add(awayKey);
		dated.push({
			homeTid: game.homeTid,
			awayTid: game.awayTid,
			day: game.week,
		});
	}
	return dated;
};

const fillShortfalls = (
	dated: { homeTid: number; awayTid: number; day: number }[],
	teamIds: readonly number[],
) => {
	const gamesOf = (tid: number) =>
		dated.filter((game) => game.homeTid === tid || game.awayTid === tid).length;
	const busy = (tid: number, day: number) =>
		dated.some(
			(game) =>
				game.day === day && (game.homeTid === tid || game.awayTid === tid),
		);
	const paired = (left: number, right: number) =>
		dated.some(
			(game) => pairKey(game.homeTid, game.awayTid) === pairKey(left, right),
		);
	const openDay = (left: number, right: number) =>
		Array.from({ length: 13 }, (_, index) => index + 1).find(
			(day) => !busy(left, day) && !busy(right, day),
		);
	for (const tid of teamIds) {
		while (gamesOf(tid) < 12) {
			const foe = teamIds.find((other) => {
				if (other === tid || gamesOf(other) >= 12 || paired(tid, other)) {
					return false;
				}
				return openDay(tid, other) !== undefined;
			});
			if (foe === undefined) {
				break;
			}
			const day = openDay(tid, foe);
			if (day === undefined) {
				break;
			}
			dated.push({ homeTid: tid, awayTid: foe, day });
		}
	}
	return dated;
};

const newPhaseRegularSeason = async (
	conditions: Conditions,
): Promise<PhaseReturn> => {
	if (g.get("collegiateMode")) {
		await postCollegiateAnnual(g.get("season"));
	}

	const teams = await team.getFormattedAll({
		attrs: ["tid", "region"],
		seasonAttrs: ["cid", "did", "abbrev"],
		season: g.get("season"),
		active: true,
	});

	if (g.get("collegiateMode") && isSport("football")) {
		await season.settleUnansweredWeekZero();
		const abbrev = new Map(
			teams.map((row) => [row.tid, row.seasonAttrs.abbrev ?? ""]),
		);
		const locked = (await idb.cache.oocContracts.getAll()).filter(
			(contract) =>
				contract.season === g.get("season") && contract.cancelled !== true,
		);
		const neutral = new Set(
			locked
				.filter(
					(contract) => contract.site === "neutral" && contract.week !== 0,
				)
				.map((contract) => pairKey(contract.homeTid, contract.awayTid)),
		);
		const weekZero = locked.filter(
			(contract) =>
				contract.week === 0 && contract.inviteResponse !== "offered",
		);
		const slate = locked.filter((contract) =>
			contract.seriesId.startsWith("slate-"),
		);
		const dated = await (async () => {
			if (slate.length > 0) {
				return fillShortfalls(
					placedSlate(locked),
					teams.map((row) => row.tid),
				);
			}
			const meetings = await loadRecentConferenceMeetings(g.get("season"));
			const matchups = season.newSchedule(
				teams,
				undefined,
				locked.filter((contract) => !contract.seriesId.startsWith("slate-")),
				meetings,
			);
			const flexKeys = flexKeysFor(matchups);
			return season.addDaysToSchedule(
				matchups.map(([homeTid, awayTid]) => ({
					homeTid,
					awayTid,
					...(flexKeys.has(pairKey(homeTid, awayTid)) ? { flex: true } : {}),
				})),
			);
		})();
		const pins = new Map(
			locked.flatMap((contract) =>
				contract.week !== undefined && contract.week >= 1 && contract.week <= 13
					? [
							[
								pairKey(contract.homeTid, contract.awayTid),
								contract.week,
							] as const,
						]
					: [],
			),
		);
		for (const game of dated) {
			const week = pins.get(pairKey(game.homeTid, game.awayTid));
			if (week === undefined || game.day === week) {
				continue;
			}
			const blocking = dated.filter(
				(other) =>
					other !== game &&
					other.day === week &&
					(other.homeTid === game.homeTid ||
						other.awayTid === game.homeTid ||
						other.homeTid === game.awayTid ||
						other.awayTid === game.awayTid),
			);
			if (
				blocking.some((other) =>
					pins.has(pairKey(other.homeTid, other.awayTid)),
				)
			) {
				continue;
			}
			const previous = game.day;
			const clash = blocking.some((other) =>
				dated.some(
					(candidate) =>
						candidate !== other &&
						candidate !== game &&
						candidate.day === previous &&
						(candidate.homeTid === other.homeTid ||
							candidate.awayTid === other.homeTid ||
							candidate.homeTid === other.awayTid ||
							candidate.awayTid === other.awayTid),
				),
			);
			if (clash) {
				continue;
			}
			game.day = week;
			for (const other of blocking) {
				other.day = previous;
			}
		}
		const shift = weekZero.length > 0 ? 1 : 0;
		await season.setSchedule([
			...weekZero.map((contract) => ({
				homeTid: contract.homeTid,
				awayTid: contract.awayTid,
				day: 1,
				...(contract.site === "neutral" ? { neutralSite: true } : {}),
				...(contract.eventName ? { eventName: contract.eventName } : {}),
			})),
			...dated.map((game) => ({
				homeTid: game.homeTid,
				awayTid: game.awayTid,
				day: game.day + shift,
				neutralSite:
					neutral.has(pairKey(game.homeTid, game.awayTid)) ||
					isNeutralConferencePair(
						abbrev.get(game.homeTid) ?? "",
						abbrev.get(game.awayTid) ?? "",
					),
				...("flex" in game && game.flex ? { flex: true } : {}),
			})),
		]);
	} else {
		await season.setSchedule(season.newSchedule(teams));
	}

	await deleteOldBoxScores();

	// Without this, then there is a race condition creating it on demand in addGame, and some of the first day's games are lost
	await idb.cache.headToHeads.put({
		season: g.get("season"),
		regularSeason: {},
		playoffs: {},
	});

	if (!local.autoPlayUntil) {
		if (g.get("season") > g.get("startingSeason") && Math.random() < 0.1) {
			// Not awaited, because nothing depends on it, and if the tab closed before responding, the error would abort this phase change after its work is done but before finalize sets the phase
			toUIWithoutWaiting("requestPersistentStorage", [], conditions);
		} else {
			const naggedMailingList =
				(await getMetaAttribute("naggedMailingList")) ?? 0;
			if (
				!local.mailingList &&
				g.get("season") === g.get("startingSeason") + 3 &&
				g.get("lid") > 3 &&
				(naggedMailingList === 0 ||
					(naggedMailingList === 1 && Math.random() < 0.01))
			) {
				await putMetaAttribute("naggedMailingList", naggedMailingList + 1);
				logEvent({
					extraClass: "",
					persistent: true,
					saveToDb: false,
					text: `<b>Mailing List</b><br>If you'd like to receive a quarterly email containing the latest news about ${GAME_NAME}, <a href="https://landing.mailerlite.com/webforms/landing/z7d2z9" target="_blank">subscribe to our newsletter here</a>.`,
					type: "info",
				});
			} else {
				const nagged = await getMetaAttribute("nagged");

				if (
					g.get("season") === g.get("startingSeason") + 3 &&
					g.get("lid") > 3 &&
					(nagged === 0 || nagged === undefined)
				) {
					await putMetaAttribute("nagged", 1);
					await idb.cache.messages.add({
						read: false,
						from: "The Commissioner",
						year: g.get("season"),
						text: `<p>Hi. Sorry to bother you, but I noticed that you've been playing this game a bit. Hopefully that means you like it. Either way, I would really appreciate some feedback to help me make it better. <a href="mailto:${EMAIL_ADDRESS}">Send an email</a> (${EMAIL_ADDRESS}) or join the discussion on <a href="http://www.reddit.com/r/${SUBREDDIT_NAME}/">Reddit</a> or <a href="https://zengm.com/discord/">Discord</a>.</p>`,
					});
				} else if (nagged !== undefined) {
					if (
						(nagged === 1 && Math.random() < 0.125) ||
						(nagged >= 2 && Math.random() < 0.0125)
					) {
						await putMetaAttribute("nagged", 2);
						await idb.cache.messages.add({
							read: false,
							from: "The Commissioner",
							year: g.get("season"),
							text: `<p>Hi. Sorry to bother you again, but if you like the game, please share it with your friends! Also:</p><p><a href="https://twitter.com/${TWITTER_HANDLE}">Follow ${GAME_NAME} on Twitter</a></p><p><a href="https://www.facebook.com/${FACEBOOK_USERNAME}">Like ${GAME_NAME} on Facebook</a></p><p><a href="http://www.reddit.com/r/${SUBREDDIT_NAME}/">Discuss ${GAME_NAME} on Reddit</a></p><p><a href="https://zengm.com/discord/">Chat with ${GAME_NAME} players and devs on Discord</a></p><p>The more people that play ${GAME_NAME}, the more motivation I have to continue improving it. So it is in your best interest to help me promote the game! If you have any other ideas, please <a href="mailto:${EMAIL_ADDRESS}">email me</a>.</p>`,
						});
					} else if (
						__SPORT === "basketball" &&
						nagged >= 2 &&
						nagged <= 3 &&
						Math.random() < 0.5
					) {
						// Skipping 3, obsolete
						await putMetaAttribute("nagged", 4);
						await idb.cache.messages.add({
							read: false,
							from: "The Commissioner",
							year: g.get("season"),
							text: '<p>Want to try multiplayer Basketball GM? Some intrepid souls have banded together to form online multiplayer leagues, and <a href="https://www.reddit.com/r/BasketballGM/wiki/basketball_gm_multiplayer_league_list">you can find a user-made list of them here</a>.</p>',
						});
					}
				}
			}
		}
	}

	let redirect;
	if (g.get("season") > g.get("startingSeason")) {
		redirect = {
			url: helpers.leagueUrl(["season_preview"]),
			text: "View season preview",
		};
	}

	return {
		redirect,
		updateEvents: ["playerMovement"],
	};
};

export default newPhaseRegularSeason;
