import { DEBT_SERVICE_CAP } from "./types.ts";

const bound = (value: number, min: number, max: number) =>
	Math.max(min, Math.min(max, value));

export type DonorInput = {
	alumniSize: number;
	alumniWealth: number;
	boosterStrength: number;
	prestige: number;
	winPct: number;
	maturedEngaged: number;
	fatigue: boolean;
	academy: boolean;
	tier: "P4" | "G6" | "FCS" | "none";
};

export const donorCeilingCash = (input: DonorInput) => {
	const wealth = bound(input.alumniWealth, 0, 100) / 100;
	const wins = bound(input.winPct, 0, 1);
	const prestige = bound(input.prestige, 0, 100);
	const perAlum =
		400 *
		wealth *
		(0.35 + 0.65 * wins) *
		(0.45 + prestige / 100) *
		(1 + Math.max(0, input.boosterStrength) / 200);
	let dollars = Math.max(0, input.alumniSize) * perAlum;
	dollars += Math.max(0, input.maturedEngaged) * 80;
	if (input.fatigue) {
		dollars *= 0.45;
	}
	const donor = dollars / 1000;
	const appropriation =
		input.tier === "P4"
			? 180000
			: input.tier === "G6"
				? 45000
				: input.tier === "FCS"
					? 15000
					: 0;
	if (input.academy) {
		return Math.max(donor, appropriation);
	}
	return donor;
};

export const bondRate = (
	tier: DonorInput["tier"],
	prestige: number,
	existingServiceRatio: number,
) => {
	const base =
		tier === "P4"
			? 0.045
			: tier === "G6"
				? 0.06
				: tier === "FCS"
					? 0.075
					: 0.065;
	const prestigeAdjust = ((bound(prestige, 0, 100) - 50) / 50) * 0.01;
	const debtAdjust = Math.max(0, existingServiceRatio) * 0.02;
	return bound(base - prestigeAdjust + debtAdjust, 0.03, 0.09);
};

export const annualBondPayment = (
	principal: number,
	rate: number,
	years: number,
) => {
	if (principal <= 0 || years <= 0) {
		return 0;
	}
	if (rate <= 0) {
		return principal / years;
	}
	const growth = (1 + rate) ** years;
	return (principal * (rate * growth)) / (growth - 1);
};

export const bondIsLegal = (
	annualPayment: number,
	existingPayment: number,
	trailingRevenue: number,
) => {
	if (trailingRevenue <= 0) {
		return annualPayment <= 0;
	}
	return (
		(annualPayment + existingPayment) / trailingRevenue <= DEBT_SERVICE_CAP
	);
};

export const drivePledge = (
	ceiling: number,
	seasonsTotal: number,
	seasonIndex: number,
) => {
	if (ceiling <= 0 || seasonsTotal <= 0) {
		return 0;
	}
	const weights =
		seasonsTotal === 1
			? [1]
			: seasonsTotal === 2
				? [0.4, 0.6]
				: [0.25, 0.35, 0.4];
	const weight = weights[seasonIndex] ?? 0;
	return ceiling * weight;
};
