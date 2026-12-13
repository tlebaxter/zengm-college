import { PHASE } from "../../common/constants.ts";
import { isSport } from "../../common/sportFunctions.ts";
import {
	brandedWeekZero,
	buyoutDue,
	HAWAII_ABBREV,
	OOC_BOARD_YEARS,
} from "../../common/oocScheduling.ts";
import {
	loadSchedulingSchools,
	prepareOocScheduling,
	schedulingSummary,
} from "../core/season/oocContracts.ts";
import { g } from "../util/index.ts";
import { defineView } from "../util/defineView.ts";

const academyGame = (left: string, right: string) =>
	(left === "Army" && right === "Air Force") ||
	(left === "Air Force" && right === "Army") ||
	(left === "Navy" && right === "Air Force") ||
	(left === "Air Force" && right === "Navy");

export default defineView({
	id: "oocScheduling",
	load: async ({ updateEvents }) => {
		if (
			!updateEvents.has("firstRun") &&
			!updateEvents.has("playerMovement") &&
			!updateEvents.has("newPhase")
		) {
			return;
		}
		if (!g.get("collegiateMode") || !isSport("football")) {
			return {
				enabled: false as const,
			};
		}
		try {
			if (g.get("phase") === PHASE.PRESEASON) {
				await prepareOocScheduling();
			}
			const seasonYear = g.get("season");
			const { schools, contracts } = await loadSchedulingSchools(seasonYear);
			const active = contracts.filter(
				(contract) =>
					contract.cancelled !== true &&
					!contract.seriesId.startsWith("slate-"),
			);
			const slateRows = contracts.filter(
				(contract) =>
					contract.cancelled !== true && contract.seriesId.startsWith("slate-"),
			);
			const byTid = new Map(schools.map((school) => [school.tid, school]));
			const userTid = g.get("userTid");
			const mine = (homeTid: number, awayTid: number) =>
				homeTid === userTid || awayTid === userTid;
			const slate = slateRows.filter(
				(contract) =>
					contract.season === seasonYear &&
					mine(contract.homeTid, contract.awayTid),
			);
			const signed = active.filter(
				(contract) =>
					contract.season === seasonYear &&
					contract.week !== 0 &&
					!contract.seriesId.startsWith("slate-") &&
					mine(contract.homeTid, contract.awayTid),
			);
			const emptyDays: number[] = [];
			for (let day = 1; day <= 13; day++) {
				const hasGame =
					signed.some((row) => row.week === day) ||
					slate.some((row) => row.week === day);
				if (!hasGame) {
					emptyDays.push(day);
				}
			}
			const byeDay = emptyDays.at(-1);
			const weeks = Array.from({ length: 13 }, (_, index) => {
				const day = index + 1;
				const contract = signed.find((row) => row.week === day);
				const stored = slate.find((row) => row.week === day);
				const game = contract ?? stored;
				if (!game) {
					if (day === byeDay) {
						return {
							week: day,
							kind: "bye" as const,
							locked: true,
						};
					}
					return {
						week: day,
						kind: "open" as const,
						locked: false,
					};
				}
				if (game.seriesId.endsWith("-open")) {
					return {
						week: day,
						kind: "open" as const,
						locked: false,
					};
				}
				const home = byTid.get(game.homeTid);
				const away = byTid.get(game.awayTid);
				const conference =
					!!home &&
					!!away &&
					home.cid === away.cid &&
					home.conference !== "FBS Independents";
				const academy =
					!!home && !!away && academyGame(home.region, away.region);
				return {
					week: day,
					kind: conference
						? ("conference" as const)
						: academy
							? ("academy" as const)
							: contract?.rivalry
								? ("rivalry" as const)
								: ("signed" as const),
					locked: true,
					homeTid: game.homeTid,
					awayTid: game.awayTid,
					homeAbbrev: home?.abbrev ?? "",
					awayAbbrev: away?.abbrev ?? "",
					neutral: game.site === "neutral",
					guarantee: contract?.guarantee ?? 0,
					...(contract?.id !== undefined
						? { contractId: contract.id, seriesId: contract.seriesId }
						: {}),
				};
			});
			const hawaii = active.find(
				(contract) =>
					contract.season === seasonYear &&
					contract.week === 0 &&
					contract.site === "campus" &&
					byTid.get(contract.homeTid)?.abbrev === HAWAII_ABBREV &&
					(contract.homeTid === userTid || contract.awayTid === userTid),
			);
			const international = active
				.filter(
					(contract) =>
						contract.season === seasonYear &&
						contract.week === 0 &&
						contract.site === "neutral" &&
						contract.internationalSite !== undefined,
				)
				.map((contract) => {
					const brand = brandedWeekZero(contract);
					return {
						contractId: contract.id,
						seriesId: contract.seriesId,
						homeTid: contract.homeTid,
						awayTid: contract.awayTid,
						homeAbbrev: byTid.get(contract.homeTid)?.abbrev,
						awayAbbrev: byTid.get(contract.awayTid)?.abbrev,
						site: contract.internationalSite ?? "",
						eventName: brand?.name ?? contract.internationalSite ?? "",
						place: brand?.place ?? "",
						appearanceFee: contract.appearanceFee ?? 0,
						offered: contract.inviteResponse === "offered",
						userInGame:
							contract.homeTid === userTid || contract.awayTid === userTid,
					};
				});
			const busyWeeks = new Map<number, number[]>();
			const noteBusy = (tid: number, week: number | undefined) => {
				if (week === undefined || week < 1 || week > 13) {
					return;
				}
				const weeks = busyWeeks.get(tid) ?? [];
				if (!weeks.includes(week)) {
					weeks.push(week);
				}
				busyWeeks.set(tid, weeks);
			};
			for (const contract of [...slateRows, ...active]) {
				if (
					contract.season !== seasonYear ||
					contract.seriesId.endsWith("-open")
				) {
					continue;
				}
				noteBusy(contract.homeTid, contract.week);
				noteBusy(contract.awayTid, contract.week);
			}
			const user = byTid.get(userTid);
			const summary = user
				? schedulingSummary(user, seasonYear, active)
				: undefined;
			const years = Array.from(
				{ length: OOC_BOARD_YEARS },
				(_, offset) => seasonYear + offset,
			);
			return {
				enabled: true as const,
				phase: g.get("phase"),
				canEdit: g.get("phase") === PHASE.PRESEASON,
				season: seasonYear,
				userTid,
				summary,
				weeks,
				international,
				hawaii: hawaii
					? {
							contractId: hawaii.id,
							seriesId: hawaii.seriesId,
							homeTid: hawaii.homeTid,
							awayTid: hawaii.awayTid,
							homeAbbrev: byTid.get(hawaii.homeTid)?.abbrev,
							awayAbbrev: byTid.get(hawaii.awayTid)?.abbrev,
							guarantee: hawaii.guarantee,
							offered: hawaii.inviteResponse === "offered",
						}
					: undefined,
				years: years.map((year) => ({
					season: year,
					summary: user ? schedulingSummary(user, year, active) : undefined,
					games: active
						.filter(
							(contract) =>
								contract.season === year &&
								(contract.homeTid === userTid || contract.awayTid === userTid),
						)
						.map((contract) => {
							const brand = brandedWeekZero(contract);
							return {
								id: contract.id,
								seriesId: contract.seriesId,
								homeTid: contract.homeTid,
								awayTid: contract.awayTid,
								homeAbbrev: byTid.get(contract.homeTid)?.abbrev ?? "",
								awayAbbrev: byTid.get(contract.awayTid)?.abbrev ?? "",
								site: contract.site,
								guarantee: contract.guarantee,
								rivalry: contract.rivalry,
								week: contract.week,
								buyout: buyoutDue(contract, seasonYear),
								...(contract.internationalSite
									? { internationalSite: contract.internationalSite }
									: {}),
								...(brand?.name ? { eventName: brand.name } : {}),
								...(contract.appearanceFee
									? { appearanceFee: contract.appearanceFee }
									: {}),
							};
						}),
				})),
				schools: schools.map((school) => ({
					tid: school.tid,
					abbrev: school.abbrev,
					region: school.region,
					name: school.name,
					conference: school.conference,
					tier: school.tier,
					prestige: school.prestige,
					stadiumCapacity: school.stadiumCapacity,
					conferenceGames: school.conferenceGames,
					neutralConference: school.neutralConference,
					availableCash: school.availableCash,
					cid: school.cid,
					colors: school.colors,
					...(school.imgURL ? { imgURL: school.imgURL } : {}),
					...(school.imgURLSmall ? { imgURLSmall: school.imgURLSmall } : {}),
					busyWeeks: busyWeeks.get(school.tid) ?? [],
					minimumPowerGames: school.minimumPowerGames,
				})),
				deals: active.map((contract) => ({
					id: contract.id,
					seriesId: contract.seriesId,
					season: contract.season,
					homeTid: contract.homeTid,
					awayTid: contract.awayTid,
					homeAbbrev: byTid.get(contract.homeTid)?.abbrev ?? "",
					awayAbbrev: byTid.get(contract.awayTid)?.abbrev ?? "",
					site: contract.site,
					guarantee: contract.guarantee,
					rivalry: contract.rivalry,
					week: contract.week,
					buyout: buyoutDue(contract, seasonYear),
				})),
			};
		} catch (error) {
			return {
				errorMessage:
					error instanceof Error
						? error.message
						: "The schedule could not be loaded",
			};
		}
	},
});
