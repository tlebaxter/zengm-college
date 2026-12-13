import {
	applyProRataExpansion,
	computeExitBuyout,
	defaultCharterDistribution,
	estimateConferenceMarketValue,
	estimateIndependentCfpShare,
	estimateIndependentMediaValue,
	generateMediaContractOffers,
	postseasonDistributionForConference,
	schoolDealId,
	type CollegiateTier,
	type MediaDeal,
	type MediaRevenueSplit,
	type MemberShareOverride,
	type PostseasonDistribution,
} from "../../../common/collegiateFinance.ts";
import {
	evaluateCharterConference,
	evaluateExpansionVote,
	evaluateFbsStepDown,
	evaluateFcsPromotion,
	evaluatePolicyVote,
	FBS_MIN_CONFERENCE_SIZE,
	FBS_TRANSITION_FEE,
	runOffseasonRealignmentWave,
	type CollegiateConferencePhaseState,
	type CollegiateConferencePolicy,
	type CollegiateRealignmentHistoryEntry,
	type CollegiateRealignmentPendingMove,
	type RealignmentConfState,
	type RealignmentSchoolState,
} from "../../../common/collegiateRealignment.ts";
import { getCollegiateConferenceScheduleSpec } from "../../../common/collegiateScheduleConventions.ts";
import { isSport } from "../../../common/sportFunctions.ts";
import type {
	Conf,
	Div,
	NonEmptyArray,
	Team,
	TeamSeason,
} from "../../../common/types.ts";
import { idb } from "../../db/index.ts";
import { g, helpers, local, logEvent } from "../../util/index.ts";
import { ensureCollegiateDeals } from "../finances/collegiateLedger.ts";
import setGameAttributes from "../league/setGameAttributes.ts";

const saveAttr = async <K extends keyof typeof g>(
	key: string,
	value: unknown,
) => {
	await idb.cache.gameAttributes.put({
		key,
		value,
	});
	g.setWithoutSavingToDB(key as never, value as never);
};

export const defaultPolicyForConf = (
	conf: Pick<Conf, "cid" | "name" | "collegiateTier">,
): CollegiateConferencePolicy => {
	const spec = getCollegiateConferenceScheduleSpec(conf.name);
	const games =
		spec.games === "roundRobin"
			? "roundRobin"
			: typeof spec.games === "number"
				? spec.games
				: 8;
	return {
		cid: conf.cid,
		conferenceGames: games,
		playChampionshipGame:
			conf.collegiateTier === "G6" && conf.name !== "FBS Independents",
		minimumPowerGames: spec.minimumPowerGames ?? 0,
		revenueSplit: "equal",
		useDivisions: Boolean(spec.pods && spec.pods.length > 0),
		postseasonDistribution: postseasonDistributionForConference(conf.name),
	};
};

export const loadRealignmentSnapshot = async (season: number) => {
	await ensureCollegiateDeals(season);
	const teams = (await idb.cache.teams.getAll()).filter((t) => !t.disabled);
	const allSeasons = await idb.cache.teamSeasons.getAll();
	const seasonsByTid = new Map<number, TeamSeason[]>();
	for (const ts of allSeasons) {
		const list = seasonsByTid.get(ts.tid) ?? [];
		list.push(ts);
		seasonsByTid.set(ts.tid, list);
	}

	const confs: RealignmentConfState[] = g.get("confs").map((c) => ({
		cid: c.cid,
		name: c.name,
		abbrev: c.abbrev,
		tier: c.collegiateTier ?? "G6",
	}));
	const confByCid = new Map(confs.map((c) => [c.cid, c]));

	const schools: RealignmentSchoolState[] = [];
	for (const t of teams) {
		if (t.collegiateTier === undefined) {
			continue;
		}
		const rows = (seasonsByTid.get(t.tid) ?? []).sort(
			(a, b) => a.season - b.season,
		);
		const latest = rows.at(-1);
		const recent = rows.slice(-3);
		const prestige = latest?.prestige ?? t.initialPrestige ?? 50;
		const rollingPrestige =
			recent.length > 0
				? recent.reduce((sum, r) => sum + (r.prestige ?? prestige), 0) /
					recent.length
				: prestige;
		const revenues = latest?.revenues;
		const expenses = latest?.expenses;
		const revSum = revenues
			? (revenues.conferenceTv ?? 0) +
				(revenues.cfp ?? 0) +
				(revenues.ticket ?? 0) +
				(revenues.donations ?? 0) +
				(revenues.subsidy ?? 0) +
				(revenues.bowl ?? 0)
			: 0;
		const expSum = expenses
			? (expenses.salary ?? 0) +
				(expenses.coaching ?? 0) +
				(expenses.scouting ?? 0) +
				(expenses.health ?? 0) +
				(expenses.facilities ?? 0) +
				(expenses.scholarships ?? 0) +
				(expenses.otherSports ?? 0) +
				(expenses.debtService ?? 0)
			: 0;

		schools.push({
			tid: t.tid,
			cid: t.cid,
			region: t.region,
			name: t.name,
			abbrev: t.abbrev,
			tier: t.collegiateTier ?? confByCid.get(t.cid)?.tier ?? "G6",
			prestige,
			initialPrestige: t.initialPrestige ?? prestige,
			rollingPrestige,
			alumniWealth: latest?.alumniWealth ?? 50,
			pop: latest?.pop ?? 1,
			stadiumCapacity: latest?.stadiumCapacity ?? t.stadiumCapacity ?? 30_000,
			cash: latest?.cash ?? 0,
			profit: revSum - expSum,
			conferenceJoinedSeason:
				t.conferenceJoinedSeason ?? g.get("startingSeason") ?? season,
		});
	}

	const deals = g.get("collegiateMediaDeals") ?? [];
	const cfp = g.get("collegiateCfpDeal");
	const pending = g.get("collegiateRealignmentPending") ?? [];
	const history = g.get("collegiateRealignmentHistory") ?? [];
	const policies = g.get("collegiateConferencePolicies") ?? {};

	return {
		teams,
		confs,
		schools,
		deals,
		cfp,
		pending,
		history,
		policies,
	};
};

const adjustUserJobStability = async (
	tid: number,
	season: number,
	delta: number,
	hypeDelta: number,
) => {
	const ts = await idb.cache.teamSeasons.indexGet("teamSeasonsByTidSeason", [
		tid,
		season,
	]);
	if (!ts) {
		return;
	}
	if (ts.ownerMood) {
		ts.ownerMood.money = Math.max(-1, Math.min(1, ts.ownerMood.money + delta));
	}
	ts.hype = Math.max(0.05, Math.min(1, ts.hype + hypeDelta));
	await idb.cache.teamSeasons.put(ts);
};

export const startCollegiateConferencePhase = async (season: number) => {
	if (!g.get("collegiateMode") || !isSport("football")) {
		return;
	}
	const pace = g.get("collegiateRealignmentPace") ?? "realistic";
	if (pace === "off") {
		await saveAttr("collegiateConferencePhase", undefined);
		return;
	}

	const snapshot = await loadRealignmentSnapshot(season);
	const userTid = g.get("userTid");
	const wave = runOffseasonRealignmentWave({
		season,
		pace,
		confs: snapshot.confs,
		schools: snapshot.schools,
		deals: snapshot.deals,
		cfpDealEndSeason: snapshot.cfp?.endSeason,
		existingPending: snapshot.pending,
		userTid,
	});

	const nextPending = [...snapshot.pending, ...wave.pendingMoves];
	const nextHistory: CollegiateRealignmentHistoryEntry[] = [
		...snapshot.history,
	];
	const confByCid = new Map(snapshot.confs.map((c) => [c.cid, c]));
	const schoolByTid = new Map(snapshot.schools.map((s) => [s.tid, s]));

	for (const move of wave.pendingMoves) {
		const school = schoolByTid.get(move.tid);
		const fromConf = confByCid.get(move.fromCid);
		const toConf = confByCid.get(move.toCid);
		const text = `${school?.region ?? "A school"} announced plans to move from ${fromConf?.name ?? "its conference"} to ${move.newConferenceName ?? toConf?.name ?? "a new conference"} for the ${move.effectiveSeason} season. (${move.reason})`;
		nextHistory.push({
			id: move.id,
			season,
			effectiveSeason: move.effectiveSeason,
			kind: "move",
			tid: move.tid,
			region: school?.region,
			fromCid: move.fromCid,
			fromConfName: fromConf?.name,
			toCid: move.toCid,
			toConfName: move.newConferenceName ?? toConf?.name,
			summary: text,
			buyout: move.buyout,
		});
		logEvent({
			text,
			type: "realignment",
			tids: [move.tid],
			showNotification: move.tid === userTid,
			score: move.tid === userTid ? 30 : 12,
		});
	}

	for (const tc of wave.tierChanges) {
		const conf = confByCid.get(tc.cid);
		const text = `${conf?.name ?? "Conference"} was reclassified from ${tc.fromTier} to ${tc.toTier} following realignment.`;
		nextHistory.push({
			id: `tier-${season}-${tc.cid}`,
			season,
			effectiveSeason: season + 1,
			kind: "tierChange",
			fromCid: tc.cid,
			fromConfName: conf?.name,
			summary: text,
		});
	}

	await saveAttr("collegiateRealignmentPending", nextPending);
	await saveAttr("collegiateRealignmentHistory", nextHistory);

	const shouldPause =
		!local.autoPlayUntil &&
		(wave.triggers.length > 0 || wave.userOffers.length > 0);
	const phaseState: CollegiateConferencePhaseState | undefined = shouldPause
		? {
				season,
				active: true,
				triggers: wave.triggers,
				pendingOffers: wave.userOffers,
			}
		: undefined;
	await saveAttr("collegiateConferencePhase", phaseState);
};

export const finishConferencePhase = async () => {
	const current = g.get("collegiateConferencePhase");
	if (current) {
		await saveAttr("collegiateConferencePhase", {
			...current,
			active: false,
		});
	}
};

export const respondToRealignmentOffer = async ({
	offerId,
	accept,
}: {
	offerId: string;
	accept: boolean;
}) => {
	const phaseState = g.get("collegiateConferencePhase");
	const offer = phaseState?.pendingOffers.find((o) => o.id === offerId);
	if (!phaseState || !offer) {
		return { ok: false, message: "Offer not found." };
	}
	const userTid = g.get("userTid");
	const snapshot = await loadRealignmentSnapshot(g.get("season"));
	const userSchool = snapshot.schools.find((s) => s.tid === userTid);
	if (!userSchool) {
		return { ok: false, message: "User team not found." };
	}

	const remainingOffers = phaseState.pendingOffers.filter(
		(o) => o.id !== offerId,
	);
	await saveAttr("collegiateConferencePhase", {
		...phaseState,
		pendingOffers: remainingOffers,
	});

	if (!accept || offer.targetCid === undefined) {
		return { ok: true, message: "Offer declined." };
	}

	const effectiveSeason = offer.effectiveSeason ?? g.get("season") + 1;
	const move: CollegiateRealignmentPendingMove = {
		id: `user-accept-${g.get("season")}-${userTid}-${offer.targetCid}`,
		tid: userTid,
		fromCid: userSchool.cid,
		toCid: offer.targetCid,
		announcedSeason: g.get("season"),
		effectiveSeason,
		reason: `Accepted invitation to ${offer.targetConfName ?? "new conference"}`,
		buyout: offer.buyout ?? 0,
		rampInYears: offer.rampInYears,
		shareWaiverYears: offer.shareWaiverYears,
	};
	const pending = [
		...(g.get("collegiateRealignmentPending") ?? []).filter(
			(m) => m.tid !== userTid,
		),
		move,
	];
	await saveAttr("collegiateRealignmentPending", pending);
	await adjustUserJobStability(userTid, g.get("season"), 0.25, 0.1);
	logEvent({
		text: `${userSchool.region} accepted an invitation to join ${offer.targetConfName ?? "a new conference"} in ${effectiveSeason}.`,
		type: "realignment",
		tids: [userTid],
		showNotification: true,
		score: 35,
	});
	return {
		ok: true,
		message: `Accepted move to ${offer.targetConfName} for ${effectiveSeason}.`,
	};
};

export const applyToJoinConference = async ({
	targetCid,
	smuWaiverYears = 0,
}: {
	targetCid: number;
	smuWaiverYears?: number;
}) => {
	const season = g.get("season");
	const userTid = g.get("userTid");
	const snapshot = await loadRealignmentSnapshot(season);
	const userSchool = snapshot.schools.find((s) => s.tid === userTid);
	const targetConf = snapshot.confs.find((c) => c.cid === targetCid);
	if (!userSchool || !targetConf) {
		return { ok: false, message: "Invalid conference target." };
	}
	if (userSchool.cid === targetCid) {
		return { ok: false, message: "Already a member of this conference." };
	}
	if (userSchool.tier === "FCS" && targetConf.tier !== "FCS") {
		const gate = evaluateFcsPromotion(userSchool);
		if (!gate.eligible) {
			return {
				ok: false,
				message: `Not yet eligible for FBS promotion: ${gate.reasons.join(", ")}.`,
			};
		}
	}

	const incumbents = snapshot.schools.filter((s) => s.cid === targetCid);
	const vote = evaluateExpansionVote({
		conf: targetConf,
		incumbents,
		candidates: [userSchool],
		deals: snapshot.deals,
		season,
		smuWaiverYears,
		rampInYears:
			smuWaiverYears > 0 ? 0 : userSchool.tier !== targetConf.tier ? 3 : 0,
	});
	if (!vote.approved) {
		return {
			ok: false,
			message: `${targetConf.name} rejected the application (${vote.yesVotes}/${incumbents.length} yes; needed ${vote.requiredVotes}). Offering an SMU revenue waiver can improve approval odds.`,
		};
	}

	const fromDeal = snapshot.deals.find(
		(d) => d.id === `conf:${userSchool.cid}`,
	);
	const fromCount = snapshot.schools.filter(
		(s) => s.cid === userSchool.cid,
	).length;
	const effectiveSeason = season + 1;
	const buyout =
		computeExitBuyout(fromDeal, fromCount, effectiveSeason) +
		(userSchool.tier === "FCS" && targetConf.tier !== "FCS"
			? FBS_TRANSITION_FEE
			: 0);

	const move: CollegiateRealignmentPendingMove = {
		id: `user-apply-${season}-${userTid}-${targetCid}`,
		tid: userTid,
		fromCid: userSchool.cid,
		toCid: targetCid,
		announcedSeason: season,
		effectiveSeason,
		reason:
			smuWaiverYears > 0
				? `Joined ${targetConf.name} with a ${smuWaiverYears}-year SMU revenue waiver`
				: `Application approved by ${targetConf.name} (${vote.yesVotes}-${vote.noVotes})`,
		buyout,
		shareWaiverYears: smuWaiverYears > 0 ? smuWaiverYears : undefined,
		rampInYears:
			smuWaiverYears === 0 && userSchool.tier !== targetConf.tier
				? 3
				: undefined,
		subdivisionChange:
			userSchool.tier === "FCS" && targetConf.tier !== "FCS"
				? "fcsToFbs"
				: userSchool.tier !== "FCS" && targetConf.tier === "FCS"
					? "fbsToFcs"
					: undefined,
	};
	const pending = [
		...(g.get("collegiateRealignmentPending") ?? []).filter(
			(m) => m.tid !== userTid,
		),
		move,
	];
	await saveAttr("collegiateRealignmentPending", pending);
	const tierDelta =
		targetConf.tier === "P4" && userSchool.tier !== "P4"
			? 0.3
			: targetConf.tier === "FCS" && userSchool.tier !== "FCS"
				? -0.25
				: 0.1;
	await adjustUserJobStability(
		userTid,
		season,
		tierDelta,
		tierDelta > 0 ? 0.1 : -0.08,
	);
	return {
		ok: true,
		message: `${targetConf.name} voted ${vote.yesVotes}-${vote.noVotes} to admit ${userSchool.region} starting in ${effectiveSeason} (buyout $${Math.round(buyout / 1000)}M).`,
	};
};

export const proposeConferenceExpansion = async ({
	targetTids,
	rampInYears = 0,
	smuWaiverYears = 0,
}: {
	targetTids: number[];
	rampInYears?: number;
	smuWaiverYears?: number;
}) => {
	const season = g.get("season");
	const userTid = g.get("userTid");
	const snapshot = await loadRealignmentSnapshot(season);
	const userSchool = snapshot.schools.find((s) => s.tid === userTid);
	if (!userSchool) {
		return { ok: false, message: "User team not found." };
	}
	const userConf = snapshot.confs.find((c) => c.cid === userSchool.cid);
	if (!userConf || userConf.name === "FBS Independents") {
		return { ok: false, message: "Independents cannot expand a conference." };
	}
	const candidates = snapshot.schools.filter(
		(s) => targetTids.includes(s.tid) && s.cid !== userConf.cid,
	);
	if (candidates.length === 0) {
		return {
			ok: false,
			message: "Select at least one school outside your conference.",
		};
	}

	const incumbents = snapshot.schools.filter((s) => s.cid === userConf.cid);
	const vote = evaluateExpansionVote({
		conf: userConf,
		incumbents,
		candidates,
		deals: snapshot.deals,
		season,
		rampInYears,
		smuWaiverYears,
	});
	if (!vote.approved) {
		return {
			ok: false,
			message: `${userConf.name} members rejected the expansion (${vote.yesVotes}/${incumbents.length} yes; needed ${vote.requiredVotes}).`,
		};
	}

	const accepted: RealignmentSchoolState[] = [];
	for (const cand of candidates) {
		const fromDeal = snapshot.deals.find((d) => d.id === `conf:${cand.cid}`);
		const fromCount = snapshot.schools.filter((s) => s.cid === cand.cid).length;
		const buyout = computeExitBuyout(fromDeal, fromCount, season + 1);
		const fromPerSchool =
			fromDeal && fromCount > 0 ? fromDeal.annualPayout / fromCount : 0;
		const effectiveShare =
			smuWaiverYears > 0
				? vote.projectedPerSchoolAfter * 0.45
				: vote.projectedPerSchoolAfter;
		if (effectiveShare > fromPerSchool + buyout / 6) {
			accepted.push(cand);
		}
	}

	if (accepted.length === 0) {
		return {
			ok: false,
			message: `Conference approved (${vote.yesVotes}-${vote.noVotes}), but the invited school(s) declined due to their current TV deal and buyout.`,
		};
	}

	const pending = [...(g.get("collegiateRealignmentPending") ?? [])];
	for (const cand of accepted) {
		const fromDeal = snapshot.deals.find((d) => d.id === `conf:${cand.cid}`);
		const fromCount = snapshot.schools.filter((s) => s.cid === cand.cid).length;
		const buyout = computeExitBuyout(fromDeal, fromCount, season + 1);
		pending.push({
			id: `user-recruit-${season}-${cand.tid}-${userConf.cid}`,
			tid: cand.tid,
			fromCid: cand.cid,
			toCid: userConf.cid,
			announcedSeason: season,
			effectiveSeason: season + 1,
			reason: `Recruited into ${userConf.name}`,
			buyout,
			rampInYears: rampInYears > 0 ? rampInYears : undefined,
			shareWaiverYears: smuWaiverYears > 0 ? smuWaiverYears : undefined,
			subdivisionChange:
				cand.tier === "FCS" && userConf.tier !== "FCS" ? "fcsToFbs" : undefined,
		});
	}
	await saveAttr("collegiateRealignmentPending", pending);
	return {
		ok: true,
		message: `${accepted.map((c) => c.region).join(" & ")} accepted invitations to join ${userConf.name} in ${season + 1}!`,
	};
};

export const goIndependent = async (args?: {
	postseasonDistribution?: PostseasonDistribution;
}) => {
	const season = g.get("season");
	const userTid = g.get("userTid");
	const snapshot = await loadRealignmentSnapshot(season);
	const userSchool = snapshot.schools.find((s) => s.tid === userTid);
	const indepConf = snapshot.confs.find((c) => c.name === "FBS Independents");
	if (!userSchool || !indepConf) {
		return { ok: false, message: "FBS Independents grouping not found." };
	}
	if (userSchool.cid === indepConf.cid) {
		return { ok: false, message: "Already an FBS Independent." };
	}
	if (userSchool.tier === "FCS") {
		const gate = evaluateFcsPromotion(userSchool);
		if (!gate.eligible) {
			return {
				ok: false,
				message: `Not yet eligible for FBS independence: ${gate.reasons.join(", ")}.`,
			};
		}
	}

	const fromDeal = snapshot.deals.find(
		(d) => d.id === `conf:${userSchool.cid}`,
	);
	const fromCount = snapshot.schools.filter(
		(s) => s.cid === userSchool.cid,
	).length;
	const buyout =
		computeExitBuyout(fromDeal, fromCount, season + 1) +
		(userSchool.tier === "FCS" ? FBS_TRANSITION_FEE : 0);
	const move: CollegiateRealignmentPendingMove = {
		id: `user-indep-${season}-${userTid}`,
		tid: userTid,
		fromCid: userSchool.cid,
		toCid: indepConf.cid,
		announcedSeason: season,
		effectiveSeason: season + 1,
		reason: "Departed to become an FBS Independent (full 12-game OOC schedule)",
		buyout,
		subdivisionChange: userSchool.tier === "FCS" ? "fcsToFbs" : undefined,
		...(userSchool.tier === "P4" && args?.postseasonDistribution
			? { postseasonDistribution: args.postseasonDistribution }
			: {}),
	};
	const pending = [
		...(g.get("collegiateRealignmentPending") ?? []).filter(
			(m) => m.tid !== userTid,
		),
		move,
	];
	await saveAttr("collegiateRealignmentPending", pending);
	return {
		ok: true,
		message: `${userSchool.region} will become an FBS Independent in ${season + 1} with a solo TV deal and full 12-game OOC scheduling (buyout $${Math.round(buyout / 1000)}M).`,
	};
};

export const stepDownToFcs = async ({
	targetFcsCid,
}: {
	targetFcsCid: number;
}) => {
	const season = g.get("season");
	const userTid = g.get("userTid");
	const snapshot = await loadRealignmentSnapshot(season);
	const userSchool = snapshot.schools.find((s) => s.tid === userTid);
	const targetConf = snapshot.confs.find(
		(c) => c.cid === targetFcsCid && c.tier === "FCS",
	);
	if (!userSchool || !targetConf) {
		return { ok: false, message: "Target FCS conference not found." };
	}
	if (!evaluateFbsStepDown(userSchool).eligible) {
		return { ok: false, message: "Already in FCS." };
	}
	const fromDeal = snapshot.deals.find(
		(d) => d.id === `conf:${userSchool.cid}`,
	);
	const fromCount = snapshot.schools.filter(
		(s) => s.cid === userSchool.cid,
	).length;
	const buyout = Math.round(
		computeExitBuyout(fromDeal, fromCount, season + 1) * 0.5,
	);
	const move: CollegiateRealignmentPendingMove = {
		id: `user-fcs-drop-${season}-${userTid}`,
		tid: userTid,
		fromCid: userSchool.cid,
		toCid: targetFcsCid,
		announcedSeason: season,
		effectiveSeason: season + 1,
		reason: `Voluntarily stepped down from FBS to ${targetConf.name} (FCS)`,
		buyout,
		subdivisionChange: "fbsToFcs",
	};
	const pending = [
		...(g.get("collegiateRealignmentPending") ?? []).filter(
			(m) => m.tid !== userTid,
		),
		move,
	];
	await saveAttr("collegiateRealignmentPending", pending);
	await adjustUserJobStability(userTid, season, -0.2, -0.1);
	return {
		ok: true,
		message: `${userSchool.region} will move down to ${targetConf.name} (FCS) in ${season + 1}, lowering operating floors to FCS levels.`,
	};
};

export const charterNewConference = async ({
	name,
	abbrev,
	inviteTids,
	revenueSplit = "equal",
	postseasonDistribution,
}: {
	name: string;
	abbrev: string;
	inviteTids: number[];
	revenueSplit?: MediaRevenueSplit;
	postseasonDistribution?: PostseasonDistribution;
}) => {
	const trimmedName = name.trim();
	const trimmedAbbrev = abbrev.trim().toUpperCase().slice(0, 10);
	if (!trimmedName || !trimmedAbbrev) {
		return {
			ok: false,
			message: "Provide a conference name and abbreviation.",
		};
	}
	const season = g.get("season");
	const userTid = g.get("userTid");
	const snapshot = await loadRealignmentSnapshot(season);
	const founder = snapshot.schools.find((s) => s.tid === userTid);
	if (!founder) {
		return { ok: false, message: "Founder school not found." };
	}
	const invitees = snapshot.schools.filter(
		(s) => inviteTids.includes(s.tid) && s.tid !== userTid,
	);
	if (invitees.length < FBS_MIN_CONFERENCE_SIZE - 1) {
		return {
			ok: false,
			message: `Invite at least ${FBS_MIN_CONFERENCE_SIZE - 1} other schools to charter a new conference.`,
		};
	}

	const memberCounts = new Map<number, number>();
	for (const s of snapshot.schools) {
		memberCounts.set(s.cid, (memberCounts.get(s.cid) ?? 0) + 1);
	}
	const avgPrestige =
		[founder, ...invitees].reduce((sum, s) => sum + s.prestige, 0) /
		(invitees.length + 1);
	const newTier: CollegiateTier =
		avgPrestige >= 68 ? "P4" : avgPrestige >= 42 ? "G6" : "FCS";

	const charter = evaluateCharterConference({
		founder,
		invitees,
		deals: snapshot.deals,
		memberCounts,
		season,
		tier: newTier,
	});
	if (!charter.viable) {
		return {
			ok: false,
			message: `Only ${charter.acceptedTids.length} schools accepted (need at least ${FBS_MIN_CONFERENCE_SIZE}). Target schools with expiring deals or stronger collective TV value.`,
		};
	}

	const existingConfs = g.get("confs");
	const nextCid = Math.max(...existingConfs.map((c) => c.cid), 0) + 1;
	const pending = [...(g.get("collegiateRealignmentPending") ?? [])];
	for (const tid of charter.acceptedTids) {
		const s = snapshot.schools.find((row) => row.tid === tid)!;
		const fromDeal = snapshot.deals.find((d) => d.id === `conf:${s.cid}`);
		const fromCount = memberCounts.get(s.cid) ?? 1;
		const buyout = computeExitBuyout(fromDeal, fromCount, season + 1);
		pending.push({
			id: `charter-${season}-${nextCid}-${tid}`,
			tid,
			fromCid: s.cid,
			toCid: nextCid,
			announcedSeason: season,
			effectiveSeason: season + 1,
			reason: `Founding member of ${trimmedName} (${trimmedAbbrev})`,
			buyout,
			newConferenceName: trimmedName,
			newConferenceAbbrev: trimmedAbbrev,
			newConferenceTier: newTier,
		});
	}

	const chosenDistribution = defaultCharterDistribution(newTier, avgPrestige)
		? (postseasonDistribution ??
			defaultCharterDistribution(newTier, avgPrestige))
		: undefined;
	const policies = {
		...(g.get("collegiateConferencePolicies") ?? {}),
		[nextCid]: {
			cid: nextCid,
			conferenceGames: charter.acceptedTids.length <= 9 ? "roundRobin" : 8,
			playChampionshipGame: newTier === "G6",
			minimumPowerGames: newTier === "P4" ? 10 : 0,
			revenueSplit,
			useDivisions: false,
			...(chosenDistribution
				? { postseasonDistribution: chosenDistribution }
				: {}),
		} satisfies CollegiateConferencePolicy,
	};
	await saveAttr("collegiateConferencePolicies", policies);
	await saveAttr("collegiateRealignmentPending", pending);
	await adjustUserJobStability(userTid, season, 0.25, 0.12);
	return {
		ok: true,
		message: `${trimmedName} (${trimmedAbbrev}) chartered as a ${newTier} conference with ${charter.acceptedTids.length} founding members (projected $${Math.round(charter.valuation.perSchoolPayout / 1000)}M/school) starting in ${season + 1}!`,
	};
};

export const negotiateConferenceTvDeal = async ({
	offerId,
	revenueSplit,
}: {
	offerId: "short" | "standard" | "long";
	revenueSplit: MediaRevenueSplit;
}) => {
	const season = g.get("season");
	const userTid = g.get("userTid");
	const snapshot = await loadRealignmentSnapshot(season);
	const userSchool = snapshot.schools.find((s) => s.tid === userTid);
	if (!userSchool) {
		return { ok: false, message: "User school not found." };
	}
	const userConf = snapshot.confs.find((c) => c.cid === userSchool.cid);
	if (!userConf || userConf.name === "FBS Independents") {
		return { ok: false, message: "Independents negotiate solo media deals." };
	}

	const members = snapshot.schools.filter((s) => s.cid === userConf.cid);
	const valuation = estimateConferenceMarketValue(
		members.map((m) => ({
			tid: m.tid,
			region: m.region,
			prestige: m.prestige,
			initialPrestige: m.initialPrestige,
			alumniWealth: m.alumniWealth,
			pop: m.pop,
			tier: m.tier,
		})),
		userConf.tier,
	);
	const offers = generateMediaContractOffers(
		valuation,
		userConf.tier,
		revenueSplit,
	);
	const chosen = offers.find((o) => o.id === offerId) ?? offers[1]!;

	const dealId = `conf:${userConf.cid}`;
	const existingDeal = snapshot.deals.find((d) => d.id === dealId);
	const newDeal: MediaDeal = {
		id: dealId,
		annualPayout: chosen.annualPayout,
		startSeason: season + 1,
		endSeason: season + chosen.termYears,
		kind: "conference",
		tier: userConf.tier,
		gorStrength: chosen.gorStrength,
		revenueSplit: chosen.revenueSplit,
		proRata: chosen.proRata,
		memberOverrides: existingDeal?.memberOverrides,
	};
	const nextDeals = [...snapshot.deals.filter((d) => d.id !== dealId), newDeal];
	await saveAttr("collegiateMediaDeals", nextDeals);

	const oldPerSchool =
		existingDeal && members.length > 0
			? existingDeal.annualPayout / members.length
			: chosen.perSchoolPayout;
	const raised = chosen.perSchoolPayout >= oldPerSchool;
	await adjustUserJobStability(
		userTid,
		season,
		raised ? 0.15 : -0.1,
		raised ? 0.05 : -0.04,
	);

	const history = [
		...snapshot.history,
		{
			id: `tv-${season}-${userConf.cid}`,
			season,
			effectiveSeason: season + 1,
			kind: "tvDeal" as const,
			fromCid: userConf.cid,
			fromConfName: userConf.name,
			summary: `${userConf.name} signed a ${chosen.termYears}-year TV deal ($${Math.round(chosen.perSchoolPayout / 1000)}M/school, ${chosen.gorStrength} GoR, ${chosen.revenueSplit} split) through ${newDeal.endSeason}.`,
		},
	];
	await saveAttr("collegiateRealignmentHistory", history);
	return {
		ok: true,
		message: `${userConf.name} signed ${chosen.label}: $${Math.round(chosen.perSchoolPayout / 1000)}M/school through ${newDeal.endSeason}.`,
	};
};

export const proposeConferencePolicy = async (
	proposed: CollegiateConferencePolicy,
) => {
	const season = g.get("season");
	const userTid = g.get("userTid");
	const snapshot = await loadRealignmentSnapshot(season);
	const userSchool = snapshot.schools.find((s) => s.tid === userTid);
	if (!userSchool || userSchool.cid !== proposed.cid) {
		return {
			ok: false,
			message: "You can only vote on policies in your own conference.",
		};
	}
	const userConf = snapshot.confs.find((c) => c.cid === proposed.cid);
	if (!userConf || userConf.name === "FBS Independents") {
		return { ok: false, message: "Independents have no conference policy." };
	}
	const members = snapshot.schools.filter((s) => s.cid === proposed.cid);
	const current =
		snapshot.policies[proposed.cid] ?? defaultPolicyForConf(userConf);
	const proposedPolicy: CollegiateConferencePolicy = {
		...proposed,
		postseasonDistribution:
			proposed.postseasonDistribution ?? current.postseasonDistribution,
	};
	const vote = evaluatePolicyVote({
		members,
		currentPolicy: current,
		proposedPolicy,
		userTid,
	});
	if (!vote.approved) {
		return {
			ok: false,
			message: `Policy proposal failed (${vote.yesVotes}/${members.length} yes; needed ${vote.requiredVotes}).`,
			vote,
		};
	}

	const nextPolicies = {
		...snapshot.policies,
		[proposed.cid]: proposedPolicy,
	};
	await saveAttr("collegiateConferencePolicies", nextPolicies);

	// Sync revenue split onto the active conference media deal as well.
	const dealId = `conf:${proposed.cid}`;
	const nextDeals = snapshot.deals.map((d) =>
		d.id === dealId ? { ...d, revenueSplit: proposed.revenueSplit } : d,
	);
	await saveAttr("collegiateMediaDeals", nextDeals);

	const history = [
		...snapshot.history,
		{
			id: `policy-${season}-${proposed.cid}`,
			season,
			effectiveSeason: season + 1,
			kind: "policy" as const,
			fromCid: proposed.cid,
			fromConfName: userConf.name,
			summary: `${userConf.name} passed policy update (${vote.yesVotes}-${vote.noVotes}): ${proposed.conferenceGames === "roundRobin" ? "round robin" : `${proposed.conferenceGames} conf games`}, CCG ${proposed.playChampionshipGame ? "on" : "off"}, ${proposed.revenueSplit} revenue split.`,
		},
	];
	await saveAttr("collegiateRealignmentHistory", history);
	return {
		ok: true,
		message: `${userConf.name} approved the policy (${vote.yesVotes}-${vote.noVotes}).`,
		vote,
	};
};

export const updateConferenceBranding = async ({
	cid,
	name,
	abbrev,
}: {
	cid: number;
	name?: string;
	abbrev?: string;
}) => {
	const confs = g.get("confs").map((c) => {
		if (c.cid !== cid) {
			return c;
		}
		return {
			...c,
			name: name?.trim() ? name.trim() : c.name,
			abbrev: abbrev?.trim()
				? abbrev.trim().toUpperCase().slice(0, 12)
				: c.abbrev,
		};
	});
	if (confs.length > 0) {
		await setGameAttributes({ confs: confs as NonEmptyArray<Conf> });
	}
	return { ok: true };
};

export const executePendingRealignment = async (newSeason: number) => {
	if (!g.get("collegiateMode") || !isSport("football")) {
		return;
	}
	const pending = g.get("collegiateRealignmentPending") ?? [];
	const due = pending.filter((m) => m.effectiveSeason <= newSeason);
	if (due.length === 0) {
		return;
	}
	const remaining = pending.filter((m) => m.effectiveSeason > newSeason);

	const confs: Conf[] = g.get("confs").map((c) => ({ ...c }));
	const divs: Div[] = g.get("divs").map((d) => ({ ...d }));
	const teams = await idb.cache.teams.getAll();
	const teamsByTid = new Map<number, Team>(teams.map((t) => [t.tid, t]));
	let deals = [...(g.get("collegiateMediaDeals") ?? [])];
	const cfp = g.get("collegiateCfpDeal")
		? {
				...g.get("collegiateCfpDeal")!,
				shares: g.get("collegiateCfpDeal")!.shares.map((s) => ({ ...s })),
			}
		: undefined;

	const memberCountBefore = new Map<number, number>();
	for (const t of teams) {
		if (!t.disabled) {
			memberCountBefore.set(t.cid, (memberCountBefore.get(t.cid) ?? 0) + 1);
		}
	}

	// 1. Create any newly chartered conferences and matching divisions.
	const newConfTids = new Map<number, number[]>();
	for (const move of due) {
		if (move.newConferenceName && !confs.some((c) => c.cid === move.toCid)) {
			const nextDid = Math.max(...divs.map((d) => d.did), 0) + 1;
			confs.push({
				cid: move.toCid,
				name: move.newConferenceName,
				abbrev: move.newConferenceAbbrev,
				collegiateTier: move.newConferenceTier ?? "G6",
			});
			divs.push({
				cid: move.toCid,
				did: nextDid,
				name: move.newConferenceName,
				abbrev: move.newConferenceAbbrev,
			});
		}
		if (move.newConferenceName) {
			const list = newConfTids.get(move.toCid) ?? [];
			list.push(move.tid);
			newConfTids.set(move.toCid, list);
		}
	}

	const confByCid = new Map(confs.map((c) => [c.cid, c]));
	const divByCid = new Map<number, Div>();
	for (const d of divs) {
		if (!divByCid.has(d.cid)) {
			divByCid.set(d.cid, d);
		}
	}

	// 2. Apply team moves, buyouts, and media/CFP updates.
	// Historical TeamSeason rows are NEVER modified.
	const buyoutPoolByOldCid = new Map<number, number>();
	for (const move of due) {
		const t = teamsByTid.get(move.tid);
		const toConf = confByCid.get(move.toCid);
		if (!t || !toConf) {
			continue;
		}
		const oldTier = t.collegiateTier ?? "G6";
		const oldCid = t.cid;
		const oldCount = memberCountBefore.get(oldCid) ?? 1;
		const targetCountBefore = memberCountBefore.get(toConf.cid) ?? 0;

		t.cid = toConf.cid;
		t.did = divByCid.get(toConf.cid)?.did ?? t.did;
		t.conferenceJoinedSeason = newSeason;
		if (toConf.name !== "FBS Independents") {
			t.collegiateTier = toConf.collegiateTier ?? oldTier;
		} else if (move.subdivisionChange === "fcsToFbs") {
			t.collegiateTier = "G6";
		}
		await idb.cache.teams.put(t);

		// Post buyout to departing school's previous season row (carried into newSeason cash/realignmentDebt).
		if (move.buyout > 0) {
			const prevTs = await idb.cache.teamSeasons.indexGet(
				"teamSeasonsByTidSeason",
				[t.tid, newSeason - 1],
			);
			if (prevTs) {
				const upfront = Math.min(Math.max(0, prevTs.cash * 0.4), move.buyout);
				const financed = Math.max(0, Math.round(move.buyout - upfront));
				prevTs.cash -= Math.round(upfront);
				prevTs.realignmentDebt = (prevTs.realignmentDebt ?? 0) + financed;
				await idb.cache.teamSeasons.put(prevTs);
			}
			buyoutPoolByOldCid.set(
				oldCid,
				(buyoutPoolByOldCid.get(oldCid) ?? 0) + move.buyout,
			);
		}

		// Update conference/solo media deals.
		if (toConf.name === "FBS Independents") {
			const prevTs = await idb.cache.teamSeasons.indexGet(
				"teamSeasonsByTidSeason",
				[t.tid, newSeason - 1],
			);
			const soloVal = estimateIndependentMediaValue({
				tid: t.tid,
				region: t.region,
				prestige: prevTs?.prestige ?? t.initialPrestige ?? 50,
				initialPrestige: t.initialPrestige ?? 50,
				alumniWealth: prevTs?.alumniWealth ?? 50,
				pop: prevTs?.pop ?? 1,
				tier: t.collegiateTier ?? "G6",
			});
			const sId = schoolDealId(t.region);
			deals = [
				...deals.filter((d) => d.id !== sId),
				{
					id: sId,
					annualPayout: soloVal,
					startSeason: newSeason,
					endSeason: newSeason + 4,
					kind: "school",
					tier: t.collegiateTier ?? "G6",
				},
			];
			if (cfp) {
				const tier = t.collegiateTier ?? "G6";
				const soloCfp = estimateIndependentCfpShare({
					region: t.region,
					prestige: prevTs?.prestige ?? t.initialPrestige ?? 50,
					tier,
				});
				const distribution =
					tier === "P4"
						? (move.postseasonDistribution ??
							(t.region === "Notre Dame" ? "performance" : "equal"))
						: undefined;
				cfp.shares = [
					...cfp.shares.filter((s) => s.id !== sId),
					{
						id: sId,
						annualPayout: soloCfp,
						...(distribution ? { distribution } : {}),
					},
				];
			}
		} else {
			// Remove any solo independent deal if the school joined a conference.
			const sId = schoolDealId(t.region);
			deals = deals.filter((d) => d.id !== sId);
			if (cfp) {
				cfp.shares = cfp.shares.filter((s) => s.id !== sId);
			}
			const override: MemberShareOverride | undefined =
				move.shareWaiverYears && move.shareWaiverYears > 0
					? {
							tid: t.tid,
							shareFactor: 0,
							startSeason: newSeason,
							untilSeason: newSeason + move.shareWaiverYears - 1,
						}
					: move.rampInYears && move.rampInYears > 0
						? {
								tid: t.tid,
								shareFactor: 0.5,
								startSeason: newSeason,
								untilSeason: newSeason + move.rampInYears - 1,
								annualStep: 0.5 / move.rampInYears,
							}
						: undefined;
			const targetDealId = `conf:${toConf.cid}`;
			deals = deals.map((d) =>
				d.id === targetDealId
					? applyProRataExpansion(
							d,
							Math.max(1, targetCountBefore),
							oldTier === toConf.collegiateTier,
							override,
						)
					: d,
			);
		}

		// Scale down departed conference's CFP share proportionally so remaining members
		// don't get an accidental windfall when a team leaves.
		if (cfp && oldCount > 1) {
			const oldDealId = `conf:${oldCid}`;
			cfp.shares = cfp.shares.map((s) =>
				s.id === oldDealId
					? {
							...s,
							annualPayout: Math.round(
								(s.annualPayout * (oldCount - 1)) / oldCount,
							),
						}
					: s,
			);
		}
	}

	// 3. Distribute collected buyouts to remaining members of departed conferences.
	for (const [oldCid, pool] of buyoutPoolByOldCid.entries()) {
		const survivors = teams.filter((t) => !t.disabled && t.cid === oldCid);
		if (survivors.length === 0) {
			continue;
		}
		const share = Math.round(pool / survivors.length);
		for (const survivor of survivors) {
			const prevTs = await idb.cache.teamSeasons.indexGet(
				"teamSeasonsByTidSeason",
				[survivor.tid, newSeason - 1],
			);
			if (prevTs) {
				prevTs.cash += share;
				await idb.cache.teamSeasons.put(prevTs);
			}
		}
	}

	// 4. Create founding MediaDeals and CFP shares for newly chartered conferences.
	for (const [newCid, tids] of newConfTids.entries()) {
		const conf = confByCid.get(newCid);
		if (!conf) {
			continue;
		}
		const members = [];
		for (const tid of tids) {
			const t = teamsByTid.get(tid);
			if (!t) {
				continue;
			}
			const prevTs = await idb.cache.teamSeasons.indexGet(
				"teamSeasonsByTidSeason",
				[tid, newSeason - 1],
			);
			members.push({
				tid,
				region: t.region,
				prestige: prevTs?.prestige ?? t.initialPrestige ?? 50,
				initialPrestige: t.initialPrestige ?? 50,
				alumniWealth: prevTs?.alumniWealth ?? 50,
				pop: prevTs?.pop ?? 1,
				tier: conf.collegiateTier ?? "G6",
			});
		}
		const val = estimateConferenceMarketValue(
			members,
			conf.collegiateTier ?? "G6",
		);
		deals.push({
			id: `conf:${newCid}`,
			annualPayout: val.totalAnnualPayout,
			startSeason: newSeason,
			endSeason: newSeason + 5,
			kind: "conference",
			tier: conf.collegiateTier ?? "G6",
			gorStrength: "standard",
			revenueSplit:
				g.get("collegiateConferencePolicies")?.[newCid]?.revenueSplit ??
				"equal",
			proRata: conf.collegiateTier === "P4",
		});
		if (cfp && conf.collegiateTier !== "FCS") {
			const perSchoolCfp = conf.collegiateTier === "P4" ? 10_000 : 2_000;
			cfp.shares.push({
				id: `conf:${newCid}`,
				annualPayout: perSchoolCfp * tids.length,
			});
		}
	}

	// 5. Auto-cancel colliding future OOC contracts when two opponents are now in the same conference.
	const oocContracts = await idb.cache.oocContracts.getAll();
	const indepCid = confs.find((c) => c.name === "FBS Independents")?.cid;
	for (const contract of oocContracts) {
		if (contract.cancelled || contract.season < newSeason) {
			continue;
		}
		const home = teamsByTid.get(contract.homeTid);
		const away = teamsByTid.get(contract.awayTid);
		if (home && away && home.cid === away.cid && home.cid !== indepCid) {
			contract.cancelled = true;
			await idb.cache.oocContracts.put(contract);
		}
	}

	// 6. Persist updated confs/divs, deals, CFP pot, and remaining pending queue.
	if (confs.length > 0 && divs.length > 0) {
		await setGameAttributes({
			confs: confs as NonEmptyArray<Conf>,
			divs: divs as NonEmptyArray<Div>,
		});
	}
	await saveAttr("collegiateMediaDeals", deals);
	if (cfp) {
		cfp.pot = cfp.shares.reduce((sum, s) => sum + s.annualPayout, 0);
		await saveAttr("collegiateCfpDeal", cfp);
	}
	await saveAttr("collegiateRealignmentPending", remaining);

	// 7. Notify user with a summary event.
	const userTid = g.get("userTid");
	const userMoved = due.find((m) => m.tid === userTid);
	if (userMoved) {
		const toConf = confByCid.get(userMoved.toCid);
		logEvent({
			text: `Conference realignment took effect for ${newSeason}: <a href="${helpers.leagueUrl(["realignment"])}">${teamsByTid.get(userTid)?.region ?? "Your program"} is now in ${toConf?.name ?? "a new conference"}</a>.`,
			type: "realignment",
			tids: [userTid],
			showNotification: true,
			score: 30,
		});
	}
};
