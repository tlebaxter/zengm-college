import { helpers } from "../../util/helpers.ts";
import { HelpPopover } from "../../components/HelpPopover.tsx";
import type {
	LedgerCell,
	LedgerRow,
	TeamLedger,
} from "../../../common/teamLedger.ts";

const formatMoney = (thousands: number) =>
	helpers.formatCurrency(thousands / 1000, "M", 1);

const formatDelta = (thousands: number) => {
	const formatted = formatMoney(thousands);
	return thousands > 0 ? `+${formatted}` : formatted;
};

const moneyClass = (amount: number | undefined) =>
	amount !== undefined && amount < 0 ? "text-danger" : undefined;

const stickyCell = {
	position: "sticky" as const,
	left: 0,
	background: "var(--bs-body-bg)",
	zIndex: 1,
};

const Money = ({ cell, delta }: { cell: LedgerCell; delta?: boolean }) => {
	if (cell.text !== undefined && cell.amount === undefined) {
		return (
			<>
				{cell.text}
				{cell.hint ? (
					<div className="small text-body-secondary">{cell.hint}</div>
				) : null}
			</>
		);
	}
	if (cell.amount === undefined) {
		return "—";
	}
	return (
		<>
			<span className={moneyClass(cell.amount)}>
				{delta ? formatDelta(cell.amount) : formatMoney(cell.amount)}
			</span>
			{cell.hint ? (
				<div
					className="small text-body-secondary"
					style={{ maxWidth: "8rem", marginLeft: "auto", whiteSpace: "normal" }}
				>
					{cell.hint}
				</div>
			) : null}
		</>
	);
};

const changeCell = (row: LedgerRow) => {
	if (!row.change) {
		return "—";
	}
	if (row.format === "money") {
		return <Money cell={row.change} delta />;
	}
	return row.change.text ?? "—";
};

export const TeamLedgerTable = ({ ledger }: { ledger: TeamLedger }) => {
	const columnCount = ledger.seasons.length + 1 + (ledger.comparison ? 1 : 0);
	const moved = ledger.changes.slice(0, 8);

	return (
		<div className="mb-4">
			<h2>Master ledger</h2>
			{ledger.status ? <p className="mb-2">{ledger.status}</p> : null}
			{ledger.dealNotes.length > 0 ? (
				<p className="mb-2">{ledger.dealNotes.join(" ")}</p>
			) : null}

			<h3>What changed</h3>
			{ledger.changeNote ? <p className="mb-2">{ledger.changeNote}</p> : null}
			{ledger.comparison ? (
				moved.length > 0 ? (
					<ul>
						{moved.map((change) => (
							<li key={change.key}>
								<b>{change.label}</b> {formatDelta(change.delta)}.{" "}
								{change.detail}
							</li>
						))}
					</ul>
				) : (
					<p>No line moved between {ledger.comparison.label}.</p>
				)
			) : (
				<p>
					A second closed season will show the year-to-year change. The season
					still in progress stays out of that comparison.
				</p>
			)}

			<div className="table-responsive">
				<table className="table table-sm align-middle mb-0">
					<thead>
						<tr>
							<th scope="col" style={stickyCell}>
								Line
							</th>
							{ledger.seasons.map((season) => (
								<th key={season.season} scope="col" className="text-end">
									{season.season}
									{season.closed ? null : (
										<div className="fw-normal small text-body-secondary">
											In progress
										</div>
									)}
								</th>
							))}
							{ledger.comparison ? (
								<th scope="col" className="text-end">
									Change
									<div className="fw-normal small text-body-secondary">
										{ledger.comparison.label}
									</div>
								</th>
							) : null}
						</tr>
					</thead>
					<tbody>
						{ledger.rows.map((row) =>
							row.kind === "heading" ? (
								<tr key={row.key}>
									<th
										colSpan={columnCount}
										scope="colgroup"
										className="text-uppercase small text-body-secondary"
									>
										{row.label}
									</th>
								</tr>
							) : (
								<tr
									key={row.key}
									className={row.emphasis ? "fw-bold" : undefined}
								>
									<th scope="row" style={stickyCell}>
										{row.label}
										{row.key === "cash.outside" ? (
											<HelpPopover
												className="ms-1"
												title="Cash outside the statement"
											>
												Stadium projects and conference buyouts move cash
												without a revenue or expense line. This is the gap
												between the cash change and operating profit. Debt
												balances are noted when they moved. They are not the
												gap.
											</HelpPopover>
										) : null}
									</th>
									{row.cells.map((cell, index) => (
										<td
											key={ledger.seasons[index]?.season ?? index}
											className={
												cell.hint ? "text-end" : "text-end text-nowrap"
											}
										>
											{row.format === "money" ? (
												<Money cell={cell} />
											) : (
												(cell.text ?? "—")
											)}
										</td>
									))}
									{ledger.comparison ? (
										<td className="text-end text-nowrap">{changeCell(row)}</td>
									) : null}
								</tr>
							),
						)}
					</tbody>
				</table>
			</div>
		</div>
	);
};
