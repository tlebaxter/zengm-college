import {
	BOWL_BID_HYPE,
	getCfpRotation,
	officialBowlName,
	type CfpBowlId,
} from "../../../common/collegiateBowls2026.ts";
import {
	applyCfpUserPick,
	assignCfpBowlPaths,
	bracketBoardOutcome,
	buildSelectionCards,
	cfpSiteById,
	firstRoundOpponentSeed,
	type CfpSeed,
	type SelectionCardRef,
} from "../../../common/collegiateCfp.ts";
import { COLLEGIATE_GEO_MAP } from "../../../common/collegeTeamGeo.ts";
import { COLLEGIATE_LOGO_MAP } from "../../../common/collegeTeamLogos.ts";
import { COLLEGIATE_CONFERENCE_LOGOS } from "../../../common/collegeNameAliases.ts";
import type {
	BowlSelectionState,
	Conditions,
	FcsSelectionState,
	PlayoffSeries,
} from "../../../common/types.ts";
import { idb } from "../../db/index.ts";
import {
	g,
	helpers,
	logEvent,
	toUI,
	updatePlayMenu,
} from "../../util/index.ts";
import { initUILocalGames } from "../../util/initUILocalGames.ts";
import {
	alreadySettled,
	markSettled,
	settleParticipation,
} from "./postseasonMoney.ts";

const CFP_BOWL_IDS: readonly CfpBowlId[] = [
	"sugar",
	"fiesta",
	"peach",
	"rose",
	"orange",
	"cotton",
];

const isCfpBowlId = (id: string): id is CfpBowlId =>
	CFP_BOWL_IDS.some((bowlId) => bowlId === id);

const loadSeries = async () => {
	const playoffSeries = await idb.cache.playoffSeries.get(g.get("season"));
	if (!playoffSeries?.selection) {
		throw new Error("Bowl selection is not available");
	}
	return playoffSeries;
};

const selectionCards = (
	playoffSeries: PlayoffSeries,
	selection: BowlSelectionState,
) =>
	buildSelectionCards({
		seedCount: selection.seeds.length,
		bowlCount: playoffSeries.bowls?.length ?? 0,
		hasLeftOut: selection.leftOutTids.length > 0,
	});

const teamLink = (tid: number) => {
	const info = g.get("teamInfoCache")[tid];
	const name = info?.name ?? `Team ${tid}`;
	const abbrev = info?.abbrev ?? "TEAM";
	return `<a href="${helpers.leagueUrl([
		"roster",
		`${abbrev}_${tid}`,
		g.get("season"),
	])}">${name}</a>`;
};

const teamName = (tid: number) =>
	g.get("teamInfoCache")[tid]?.name ?? `Team ${tid}`;

const recordText = async (tid: number) => {
	const teamSeason = await idb.cache.teamSeasons.indexGet(
		"teamSeasonsBySeasonTid",
		[g.get("season"), tid],
	);
	if (!teamSeason) {
		return "";
	}
	const tied = teamSeason.tied > 0 ? `-${teamSeason.tied}` : "";
	return ` (${teamSeason.won}-${teamSeason.lost}${tied})`;
};

const autoBidText = (autoBid: "p4" | "g6" | "atLarge") => {
	if (autoBid === "p4") {
		return "an automatic bid as conference champion";
	}
	if (autoBid === "g6") {
		return "the Group of Six bid";
	}
	return "an at-large bid";
};

const money = (amount: number) => helpers.formatCurrency(amount / 1000, "M");

const cardInvolvesUser = (
	card: SelectionCardRef,
	selection: BowlSelectionState,
	playoffSeries: PlayoffSeries,
	userTid: number,
) => {
	if (card.kind === "seed") {
		return (
			selection.seeds.find((seed) => seed.seed === card.seed)?.tid === userTid
		);
	}
	if (card.kind === "path") {
		return (
			selection.seeds.find((seed) => seed.seed === card.seed)?.tid === userTid
		);
	}
	if (card.kind === "bowl") {
		const bowl = playoffSeries.bowls?.[card.bowlIndex];
		return bowl?.home.tid === userTid || bowl?.away.tid === userTid;
	}
	return selection.leftOutTids.includes(userTid);
};

const describeCard = async (
	card: SelectionCardRef,
	selection: BowlSelectionState,
	playoffSeries: PlayoffSeries,
) => {
	if (card.kind === "seed") {
		const seed = selection.seeds.find((team) => team.seed === card.seed);
		if (!seed) {
			return { text: "", tids: [] as number[] };
		}
		const record = await recordText(seed.tid);
		const bid = autoBidText(seed.autoBid);
		const opponent = firstRoundOpponentSeed(card.seed);
		const opponentTeam = opponent
			? selection.seeds.find((team) => team.seed === opponent.opponentSeed)
			: undefined;
		let text: string;
		if (!opponent || !opponentTeam) {
			text = `${teamLink(seed.tid)}${record} is the No. ${card.seed} seed with ${bid}. They have a first-round bye and will host the second round on campus.`;
		} else if (opponent.hosts) {
			text = `${teamLink(seed.tid)}${record} is the No. ${card.seed} seed with ${bid} and will host ${teamLink(opponentTeam.tid)} in the first round on campus.`;
		} else {
			text = `${teamLink(seed.tid)}${record} is the No. ${card.seed} seed with ${bid} and will play at No. ${opponent.opponentSeed} ${teamLink(opponentTeam.tid)} in the first round.`;
		}
		return { text, tids: [seed.tid] };
	}

	if (card.kind === "path") {
		const seed = selection.seeds.find((team) => team.seed === card.seed);
		if (!seed) {
			return { text: "", tids: [] as number[] };
		}
		const quarterfinalId = selection.quarterfinalBySeed[card.seed - 1] ?? "";
		const site = cfpSiteById(g.get("season"), quarterfinalId, "quarterfinal");
		const bowlName = site?.name ?? "a quarterfinal";
		let text = `The No. ${card.seed} seed ${teamLink(seed.tid)} will play in the ${bowlName}${site ? ` in ${site.city} on ${site.dateLabel}` : ""}.`;
		if (card.seed === 1 && selection.semifinalForSeed1) {
			const semifinal = cfpSiteById(
				g.get("season"),
				selection.semifinalForSeed1,
				"semifinal",
			);
			if (semifinal) {
				text += ` Their semifinal is the ${semifinal.name} in ${semifinal.city} on ${semifinal.dateLabel}.`;
			}
		}
		return { text, tids: [seed.tid] };
	}

	if (card.kind === "bowl") {
		const bowl = playoffSeries.bowls?.[card.bowlIndex];
		if (!bowl) {
			return { text: "", tids: [] as number[] };
		}
		const payout =
			bowl.payout !== undefined
				? ` Each team receives ${money(bowl.payout)}.`
				: "";
		const place = [bowl.city, bowl.dateLabel].filter(Boolean).join(" on ");
		const name = officialBowlName(bowl.bowlId, bowl.name);
		const text = `${teamLink(bowl.home.tid)} will play ${teamLink(bowl.away.tid)} in the ${name}${place ? ` in ${place}` : ""}.${payout}`;
		return { text, tids: [bowl.home.tid, bowl.away.tid] };
	}

	const texts = selection.leftOutTids.map(
		(tid) => `${teamLink(tid)} did not receive a bowl bid.`,
	);
	return {
		text: texts.join(" "),
		tids: selection.leftOutTids,
		separate: selection.leftOutTids.map((tid) => ({
			text: `${teamLink(tid)} did not receive a bowl bid.`,
			tids: [tid],
		})),
	};
};

const logCards = async (
	playoffSeries: PlayoffSeries,
	conditions: Conditions | undefined,
) => {
	const selection = playoffSeries.selection;
	if (!selection) {
		return;
	}
	const cards = selectionCards(playoffSeries, selection);
	const userTid = g.get("userTid");
	while (selection.loggedThrough < selection.cursor) {
		const card = cards[selection.loggedThrough];
		selection.loggedThrough += 1;
		if (!card) {
			continue;
		}
		const described = await describeCard(card, selection, playoffSeries);
		const entries =
			described.separate ??
			(described.text ? [{ text: described.text, tids: described.tids }] : []);
		for (const entry of entries) {
			if (!entry.text || entry.tids.length === 0) {
				continue;
			}
			await logEvent(
				{
					type: "playoffs",
					text: entry.text,
					tids: entry.tids,
					showNotification: entry.tids.includes(userTid),
					score: 0,
				},
				conditions,
			);
		}
	}
};

export const addPostseasonRevenue = async (tid: number, amount: number) => {
	const teamSeason = await idb.cache.teamSeasons.indexGet(
		"teamSeasonsBySeasonTid",
		[g.get("season"), tid],
	);
	if (!teamSeason) {
		return;
	}
	teamSeason.cash += amount;
	teamSeason.revenues.bowl = (teamSeason.revenues.bowl ?? 0) + amount;
	await idb.cache.teamSeasons.put(teamSeason);
};

const applySelectionPayouts = async (playoffSeries: PlayoffSeries) => {
	const selection = playoffSeries.selection;
	if (!selection || selection.payoutsApplied) {
		return;
	}
	const seedTids = new Set(selection.seeds.map((seed) => seed.tid));
	for (const bowl of playoffSeries.bowls ?? []) {
		if (bowl.payout === undefined) {
			continue;
		}
		for (const tid of [bowl.home.tid, bowl.away.tid]) {
			const teamSeason = await idb.cache.teamSeasons.indexGet(
				"teamSeasonsBySeasonTid",
				[g.get("season"), tid],
			);
			if (!teamSeason) {
				continue;
			}
			if (!teamSeason.bowlName) {
				teamSeason.bowlName = officialBowlName(bowl.bowlId, bowl.name);
				teamSeason.hype = helpers.bound(teamSeason.hype + BOWL_BID_HYPE, 0, 1);
				await idb.cache.teamSeasons.put(teamSeason);
			}
			await settleParticipation(tid, "bowl", bowl.payout);
		}
	}
	for (const seed of selection.seeds) {
		if (alreadySettled(selection, seed.tid, "bid")) {
			continue;
		}
		await settleParticipation(seed.tid, "bid");
		markSettled(selection, seed.tid, "bid");
	}
	const firstRoundTids = new Set<number>();
	for (const game of [
		...(playoffSeries.series[0] ?? []),
		...(playoffSeries.extraSeries?.[0] ?? []),
	]) {
		if (seedTids.has(game.home.tid)) {
			firstRoundTids.add(game.home.tid);
		}
		if (game.away && seedTids.has(game.away.tid)) {
			firstRoundTids.add(game.away.tid);
		}
	}
	for (const tid of firstRoundTids) {
		if (alreadySettled(selection, tid, "first")) {
			continue;
		}
		await settleParticipation(tid, "first");
		markSettled(selection, tid, "first");
	}
	selection.payoutsApplied = true;
};

const fieldFromSelection = (selection: BowlSelectionState): CfpSeed[] =>
	selection.seeds.map((seed) => {
		const region = g.get("teamInfoCache")[seed.tid]?.region ?? "";
		const geo = COLLEGIATE_GEO_MAP[region];
		return {
			tid: seed.tid,
			cid: seed.cid,
			region,
			conference: "",
			won: 0,
			lost: 0,
			tied: 0,
			seed: seed.seed,
			autoBid: seed.autoBid,
			lat: geo?.lat ?? 0,
			lon: geo?.lon ?? 0,
		};
	});

const fillOpenPaths = (playoffSeries: PlayoffSeries) => {
	const selection = playoffSeries.selection;
	if (!selection) {
		return;
	}
	const open =
		selection.quarterfinalBySeed.some((id) => id === "") ||
		selection.semifinalForSeed1 === "";
	if (!open) {
		selection.awaitingSeed = undefined;
		return;
	}
	const paths = assignCfpBowlPaths(
		fieldFromSelection(selection),
		g.get("season"),
	);
	selection.quarterfinalBySeed = paths.quarterfinalBySeed;
	selection.semifinalForSeed1 = paths.semifinalForSeed1;
	selection.semifinalOther = paths.semifinalOther;
	selection.awaitingSeed = undefined;
};

const awaitingPick = (playoffSeries: PlayoffSeries) => {
	const selection = playoffSeries.selection;
	if (!selection || selection.done) {
		return false;
	}
	const card = selectionCards(playoffSeries, selection)[selection.cursor];
	return (
		card?.kind === "path" &&
		(selection.quarterfinalBySeed[card.seed - 1] ?? "") === ""
	);
};

export const finishSelectionShow = async (conditions?: Conditions) => {
	const playoffSeries = await loadSeries();
	const selection = playoffSeries.selection;
	if (!selection || selection.done) {
		return;
	}
	fillOpenPaths(playoffSeries);
	selection.cursor = selectionCards(playoffSeries, selection).length;
	await logCards(playoffSeries, conditions);
	await applySelectionPayouts(playoffSeries);
	selection.done = true;
	await idb.cache.playoffSeries.put(playoffSeries);
};

const refresh = async (conditions: Conditions) => {
	await updatePlayMenu();
	await toUI("realtimeUpdate", [["playoffs"]], conditions);
	// Same guard as updatePlayMenu: selection tests have no games database.
	if (__NODE_ENV === "test") {
		return;
	}
	await initUILocalGames();
};

const loadFcsSeries = async () => {
	const playoffSeries = await idb.cache.playoffSeries.get(g.get("season"));
	if (!playoffSeries?.fcsSelection) {
		throw new Error("FCS selection is not available");
	}
	return playoffSeries;
};

const fcsRevealOrder = (selection: FcsSelectionState) =>
	[...selection.seeds].sort((a, b) => b.seed - a.seed);

const logFcsCards = async (
	playoffSeries: PlayoffSeries,
	conditions: Conditions | undefined,
) => {
	const selection = playoffSeries.fcsSelection;
	if (!selection) {
		return;
	}
	const order = fcsRevealOrder(selection);
	const userTid = g.get("userTid");
	while (selection.loggedThrough < selection.cursor) {
		const seed = order[selection.loggedThrough];
		selection.loggedThrough += 1;
		if (!seed) {
			continue;
		}
		const record = await recordText(seed.tid);
		const opponent = firstRoundOpponentSeed(seed.seed);
		const opponentTeam = opponent
			? selection.seeds.find((team) => team.seed === opponent.opponentSeed)
			: undefined;
		let text: string;
		if (!opponent || !opponentTeam) {
			text = `${teamLink(seed.tid)}${record} is the No. ${seed.seed} seed in the FCS playoffs. They have a first-round bye and will host the second round on campus.`;
		} else if (opponent.hosts) {
			text = `${teamLink(seed.tid)}${record} is the No. ${seed.seed} seed in the FCS playoffs and will host ${teamLink(opponentTeam.tid)} in the first round on campus.`;
		} else {
			text = `${teamLink(seed.tid)}${record} is the No. ${seed.seed} seed in the FCS playoffs and will play at No. ${opponent.opponentSeed} ${teamLink(opponentTeam.tid)} in the first round.`;
		}
		await logEvent(
			{
				type: "playoffs",
				text,
				tids: [seed.tid],
				showNotification: seed.tid === userTid,
				score: 0,
			},
			conditions,
		);
	}
};

export const finishFcsSelectionShow = async (conditions?: Conditions) => {
	const playoffSeries = await idb.cache.playoffSeries.get(g.get("season"));
	const selection = playoffSeries?.fcsSelection;
	if (!playoffSeries || !selection || selection.done) {
		return;
	}
	selection.cursor = fcsRevealOrder(selection).length;
	await logFcsCards(playoffSeries, conditions);
	selection.done = true;
	await idb.cache.playoffSeries.put(playoffSeries);
};

const advanceFcsSelection = async (conditions: Conditions) => {
	const playoffSeries = await loadFcsSeries();
	const selection = playoffSeries.fcsSelection;
	if (!selection || selection.done) {
		return false;
	}
	const order = fcsRevealOrder(selection);
	selection.cursor = Math.min(selection.cursor + 1, order.length);
	await logFcsCards(playoffSeries, conditions);
	const finished = selection.cursor >= order.length;
	if (finished) {
		selection.done = true;
	}
	await idb.cache.playoffSeries.put(playoffSeries);
	await refresh(conditions);
	return finished;
};

export const advanceBowlSelection = async (
	conditions: Conditions,
	subdivision: "fbs" | "fcs" = "fbs",
) => {
	if (subdivision === "fcs") {
		return advanceFcsSelection(conditions);
	}
	const playoffSeries = await loadSeries();
	const selection = playoffSeries.selection;
	if (!selection || selection.done || awaitingPick(playoffSeries)) {
		return;
	}
	const cards = selectionCards(playoffSeries, selection);
	selection.cursor = Math.min(selection.cursor + 1, cards.length);
	await logCards(playoffSeries, conditions);
	const finished = selection.cursor >= cards.length;
	if (finished) {
		await applySelectionPayouts(playoffSeries);
		selection.done = true;
	}
	await idb.cache.playoffSeries.put(playoffSeries);
	await refresh(conditions);
	return finished;
};

export const skipBowlSelection = async (
	conditions: Conditions,
	subdivision: "fbs" | "fcs" = "fbs",
) => {
	if (subdivision === "fcs") {
		await finishFcsSelectionShow(conditions);
	} else {
		await finishSelectionShow(conditions);
	}
	await refresh(conditions);
};

export const pickCfpBowlPath = async (
	pick: { quarterfinalId: string; semifinalId?: string },
	conditions: Conditions,
) => {
	if (!isCfpBowlId(pick.quarterfinalId)) {
		throw new Error("Unknown quarterfinal bowl");
	}
	if (pick.semifinalId !== undefined && !isCfpBowlId(pick.semifinalId)) {
		throw new Error("Unknown semifinal bowl");
	}
	const playoffSeries = await loadSeries();
	const selection = playoffSeries.selection;
	if (!selection || !awaitingPick(playoffSeries) || !selection.awaitingSeed) {
		return;
	}
	const paths = applyCfpUserPick(
		fieldFromSelection(selection),
		g.get("season"),
		{
			quarterfinalBySeed: selection.quarterfinalBySeed,
			semifinalForSeed1: selection.semifinalForSeed1,
			semifinalOther: selection.semifinalOther,
			awaitingSeed: selection.awaitingSeed,
		},
		{
			seed: selection.awaitingSeed,
			quarterfinalId: pick.quarterfinalId,
			semifinalId: pick.semifinalId,
		},
	);
	selection.quarterfinalBySeed = paths.quarterfinalBySeed;
	selection.semifinalForSeed1 = paths.semifinalForSeed1;
	selection.semifinalOther = paths.semifinalOther;
	selection.awaitingSeed = paths.awaitingSeed;
	selection.cursor += 1;
	await logCards(playoffSeries, conditions);
	await idb.cache.playoffSeries.put(playoffSeries);
	await refresh(conditions);
};

export type SelectionShowCard = {
	title: string;
	body: string;
	userTeam: boolean;
};

export type SelectionShowTeam = {
	tid: number;
	seed: number;
	region: string;
	name: string;
	imgURL?: string;
	color: string;
	won: number;
	lost: number;
	tied: number;
	conference: string;
	conferenceLogo?: string;
	userTeam: boolean;
};

export type SelectionShowSite = {
	bowlId: string;
	name: string;
	city: string;
	dateLabel: string;
};

export type SelectionShowStep =
	| { kind: "seed"; team: SelectionShowTeam }
	| ({ kind: "path"; seed: 1 | 2 | 3 | 4 } & SelectionShowSite & {
				semifinal?: SelectionShowSite;
				otherSemifinal?: SelectionShowSite;
			})
	| {
			kind: "bowl";
			bowlId?: string;
			name: string;
			city?: string;
			dateLabel?: string;
			home: SelectionShowTeam;
			away: SelectionShowTeam;
			userTeam: boolean;
	  }
	| { kind: "leftOut"; teams: SelectionShowTeam[] };

export type SelectionShowBowlSlot = {
	bowlId?: string;
	name: string;
	city?: string;
	dateLabel?: string;
	done?: boolean;
	homeScore?: number;
	awayScore?: number;
	home?: SelectionShowTeam;
	away?: SelectionShowTeam;
};

const selectionTeam = async (
	tid: number,
	seed: number,
	userTid: number,
	season = g.get("season"),
): Promise<SelectionShowTeam> => {
	const info = g.get("teamInfoCache")[tid];
	const teamSeason = await idb.cache.teamSeasons.indexGet(
		"teamSeasonsBySeasonTid",
		[season, tid],
	);
	const region = teamSeason?.region || info?.region || `Team ${tid}`;
	const conference =
		g.get("confs", season).find((conf) => conf.cid === teamSeason?.cid)?.name ??
		"";
	const imgURL =
		teamSeason?.imgURLSmall ||
		teamSeason?.imgURL ||
		info?.imgURLSmall ||
		info?.imgURL ||
		COLLEGIATE_LOGO_MAP[region];
	const conferenceLogo = COLLEGIATE_CONFERENCE_LOGOS[conference];
	return {
		tid,
		seed,
		region,
		name: teamSeason?.name || info?.name || "",
		color: teamSeason?.colors?.[0] ?? "#0C2340",
		won: teamSeason?.won ?? 0,
		lost: teamSeason?.lost ?? 0,
		tied: teamSeason?.tied ?? 0,
		conference,
		userTeam: tid === userTid,
		...(imgURL ? { imgURL } : {}),
		...(conferenceLogo ? { conferenceLogo } : {}),
	};
};

const siteOf = (
	season: number,
	id: string,
	round: "quarterfinal" | "semifinal",
): SelectionShowSite | undefined => {
	const site = cfpSiteById(season, id, round);
	if (!site) {
		return undefined;
	}
	return {
		bowlId: site.id,
		name: site.name,
		city: site.city,
		dateLabel: site.dateLabel,
	};
};

const seriesForSeeds = (
	playoffSeries: PlayoffSeries,
	tids: ReadonlySet<number>,
) => {
	const matches = (series: PlayoffSeries["series"] | undefined) =>
		(series ?? []).some((round) =>
			round.some(
				(game) =>
					tids.has(game.home.tid) ||
					(game.away !== undefined && tids.has(game.away.tid)),
			),
		);
	if (matches(playoffSeries.series)) {
		return playoffSeries.series;
	}
	if (playoffSeries.extraSeries && matches(playoffSeries.extraSeries)) {
		return playoffSeries.extraSeries;
	}
	return playoffSeries.series;
};

const outcomeForSeeds = (
	playoffSeries: PlayoffSeries,
	tids: readonly number[],
) => bracketBoardOutcome(seriesForSeeds(playoffSeries, new Set(tids)));

export const getSelectionShow = async (playoffSeries: PlayoffSeries) => {
	const selection = playoffSeries.selection;
	if (!selection) {
		return undefined;
	}
	const cards = selectionCards(playoffSeries, selection);
	const userTid = g.get("userTid");
	const season = playoffSeries.season;
	const revealed: SelectionShowCard[] = [];
	const steps: SelectionShowStep[] = [];
	const revealedBowlTeams = new Map<
		number,
		{ home: SelectionShowTeam; away: SelectionShowTeam }
	>();
	for (const card of cards.slice(0, selection.cursor)) {
		const described = await describeCard(card, selection, playoffSeries);
		const userTeam = cardInvolvesUser(card, selection, playoffSeries, userTid);
		if (described.separate) {
			for (const entry of described.separate) {
				revealed.push({
					title: teamName(entry.tids[0] ?? -1),
					body: entry.text,
					userTeam: entry.tids.includes(userTid),
				});
			}
		} else if (described.text) {
			revealed.push({
				title:
					card.kind === "seed"
						? `No. ${card.seed} seed`
						: card.kind === "path"
							? `No. ${card.seed} bowl path`
							: card.kind === "bowl"
								? officialBowlName(
										playoffSeries.bowls?.[card.bowlIndex]?.bowlId,
										playoffSeries.bowls?.[card.bowlIndex]?.name ?? "Bowl",
									)
								: "Bowl bids",
				body: described.text,
				userTeam,
			});
		}
		if (card.kind === "seed") {
			const seed = selection.seeds.find((team) => team.seed === card.seed);
			if (seed) {
				steps.push({
					kind: "seed",
					team: await selectionTeam(seed.tid, seed.seed, userTid, season),
				});
			}
		} else if (card.kind === "path") {
			const quarterfinal = siteOf(
				season,
				selection.quarterfinalBySeed[card.seed - 1] ?? "",
				"quarterfinal",
			);
			if (quarterfinal) {
				const semifinal =
					card.seed === 1
						? siteOf(season, selection.semifinalForSeed1, "semifinal")
						: undefined;
				const otherSemifinal =
					card.seed === 1
						? siteOf(season, selection.semifinalOther, "semifinal")
						: undefined;
				steps.push({
					kind: "path",
					seed: card.seed,
					...quarterfinal,
					...(semifinal ? { semifinal } : {}),
					...(otherSemifinal ? { otherSemifinal } : {}),
				});
			}
		} else if (card.kind === "bowl") {
			const bowl = playoffSeries.bowls?.[card.bowlIndex];
			if (bowl) {
				const home = await selectionTeam(
					bowl.home.tid,
					bowl.home.seed,
					userTid,
					season,
				);
				const away = await selectionTeam(
					bowl.away.tid,
					bowl.away.seed,
					userTid,
					season,
				);
				revealedBowlTeams.set(card.bowlIndex, { home, away });
				steps.push({
					kind: "bowl",
					...(bowl.bowlId ? { bowlId: bowl.bowlId } : {}),
					name: officialBowlName(bowl.bowlId, bowl.name),
					...(bowl.city ? { city: bowl.city } : {}),
					...(bowl.dateLabel ? { dateLabel: bowl.dateLabel } : {}),
					home,
					away,
					userTeam,
				});
			}
		} else {
			steps.push({
				kind: "leftOut",
				teams: await Promise.all(
					selection.leftOutTids.map((tid) =>
						selectionTeam(tid, 0, userTid, season),
					),
				),
			});
		}
	}
	const bowlSlots: SelectionShowBowlSlot[] = (playoffSeries.bowls ?? []).map(
		(bowl, index) => {
			const teams = revealedBowlTeams.get(index);
			const homeScore = bowl.homeScore;
			const awayScore = bowl.awayScore;
			const finished =
				teams !== undefined &&
				bowl.done === true &&
				typeof homeScore === "number" &&
				typeof awayScore === "number";
			return {
				...(bowl.bowlId ? { bowlId: bowl.bowlId } : {}),
				name: officialBowlName(bowl.bowlId, bowl.name),
				...(bowl.city ? { city: bowl.city } : {}),
				...(bowl.dateLabel ? { dateLabel: bowl.dateLabel } : {}),
				...(finished ? { done: true, homeScore, awayScore } : {}),
				...(teams ? { home: teams.home, away: teams.away } : {}),
			};
		},
	);
	const rotation = getCfpRotation(season);
	const taken = new Set(selection.quarterfinalBySeed.filter((id) => id !== ""));
	const waiting = awaitingPick(playoffSeries);
	const outcome = outcomeForSeeds(
		playoffSeries,
		selection.seeds.map((seed) => seed.tid),
	);
	return {
		subdivision: "fbs" as const,
		kicker: "FBS PLAYOFFS",
		done: selection.done,
		awaitingPick: waiting,
		awaitingSeed: waiting ? selection.awaitingSeed : undefined,
		revealed,
		steps,
		bowlSlots,
		eliminatedSeeds: outcome.eliminatedSeeds,
		roundWinners: outcome.roundWinners,
		...(outcome.championSeed !== undefined
			? { championSeed: outcome.championSeed }
			: {}),
		championship: {
			city: rotation.championship.city,
			dateLabel: rotation.championship.dateLabel,
		},
		quarterfinalOptions: waiting
			? rotation.quarterfinals
					.filter((site) => !taken.has(site.id))
					.map((site) => ({
						id: site.id,
						name: site.name,
						city: site.city,
						dateLabel: site.dateLabel,
					}))
			: [],
		semifinalOptions:
			waiting && selection.awaitingSeed === 1
				? rotation.semifinals.map((site) => ({
						id: site.id,
						name: site.name,
						city: site.city,
						dateLabel: site.dateLabel,
					}))
				: [],
	};
};

export const getFcsSelectionShow = async (playoffSeries: PlayoffSeries) => {
	const selection = playoffSeries.fcsSelection;
	if (!selection) {
		return undefined;
	}
	const userTid = g.get("userTid");
	const season = playoffSeries.season;
	const order = fcsRevealOrder(selection);
	const steps: SelectionShowStep[] = [];
	const revealed: SelectionShowCard[] = [];
	for (const seed of order.slice(0, selection.cursor)) {
		const team = await selectionTeam(seed.tid, seed.seed, userTid, season);
		steps.push({ kind: "seed", team });
		const opponent = firstRoundOpponentSeed(seed.seed);
		revealed.push({
			title: `No. ${seed.seed} seed`,
			body: opponent
				? `${team.region} is the No. ${seed.seed} seed.`
				: `${team.region} is the No. ${seed.seed} seed and has a first-round bye.`,
			userTeam: seed.tid === userTid,
		});
	}
	const outcome = outcomeForSeeds(
		playoffSeries,
		selection.seeds.map((seed) => seed.tid),
	);
	return {
		subdivision: "fcs" as const,
		kicker: "FCS PLAYOFFS",
		done: selection.done,
		awaitingPick: false,
		awaitingSeed: undefined,
		revealed,
		steps,
		eliminatedSeeds: outcome.eliminatedSeeds,
		roundWinners: outcome.roundWinners,
		...(outcome.championSeed !== undefined
			? { championSeed: outcome.championSeed }
			: {}),
		championship: {
			city: "On campus",
			dateLabel: "",
		},
		quarterfinalOptions: [],
		semifinalOptions: [],
	};
};
