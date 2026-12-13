import useTitleBar from "../hooks/useTitleBar.tsx";
import { helpers } from "../util/helpers.ts";
import { toWorker } from "../util/toWorker.ts";
import { getCols } from "../../common/getCols.ts";
import { DataTable } from "../components/DataTable/index.tsx";
import type { View } from "../../common/types.ts";
import { wrappedTeamLogoAndName } from "../components/TeamLogoAndName.tsx";
import type { DataTableRow } from "../components/DataTable/index.tsx";
import { wrappedCurrency } from "../components/wrappedCurrency.ts";
import { useLocal } from "../util/local.ts";
import { wrappedActionCell } from "../components/wrappedActionCell.ts";

const LeagueFinances = ({ season, teams }: View<"leagueFinances">) => {
	useTitleBar({
		title: "League Finances",
		jumpTo: true,
		jumpToSeason: season,
		dropdown: {
			fields: [{ key: "season", options: { type: "seasons" }, value: season }],
			view: "leagueFinances",
		},
	});

	const {
		budget,
		luxuryPayroll,
		luxuryTax,
		minPayroll,
		salaryCap,
		salaryCapType,
		season: currentSeason,
		userTid,
		collegiateMode,
	} = useLocal([
		"budget",
		"luxuryPayroll",
		"luxuryTax",
		"minPayroll",
		"salaryCap",
		"salaryCapType",
		"season",
		"userTid",
		"collegiateMode",
	]);

	const showCapSpaceForReal = salaryCapType !== "none";

	let capSpaceColNames: string[] = [];
	if (showCapSpaceForReal) {
		capSpaceColNames = collegiateMode
			? ["Roster Budget", "Available Roster Space"]
			: ["Cap Space"];
	} else {
		capSpaceColNames = [];
	}

	// Same for ticket price
	const showTicketPrice = season === currentSeason && budget;

	const cols = budget
		? getCols([
				"Team",
				"Pop",
				"Avg Attendance",
				"Ticket Price",
				"Revenue",
				"Profit",
				"Cash",
				"Payroll",
				...capSpaceColNames,
				"Roster Spots",
				"Strategy",
				...(collegiateMode ? [] : ["Trade"]),
				collegiateMode ? "Recruiting" : "Scouting",
				"Coaching",
				"Health",
				"Facilities",
			])
		: getCols([
				"Team",
				"Pop",
				"Avg Attendance",
				"Payroll",
				...capSpaceColNames,
				"Roster Spots",
				"Strategy",
				...(collegiateMode ? [] : ["Trade"]),
			]);

	const rows = teams.map((t) => {
		// Display the current actual payroll for this season, or the salary actually paid out for prior seasons
		const payroll = t.seasonAttrs.payrollOrSalaryPaid;

		const data: DataTableRow["data"] = [
			wrappedTeamLogoAndName(
				t,
				helpers.leagueUrl([
					"team_finances",
					`${t.seasonAttrs.abbrev}_${t.seasonAttrs.tid}`,
				]),
			),
			helpers.numberWithCommas(Math.round(t.seasonAttrs.pop * 1_000_000)),
			helpers.numberWithCommas(Math.round(t.seasonAttrs.att)),
			...(budget
				? [
						showTicketPrice ? wrappedCurrency(t.budget.ticketPrice, "") : null,
						wrappedCurrency(t.seasonAttrs.revenue, "M"),
						wrappedCurrency(t.seasonAttrs.profit, "M"),
						wrappedCurrency(t.seasonAttrs.cash, "M"),
					]
				: []),
			wrappedCurrency(payroll, "M"),
		];

		if (showCapSpaceForReal) {
			if (collegiateMode) {
				data.push(
					wrappedCurrency(t.nilPoolLimit / 1000, "M"),
					wrappedCurrency(t.nilPoolLimit / 1000 - payroll, "M"),
				);
			} else if (season === currentSeason) {
				data.push(wrappedCurrency(salaryCap / 1000 - payroll, "M"));
			} else {
				data.push(null);
			}
		}

		if (season === currentSeason) {
			data.push(t.rosterSpots, helpers.upperCaseFirstLetter(t.strategy));
		} else {
			data.push(null, null);
		}

		data.push(
			...(collegiateMode
				? []
				: [
						wrappedActionCell(
							<button
								className="btn btn-light-bordered btn-xs"
								onClick={async () => {
									await toWorker("actions", "tradeFor", {
										tid: t.seasonAttrs.tid,
									});
								}}
							>
								Trade With
							</button>,
						),
					]),
			t.seasonAttrs.expenseLevels.scouting,
			t.seasonAttrs.expenseLevels.coaching,
			t.seasonAttrs.expenseLevels.health,
			t.seasonAttrs.expenseLevels.facilities,
		);

		return {
			key: t.tid,
			data,
			classNames: {
				"table-info": t.tid === userTid,
			},
		};
	});

	return (
		<>
			<p>
				{collegiateMode ? (
					<>
						Each school has its own booster-funded NIL pool. It is a hard cap:
						payroll cannot go above it. The limit is set before the season from
						its Sideline baseline, program prestige, donor base, and
						prior-season booster momentum. If money already committed is over
						the new limit, the smallest deals are cut until payroll fits.
						<br />
					</>
				) : salaryCapType !== "none" ? (
					<>
						Salary cap: <b>{helpers.formatCurrency(salaryCap / 1000, "M")}</b>{" "}
						(teams over this amount cannot sign{" "}
						{salaryCapType === "hard" ? "players" : "free agents"} for more than
						the minimum contract)
						<br />
					</>
				) : null}
				{collegiateMode ? null : (
					<>
						Minimum payroll limit:{" "}
						<b>{helpers.formatCurrency(minPayroll / 1000, "M")}</b> (teams with
						payrolls below this limit will be assessed a fine equal to the
						difference at the end of the season)
					</>
				)}
				{!collegiateMode && salaryCapType !== "hard" ? (
					<>
						<br />
						{luxuryTax === 0 ? (
							"Luxury tax: none"
						) : (
							<>
								Luxury tax limit:{" "}
								<b>{helpers.formatCurrency(luxuryPayroll / 1000, "M")}</b>{" "}
								(teams with payrolls above this limit will be assessed a fine
								equal to {luxuryTax} times the difference at the end of the
								season)
							</>
						)}
					</>
				) : null}
			</p>

			<DataTable
				cols={cols}
				defaultSort={[5, "desc"]}
				defaultStickyCols={1}
				name="LeagueFinances"
				rows={rows}
			/>
		</>
	);
};

export default LeagueFinances;
