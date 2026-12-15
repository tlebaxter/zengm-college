import { COLLEGIATE_LOGO_MAP } from "../../../common/collegeTeamLogos.ts";
import { PHASE } from "../../../common/constants.ts";
import { isSport } from "../../../common/sportFunctions.ts";
import {
	brandedWeekZero,
	buyoutDue,
	buyoutFees,
	campusConferenceHomes,
	campusHomeFloor,
	contractsFromLegs,
	evaluateOffer,
	guaranteeForVisit,
	seriesSeasonError,
	HAWAII_ABBREV,
	internationalEventByName,
	isNeutralConferencePair,
	nonScholarshipFcs,
	notreDameAccSlice,
	oocSlots,
	pairKey,
	pickHawaiiVisitor,
	pickInternationalInvites,
	postBuyout,
	rivalryHomeAbbrev,
	roadOocAllowed,
	schoolAcceptsWeekZero,
	STANDING_RIVALRIES,
	weekZeroContractAllowed,
	type CollegiateTier,
	type InternationalEvent,
	type OfferKind,
	type OocContract,
	type OocSchool,
} from "../../../common/oocScheduling.ts";
import {
	conferenceGameTarget,
	getCollegiateConferenceScheduleSpec,
	rivalryWeekAbbrevPairs,
} from "../../../common/collegiateScheduleConventions.ts";
import { isPac12FlexSlate } from "../../../common/pac12Flex.ts";
import {
	cfpForSchool,
	donationRevenue,
	FEDERAL_SUPPORT,
	isFederalSupportSchool,
	mediaForSchool,
} from "../../../common/collegiateFinance.ts";
import { getTeamNilPoolLimit } from "../../../common/collegiateNilPool.ts";
import {
	alumniDonationsForTeam,
	ensureCollegiateDeals,
	postedDonorRevenue,
} from "../finances/collegiateLedger.ts";
import { makeSeededRandom } from "../../../common/random.ts";
import { idb } from "../../db/index.ts";
import { g, helpers, local } from "../../util/index.ts";
import newScheduleGood from "./newScheduleGood.ts";
import addDaysToSchedule from "./addDaysToSchedule.ts";
import type { Team, TeamSeason } from "../../../common/types.ts";

const ACADEMY_REGIONS = new Set(["Army", "Navy", "Air Force"]);
const HORIZON = 8;
const CPU_YEARS = 4;

const active = (contract: OocContract) => contract.cancelled !== true;

const marketGame = (contract: OocContract) =>
	active(contract) && !contract.seriesId.startsWith("slate-");

export const liveContracts = async () => {
	const rows = await idb.cache.oocContracts.getAll();
	return rows.filter(active);
};

const conferenceName = (cid: number) =>
	g.get("confs").find((conf) => conf.cid === cid)?.name ?? "";

const tierOf = (team: Team, cid: number): CollegiateTier => {
	if (
		team.collegiateTier === "P4" ||
		team.collegiateTier === "G6" ||
		team.collegiateTier === "FCS"
	) {
		return team.collegiateTier;
	}
	const tier = g.get("confs").find((conf) => conf.cid === cid)?.collegiateTier;
	if (tier === "P4" || tier === "G6" || tier === "FCS") {
		return tier;
	}
	return "FCS";
};

const specGames = (name: string, memberCount: number, cid: number) => {
	const policies = Object.hasOwn(g, "collegiateConferencePolicies")
		? g.get("collegiateConferencePolicies")
		: undefined;
	const spec = getCollegiateConferenceScheduleSpec(name, policies?.[cid]);
	const target = conferenceGameTarget(spec, memberCount);
	// The Pac-12 flex game is one of the 12 dates and is not a conference game.
	return target + (isPac12FlexSlate(name, memberCount, spec.games) ? 1 : 0);
};

export type SchedulingSchool = OocSchool & {
	name: string;
	colors: [string, string, string];
	cid: number;
	imgURL?: string;
	imgURLSmall?: string;
	neutralConference: boolean;
	minimumPowerGames: number;
};

const rivalryAbbrevs = () => {
	const busy = new Set<string>();
	for (const conf of g.get("confs")) {
		const spec = getCollegiateConferenceScheduleSpec(conf.name);
		for (const pair of rivalryWeekAbbrevPairs(spec)) {
			busy.add(pair[0]);
			busy.add(pair[1]);
		}
	}
	return busy;
};

export const loadSchedulingSchools = async (season: number) => {
	await ensureCollegiateDeals(season);
	const teams = await idb.cache.teams.getAll();
	const seasons = await idb.cache.teamSeasons.getAll();
	const seasonByTid = new Map<number, TeamSeason>();
	const priorByTid = new Map<number, TeamSeason>();
	for (const row of seasons) {
		if (row.season === season) {
			seasonByTid.set(row.tid, row);
		} else if (row.season === season - 1) {
			priorByTid.set(row.tid, row);
		}
	}
	const memberCounts = new Map<number, number>();
	for (const row of teams) {
		if (row.disabled) {
			continue;
		}
		memberCounts.set(row.cid, (memberCounts.get(row.cid) ?? 0) + 1);
	}
	const deals = g.get("collegiateMediaDeals") ?? [];
	const cfp = g.get("collegiateCfpDeal");
	const contracts = await idb.cache.oocContracts.getAll();
	const schools: SchedulingSchool[] = [];
	for (const row of teams) {
		if (row.disabled) {
			continue;
		}
		const teamSeason = seasonByTid.get(row.tid);
		const name = conferenceName(row.cid);
		const tier = tierOf(row, row.cid);
		const members = memberCounts.get(row.cid) ?? 1;
		const media = mediaForSchool(deals, row.cid, row.region, members);
		const cfpShare = cfpForSchool(cfp, row.cid, row.region, members);
		const alumni = teamSeason
			? alumniDonationsForTeam(row, teamSeason, season, priorByTid.get(row.tid))
			: donationRevenue(tier, 50, 50, 50);
		const nilPool = isFederalSupportSchool(row.region)
			? 0
			: getTeamNilPoolLimit(row, teamSeason);
		const rosterBudget = isFederalSupportSchool(row.region)
			? 0
			: typeof row.budget.nil === "number"
				? row.budget.nil
				: nilPool;
		const donorCash = postedDonorRevenue(alumni, nilPool) - rosterBudget;
		const federal = ACADEMY_REGIONS.has(row.region) ? FEDERAL_SUPPORT : 0;
		const promised = contracts
			.filter(
				(contract) =>
					active(contract) &&
					contract.season === season &&
					contract.homeTid === row.tid,
			)
			.reduce((sum, contract) => sum + contract.guarantee, 0);
		const games = specGames(name, members, row.cid);
		const abbrev = teamSeason?.abbrev ?? row.abbrev;
		schools.push({
			tid: row.tid,
			abbrev,
			region: row.region,
			name: row.name,
			conference: name,
			tier,
			prestige: teamSeason?.prestige ?? 50,
			stadiumCapacity: teamSeason?.stadiumCapacity ?? row.stadiumCapacity,
			conferenceGames: name === "FBS Independents" ? 0 : games,
			neutralConference:
				(abbrev === "UF" ||
					abbrev === "UGA" ||
					abbrev === "OU" ||
					abbrev === "UT") &&
				name === "SEC",
			availableCash:
				(teamSeason?.cash ?? 0) +
				media +
				cfpShare +
				donorCash +
				federal -
				promised,
			colors: row.colors,
			cid: row.cid,
			imgURL: row.imgURL || COLLEGIATE_LOGO_MAP[row.region],
			imgURLSmall: row.imgURLSmall,
			minimumPowerGames:
				getCollegiateConferenceScheduleSpec(name).minimumPowerGames ?? 0,
		});
	}
	return { schools, contracts };
};

const pairExists = (
	contracts: readonly OocContract[],
	season: number,
	left: number,
	right: number,
) =>
	contracts.some(
		(contract) =>
			!contract.seriesId.startsWith("slate-") &&
			contract.season === season &&
			pairKey(contract.homeTid, contract.awayTid) === pairKey(left, right),
	);

const abbrevFor = async (tid: number, season: number) => {
	const teamSeason = await idb.cache.teamSeasons.indexGet(
		"teamSeasonsBySeasonTid",
		[season, tid],
	);
	if (teamSeason?.abbrev) {
		return teamSeason.abbrev;
	}
	const team = await idb.cache.teams.get(tid);
	return team?.abbrev;
};

const addRows = async (rows: OocContract[]) => {
	if (rows.length === 0) {
		return;
	}
	for (const row of rows) {
		if (row.week !== 0) {
			continue;
		}
		const abbrev = await abbrevFor(row.homeTid, row.season);
		if (!weekZeroContractAllowed(row, abbrev)) {
			throw new Error(
				"Week 0 is only for a Hawaii home game or a neutral-site international invite",
			);
		}
	}
	await idb.cache.oocContracts.addAll(rows);
};

const standingWeek = (left: string, right: string, busy: Set<string>) => {
	if (busy.has(left) || busy.has(right)) {
		return undefined;
	}
	return 13;
};

export const prepareOocScheduling = async () => {
	if (!g.get("collegiateMode") || !isSport("football")) {
		return;
	}
	const season = g.get("season");
	const alreadyDrawn = await idb.cache.oocContracts.getAll();
	if (
		alreadyDrawn.some(
			(contract) =>
				contract.cancelled !== true &&
				contract.season === season &&
				contract.seriesId.startsWith("slate-"),
		)
	) {
		await backfillOpenHoles(season);
		return;
	}
	const { schools, contracts } = await loadSchedulingSchools(season);
	const byAbbrev = new Map(schools.map((school) => [school.abbrev, school]));
	const byTid = new Map(schools.map((school) => [school.tid, school]));
	const busy = rivalryAbbrevs();
	const next: OocContract[] = [];
	const seen: OocContract[] = [...contracts];

	for (const pair of STANDING_RIVALRIES) {
		const left = byAbbrev.get(pair[0]);
		const right = byAbbrev.get(pair[1]);
		if (!left || !right) {
			continue;
		}
		const week = standingWeek(pair[0], pair[1], busy);
		for (let offset = 0; offset < HORIZON; offset++) {
			const year = season + offset;
			if (pairExists(seen, year, left.tid, right.tid)) {
				continue;
			}
			const yearHomeAbbrev = rivalryHomeAbbrev(pair, year);
			const yearHome = yearHomeAbbrev === left.abbrev ? left : right;
			const yearAway = yearHome.tid === left.tid ? right : left;
			const fees = buyoutFees(0);
			const row: OocContract = {
				seriesId: `rivalry-${pair[0]}-${pair[1]}`,
				season: year,
				homeTid: yearHome.tid,
				awayTid: yearAway.tid,
				site: "campus",
				designatedHomeTid: yearHome.tid,
				guarantee: 0,
				buyoutWithinTwoYears: fees.withinTwoYears,
				buyoutWithinOneYear: fees.withinOneYear,
				rivalry: true,
				...(week !== undefined ? { week } : {}),
			};
			next.push(row);
			seen.push(row);
		}
	}

	const acc = schools.filter((school) => school.conference === "ACC");
	const notreDame = byAbbrev.get("ND");
	if (notreDame) {
		for (let offset = 0; offset < HORIZON; offset++) {
			const year = season + offset;
			const picked = notreDameAccSlice(
				acc.map((school) => school.abbrev),
				year,
			);
			picked.forEach((abbrev, index) => {
				const opponent = byAbbrev.get(abbrev);
				if (!opponent || pairExists(seen, year, notreDame.tid, opponent.tid)) {
					return;
				}
				const ndHome = (year + index) % 2 === 0;
				const home = ndHome ? notreDame : opponent;
				const away = ndHome ? opponent : notreDame;
				const guarantee = guaranteeForVisit(home, away);
				const fees = buyoutFees(guarantee);
				const row: OocContract = {
					seriesId: `nd-acc-${year}-${abbrev}`,
					season: year,
					homeTid: home.tid,
					awayTid: away.tid,
					site: "campus",
					designatedHomeTid: home.tid,
					guarantee,
					buyoutWithinTwoYears: fees.withinTwoYears,
					buyoutWithinOneYear: fees.withinOneYear,
					rivalry: false,
				};
				next.push(row);
				seen.push(row);
			});
		}
	}

	const hawaii = byAbbrev.get(HAWAII_ABBREV);
	if (
		hawaii &&
		!seen.some(
			(contract) =>
				contract.season === season &&
				contract.week === 0 &&
				(contract.homeTid === hawaii.tid || contract.awayTid === hawaii.tid),
		)
	) {
		const hawaiiRandom = makeSeededRandom((season * 7919 + 29) >>> 0);
		let visitor = pickHawaiiVisitor(schools, new Set([hawaii.tid]));
		let userPassedOnHawaii = false;
		if (
			visitor &&
			visitor.tid === g.get("userTid") &&
			local.autoPlayUntil &&
			!schoolAcceptsWeekZero(visitor.prestige, hawaiiRandom)
		) {
			userPassedOnHawaii = true;
			visitor = pickHawaiiVisitor(
				schools,
				new Set([hawaii.tid, g.get("userTid")]),
			);
		}
		const hawaiiOffered =
			!!visitor && visitor.tid === g.get("userTid") && !local.autoPlayUntil;
		let hawaiiFilled = false;
		const guarantee = visitor ? guaranteeForVisit(hawaii, visitor) : 0;
		if (visitor && hawaii.availableCash >= guarantee) {
			const fees = buyoutFees(guarantee);
			const row: OocContract = {
				seriesId: `hawaii-${season}`,
				season,
				homeTid: hawaii.tid,
				awayTid: visitor.tid,
				site: "campus",
				designatedHomeTid: hawaii.tid,
				guarantee,
				buyoutWithinTwoYears: fees.withinTwoYears,
				buyoutWithinOneYear: fees.withinOneYear,
				rivalry: false,
				week: 0,
				...(hawaiiOffered ? { inviteResponse: "offered" as const } : {}),
			};
			next.push(row);
			seen.push(row);
			hawaiiFilled = true;
			const paycheck = (guarantee * 1000).toLocaleString("en-US");
			if (hawaiiOffered) {
				await commissionerMessage(
					"Week 0 at Hawaii",
					`<p>Hawaii invited you to play in Honolulu on Week 0. The guarantee is $${paycheck}.</p>${schedulingPageLink()}`,
				);
			} else if (visitor.tid === g.get("userTid")) {
				await commissionerMessage(
					"Week 0 at Hawaii",
					`<p>You accepted the Week 0 trip to Hawaii. The guarantee is $${paycheck}.</p>`,
				);
			}
		}
		if (userPassedOnHawaii) {
			const replacement =
				hawaiiFilled && visitor && visitor.tid !== g.get("userTid")
					? `${schoolLabel(visitor)} will make the trip.`
					: "Nobody else took the trip.";
			await commissionerMessage(
				"Week 0 at Hawaii",
				`<p>You passed on the Week 0 trip to Hawaii. ${replacement}</p>`,
			);
		}
	}

	const excludedFromWeekZero = new Set<number>();
	if (hawaii) {
		excludedFromWeekZero.add(hawaii.tid);
	}
	for (const contract of seen) {
		if (contract.season === season && contract.week === 0) {
			excludedFromWeekZero.add(contract.homeTid);
			excludedFromWeekZero.add(contract.awayTid);
		}
	}
	const alreadyInvited = seen.some(
		(contract) =>
			contract.season === season &&
			contract.seriesId.startsWith("international-"),
	);
	const inviteRandom = makeSeededRandom((season * 7919 + 13) >>> 0);
	const invites = alreadyInvited
		? []
		: pickInternationalInvites(
				schools.map((school) => ({
					tid: school.tid,
					conference: school.conference,
					tier: school.tier,
					prestige: school.prestige,
				})),
				excludedFromWeekZero,
				{
					userTid: g.get("userTid"),
					autoDecideUser: !!local.autoPlayUntil,
					random: inviteRandom,
				},
			);
	for (const invite of invites) {
		const home = byTid.get(invite.homeTid);
		const away = byTid.get(invite.awayTid);
		if (!home || !away || pairExists(seen, season, home.tid, away.tid)) {
			continue;
		}
		const row: OocContract = {
			seriesId: internationalSeriesId(seen, season, invite.event.id),
			season,
			homeTid: home.tid,
			awayTid: away.tid,
			site: "neutral",
			designatedHomeTid: home.tid,
			guarantee: 0,
			buyoutWithinTwoYears: 0,
			buyoutWithinOneYear: 0,
			rivalry: false,
			week: 0,
			appearanceFee: invite.appearanceFee,
			internationalSite: invite.event.city,
			eventName: invite.event.name,
			...(invite.offeredToUser ? { inviteResponse: "offered" as const } : {}),
		};
		next.push(row);
		seen.push(row);
		if (home.tid === g.get("userTid") || away.tid === g.get("userTid")) {
			const opponent = home.tid === g.get("userTid") ? away : home;
			const paycheck = (invite.appearanceFee * 1000).toLocaleString("en-US");
			const place = `${invite.event.stadium} in ${invite.event.city}`;
			if (invite.offeredToUser) {
				await commissionerMessage(
					invite.event.name,
					`<p>${invite.event.name} invited you to play ${schoolLabel(opponent)} at ${place} on Week 0. Both schools receive $${paycheck}.</p>${schedulingPageLink()}`,
				);
			} else {
				await commissionerMessage(
					invite.event.name,
					`<p>You accepted ${invite.event.name} against ${schoolLabel(opponent)} at ${place}. Both schools receive $${paycheck}.</p>`,
				);
			}
		}
	}

	const userTid = g.get("userTid");
	const user = byTid.get(userTid);
	for (let offset = 0; offset <= CPU_YEARS; offset++) {
		const year = season + offset;
		for (const school of schools) {
			if (school.tid === userTid || school.tier === "FCS") {
				continue;
			}
			const slots = () =>
				oocSlots(school.conferenceGames) -
				seen.filter(
					(contract) =>
						active(contract) &&
						contract.season === year &&
						contract.week !== 0 &&
						(contract.homeTid === school.tid ||
							contract.awayTid === school.tid),
				).length;
			const userFiveHome =
				!!user &&
				campusConferenceHomes(
					user.abbrev,
					year,
					user.conferenceGames,
					user.neutralConference,
				) >= 5;
			const reserve = school.tier === "P4" && userFiveHome ? 2 : 1;
			if (slots() <= reserve) {
				continue;
			}
			const powerGames = seen.filter((contract) => {
				if (
					!active(contract) ||
					contract.season !== year ||
					(contract.homeTid !== school.tid && contract.awayTid !== school.tid)
				) {
					return false;
				}
				const otherId =
					contract.homeTid === school.tid ? contract.awayTid : contract.homeTid;
				const other = byTid.get(otherId);
				return other?.tier === "P4" || other?.abbrev === "ND";
			}).length;
			const needPower =
				school.minimumPowerGames > 0 &&
				school.conferenceGames + powerGames < school.minimumPowerGames;
			const candidates = schools
				.filter((other) => other.tid !== school.tid && other.tid !== userTid)
				.sort((left, right) => left.tid - right.tid);
			const trySign = (
				kind: OfferKind,
				opponent: SchedulingSchool,
				userHomeFirst: boolean,
			) => {
				if (pairExists(seen, year, school.tid, opponent.tid)) {
					return false;
				}
				const result = evaluateOffer({
					user: school,
					opponent,
					kind,
					firstSeason: year,
					currentSeason: season,
					userHomeFirst,
					cpu: true,
					availability: (tid, offerSeason) => {
						const row = byTid.get(tid);
						if (!row) {
							return {
								season: offerSeason,
								signedOoc: oocSlots(0),
								fcsOpponents: 1,
								roadOoc: 1,
								neutralOoc: 0,
								playsAtHawaii: false,
							};
						}
						const games = seen.filter(
							(contract) =>
								active(contract) &&
								contract.season === offerSeason &&
								contract.week !== 0 &&
								(contract.homeTid === tid || contract.awayTid === tid),
						);
						return {
							season: offerSeason,
							signedOoc: games.length,
							fcsOpponents: games.filter((contract) => {
								const otherId =
									contract.homeTid === tid
										? contract.awayTid
										: contract.homeTid;
								return byTid.get(otherId)?.tier === "FCS";
							}).length,
							roadOoc: games.filter(
								(contract) =>
									contract.awayTid === tid && contract.site === "campus",
							).length,
							neutralOoc: games.filter(
								(contract) => contract.site === "neutral",
							).length,
							playsAtHawaii: seen.some(
								(contract) =>
									active(contract) &&
									contract.season === offerSeason &&
									contract.awayTid === tid &&
									byTid.get(contract.homeTid)?.abbrev === HAWAII_ABBREV,
							),
						};
					},
				});
				if (!result.ok) {
					return false;
				}
				const rows = contractsFromLegs(
					`cpu-${school.tid}-${opponent.tid}-${kind}-${year}`,
					result.legs,
				);
				for (const row of rows) {
					if (pairExists(seen, row.season, row.homeTid, row.awayTid)) {
						return false;
					}
				}
				next.push(...rows);
				seen.push(...rows);
				return true;
			};
			if (needPower) {
				const power = candidates.find(
					(other) =>
						(other.tier === "P4" || other.abbrev === "ND") &&
						trySign("homeAndHome", other, true),
				);
				void power;
			}
			if (slots() > reserve) {
				const buyer = candidates.find(
					(other) =>
						other.tier !== "P4" &&
						other.abbrev !== "ND" &&
						trySign("buy", other, true),
				);
				void buyer;
			}
		}
	}

	await addRows(next);
	await ensureSeasonSlate(schools);
};

const slateId = (season: number) => `slate-${season}`;

const ensureSeasonSlate = async (schools: SchedulingSchool[]) => {
	const season = g.get("season");
	const existing = await idb.cache.oocContracts.getAll();
	const slateRows = existing.filter(
		(contract) =>
			active(contract) &&
			contract.season === season &&
			contract.seriesId.startsWith("slate-"),
	);
	if (slateRows.length > 0) {
		return;
	}
	const schoolByTid = new Map(schools.map((school) => [school.tid, school]));
	const generated = newScheduleGood(
		schools.map((school) => ({
			tid: school.tid,
			region: school.region,
			abbrev: school.abbrev,
			seasonAttrs: {
				cid: school.cid,
				did: school.cid,
				abbrev: school.abbrev,
			},
		})),
		undefined,
		existing.filter((contract) => {
			if (!active(contract) || contract.seriesId.startsWith("slate-")) {
				return false;
			}
			const home = schoolByTid.get(contract.homeTid);
			const away = schoolByTid.get(contract.awayTid);
			return !(
				home &&
				away &&
				home.cid === away.cid &&
				home.conference !== "FBS Independents"
			);
		}),
	);
	const dated = addDaysToSchedule(
		generated.tids.map(([homeTid, awayTid]) => ({ homeTid, awayTid })),
	);
	const byTid = new Map(schools.map((school) => [school.tid, school]));
	const rows: OocContract[] = [];
	for (const game of dated) {
		const home = byTid.get(game.homeTid);
		const away = byTid.get(game.awayTid);
		if (!home || !away) {
			continue;
		}
		const already = existing.some(
			(contract) =>
				active(contract) &&
				contract.season === season &&
				pairKey(contract.homeTid, contract.awayTid) ===
					pairKey(game.homeTid, game.awayTid),
		);
		const conference =
			home.cid === away.cid && home.conference !== "FBS Independents";
		if (already) {
			const signed = existing.find(
				(contract) =>
					active(contract) &&
					contract.season === season &&
					pairKey(contract.homeTid, contract.awayTid) ===
						pairKey(game.homeTid, game.awayTid),
			);
			if (signed && conference) {
				signed.cancelled = true;
				await idb.cache.oocContracts.put(signed);
			} else {
				if (signed && signed.week === undefined) {
					signed.week = game.day;
					await idb.cache.oocContracts.put(signed);
				}
				continue;
			}
		}
		const academy =
			(home.region === "Army" && away.region === "Air Force") ||
			(home.region === "Air Force" && away.region === "Army") ||
			(home.region === "Navy" && away.region === "Air Force") ||
			(home.region === "Air Force" && away.region === "Navy");
		const fees = buyoutFees(0);
		rows.push({
			seriesId: slateId(season),
			season,
			homeTid: game.homeTid,
			awayTid: game.awayTid,
			site: isNeutralConferencePair(home.abbrev, away.abbrev)
				? "neutral"
				: "campus",
			designatedHomeTid: game.homeTid,
			guarantee: 0,
			buyoutWithinTwoYears: fees.withinTwoYears,
			buyoutWithinOneYear: fees.withinOneYear,
			rivalry: false,
			week: game.day,
			cancelled: conference || academy ? undefined : true,
		});
	}
	// Open dates stay off the board. The cancelled flag marks a filler the
	// season can still use, without showing an opponent.
	for (const row of rows) {
		if (row.cancelled) {
			row.cancelled = false;
			row.seriesId = `${slateId(season)}-open`;
		}
	}
	await addRows(rows);
	await seatExistingContracts(season);
};

const seatExistingContracts = async (season: number) => {
	const rows = await idb.cache.oocContracts.getAll();
	const lockedWeek = (tid: number, week: number) =>
		rows.some(
			(row) =>
				active(row) &&
				row.season === season &&
				row.seriesId === slateId(season) &&
				row.week === week &&
				(row.homeTid === tid || row.awayTid === tid),
		);
	for (const contract of rows) {
		if (
			!active(contract) ||
			contract.season !== season ||
			contract.seriesId.startsWith("slate-") ||
			contract.week === undefined ||
			contract.week < 1
		) {
			continue;
		}
		if (
			lockedWeek(contract.homeTid, contract.week) ||
			lockedWeek(contract.awayTid, contract.week)
		) {
			const open = Array.from({ length: 13 }, (_, index) => index + 1).find(
				(week) =>
					!lockedWeek(contract.homeTid, week) &&
					!lockedWeek(contract.awayTid, week),
			);
			if (open === undefined) {
				continue;
			}
			contract.week = open;
			await idb.cache.oocContracts.put(contract);
		}
		await seatSignedGame(contract);
	}
};

export const seatSignedGame = async (contract: OocContract) => {
	if (contract.week === undefined || contract.week < 1 || contract.week > 13) {
		return;
	}
	const rows = await idb.cache.oocContracts.getAll();
	const openOn = (tid: number) =>
		rows.find(
			(row) =>
				active(row) &&
				row.seriesId.endsWith("-open") &&
				row.season === contract.season &&
				row.week === contract.week &&
				(row.homeTid === tid || row.awayTid === tid),
		);
	const homeGame = openOn(contract.homeTid);
	const awayGame = openOn(contract.awayTid);
	const displaced: number[] = [];
	const seen = new Set<number>();
	for (const game of [homeGame, awayGame]) {
		if (!game?.id || seen.has(game.id)) {
			continue;
		}
		seen.add(game.id);
		const other =
			game.homeTid === contract.homeTid || game.homeTid === contract.awayTid
				? game.awayTid
				: game.homeTid;
		if (other !== contract.homeTid && other !== contract.awayTid) {
			displaced.push(other);
		}
		game.cancelled = true;
		await idb.cache.oocContracts.put(game);
	}
	for (const row of rows) {
		if (
			!row.id ||
			seen.has(row.id) ||
			!active(row) ||
			!row.seriesId.endsWith("-open") ||
			row.season !== contract.season ||
			pairKey(row.homeTid, row.awayTid) !==
				pairKey(contract.homeTid, contract.awayTid)
		) {
			continue;
		}
		row.cancelled = true;
		await idb.cache.oocContracts.put(row);
	}
	if (displaced.length === 2 && displaced[0] !== displaced[1]) {
		const fees = buyoutFees(0);
		await addRows([
			{
				seriesId: `${slateId(contract.season)}-open`,
				season: contract.season,
				homeTid: displaced[0]!,
				awayTid: displaced[1]!,
				site: "campus",
				designatedHomeTid: displaced[0]!,
				guarantee: 0,
				buyoutWithinTwoYears: fees.withinTwoYears,
				buyoutWithinOneYear: fees.withinOneYear,
				rivalry: false,
				week: contract.week,
			},
		]);
	}
	await backfillOpenHoles(contract.season);
};

export const backfillOpenHoles = async (season: number) => {
	const rows = await idb.cache.oocContracts.getAll();
	const seasonRows = rows.filter(
		(row) =>
			active(row) &&
			row.season === season &&
			row.week !== undefined &&
			row.week >= 1 &&
			row.week <= 13,
	);
	if (!seasonRows.some((row) => row.seriesId.startsWith("slate-"))) {
		return;
	}
	const teams = (await idb.cache.teams.getAll()).filter(
		(team) => !team.disabled,
	);
	const teamByTid = new Map(teams.map((team) => [team.tid, team]));
	const busyWeeks = new Map<number, Set<number>>();
	const opponents = new Map<number, Set<number>>();
	for (const team of teams) {
		busyWeeks.set(team.tid, new Set());
		opponents.set(team.tid, new Set());
	}
	for (const row of seasonRows) {
		busyWeeks.get(row.homeTid)?.add(row.week!);
		busyWeeks.get(row.awayTid)?.add(row.week!);
		opponents.get(row.homeTid)?.add(row.awayTid);
		opponents.get(row.awayTid)?.add(row.homeTid);
	}

	const isShort = (tid: number) => (busyWeeks.get(tid)?.size ?? 12) < 12;
	const adjacentEmpty = (tid: number, week: number) => {
		const busy = busyWeeks.get(tid);
		if (!busy) {
			return false;
		}
		return (
			(week > 1 && !busy.has(week - 1)) || (week < 13 && !busy.has(week + 1))
		);
	};
	const canPair = (leftTid: number, rightTid: number) => {
		if (leftTid === rightTid) {
			return false;
		}
		if (opponents.get(leftTid)?.has(rightTid)) {
			return false;
		}
		const left = teamByTid.get(leftTid);
		const right = teamByTid.get(rightTid);
		if (!left || !right) {
			return false;
		}
		if (
			left.cid === right.cid &&
			conferenceName(left.cid) !== "FBS Independents"
		) {
			return false;
		}
		return true;
	};

	const created: OocContract[] = [];
	const fees = buyoutFees(0);
	let paired = true;
	while (paired) {
		paired = false;
		let best:
			| { week: number; left: number; right: number; score: number }
			| undefined;
		for (let week = 1; week <= 13; week++) {
			const openTids = teams
				.map((team) => team.tid)
				.filter((tid) => isShort(tid) && !busyWeeks.get(tid)?.has(week));
			for (let i = 0; i < openTids.length; i++) {
				for (let j = i + 1; j < openTids.length; j++) {
					const left = openTids[i]!;
					const right = openTids[j]!;
					if (!canPair(left, right)) {
						continue;
					}
					const score =
						Number(adjacentEmpty(left, week)) +
						Number(adjacentEmpty(right, week));
					if (!best || score > best.score) {
						best = { week, left, right, score };
					}
				}
			}
		}
		if (!best) {
			break;
		}
		busyWeeks.get(best.left)!.add(best.week);
		busyWeeks.get(best.right)!.add(best.week);
		opponents.get(best.left)!.add(best.right);
		opponents.get(best.right)!.add(best.left);
		created.push({
			seriesId: `${slateId(season)}-open`,
			season,
			homeTid: best.left,
			awayTid: best.right,
			site: "campus",
			designatedHomeTid: best.left,
			guarantee: 0,
			buyoutWithinTwoYears: fees.withinTwoYears,
			buyoutWithinOneYear: fees.withinOneYear,
			rivalry: false,
			week: best.week,
		});
		paired = true;
	}
	await addRows(created);
};

const teamSeason = async (season: number, tid: number) => {
	const row = await idb.cache.teamSeasons.indexGet("teamSeasonsBySeasonTid", [
		season,
		tid,
	]);
	if (!row) {
		throw new Error("That school has no books for this season");
	}
	return row;
};

const moveCash = async (
	payerTid: number,
	payeeTid: number,
	amount: number,
	season: number,
) => {
	if (amount <= 0) {
		return;
	}
	const payer = await teamSeason(season, payerTid);
	const payee = await teamSeason(season, payeeTid);
	if (payer.cash < amount) {
		throw new Error("The buyout is more than the cash on hand");
	}
	postBuyout(payer, payee, amount);
	await idb.cache.teamSeasons.put(payer);
	await idb.cache.teamSeasons.put(payee);
};

const readSeriesSeasons = (
	kind: OfferKind,
	seasons: unknown,
	currentSeason: number,
): number[] | undefined => {
	if (
		seasons === undefined ||
		(kind !== "homeAndHome" && kind !== "twoForOne")
	) {
		return undefined;
	}
	if (
		!Array.isArray(seasons) ||
		!seasons.every((year): year is number => typeof year === "number")
	) {
		throw new Error("That series needs a season for each game");
	}
	const error = seriesSeasonError(kind, seasons, currentSeason);
	if (error) {
		throw new Error(error);
	}
	return [...seasons];
};

const readReturnIndex = (value: unknown): 0 | 1 | 2 | undefined => {
	if (value === undefined) {
		return undefined;
	}
	if (value === 0 || value === 1 || value === 2) {
		return value;
	}
	throw new Error("Pick which season is the return game");
};

export const signOocContract = async (input: {
	opponentTid: number;
	kind: OfferKind;
	firstSeason: number;
	userHomeFirst?: boolean;
	designatedHomeTid?: number;
	week?: number;
	seasons?: number[];
	twoForOneReturnIndex?: number;
}) => {
	const season = g.get("season");
	if (
		!Number.isInteger(input.firstSeason) ||
		input.firstSeason < season ||
		input.firstSeason > season + HORIZON
	) {
		throw new Error("That season is outside the scheduling window");
	}
	const seasons = readSeriesSeasons(input.kind, input.seasons, season);
	const twoForOneReturnIndex =
		input.kind === "twoForOne"
			? readReturnIndex(input.twoForOneReturnIndex)
			: undefined;
	if (input.week === 0) {
		throw new Error(
			"Week 0 is only for a Hawaii home game or a neutral-site international invite",
		);
	}
	const { schools, contracts } = await loadSchedulingSchools(season);
	const user = schools.find((school) => school.tid === g.get("userTid"));
	const opponent = schools.find((school) => school.tid === input.opponentTid);
	if (!user || !opponent) {
		throw new Error("That school is not in this league");
	}
	if (user.tid === opponent.tid) {
		throw new Error("Pick another school");
	}
	if (user.cid === opponent.cid && user.conference !== "FBS Independents") {
		throw new Error(`${opponent.abbrev} is already on the conference slate`);
	}
	const booksThisSeason = (seasons ?? [input.firstSeason]).includes(season);
	if (
		input.week !== undefined &&
		input.week >= 1 &&
		input.week <= 13 &&
		booksThisSeason
	) {
		const taken = contracts.some(
			(contract) =>
				active(contract) &&
				contract.season === season &&
				contract.week === input.week &&
				!contract.seriesId.endsWith("-open") &&
				(contract.homeTid === opponent.tid ||
					contract.awayTid === opponent.tid),
		);
		if (taken) {
			throw new Error(`${opponent.abbrev} already has a game that Saturday`);
		}
	}
	const byTid = new Map(schools.map((school) => [school.tid, school]));
	const result = evaluateOffer({
		user,
		opponent,
		kind: input.kind,
		firstSeason: input.firstSeason,
		currentSeason: season,
		userHomeFirst: input.userHomeFirst,
		designatedHomeTid: input.designatedHomeTid,
		...(seasons ? { seasons } : {}),
		...(twoForOneReturnIndex !== undefined ? { twoForOneReturnIndex } : {}),
		cpu: false,
		availability: (tid, offerSeason) => {
			const games = contracts.filter(
				(contract) =>
					marketGame(contract) &&
					contract.season === offerSeason &&
					contract.week !== 0 &&
					(contract.homeTid === tid || contract.awayTid === tid),
			);
			return {
				season: offerSeason,
				signedOoc: games.length,
				fcsOpponents: games.filter((contract) => {
					const other =
						contract.homeTid === tid ? contract.awayTid : contract.homeTid;
					return byTid.get(other)?.tier === "FCS";
				}).length,
				roadOoc: games.filter(
					(contract) => contract.awayTid === tid && contract.site === "campus",
				).length,
				neutralOoc: games.filter((contract) => contract.site === "neutral")
					.length,
				playsAtHawaii: contracts.some(
					(contract) =>
						active(contract) &&
						contract.season === offerSeason &&
						contract.awayTid === tid &&
						byTid.get(contract.homeTid)?.abbrev === HAWAII_ABBREV,
				),
			};
		},
	});
	if (!result.ok) {
		throw new Error(result.reason);
	}
	for (const leg of result.legs) {
		if (pairExists(contracts, leg.season, leg.home.tid, leg.away.tid)) {
			throw new Error(
				`${leg.home.abbrev} and ${leg.away.abbrev} already have a game in ${leg.season}`,
			);
		}
	}
	const rows = contractsFromLegs(
		`user-${user.tid}-${opponent.tid}-${input.kind}-${input.firstSeason}-${contracts.length}`,
		result.legs,
	);
	if (input.week !== undefined && input.week >= 1 && input.week <= 13) {
		const dated = rows.find((row) => row.season === season);
		if (dated) {
			dated.week = input.week;
		}
	}
	const warning = bowlWarning(
		user,
		opponent,
		result.legs[0]?.season ?? season,
		contracts,
	);
	await addRows(rows);
	if (rows[0]) {
		await seatSignedGame(rows[0]);
	}
	return { warning };
};

const bowlWarning = (
	user: OocSchool,
	opponent: OocSchool,
	season: number,
	contracts: readonly OocContract[],
) => {
	const fcsSide =
		user.tier === "FCS" ? user : opponent.tier === "FCS" ? opponent : undefined;
	if (!fcsSide) {
		return undefined;
	}
	if (nonScholarshipFcs(fcsSide.conference, fcsSide.abbrev)) {
		return `A win over ${fcsSide.abbrev} will not count toward a bowl.`;
	}
	const prior = contracts.some((contract) => {
		if (!active(contract) || contract.season !== season) {
			return false;
		}
		const tids = [contract.homeTid, contract.awayTid];
		return tids.includes(user.tid) && !tids.includes(fcsSide.tid);
	});
	if (prior) {
		return "A second FCS win will not count toward a bowl.";
	}
	return undefined;
};

export const cancelOoc = async (input: {
	contractId?: number;
	seriesId?: string;
	keepTid?: number;
}) => {
	const season = g.get("season");
	const rows = await idb.cache.oocContracts.getAll();
	const targets = rows.filter((contract) => {
		if (!active(contract) || contract.season < season) {
			return false;
		}
		if (input.contractId !== undefined) {
			return contract.id === input.contractId;
		}
		return contract.seriesId === input.seriesId;
	});
	if (targets.length === 0) {
		throw new Error("That game has already been played");
	}
	if (targets.some((contract) => contract.internationalSite !== undefined)) {
		throw new Error("An international invite cannot be bought out");
	}
	const earliest = targets.reduce((left, right) =>
		left.season < right.season ? left : right,
	);
	const fee = targets.reduce(
		(sum, contract) => sum + buyoutDue(contract, season),
		0,
	);
	const sides = [earliest.homeTid, earliest.awayTid];
	const userTid = g.get("userTid");
	let payee = sides.find((tid) => tid !== userTid);
	if (!sides.includes(userTid)) {
		if (input.keepTid === undefined || !sides.includes(input.keepTid)) {
			throw new Error("Choose which school stays free");
		}
		payee = sides.find((tid) => tid !== input.keepTid);
	}
	if (payee === undefined) {
		throw new Error("That series has no opponent");
	}
	await moveCash(userTid, payee, fee, season);
	for (const contract of targets) {
		contract.cancelled = true;
		await idb.cache.oocContracts.put(contract);
	}
	for (const contract of targets) {
		if (
			contract.season !== season ||
			contract.week === undefined ||
			contract.week < 1 ||
			contract.week > 13
		) {
			continue;
		}
		const busy = rows.some(
			(row) =>
				active(row) &&
				row.season === season &&
				row.week === contract.week &&
				!row.seriesId.endsWith("-open") &&
				(row.homeTid === contract.homeTid ||
					row.awayTid === contract.homeTid ||
					row.homeTid === contract.awayTid ||
					row.awayTid === contract.awayTid),
		);
		if (busy) {
			continue;
		}
		const fees = buyoutFees(0);
		await addRows([
			{
				seriesId: `${slateId(season)}-open`,
				season,
				homeTid: contract.homeTid,
				awayTid: contract.awayTid,
				site: "campus",
				designatedHomeTid: contract.homeTid,
				guarantee: 0,
				buyoutWithinTwoYears: fees.withinTwoYears,
				buyoutWithinOneYear: fees.withinOneYear,
				rivalry: false,
				week: contract.week,
			},
		]);
	}
	return { fee, payeeTid: payee };
};

const schoolLabel = (school: { region: string; name: string }) =>
	`${school.region} ${school.name}`;

const commissionerMessage = async (subject: string, text: string) => {
	await idb.cache.messages.add({
		read: false,
		from: "The Commissioner",
		year: g.get("season"),
		tid: g.get("userTid"),
		subject,
		text,
	});
};

const schedulingPageLink = () =>
	`<p><a href="${helpers.leagueUrl(["ooc_scheduling"])}">Accept or decline on the out-of-conference page</a></p>`;

const internationalSeriesId = (
	contracts: readonly OocContract[],
	season: number,
	eventId: string,
) => {
	const base = `international-${season}-${eventId}`;
	if (contracts.some((contract) => contract.seriesId === base)) {
		return `${base}-b`;
	}
	return base;
};

const acceptedWeekZeroTids = (
	contracts: readonly OocContract[],
	season: number,
) => {
	const excluded = new Set<number>();
	for (const contract of contracts) {
		if (
			contract.season === season &&
			contract.week === 0 &&
			contract.cancelled !== true &&
			contract.inviteResponse !== "offered"
		) {
			excluded.add(contract.homeTid);
			excluded.add(contract.awayTid);
		}
	}
	return excluded;
};

const inviteSchools = (schools: readonly SchedulingSchool[]) =>
	schools.map((school) => ({
		tid: school.tid,
		conference: school.conference,
		tier: school.tier,
		prestige: school.prestige,
	}));

const writeInternationalReplacement = async (event: InternationalEvent) => {
	const season = g.get("season");
	const { schools, contracts } = await loadSchedulingSchools(season);
	const excluded = acceptedWeekZeroTids(contracts, season);
	excluded.add(g.get("userTid"));
	const invites = pickInternationalInvites(inviteSchools(schools), excluded, {
		userTid: g.get("userTid"),
		autoDecideUser: true,
		count: 1,
		events: [event],
		random: makeSeededRandom((season * 7919 + 401 + event.id.length) >>> 0),
	});
	const invite = invites[0];
	if (!invite) {
		return undefined;
	}
	const home = schools.find((school) => school.tid === invite.homeTid);
	const away = schools.find((school) => school.tid === invite.awayTid);
	if (!home || !away) {
		return undefined;
	}
	await addRows([
		{
			seriesId: internationalSeriesId(contracts, season, event.id),
			season,
			homeTid: home.tid,
			awayTid: away.tid,
			site: "neutral",
			designatedHomeTid: home.tid,
			guarantee: 0,
			buyoutWithinTwoYears: 0,
			buyoutWithinOneYear: 0,
			rivalry: false,
			week: 0,
			appearanceFee: invite.appearanceFee,
			internationalSite: event.city,
			eventName: event.name,
		},
	]);
	return { home, away };
};

const writeHawaiiReplacement = async () => {
	const season = g.get("season");
	const { schools, contracts } = await loadSchedulingSchools(season);
	const hawaii = schools.find((school) => school.abbrev === HAWAII_ABBREV);
	if (!hawaii) {
		return undefined;
	}
	if (
		contracts.some(
			(contract) =>
				contract.season === season &&
				contract.week === 0 &&
				contract.cancelled !== true &&
				contract.inviteResponse !== "offered" &&
				(contract.homeTid === hawaii.tid || contract.awayTid === hawaii.tid),
		)
	) {
		return undefined;
	}
	const excluded = acceptedWeekZeroTids(contracts, season);
	excluded.add(hawaii.tid);
	excluded.add(g.get("userTid"));
	const visitor = pickHawaiiVisitor(schools, excluded);
	if (!visitor) {
		return undefined;
	}
	const guarantee = guaranteeForVisit(hawaii, visitor);
	if (hawaii.availableCash < guarantee) {
		return undefined;
	}
	const fees = buyoutFees(guarantee);
	await addRows([
		{
			seriesId: `hawaii-${season}`,
			season,
			homeTid: hawaii.tid,
			awayTid: visitor.tid,
			site: "campus",
			designatedHomeTid: hawaii.tid,
			guarantee,
			buyoutWithinTwoYears: fees.withinTwoYears,
			buyoutWithinOneYear: fees.withinOneYear,
			rivalry: false,
			week: 0,
		},
	]);
	return visitor;
};

const openUserInvite = async (seriesId: string) => {
	const season = g.get("season");
	const userTid = g.get("userTid");
	const rows = await idb.cache.oocContracts.getAll();
	return rows.find(
		(row) =>
			row.seriesId === seriesId &&
			row.season === season &&
			row.cancelled !== true &&
			row.week === 0 &&
			row.inviteResponse === "offered" &&
			(row.homeTid === userTid || row.awayTid === userTid),
	);
};

export const respondToWeekZeroInvite = async (input: {
	seriesId: string;
	accept: boolean;
}) => {
	if (g.get("phase") !== PHASE.PRESEASON) {
		throw new Error("The schedule is locked");
	}
	if (input.accept !== true && input.accept !== false) {
		throw new Error("Accept or decline the invite");
	}
	const contract = await openUserInvite(input.seriesId);
	if (!contract) {
		throw new Error("That invite is no longer open");
	}
	const { schools } = await loadSchedulingSchools(g.get("season"));
	const home = schools.find((school) => school.tid === contract.homeTid);
	const away = schools.find((school) => school.tid === contract.awayTid);
	const userTid = g.get("userTid");
	const opponent = contract.homeTid === userTid ? away : home;
	if (!home || !away || !opponent) {
		throw new Error("That invite is no longer open");
	}
	if (input.accept) {
		contract.inviteResponse = "accepted";
		await idb.cache.oocContracts.put(contract);
		const brand = brandedWeekZero(contract);
		const title = brand?.name ?? "Week 0 at Hawaii";
		const where = brand ? ` at ${brand.place}` : " in Hawaii";
		await commissionerMessage(
			title,
			`<p>You accepted ${title}${where} against ${schoolLabel(opponent)}.</p>`,
		);
		return;
	}
	contract.cancelled = true;
	await idb.cache.oocContracts.put(contract);
	const event = contract.eventName
		? internationalEventByName(contract.eventName)
		: undefined;
	if (event) {
		const replacement = await writeInternationalReplacement(event);
		await commissionerMessage(
			event.name,
			replacement
				? `<p>You declined ${event.name}. ${schoolLabel(replacement.home)} will play ${schoolLabel(replacement.away)} at ${event.stadium} in ${event.city}.</p>`
				: `<p>You declined ${event.name}. It will not be played this year.</p>`,
		);
		return;
	}
	const visitor = await writeHawaiiReplacement();
	await commissionerMessage(
		"Week 0 at Hawaii",
		visitor
			? `<p>You declined the Week 0 trip to Hawaii. ${schoolLabel(visitor)} will make the trip.</p>`
			: `<p>You declined the Week 0 trip to Hawaii.</p>`,
	);
};

export const settleUnansweredWeekZero = async () => {
	if (!g.get("collegiateMode") || !isSport("football")) {
		return;
	}
	const season = g.get("season");
	const userTid = g.get("userTid");
	const rows = await idb.cache.oocContracts.getAll();
	const open = rows.filter(
		(row) =>
			row.season === season &&
			row.cancelled !== true &&
			row.week === 0 &&
			row.inviteResponse === "offered" &&
			(row.homeTid === userTid || row.awayTid === userTid),
	);
	for (const contract of open) {
		contract.cancelled = true;
		await idb.cache.oocContracts.put(contract);
		const event = contract.eventName
			? internationalEventByName(contract.eventName)
			: undefined;
		if (event) {
			const replacement = await writeInternationalReplacement(event);
			await commissionerMessage(
				event.name,
				replacement
					? `<p>You did not answer the ${event.name} invite, so ${schoolLabel(replacement.home)} will play ${schoolLabel(replacement.away)} at ${event.stadium} in ${event.city}.</p>`
					: `<p>You did not answer the ${event.name} invite, so it will not be played this year.</p>`,
			);
			continue;
		}
		const visitor = await writeHawaiiReplacement();
		await commissionerMessage(
			"Week 0 at Hawaii",
			visitor
				? `<p>You did not answer the Week 0 invite to Hawaii, so ${schoolLabel(visitor)} will make the trip.</p>`
				: `<p>You did not answer the Week 0 invite to Hawaii.</p>`,
		);
	}
};

export const applyGameGuarantee = async (
	home: { tid: number; cash: number; expenses: { guarantee?: number } },
	awayTid: number,
	season: number,
) => {
	const rows = await idb.cache.oocContracts.getAll();
	const contract = rows.find(
		(row) =>
			active(row) &&
			row.season === season &&
			row.site === "campus" &&
			row.homeTid === home.tid &&
			row.awayTid === awayTid &&
			row.guarantee > 0,
	);
	if (!contract) {
		return;
	}
	const payee = await teamSeason(season, awayTid);
	postBuyout(home, payee, contract.guarantee);
	await idb.cache.teamSeasons.put(payee);
	contract.guarantee = 0;
	await idb.cache.oocContracts.put(contract);
};

// Both schools are paid from outside the sport. The home books are the object
// writeTeamStats saves later, so only the visitor is written here.
export const applyAppearanceFee = async (
	home: { tid: number; cash: number; revenues: { appearance?: number } },
	awayTid: number,
	season: number,
) => {
	const rows = await idb.cache.oocContracts.getAll();
	const key = pairKey(home.tid, awayTid);
	const contract = rows.find(
		(row) =>
			active(row) &&
			row.season === season &&
			row.week === 0 &&
			row.site === "neutral" &&
			(row.appearanceFee ?? 0) > 0 &&
			pairKey(row.homeTid, row.awayTid) === key,
	);
	if (!contract?.appearanceFee) {
		return;
	}
	const amount = contract.appearanceFee;
	home.cash += amount;
	home.revenues.appearance = (home.revenues.appearance ?? 0) + amount;
	const away = await teamSeason(season, awayTid);
	away.cash += amount;
	away.revenues.appearance = (away.revenues.appearance ?? 0) + amount;
	await idb.cache.teamSeasons.put(away);
	contract.appearanceFee = 0;
	await idb.cache.oocContracts.put(contract);
};

export const schedulingSummary = (
	school: OocSchool,
	season: number,
	contracts: readonly OocContract[],
) => {
	const games = contracts.filter(
		(contract) =>
			marketGame(contract) &&
			contract.season === season &&
			contract.week !== 0 &&
			(contract.homeTid === school.tid || contract.awayTid === school.tid),
	);
	const conferenceHomes = campusConferenceHomes(
		school.abbrev,
		season,
		school.conferenceGames,
		school.neutralConference,
	);
	const oocHomes = games.filter(
		(contract) =>
			contract.homeTid === school.tid && contract.site !== "neutral",
	).length;
	const neutralOoc = games.filter(
		(contract) => contract.site === "neutral",
	).length;
	const hasNeutral = school.neutralConference || neutralOoc > 0;
	const promised = games
		.filter((contract) => contract.homeTid === school.tid)
		.reduce((sum, contract) => sum + contract.guarantee, 0);
	return {
		conferenceHomes,
		campusHomes: conferenceHomes + oocHomes,
		campusTarget: campusHomeFloor(hasNeutral),
		openDates: Math.max(0, oocSlots(school.conferenceGames) - games.length),
		roadDatesLeft: Math.max(
			0,
			roadOocAllowed(
				school,
				season,
				school.abbrev === HAWAII_ABBREV,
				neutralOoc,
			) -
				games.filter(
					(contract) =>
						contract.awayTid === school.tid && contract.site === "campus",
				).length,
		),
		guaranteesPromised: promised,
		cash: school.availableCash,
	};
};
