import { donationRevenue, type CollegiateTier } from "../collegiateFinance.ts";
import {
	BOND_ISSUANCE_FEE_RATE,
	COHORT_MATURITY_SEASONS,
	CREDIT_LINE_RATE,
	DEBT_SERVICE_CAP,
	MIN_DSCR,
	type Stadium,
	type StadiumBond,
	type StadiumDebt,
} from "./types.ts";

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

export const debtCapForTier = (tier: DonorInput["tier"]) => {
	if (tier === "P4") {
		return 110_000;
	}
	if (tier === "G6") {
		return 35_000;
	}
	if (tier === "FCS") {
		return 12_000;
	}
	return 25_000;
};

export const reserveFloorForTier = (tier: DonorInput["tier"]) => {
	if (tier === "P4") {
		return 1_500;
	}
	if (tier === "G6") {
		return 500;
	}
	if (tier === "FCS") {
		return 250;
	}
	return 500;
};

export const availableCashForCapital = (
	cash: number,
	tier: DonorInput["tier"],
) => {
	return Math.max(0, cash - reserveFloorForTier(tier));
};

export const stadiumBonds = (
	stadium: Pick<Stadium, "bonds" | "debt">,
): StadiumBond[] => {
	if (stadium.bonds && stadium.bonds.length > 0) {
		return stadium.bonds;
	}
	if (stadium.debt && stadium.debt.seasonsRemaining > 0) {
		return [
			{
				id: "legacy-bond",
				issuedSeason: 0,
				principal: stadium.debt.principal,
				remainingYears: stadium.debt.seasonsRemaining,
				totalYears: Math.max(25, stadium.debt.seasonsRemaining),
				rate: stadium.debt.rate,
				annualPayment: stadium.debt.annualPayment,
			},
		];
	}
	return [];
};

export const summarizeBondsToDebt = (
	bonds: readonly StadiumBond[],
): StadiumDebt | null => {
	const active = bonds.filter((bond) => bond.remainingYears > 0);
	if (active.length === 0) {
		return null;
	}
	const principal = active.reduce(
		(sum, bond) =>
			sum +
			bond.principal * (bond.remainingYears / Math.max(1, bond.totalYears)),
		0,
	);
	const annualPayment = active.reduce(
		(sum, bond) => sum + bond.annualPayment,
		0,
	);
	const seasonsRemaining = Math.max(
		...active.map((bond) => bond.remainingYears),
	);
	const weightedRate =
		principal > 0
			? active.reduce(
					(sum, bond) =>
						sum +
						bond.rate *
							bond.principal *
							(bond.remainingYears / Math.max(1, bond.totalYears)),
					0,
				) / principal
			: active[0]!.rate;
	return {
		principal,
		annualPayment,
		seasonsRemaining,
		rate: weightedRate,
	};
};

export const totalBondDebt = (
	stadium: Pick<Stadium, "bonds" | "debt" | "creditLineBalance">,
) => {
	const bonds = stadiumBonds(stadium);
	const bondPrincipal = bonds.reduce(
		(sum, bond) =>
			sum +
			bond.principal * (bond.remainingYears / Math.max(1, bond.totalYears)),
		0,
	);
	return bondPrincipal + Math.max(0, stadium.creditLineBalance ?? 0);
};

export const totalAnnualDebtService = (
	stadium: Pick<Stadium, "bonds" | "debt" | "creditLineBalance">,
) => {
	const bondService = stadiumBonds(stadium).reduce(
		(sum, bond) => sum + bond.annualPayment,
		0,
	);
	const creditLineInterest =
		Math.max(0, stadium.creditLineBalance ?? 0) * CREDIT_LINE_RATE;
	return bondService + creditLineInterest;
};

export const bondIssuanceFee = (rawShortfall: number) => {
	if (rawShortfall <= 0) {
		return 0;
	}
	return Math.round(rawShortfall * BOND_ISSUANCE_FEE_RATE);
};

export const dscrForProject = (
	projectedNoi: number,
	totalProjectedDebtService: number,
) => {
	if (totalProjectedDebtService <= 0) {
		return Number.POSITIVE_INFINITY;
	}
	return projectedNoi / totalProjectedDebtService;
};

export const passesDscrCovenant = (
	bondPrincipal: number,
	projectedNoi: number,
	totalProjectedDebtService: number,
) => {
	if (bondPrincipal <= 0) {
		return true;
	}
	return dscrForProject(projectedNoi, totalProjectedDebtService) >= MIN_DSCR;
};

export const alumniCurveMultiplier = (elapsedSeasons: number) => {
	const yr = bound(elapsedSeasons, 1, COHORT_MATURITY_SEASONS);
	return 0.2 + 0.8 / (1 + Math.exp(-0.28 * (yr - 11)));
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

const WIN_FACTOR_AT_EVEN = 0.35 + 0.65 * 0.5;

export type AlumniDonationInput = {
	tier: CollegiateTier;
	alumniWealth: number;
	prestige: number;
	boosterStrength: number;
	winPct: number;
	alumniSize: number;
	alumniBaseline: number;
	maturedEngaged: number;
	fatigue: boolean;
	academy: boolean;
};

export const annualAlumniDonationCash = (input: AlumniDonationInput) => {
	const base = donationRevenue(
		input.tier,
		input.alumniWealth,
		input.prestige,
		input.boosterStrength,
	);
	const wins = bound(input.winPct, 0, 1);
	const winFactor = (0.35 + 0.65 * wins) / WIN_FACTOR_AT_EVEN;
	const baseline = input.alumniBaseline > 0 ? input.alumniBaseline : 1;
	const sizeFactor = Math.max(0, input.alumniSize) / baseline;
	let amount = base * winFactor * sizeFactor;
	amount += (Math.max(0, input.maturedEngaged) * 80) / 1000;
	if (input.fatigue) {
		amount *= 0.45;
	}
	if (input.academy) {
		const appropriation =
			input.tier === "P4" ? 180000 : input.tier === "G6" ? 45000 : 15000;
		amount = Math.max(amount, appropriation);
	}
	return Math.round(amount);
};

export const cashSpendRejection = (
	cashToUse: number,
	availableCash: number,
): string | null => {
	if (!Number.isFinite(cashToUse) || cashToUse < 0) {
		return "Choose a cash amount the school can spend";
	}
	if (cashToUse > availableCash) {
		return "That uses more cash than this school can spend";
	}
	return null;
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

export type CapitalUnderwriting = {
	escrowUsed: number;
	cashUsed: number;
	rawShortfall: number;
	issuanceFee: number;
	bondPrincipal: number;
	rate: number;
	newAnnualPayment: number;
	existingDebt: number;
	existingDebtService: number;
	totalProjectedDebt: number;
	totalProjectedDebtService: number;
	projectedDscr: number;
	debtCap: number;
	reserveFloor: number;
	withinDebtCap: boolean;
	passesDscr: boolean;
	passesRevenueCap: boolean;
	solvent: boolean;
	blockers: string[];
};

export const underwriteCapitalPlan = (input: {
	totalCapitalCost: number;
	hasConstruction: boolean;
	cash: number;
	donorEscrow: number;
	creditLineBalance: number;
	existingDebt: number;
	existingDebtService: number;
	tier: DonorInput["tier"];
	prestige: number;
	bondTerm: number;
	projectedNoi: number;
	trailingRevenue: number;
	pressLegal: boolean;
	inConstruction: boolean;
	cashToUse?: number;
}): CapitalUnderwriting => {
	const debtCap = debtCapForTier(input.tier);
	const reserveFloor = reserveFloorForTier(input.tier);
	const availCash = availableCashForCapital(input.cash, input.tier);
	const escrow = Math.max(0, input.donorEscrow);
	const cost = Math.max(0, input.totalCapitalCost);

	const escrowUsed = Math.min(escrow, cost);
	const maxCash = Math.min(availCash, Math.max(0, cost - escrowUsed));
	const requested =
		input.cashToUse === undefined || !Number.isFinite(input.cashToUse)
			? maxCash
			: bound(input.cashToUse, 0, maxCash);
	const cashUsed = requested;
	const rawShortfall = Math.max(0, cost - escrowUsed - cashUsed);
	const issuanceFee = bondIssuanceFee(rawShortfall);
	const bondPrincipal = rawShortfall + issuanceFee;

	const serviceRatio =
		input.trailingRevenue > 0
			? input.existingDebtService / input.trailingRevenue
			: 0;
	const rate = bondRate(input.tier, input.prestige, serviceRatio);
	const years =
		input.bondTerm >= 20 && input.bondTerm <= 30 ? input.bondTerm : 25;
	const newAnnualPayment =
		bondPrincipal > 0 ? annualBondPayment(bondPrincipal, rate, years) : 0;

	const totalProjectedDebt = input.existingDebt + bondPrincipal;
	const totalProjectedDebtService =
		input.existingDebtService + newAnnualPayment;
	const projectedDscr = dscrForProject(
		input.projectedNoi,
		totalProjectedDebtService,
	);

	const withinDebtCap = bondPrincipal <= 0 || totalProjectedDebt <= debtCap;
	const passesDscr = passesDscrCovenant(
		bondPrincipal,
		input.projectedNoi,
		totalProjectedDebtService,
	);
	const passesRevenueCap =
		bondPrincipal <= 0 ||
		bondIsLegal(
			newAnnualPayment,
			input.existingDebtService,
			input.trailingRevenue,
		);
	const solvent = !input.hasConstruction || input.creditLineBalance <= 0;

	const blockers: string[] = [];
	if (!input.pressLegal) {
		blockers.push(
			"Press Box Rule Failed: upgrade the press tower to satisfy conference capacity rules.",
		);
	}
	if (input.inConstruction && input.hasConstruction) {
		blockers.push(
			"Construction In Progress: wait for the current project to finish before breaking ground.",
		);
	}
	if (!solvent) {
		blockers.push(
			"Credit Line Lockout: pay off the 9.75% emergency credit line before starting new construction.",
		);
	}
	if (!withinDebtCap) {
		blockers.push(
			"Debt Cap Exceeded: projected municipal bond debt exceeds this program's debt cap.",
		);
	}
	if (!passesDscr) {
		blockers.push(
			`1.25x DSCR Covenant Failed: projected NOI covers only ${Number.isFinite(projectedDscr) ? projectedDscr.toFixed(2) : "0.00"}x of annual debt service.`,
		);
	}
	if (!passesRevenueCap) {
		blockers.push(
			"Debt Service Cap Exceeded: annual bond payments would exceed 38% of trailing revenue.",
		);
	}

	return {
		escrowUsed,
		cashUsed,
		rawShortfall,
		issuanceFee,
		bondPrincipal,
		rate,
		newAnnualPayment,
		existingDebt: input.existingDebt,
		existingDebtService: input.existingDebtService,
		totalProjectedDebt,
		totalProjectedDebtService,
		projectedDscr,
		debtCap,
		reserveFloor,
		withinDebtCap,
		passesDscr,
		passesRevenueCap,
		solvent,
		blockers,
	};
};
