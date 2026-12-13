import { PHASE } from "./constants.ts";
import {
	earnedOperatingRevenue,
	ledgerProfit,
	subsidyFor,
	type CollegiateTier,
	type LedgerSnapshot,
} from "./collegiateFinance.ts";

/**
 * Posted season books for the Team Finances page.
 *
 * Amounts are thousands of dollars, matching `TeamSeason` revenues, expenses,
 * and cash. Profit sums every stored line, including guarantees and unused
 * donor NIL. `LedgerSnapshot` stays the budgeting model and still omits those.
 *
 * Donor NIL follows the cash rule: spending at or under the funding nets to
 * zero, because unused funding is clawed back. Only the overage reduces profit.
 */

export type LedgerSeasonInput = {
	season: number;
	revenues: object;
	expenses: object;
	cash: number;
	won: number;
	lost: number;
	tied: number;
	otl: number;
	hype: number;
	att: number;
	gpHome: number;
	stadiumCapacity: number;
	prestige?: number;
	alumniWealth?: number;
	boosterStrength?: number;
	nilPoolLimit?: number;
	stadiumDebt?: number;
	realignmentDebt?: number;
	collegiateAnnualPosted?: boolean;
	collegiateTier?: CollegiateTier;
	expenseLevels: {
		coaching: number;
		facilities: number;
		health: number;
		scouting: number;
	};
};

export type DealContext = {
	media?: {
		kind: "conference" | "school";
		/** This school's share, in thousands of dollars. */
		annualPayout: number;
		endSeason: number;
	};
	cfp?: {
		annualPayout: number;
		endSeason: number;
	};
};

export type LedgerChange = {
	key: string;
	label: string;
	delta: number;
	detail: string;
};

export type LedgerCell = {
	amount?: number;
	text?: string;
	hint?: string;
};

export type LedgerRow = {
	kind: "heading" | "values";
	key: string;
	label: string;
	section: "revenue" | "expense" | "total" | "cash" | "driver";
	emphasis?: boolean;
	format: "money" | "text";
	cells: LedgerCell[];
	change?: LedgerCell;
};

export type TeamLedger = {
	seasons: {
		season: number;
		closed: boolean;
		annualPosted: boolean;
	}[];
	status: string;
	dealNotes: string[];
	comparison?: {
		season: number;
		priorSeason: number;
		label: string;
	};
	changes: LedgerChange[];
	rows: LedgerRow[];
	/** Set when the newest season is still open, so the change column is not that season. */
	changeNote?: string;
};

type LineDef = {
	source: "revenues" | "expenses";
	field: string;
	label: string;
	core?: boolean;
	football?: boolean;
};

const REVENUE_LINES: LineDef[] = [
	{
		source: "revenues",
		field: "conferenceTv",
		label: "Conference media",
		core: true,
	},
	{ source: "revenues", field: "cfp", label: "CFP share", core: true },
	{ source: "revenues", field: "ticket", label: "Tickets", core: true },
	{ source: "revenues", field: "donations", label: "Donations", core: true },
	{ source: "revenues", field: "nilFunding", label: "Donor NIL", core: true },
	{
		source: "revenues",
		field: "subsidy",
		label: "Institutional subsidy",
		core: true,
	},
	{
		source: "revenues",
		field: "sponsor",
		label: "Corporate sponsorship",
		core: true,
	},
	{ source: "revenues", field: "merch", label: "Merchandising", core: true },
	{ source: "revenues", field: "federal", label: "Federal support" },
	{ source: "revenues", field: "bowl", label: "Bowl payout" },
	{ source: "revenues", field: "guarantee", label: "Game guarantee" },
	{
		source: "revenues",
		field: "premium",
		label: "Premium leases",
		football: true,
	},
	{
		source: "revenues",
		field: "concession",
		label: "Concessions",
		football: true,
	},
	{ source: "revenues", field: "parking", label: "Parking", football: true },
	{ source: "revenues", field: "nationalTv", label: "National TV" },
	{ source: "revenues", field: "localTv", label: "Local TV" },
	{ source: "revenues", field: "luxuryTaxShare", label: "Luxury tax share" },
];

const EXPENSE_LINES: LineDef[] = [
	{ source: "expenses", field: "salary", label: "Player NIL", core: true },
	{ source: "expenses", field: "scouting", label: "Recruiting", core: true },
	{ source: "expenses", field: "coaching", label: "Coaching", core: true },
	{ source: "expenses", field: "health", label: "Health", core: true },
	{ source: "expenses", field: "facilities", label: "Facilities", core: true },
	{
		source: "expenses",
		field: "scholarships",
		label: "Scholarships",
		core: true,
	},
	{
		source: "expenses",
		field: "otherSports",
		label: "Rest of department",
		core: true,
	},
	{
		source: "expenses",
		field: "debtService",
		label: "Debt service",
		core: true,
	},
	{
		source: "expenses",
		field: "nilUnused",
		label: "Unused donor NIL",
		core: true,
	},
	{ source: "expenses", field: "guarantee", label: "Game guarantee" },
	{
		source: "expenses",
		field: "stadiumUpkeep",
		label: "Stadium upkeep",
		football: true,
	},
	{
		source: "expenses",
		field: "stadiumDebt",
		label: "Stadium debt",
		football: true,
	},
	{
		source: "expenses",
		field: "stadiumRent",
		label: "Venue rent",
		football: true,
	},
	{ source: "expenses", field: "luxuryTax", label: "Luxury tax" },
	{ source: "expenses", field: "minTax", label: "Minimum payroll tax" },
];

const lineKey = (line: LineDef) => `${line.source}.${line.field}`;

const sumNumbers = (record: object) => {
	let total = 0;
	for (const value of Object.values(record)) {
		if (typeof value === "number" && Number.isFinite(value)) {
			total += value;
		}
	}
	return total;
};

export const operatingTotals = (revenues: object, expenses: object) => {
	const revenue = sumNumbers(revenues);
	const expense = sumNumbers(expenses);
	return { revenue, expenses: expense, profit: revenue - expense };
};

const readField = (record: object, field: string) => {
	for (const [key, value] of Object.entries(record)) {
		if (key === field && typeof value === "number" && Number.isFinite(value)) {
			return value;
		}
	}
	return 0;
};

const booksClosed = (season: number, currentSeason: number, phase: number) =>
	season < currentSeason ||
	(season === currentSeason && phase >= PHASE.DRAFT_LOTTERY);

/**
 * Profit at a chosen NIL budget. Unspent donor funding is not profit.
 * Spending above the funding reduces profit by the overage.
 */
export const profitAtNilBudget = (snapshot: LedgerSnapshot, budget: number) => {
	const raw = ledgerProfit({ ...snapshot, salary: budget });
	const clawback = Math.max(0, snapshot.nilFunding - budget);
	return raw - clawback;
};

/**
 * NIL spend that brings operating profit to zero.
 * Undefined when the books stay negative even if spending is held to the funding.
 */
export const breakEvenNilSpend = (snapshot: LedgerSnapshot) => {
	const atFunding = profitAtNilBudget(snapshot, snapshot.nilFunding);
	if (atFunding < 0) {
		return undefined;
	}
	return snapshot.nilFunding + atFunding;
};

type BuiltSeason = {
	input: LedgerSeasonInput;
	season: number;
	closed: boolean;
	annualPosted: boolean;
	lines: Record<string, number>;
	revenue: number;
	expenses: number;
	profit: number;
	cash: number;
	cashChange?: number;
	outsideCash?: number;
	previous?: LedgerSeasonInput;
};

const money = (thousands: number) => {
	const millions = thousands / 1000;
	const sign = millions < 0 ? "-" : "";
	const abs = Math.abs(millions);
	const whole = Math.abs(abs - Math.round(abs)) < 1e-9;
	const digits = abs >= 100 || whole ? 0 : 1;
	return `${sign}$${abs.toFixed(digits)}M`;
};

const commas = (value: number) => {
	const rounded = Math.round(value).toString();
	return rounded.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
};

const gamesPlayed = (row: LedgerSeasonInput) =>
	row.won + row.lost + row.tied + row.otl;

const averageAttendance = (row: LedgerSeasonInput) =>
	row.gpHome > 0 ? row.att / row.gpHome : undefined;

const recordText = (row: LedgerSeasonInput) => {
	const base = `${row.won}-${row.lost}`;
	if (row.tied > 0) {
		return `${base}-${row.tied}`;
	}
	if (row.otl > 0) {
		return `${base}-${row.otl}`;
	}
	return base;
};

const tierName = (tier: CollegiateTier) => {
	if (tier === "P4") {
		return "Power 4";
	}
	if (tier === "G6") {
		return "Group of 6";
	}
	return "FCS";
};

const changedScore = (
	label: string,
	previous: number | undefined,
	current: number | undefined,
) => {
	if (previous === undefined && current === undefined) {
		return undefined;
	}
	const before = Math.round(previous ?? 0);
	const after = Math.round(current ?? 0);
	if (before === after) {
		return undefined;
	}
	return `${label} ${before} to ${after}`;
};

const ticketFactors = (
	current: LedgerSeasonInput,
	previous: LedgerSeasonInput,
) => {
	const parts: string[] = [];
	const previousAttendance = averageAttendance(previous);
	const currentAttendance = averageAttendance(current);
	if (
		previousAttendance !== undefined &&
		currentAttendance !== undefined &&
		Math.round(previousAttendance) !== Math.round(currentAttendance)
	) {
		parts.push(
			`Average attendance ${commas(previousAttendance)} to ${commas(currentAttendance)}`,
		);
	}
	if (previous.hype.toFixed(2) !== current.hype.toFixed(2)) {
		parts.push(
			`Hype ${previous.hype.toFixed(2)} to ${current.hype.toFixed(2)}`,
		);
	}
	const previousRecord = recordText(previous);
	const currentRecord = recordText(current);
	if (previousRecord !== currentRecord) {
		parts.push(`Record ${previousRecord} to ${currentRecord}`);
	}
	if (previous.stadiumCapacity !== current.stadiumCapacity) {
		parts.push(
			`Capacity ${commas(previous.stadiumCapacity)} to ${commas(current.stadiumCapacity)}`,
		);
	}
	return parts;
};

const joinSentences = (parts: string[]) =>
	parts.filter((part) => part.length > 0).join(" ");

const debtSentence = (
	current: LedgerSeasonInput,
	previous: LedgerSeasonInput,
) => {
	const parts: string[] = [];
	const stadium = current.stadiumDebt ?? 0;
	const previousStadium = previous.stadiumDebt ?? 0;
	const realignment = current.realignmentDebt ?? 0;
	const previousRealignment = previous.realignmentDebt ?? 0;
	if (stadium !== previousStadium) {
		parts.push(
			`Stadium debt ${money(previousStadium)} to ${money(stadium)} at 8%`,
		);
	} else if (stadium > 0) {
		parts.push(`Stadium debt ${money(stadium)} at 8%`);
	}
	if (realignment !== previousRealignment) {
		parts.push(
			`Realignment debt ${money(previousRealignment)} to ${money(realignment)} at 20%`,
		);
	} else if (realignment > 0) {
		parts.push(`Realignment debt ${money(realignment)} at 20%`);
	}
	if (parts.length === 0) {
		return "Debt service changed.";
	}
	return `${parts.join(". ")}.`;
};

const levelValue = (
	row: LedgerSeasonInput,
	key: keyof LedgerSeasonInput["expenseLevels"],
) => {
	const games = gamesPlayed(row);
	if (games <= 0) {
		return undefined;
	}
	return Math.round(row.expenseLevels[key] / games);
};

const levelSentence = (
	name: string,
	current: LedgerSeasonInput,
	previous: LedgerSeasonInput,
	key: keyof LedgerSeasonInput["expenseLevels"],
) => {
	const before = levelValue(previous, key);
	const after = levelValue(current, key);
	if (before === undefined || after === undefined) {
		return `${name} cost changed.`;
	}
	if (before === after) {
		return `${name} level stayed at ${after}.`;
	}
	return `${name} level ${before} to ${after}.`;
};

const nilSentence = (row: BuiltSeason) => {
	const funding = row.lines["revenues.nilFunding"] ?? 0;
	const payroll = row.lines["expenses.salary"] ?? 0;
	const unused = row.lines["expenses.nilUnused"] ?? 0;
	const base = `Donor funding ${money(funding)}, payroll ${money(payroll)}, unused ${money(unused)}.`;
	if (payroll > funding) {
		return `${base} Payroll above donor funding comes out of operating cash.`;
	}
	return `${base} Unused donor money does not become profit.`;
};

const snapshotOf = (row: BuiltSeason): LedgerSnapshot => ({
	conferenceTv: row.lines["revenues.conferenceTv"] ?? 0,
	cfp: row.lines["revenues.cfp"] ?? 0,
	tickets: row.lines["revenues.ticket"] ?? 0,
	donations: row.lines["revenues.donations"] ?? 0,
	nilFunding: row.lines["revenues.nilFunding"] ?? 0,
	subsidy: row.lines["revenues.subsidy"] ?? 0,
	federal: row.lines["revenues.federal"] ?? 0,
	sponsor: row.lines["revenues.sponsor"] ?? 0,
	merch: row.lines["revenues.merch"] ?? 0,
	bowl: row.lines["revenues.bowl"] ?? 0,
	premium: row.lines["revenues.premium"] ?? 0,
	concession: row.lines["revenues.concession"] ?? 0,
	parking: row.lines["revenues.parking"] ?? 0,
	salary: row.lines["expenses.salary"] ?? 0,
	coaching: row.lines["expenses.coaching"] ?? 0,
	scouting: row.lines["expenses.scouting"] ?? 0,
	health: row.lines["expenses.health"] ?? 0,
	facilities: row.lines["expenses.facilities"] ?? 0,
	scholarships: row.lines["expenses.scholarships"] ?? 0,
	otherSports: row.lines["expenses.otherSports"] ?? 0,
	debtService: row.lines["expenses.debtService"] ?? 0,
	stadiumUpkeep: row.lines["expenses.stadiumUpkeep"] ?? 0,
	stadiumDebt: row.lines["expenses.stadiumDebt"] ?? 0,
	stadiumRent: row.lines["expenses.stadiumRent"] ?? 0,
});

const subsidySentence = (row: BuiltSeason) => {
	const tier = row.input.collegiateTier;
	if (!tier) {
		return "Institutional subsidy changed.";
	}
	if (subsidyFor(tier, earnedOperatingRevenue(snapshotOf(row))) > 0) {
		return `Earned operating revenue is under the ${tierName(tier)} floor.`;
	}
	return `Earned operating revenue cleared the ${tierName(tier)} floor.`;
};

const dealSentence = (key: string, deal: DealContext | undefined) => {
	if (key === "revenues.conferenceTv" && deal?.media) {
		const kind = deal.media.kind === "school" ? "School" : "Conference";
		return `${kind} media deal pays ${money(deal.media.annualPayout)} a year through ${deal.media.endSeason}.`;
	}
	if (key === "revenues.cfp" && deal?.cfp) {
		return `CFP share pays ${money(deal.cfp.annualPayout)} a year through ${deal.cfp.endSeason}.`;
	}
	return undefined;
};

const detailFor = (
	key: string,
	current: BuiltSeason,
	previous: BuiltSeason,
	deal: DealContext | undefined,
) => {
	const factors = ticketFactors(current.input, previous.input);
	let text: string;
	switch (key) {
		case "revenues.donations": {
			const scores = [
				changedScore(
					"Alumni wealth",
					previous.input.alumniWealth,
					current.input.alumniWealth,
				),
				changedScore(
					"prestige",
					previous.input.prestige,
					current.input.prestige,
				),
				changedScore(
					"booster momentum",
					previous.input.boosterStrength,
					current.input.boosterStrength,
				),
			].filter((score): score is string => score !== undefined);
			const first = scores[0];
			if (first === undefined) {
				text = "Donations changed.";
			} else {
				const lead = `${first.charAt(0).toUpperCase()}${first.slice(1)}`;
				text = `${[lead, ...scores.slice(1)].join(", ")}.`;
			}
			break;
		}
		case "revenues.ticket":
			text =
				factors.length > 0
					? `${factors.join(". ")}.`
					: "Ticket revenue changed.";
			break;
		case "revenues.merch":
			text = joinSentences([
				"Merchandising is 15% of ticket revenue.",
				factors.length > 0 ? `${factors.join(". ")}.` : "",
			]);
			break;
		case "revenues.sponsor":
			text = joinSentences([
				"Sponsorship is 10% of ticket revenue.",
				factors.length > 0 ? `${factors.join(". ")}.` : "",
			]);
			break;
		case "revenues.subsidy":
			text = subsidySentence(current);
			break;
		case "revenues.conferenceTv":
			text = "Posted conference media changed.";
			break;
		case "revenues.cfp":
			text = "Posted CFP share changed.";
			break;
		case "revenues.nilFunding":
			text = nilSentence(current);
			break;
		case "expenses.salary":
			text = "Player NIL is paid each game.";
			break;
		case "expenses.nilUnused":
			text =
				"Unused donor funding is clawed back at the end of the season and does not become profit.";
			break;
		case "expenses.scouting":
			text = levelSentence(
				"Recruiting",
				current.input,
				previous.input,
				"scouting",
			);
			break;
		case "expenses.coaching":
			text = levelSentence(
				"Coaching",
				current.input,
				previous.input,
				"coaching",
			);
			break;
		case "expenses.health":
			text = levelSentence("Health", current.input, previous.input, "health");
			break;
		case "expenses.facilities":
			text = levelSentence(
				"Facilities",
				current.input,
				previous.input,
				"facilities",
			);
			break;
		case "expenses.debtService":
		case "expenses.stadiumDebt":
			text = debtSentence(current.input, previous.input);
			break;
		case "revenues.bowl":
			text = "Bowl payout.";
			break;
		case "revenues.guarantee":
			text = "Game guarantees received.";
			break;
		case "expenses.guarantee":
			text = "Game guarantees paid.";
			break;
		case "revenues.premium":
			text = "Premium lease revenue.";
			break;
		case "revenues.concession":
			text = "Concession revenue.";
			break;
		case "revenues.parking":
			text = "Parking revenue.";
			break;
		case "expenses.stadiumUpkeep":
			text = "Stadium upkeep.";
			break;
		case "expenses.stadiumRent":
			text = "Venue rent.";
			break;
		case "expenses.scholarships":
			text = "Scholarships follow the division.";
			break;
		case "expenses.otherSports":
			text =
				"The rest of the department scales with conference media and the CFP share.";
			break;
		case "revenues.federal":
			text = "Federal support for a service academy.";
			break;
		default:
			text = "Posted amount changed.";
	}
	const dealNote = dealSentence(key, deal);
	return dealNote ? `${text} ${dealNote}` : text;
};

const debtHint = (
	current: LedgerSeasonInput,
	previous: LedgerSeasonInput | undefined,
) => {
	if (!previous) {
		return undefined;
	}
	const parts: string[] = [];
	const stadium = current.stadiumDebt ?? 0;
	const previousStadium = previous.stadiumDebt ?? 0;
	const realignment = current.realignmentDebt ?? 0;
	const previousRealignment = previous.realignmentDebt ?? 0;
	if (stadium !== previousStadium) {
		parts.push(`Stadium debt ${money(previousStadium)} to ${money(stadium)}`);
	}
	if (realignment !== previousRealignment) {
		parts.push(
			`Realignment debt ${money(previousRealignment)} to ${money(realignment)}`,
		);
	}
	if (parts.length === 0) {
		return undefined;
	}
	return `${parts.join(". ")}.`;
};

const blankCell = (): LedgerCell => ({ text: "—" });

const moneyCell = (amount: number, hint?: string): LedgerCell => ({
	amount,
	...(hint ? { hint } : {}),
});

const textCell = (text: string): LedgerCell => ({ text });

const signedPlain = (value: number, digits: number) => {
	const body = value.toFixed(digits);
	return value > 0 ? `+${body}` : body;
};

const signedCommas = (value: number) => {
	const rounded = Math.round(value);
	const body = commas(Math.abs(rounded));
	if (rounded > 0) {
		return `+${body}`;
	}
	if (rounded < 0) {
		return `-${body}`;
	}
	return "0";
};

const scoreText = (value: number | undefined) =>
	value === undefined ? "—" : String(Math.round(value));

const buildLines = (row: LedgerSeasonInput) => {
	const lines: Record<string, number> = {};
	for (const line of [...REVENUE_LINES, ...EXPENSE_LINES]) {
		const bag = line.source === "revenues" ? row.revenues : row.expenses;
		lines[lineKey(line)] = readField(bag, line.field);
	}
	return lines;
};

const knownSum = (
	lines: Record<string, number>,
	source: "revenues" | "expenses",
) => {
	const catalog = source === "revenues" ? REVENUE_LINES : EXPENSE_LINES;
	return catalog.reduce((sum, line) => sum + (lines[lineKey(line)] ?? 0), 0);
};

const lineVisible = (
	line: LineDef,
	built: BuiltSeason[],
	football: boolean,
) => {
	if (line.core) {
		return true;
	}
	if (line.football && football) {
		return true;
	}
	return built.some((row) => Math.abs(row.lines[lineKey(line)] ?? 0) >= 1);
};

const statusFor = (newest: BuiltSeason | undefined) => {
	if (!newest) {
		return "";
	}
	if (newest.closed) {
		return `${newest.season} books are closed.`;
	}
	if (!newest.annualPosted) {
		return `${newest.season} is in progress. Annual lines have not been posted yet.`;
	}
	return `${newest.season} is in progress. Conference media, donations, scholarships, and the other annual lines are full-year. Tickets, NIL payroll, and department costs are through the games played so far. Subsidy, unused donor NIL, bowls, and stadium charges settle at the end of the season.`;
};

const dealNotesFor = (deal: DealContext | undefined) => {
	const notes: string[] = [];
	if (deal?.media) {
		const kind = deal.media.kind === "school" ? "School" : "Conference";
		notes.push(
			`${kind} media deal pays ${money(deal.media.annualPayout)} a year through ${deal.media.endSeason}.`,
		);
	}
	if (deal?.cfp) {
		notes.push(
			`CFP share pays ${money(deal.cfp.annualPayout)} a year through ${deal.cfp.endSeason}.`,
		);
	}
	return notes;
};

const valueRows = (
	lines: LineDef[],
	section: "revenue" | "expense",
	shown: BuiltSeason[],
	latest: BuiltSeason | undefined,
	prior: BuiltSeason | undefined,
	football: boolean,
	deal: DealContext | undefined,
) => {
	const rows: LedgerRow[] = [];
	const changes: (LedgerChange & { order: number })[] = [];
	lines.forEach((line, order) => {
		if (!lineVisible(line, shown, football)) {
			return;
		}
		const key = lineKey(line);
		const amounts = shown.map((row) => row.lines[key] ?? 0);
		const row: LedgerRow = {
			kind: "values",
			key,
			label: line.label,
			section,
			format: "money",
			cells: amounts.map((amount) => moneyCell(amount)),
		};
		if (latest && prior) {
			const delta = (latest.lines[key] ?? 0) - (prior.lines[key] ?? 0);
			row.change = moneyCell(delta);
			if (Math.abs(delta) >= 1) {
				changes.push({
					key,
					label: line.label,
					delta,
					detail: detailFor(key, latest, prior, deal),
					order,
				});
			}
		}
		rows.push(row);
	});
	return { rows, changes };
};

const otherRow = (
	key: string,
	label: string,
	section: "revenue" | "expense",
	amounts: number[],
	latest: number | undefined,
	prior: number | undefined,
): { row?: LedgerRow; change?: LedgerChange & { order: number } } => {
	if (!amounts.some((amount) => Math.abs(amount) >= 1)) {
		return {};
	}
	const row: LedgerRow = {
		kind: "values",
		key,
		label,
		section,
		format: "money",
		cells: amounts.map((amount) => moneyCell(amount)),
	};
	let change: (LedgerChange & { order: number }) | undefined;
	if (latest !== undefined && prior !== undefined) {
		const delta = latest - prior;
		row.change = moneyCell(delta);
		if (Math.abs(delta) >= 1) {
			change = {
				key,
				label,
				delta,
				detail: "Posted amount changed.",
				order: 1000,
			};
		}
	}
	return { row, ...(change ? { change } : {}) };
};

const profitHint = (row: BuiltSeason) => {
	if (row.closed) {
		return undefined;
	}
	return "Year to date";
};

const totalRow = (
	key: string,
	label: string,
	section: "total",
	amounts: number[],
	latest: number | undefined,
	prior: number | undefined,
	emphasis = false,
	hints?: (string | undefined)[],
): LedgerRow => {
	const row: LedgerRow = {
		kind: "values",
		key,
		label,
		section,
		format: "money",
		emphasis,
		cells: amounts.map((amount, index) => moneyCell(amount, hints?.[index])),
	};
	if (latest !== undefined && prior !== undefined) {
		row.change = moneyCell(latest - prior);
	}
	return row;
};

const heading = (
	key: string,
	label: string,
	section: LedgerRow["section"],
): LedgerRow => ({
	kind: "heading",
	key,
	label,
	section,
	format: "text",
	cells: [],
});

const nilPoolAmount = (row: BuiltSeason) =>
	row.input.nilPoolLimit ?? row.lines["revenues.nilFunding"];

export const buildTeamLedger = (
	seasons: readonly LedgerSeasonInput[],
	options: {
		currentSeason: number;
		phase: number;
		limit: number;
		football: boolean;
		deal?: DealContext;
	},
): TeamLedger => {
	const bySeason = new Map<number, LedgerSeasonInput>();
	for (const season of seasons) {
		bySeason.set(season.season, season);
	}
	const ordered = [...bySeason.values()].sort((a, b) => a.season - b.season);
	const built: BuiltSeason[] = ordered.map((input, index) => {
		const lines = buildLines(input);
		const totals = operatingTotals(input.revenues, input.expenses);
		const previous = index > 0 ? ordered[index - 1] : undefined;
		const cashChange =
			previous === undefined ? undefined : input.cash - previous.cash;
		const outsideCash =
			cashChange === undefined ? undefined : cashChange - totals.profit;
		return {
			input,
			season: input.season,
			closed: booksClosed(input.season, options.currentSeason, options.phase),
			annualPosted: input.collegiateAnnualPosted === true,
			lines,
			revenue: totals.revenue,
			expenses: totals.expenses,
			profit: totals.profit,
			cash: input.cash,
			...(cashChange === undefined ? {} : { cashChange }),
			...(outsideCash === undefined ? {} : { outsideCash }),
			...(previous === undefined ? {} : { previous }),
		};
	});
	const limit = options.limit > 0 ? options.limit : built.length;
	const shown = built.slice(-limit);
	const closed = shown.filter((row) => row.closed);
	const latest = closed.length >= 2 ? closed.at(-1) : undefined;
	const prior = closed.length >= 2 ? closed.at(-2) : undefined;
	const comparison =
		latest && prior
			? {
					season: latest.season,
					priorSeason: prior.season,
					label: `${latest.season} vs ${prior.season}`,
				}
			: undefined;

	const revenue = valueRows(
		REVENUE_LINES,
		"revenue",
		shown,
		latest,
		prior,
		options.football,
		options.deal,
	);
	const expense = valueRows(
		EXPENSE_LINES,
		"expense",
		shown,
		latest,
		prior,
		options.football,
		options.deal,
	);
	const otherRevenueAmounts = shown.map(
		(row) => row.revenue - knownSum(row.lines, "revenues"),
	);
	const otherExpenseAmounts = shown.map(
		(row) => row.expenses - knownSum(row.lines, "expenses"),
	);
	const otherRevenue = otherRow(
		"revenues.other",
		"Other revenue",
		"revenue",
		otherRevenueAmounts,
		latest ? latest.revenue - knownSum(latest.lines, "revenues") : undefined,
		prior ? prior.revenue - knownSum(prior.lines, "revenues") : undefined,
	);
	const otherExpense = otherRow(
		"expenses.other",
		"Other expenses",
		"expense",
		otherExpenseAmounts,
		latest ? latest.expenses - knownSum(latest.lines, "expenses") : undefined,
		prior ? prior.expenses - knownSum(prior.lines, "expenses") : undefined,
	);

	const rows: LedgerRow[] = [
		heading("heading.revenue", "Revenue", "revenue"),
		...revenue.rows,
		...(otherRevenue.row ? [otherRevenue.row] : []),
		totalRow(
			"total.revenue",
			"Revenue",
			"total",
			shown.map((row) => row.revenue),
			latest?.revenue,
			prior?.revenue,
			true,
		),
		heading("heading.expenses", "Expenses", "expense"),
		...expense.rows,
		...(otherExpense.row ? [otherExpense.row] : []),
		totalRow(
			"total.expenses",
			"Expenses",
			"total",
			shown.map((row) => row.expenses),
			latest?.expenses,
			prior?.expenses,
			true,
		),
		totalRow(
			"total.profit",
			"Operating profit",
			"total",
			shown.map((row) => row.profit),
			latest?.profit,
			prior?.profit,
			true,
			shown.map((row) => profitHint(row)),
		),
		heading("heading.cash", "Cash", "cash"),
		{
			kind: "values",
			key: "cash.ending",
			label: "Ending cash",
			section: "cash",
			format: "money",
			cells: shown.map((row) => moneyCell(row.cash)),
			...(latest && prior
				? { change: moneyCell(latest.cash - prior.cash) }
				: {}),
		},
		{
			kind: "values",
			key: "cash.change",
			label: "Cash change",
			section: "cash",
			format: "money",
			cells: shown.map((row) =>
				row.cashChange === undefined ? blankCell() : moneyCell(row.cashChange),
			),
			...(latest?.cashChange !== undefined && prior?.cashChange !== undefined
				? { change: moneyCell(latest.cashChange - prior.cashChange) }
				: {}),
		},
		{
			kind: "values",
			key: "cash.outside",
			label: "Cash outside the statement",
			section: "cash",
			format: "money",
			cells: shown.map((row) =>
				row.outsideCash === undefined
					? blankCell()
					: moneyCell(row.outsideCash, debtHint(row.input, row.previous)),
			),
			...(latest?.outsideCash !== undefined && prior?.outsideCash !== undefined
				? { change: moneyCell(latest.outsideCash - prior.outsideCash) }
				: {}),
		},
		heading("heading.program", "Program", "driver"),
	];

	const driver = (
		key: string,
		label: string,
		cell: (row: BuiltSeason) => LedgerCell,
		change: LedgerCell | undefined,
	): LedgerRow => ({
		kind: "values",
		key,
		label,
		section: "driver",
		format: "text",
		cells: shown.map(cell),
		...(change ? { change } : {}),
	});

	const scoreChange = (
		current: number | undefined,
		previous: number | undefined,
	) => {
		if (current === undefined || previous === undefined) {
			return undefined;
		}
		const delta = Math.round(current) - Math.round(previous);
		if (delta === 0) {
			return undefined;
		}
		return textCell(signedPlain(delta, 0));
	};

	rows.push(
		driver(
			"driver.record",
			"Record",
			(row) => textCell(recordText(row.input)),
			undefined,
		),
		driver(
			"driver.prestige",
			"Prestige",
			(row) => textCell(scoreText(row.input.prestige)),
			latest && prior
				? scoreChange(latest.input.prestige, prior.input.prestige)
				: undefined,
		),
		driver(
			"driver.alumni",
			"Alumni wealth",
			(row) => textCell(scoreText(row.input.alumniWealth)),
			latest && prior
				? scoreChange(latest.input.alumniWealth, prior.input.alumniWealth)
				: undefined,
		),
		driver(
			"driver.booster",
			"Booster momentum",
			(row) => textCell(scoreText(row.input.boosterStrength)),
			latest && prior
				? scoreChange(latest.input.boosterStrength, prior.input.boosterStrength)
				: undefined,
		),
		driver(
			"driver.hype",
			"Hype",
			(row) => textCell(row.input.hype.toFixed(2)),
			latest &&
				prior &&
				latest.input.hype.toFixed(2) !== prior.input.hype.toFixed(2)
				? textCell(signedPlain(latest.input.hype - prior.input.hype, 2))
				: undefined,
		),
		driver(
			"driver.attendance",
			"Average attendance",
			(row) => {
				const attendance = averageAttendance(row.input);
				return textCell(attendance === undefined ? "—" : commas(attendance));
			},
			latest && prior
				? (() => {
						const current = averageAttendance(latest.input);
						const previous = averageAttendance(prior.input);
						if (current === undefined || previous === undefined) {
							return undefined;
						}
						const delta = Math.round(current) - Math.round(previous);
						return delta === 0 ? undefined : textCell(signedCommas(delta));
					})()
				: undefined,
		),
		{
			kind: "values",
			key: "driver.nil",
			label: "NIL pool",
			section: "driver",
			format: "money",
			cells: shown.map((row) => {
				const amount = nilPoolAmount(row);
				return amount === undefined ? blankCell() : moneyCell(amount);
			}),
			...(latest && prior
				? (() => {
						const current = nilPoolAmount(latest);
						const previous = nilPoolAmount(prior);
						if (current === undefined || previous === undefined) {
							return {};
						}
						return { change: moneyCell(current - previous) };
					})()
				: {}),
		},
	);

	const changes = [...revenue.changes, ...expense.changes];
	if (otherRevenue.change) {
		changes.push(otherRevenue.change);
	}
	if (otherExpense.change) {
		changes.push(otherExpense.change);
	}
	changes.sort(
		(a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.order - b.order,
	);

	const newest = shown.at(-1);
	const changeNote =
		comparison && newest && !newest.closed
			? `Change compares ${comparison.label}. ${newest.season} is still in progress, so it is not part of that comparison.`
			: undefined;

	return {
		seasons: shown.map((row) => ({
			season: row.season,
			closed: row.closed,
			annualPosted: row.annualPosted,
		})),
		status: statusFor(newest),
		dealNotes: dealNotesFor(options.deal),
		...(changeNote ? { changeNote } : {}),
		changes: changes.map(({ key, label, delta, detail }) => ({
			key,
			label,
			delta,
			detail,
		})),
		rows,
		...(comparison ? { comparison } : {}),
	};
};
