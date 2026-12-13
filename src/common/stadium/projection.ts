import {
	collegiateFill,
	collegiateTicketPrice,
	effectivePop,
} from "../collegiateFinance.ts";
import { atmosphereBreakdown, type AtmosphereBreakdown } from "./atmosphere.ts";
import { openCapacity } from "./capacity.ts";
import { dscrForProject, totalAnnualDebtService } from "./funding.ts";
import { seasonLeaseCash, splitSaturdayCrowd } from "./gameday.ts";
import type { Stadium } from "./types.ts";
import { fullUpkeepCash } from "./year.ts";

export type StadiumProjectionInput = {
	stadium: Stadium;
	homeGames: number;
	schoolSize: number;
	hype: number;
	winPct: number;
	alumniWealth: number;
	pop: number;
	tier: "P4" | "G6" | "FCS" | "none";
	prestige: number;
	season: number;
	formulaCrowd?: number;
	generalPrice?: number;
};

export type StadiumFinancialProjection = {
	capacity: number;
	attendance: number;
	studentAttendance: number;
	visitorFilled: number;
	fillPct: number;
	parkingSpaces: number;
	parkedCars: number;
	revenues: {
		ticketAnnual: number;
		leaseAnnual: number;
		concessionAnnual: number;
		parkingAnnual: number;
		merchAnnual: number;
		sponsorAnnual: number;
		totalRevenue: number;
	};
	expenses: {
		upkeepAnnual: number;
		rentAnnual: number;
		totalOpEx: number;
		debtService: number;
	};
	noi: number;
	netCashflow: number;
	dscr: number | null;
	atmosphere: AtmosphereBreakdown;
};

export const projectStadiumFinances = (
	input: StadiumProjectionInput,
): StadiumFinancialProjection => {
	const capacity = openCapacity(input.stadium);
	const games = Math.max(1, Math.round(input.homeGames));

	let generalPrice = input.generalPrice ?? 45;
	let formulaCrowd = input.formulaCrowd;
	if (input.tier !== "none") {
		const pop = effectivePop(input.pop, input.tier, input.prestige);
		if (input.generalPrice === undefined) {
			generalPrice = collegiateTicketPrice(input.tier, input.hype, pop);
		}
		if (formulaCrowd === undefined) {
			const fill = collegiateFill(input.tier, input.hype, pop, input.prestige);
			formulaCrowd = Math.round(
				capacity * Math.max(0.05, Math.min(0.99, fill)),
			);
		}
	} else if (formulaCrowd === undefined) {
		formulaCrowd = Math.round(capacity * (0.45 + 0.45 * input.hype));
	}

	const split = splitSaturdayCrowd({
		stadium: input.stadium,
		formulaCrowd,
		schoolSize: input.schoolSize,
		hype: input.hype,
		generalPrice,
		rivalry: false,
		ranked: false,
		gameMatters: false,
		tripShort: true,
		visitorHype: 0.5,
	});

	const ticketAnnual = split.ticketCash * games;
	const concessionAnnual = split.concessionCash * games;
	const parkingAnnual = split.parkingCash * games;
	const merchAnnual = ticketAnnual * 0.15;
	const sponsorAnnual = ticketAnnual * 0.1;
	const leaseAnnual = seasonLeaseCash({
		zones: input.stadium.zones,
		hype: input.hype,
		winPct: input.winPct,
		alumniWealth: input.alumniWealth,
		season: input.season,
	});
	const totalRevenue =
		ticketAnnual +
		leaseAnnual +
		concessionAnnual +
		parkingAnnual +
		merchAnnual +
		sponsorAnnual;

	const upkeepAnnual = fullUpkeepCash(
		input.stadium.zones,
		input.stadium.upkeep,
	);
	const rentAnnual = input.stadium.project?.rentPerSeason ?? 0;
	const totalOpEx = upkeepAnnual + rentAnnual;
	const noi = totalRevenue - totalOpEx;
	const debtService = totalAnnualDebtService(input.stadium);
	const netCashflow = noi - debtService;
	const rawDscr = dscrForProject(noi, debtService);

	const atmosphere = atmosphereBreakdown({
		zones: input.stadium.zones,
		track: input.stadium.track,
		hype: input.hype,
		studentAttendance: split.studentAttendance,
		visitorFilled: split.visitorFilled,
		rentAway: input.stadium.project?.mode === "teardownRent",
		fieldLayout: input.stadium.fieldLayout,
		totalAttendance: split.attendance,
	});

	return {
		capacity,
		attendance: split.attendance,
		studentAttendance: split.studentAttendance,
		visitorFilled: split.visitorFilled,
		fillPct: capacity > 0 ? Math.round((split.attendance / capacity) * 100) : 0,
		parkingSpaces: split.parkingSpaces,
		parkedCars: split.parkedCars,
		revenues: {
			ticketAnnual,
			leaseAnnual,
			concessionAnnual,
			parkingAnnual,
			merchAnnual,
			sponsorAnnual,
			totalRevenue,
		},
		expenses: {
			upkeepAnnual,
			rentAnnual,
			totalOpEx,
			debtService,
		},
		noi,
		netCashflow,
		dscr: Number.isFinite(rawDscr) ? rawDscr : null,
		atmosphere,
	};
};
