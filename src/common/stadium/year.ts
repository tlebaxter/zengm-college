import { openCapacity, premiumSeats, studentSeats } from "./capacity.ts";
import { nextCondition, zoneUpkeep, dollarsToCash } from "./costs.ts";
import {
	donorCeilingCash,
	drivePledge,
	reserveFloorForTier,
	stadiumBonds,
	summarizeBondsToDebt,
} from "./funding.ts";
import { seasonLeaseCash } from "./gameday.ts";
import type { DonorInput } from "./funding.ts";
import {
	COHORT_MATURITY_SEASONS,
	CREDIT_LINE_RATE,
	type Stadium,
	type StadiumZone,
} from "./types.ts";

const clone = <T>(value: T): T => structuredClone(value);

export const fullUpkeepCash = (
	zones: StadiumZone[],
	upkeep: Stadium["upkeep"],
) => {
	const dollars = zones.reduce((sum, zone) => sum + zoneUpkeep(zone), 0);
	return dollarsToCash(upkeep === "deferred" ? dollars * 0.4 : dollars);
};

export const decayZones = (zones: StadiumZone[], upkeep: Stadium["upkeep"]) => {
	return zones.map((zone) => {
		if (
			zone.kind === "field" ||
			zone.kind === "track" ||
			zone.kind === "apron" ||
			zone.kind === "corner"
		) {
			return zone;
		}
		const condition = nextCondition(zone.condition, zone.product, upkeep);
		let closed = zone.closed;
		if (condition < 25 && (zone.kind === "stand" || zone.kind === "tower")) {
			closed = true;
		}
		return { ...zone, condition, closed };
	});
};

export const recordCohort = (stadium: Stadium, season: number) => {
	const seats = studentSeats(stadium.zones);
	const average =
		stadium.studentGames > 0
			? stadium.studentAttendanceTotal / stadium.studentGames
			: 0;
	const engaged = Math.round(Math.min(seats, average));
	const cohorts = stadium.cohorts.filter(
		(cohort) => season - cohort.season <= 40,
	);
	if (engaged > 0) {
		cohorts.push({ season, engaged });
	}
	return cohorts;
};

export const maturedThisSeason = (stadium: Stadium, season: number) => {
	return stadium.cohorts.find(
		(cohort) => cohort.season === season - COHORT_MATURITY_SEASONS,
	);
};

export const maturedEngaged = (stadium: Stadium, season: number) => {
	return stadium.cohorts.reduce((sum, cohort) => {
		if (season - cohort.season >= COHORT_MATURITY_SEASONS) {
			return sum + cohort.engaged;
		}
		return sum;
	}, 0);
};

export const hypeFromCohort = (engaged: number) => {
	return Math.min(0.03, engaged / 80000);
};

export type YearCharges = {
	upkeepCash: number;
	debtCash: number;
	rentCash: number;
	leaseCash: number;
	escrowInflow: number;
	creditLineDelta: number;
	hypeBoost: number;
	distress: boolean;
};

export const advanceStadiumYear = (input: {
	stadium: Stadium;
	season: number;
	donor: DonorInput;
	hype: number;
	winPct: number;
	alumniWealth: number;
	trailingRevenue: number;
	cash: number;
}) => {
	const stadium = clone(input.stadium);
	const charges: YearCharges = {
		upkeepCash: 0,
		debtCash: 0,
		rentCash: 0,
		leaseCash: 0,
		escrowInflow: 0,
		creditLineDelta: 0,
		hypeBoost: 0,
		distress: false,
	};

	if (stadium.project) {
		const yearsDone = input.season - stadium.project.startedSeason + 1;
		if (yearsDone >= stadium.project.totalSeasons) {
			stadium.zones = stadium.project.nextZones.map((zone) => ({
				...zone,
				closed: false,
				condition:
					zone.builtSeason >= stadium.project!.startedSeason
						? 100
						: zone.condition,
			}));
			stadium.track = stadium.project.nextTrack;
			if (stadium.project.nextSite) {
				stadium.site = stadium.project.nextSite;
			}
			if (stadium.project.nextFieldLayout) {
				stadium.fieldLayout = stadium.project.nextFieldLayout;
			}
			stadium.project = null;
		} else if (yearsDone > 0) {
			stadium.project.seasonsRemaining =
				stadium.project.totalSeasons - yearsDone;
			const closed = new Set(stadium.project.closedZoneIds);
			stadium.zones = stadium.zones.map((zone) => ({
				...zone,
				closed: closed.has(zone.id),
			}));
		}
	}

	if (stadium.drive && input.season > stadium.drive.startedSeason) {
		const index = input.season - stadium.drive.startedSeason - 1;
		if (index >= 0 && index < stadium.drive.seasonsTotal) {
			const ceiling = donorCeilingCash(input.donor);
			const pledge = drivePledge(
				Math.min(ceiling, stadium.drive.goal),
				stadium.drive.seasonsTotal,
				index,
			);
			const capped = Math.min(
				pledge,
				Math.max(0, stadium.drive.goal - stadium.drive.pledged),
			);
			stadium.drive.pledged += capped;
			stadium.donorEscrow = (stadium.donorEscrow ?? 0) + capped;
			charges.escrowInflow = capped;
			stadium.drive.seasonsLeft = Math.max(
				0,
				stadium.drive.seasonsTotal - index - 1,
			);
		}
		if (stadium.drive.seasonsLeft <= 0) {
			stadium.drive.pledged = Math.min(
				stadium.drive.goal,
				stadium.drive.pledged,
			);
		}
	}

	charges.upkeepCash = fullUpkeepCash(stadium.zones, stadium.upkeep);

	const activeBonds = stadiumBonds(stadium);
	if (activeBonds.length > 0) {
		const bondPayment = activeBonds.reduce(
			(sum, bond) => sum + bond.annualPayment,
			0,
		);
		charges.debtCash += bondPayment;
		const nextBonds = activeBonds
			.map((bond) => ({
				...bond,
				remainingYears: bond.remainingYears - 1,
			}))
			.filter((bond) => bond.remainingYears > 0);
		stadium.bonds = nextBonds;
		stadium.debt = summarizeBondsToDebt(nextBonds);
	} else {
		stadium.bonds = [];
		stadium.debt = null;
	}

	const creditLine = Math.max(0, stadium.creditLineBalance ?? 0);
	if (creditLine > 0) {
		charges.debtCash += creditLine * CREDIT_LINE_RATE;
	}

	if (stadium.project && stadium.project.rentPerSeason > 0) {
		charges.rentCash = stadium.project.rentPerSeason;
	}
	charges.leaseCash = seasonLeaseCash({
		zones: stadium.zones,
		hype: input.hype,
		winPct: input.winPct,
		alumniWealth: input.alumniWealth,
		season: input.season,
	});

	// Settle emergency credit line draws/paydowns against projected post-charge cash
	const projectedCash =
		input.cash +
		charges.leaseCash -
		charges.upkeepCash -
		charges.debtCash -
		charges.rentCash;
	const reserveFloor = reserveFloorForTier(input.donor.tier);
	let nextCreditLine = creditLine;
	if (nextCreditLine > 0 && projectedCash > reserveFloor) {
		const paydown = Math.min(nextCreditLine, projectedCash - reserveFloor);
		nextCreditLine -= paydown;
		charges.creditLineDelta = -paydown;
	} else if (projectedCash < 0) {
		const draw = Math.abs(projectedCash);
		nextCreditLine += draw;
		charges.creditLineDelta = draw;
	}
	stadium.creditLineBalance = nextCreditLine;

	stadium.zones = decayZones(stadium.zones, stadium.upkeep);
	stadium.cohorts = recordCohort(stadium, input.season);
	stadium.studentAttendanceTotal = 0;
	stadium.studentGames = 0;
	const born = maturedThisSeason(stadium, input.season);
	if (born) {
		charges.hypeBoost = hypeFromCohort(born.engaged);
	}

	const service = charges.debtCash;
	const overCap =
		input.trailingRevenue > 0 && service / input.trailingRevenue > 0.4;
	const broke = input.cash < -50000 || nextCreditLine > 0;
	if (overCap || broke) {
		stadium.distressSeasons += 1;
	} else {
		stadium.distressSeasons = 0;
	}
	charges.distress = stadium.distressSeasons >= 2;
	return { stadium, charges, openSeats: openCapacity(stadium) };
};

export const aiShouldRenovate = (stadium: Stadium) => {
	const worn = stadium.zones.filter(
		(zone) =>
			(zone.kind === "stand" || zone.kind === "tower") &&
			zone.condition < 45 &&
			!zone.closed,
	);
	return worn.sort((a, b) => a.condition - b.condition)[0];
};

export const aiWantsPremium = (
	stadium: Stadium,
	hype: number,
	alumniWealth: number,
) => {
	const seats = stadium.zones.reduce((sum, zone) => sum + zone.seats, 0);
	const premium = premiumSeats(stadium.zones);
	return hype > 0.8 && alumniWealth > 60 && seats > 0 && premium / seats < 0.04;
};

export const aiWantsStudents = (
	stadium: Stadium,
	hype: number,
	schoolSize: number,
) => {
	return hype > 0.72 && studentSeats(stadium.zones) < schoolSize * 0.08;
};
