import {
	BOWL_BID_HYPE,
	CFP_FIELD_PAYOUT,
	getCfpRotation,
	type CfpBowlId,
} from "../../../common/collegiateBowls2026.ts";
import {
	applyCfpUserPick,
	assignCfpBowlPaths,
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
		const payout = money(CFP_FIELD_PAYOUT);
		const opponent = firstRoundOpponentSeed(card.seed);
		const opponentTeam = opponent
			? selection.seeds.find((team) => team.seed === opponent.opponentSeed)
			: undefined;
		let text: string;
		if (!opponent || !opponentTeam) {
			text = `${teamLink(seed.tid)}${record} is the No. ${card.seed} seed with ${bid}. They have a first-round bye and will host the second round on campus. The bid pays ${payout}.`;
		} else if (opponent.hosts) {
			text = `${teamLink(seed.tid)}${record} is the No. ${card.seed} seed with ${bid} and will host ${teamLink(opponentTeam.tid)} in the first round on campus. The bid pays ${payout}.`;
		} else {
			text = `${teamLink(seed.tid)}${record} is the No. ${card.seed} seed with ${bid} and will play at No. ${opponent.opponentSeed} ${teamLink(opponentTeam.tid)} in the first round. The bid pays ${payout}.`;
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
		const text = `${teamLink(bowl.home.tid)} will play ${teamLink(bowl.away.tid)} in the ${bowl.name}${place ? ` in ${place}` : ""}.${payout}`;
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
	teamSeason.revenues.nationalTv += amount;
	await idb.cache.teamSeasons.put(teamSeason);
};

const applySelectionPayouts = async (playoffSeries: PlayoffSeries) => {
	const selection = playoffSeries.selection;
	if (!selection || selection.payoutsApplied) {
		return;
	}
	for (const seed of selection.seeds) {
		await addPostseasonRevenue(seed.tid, CFP_FIELD_PAYOUT);
	}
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
			teamSeason.cash += bowl.payout;
			teamSeason.revenues.nationalTv += bowl.payout;
			if (!teamSeason.bowlName) {
				teamSeason.bowlName = bowl.name;
				teamSeason.hype = helpers.bound(teamSeason.hype + BOWL_BID_HYPE, 0, 1);
			}
			await idb.cache.teamSeasons.put(teamSeason);
		}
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
};

export const advanceBowlSelection = async (conditions: Conditions) => {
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

export const skipBowlSelection = async (conditions: Conditions) => {
	await finishSelectionShow(conditions);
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

const selectionTeam = async (
	tid: number,
	seed: number,
	userTid: number,
): Promise<SelectionShowTeam> => {
	const info = g.get("teamInfoCache")[tid];
	const teamSeason = await idb.cache.teamSeasons.indexGet(
		"teamSeasonsBySeasonTid",
		[g.get("season"), tid],
	);
	const region = teamSeason?.region || info?.region || `Team ${tid}`;
	const conference =
		g.get("confs").find((conf) => conf.cid === teamSeason?.cid)?.name ?? "";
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

export const getSelectionShow = async (playoffSeries: PlayoffSeries) => {
	const selection = playoffSeries.selection;
	if (!selection) {
		return undefined;
	}
	const cards = selectionCards(playoffSeries, selection);
	const userTid = g.get("userTid");
	const season = g.get("season");
	const revealed: SelectionShowCard[] = [];
	const steps: SelectionShowStep[] = [];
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
								? (playoffSeries.bowls?.[card.bowlIndex]?.name ?? "Bowl")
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
					team: await selectionTeam(seed.tid, seed.seed, userTid),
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
				steps.push({
					kind: "bowl",
					...(bowl.bowlId ? { bowlId: bowl.bowlId } : {}),
					name: bowl.name,
					...(bowl.city ? { city: bowl.city } : {}),
					...(bowl.dateLabel ? { dateLabel: bowl.dateLabel } : {}),
					home: await selectionTeam(bowl.home.tid, bowl.home.seed, userTid),
					away: await selectionTeam(bowl.away.tid, bowl.away.seed, userTid),
					userTeam,
				});
			}
		} else {
			steps.push({
				kind: "leftOut",
				teams: await Promise.all(
					selection.leftOutTids.map((tid) => selectionTeam(tid, 0, userTid)),
				),
			});
		}
	}
	const rotation = getCfpRotation(g.get("season"));
	const taken = new Set(selection.quarterfinalBySeed.filter((id) => id !== ""));
	const waiting = awaitingPick(playoffSeries);
	return {
		done: selection.done,
		awaitingPick: waiting,
		awaitingSeed: waiting ? selection.awaitingSeed : undefined,
		revealed,
		steps,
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
