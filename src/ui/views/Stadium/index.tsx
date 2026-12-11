import { useState } from "react";
import useTitleBar from "../../hooks/useTitleBar.tsx";
import { MoreLinks } from "../../components/MoreLinks.tsx";
import { helpers } from "../../util/helpers.ts";
import { toWorker } from "../../util/toWorker.ts";
import type { View } from "../../../common/types.ts";
import type { BrushTool, PaintTool } from "../../../common/stadium/brush.ts";
import { COHORT_MATURITY_SEASONS } from "../../../common/stadium/types.ts";
import {
	BENCH_ORANGE,
	BOX_GOLD,
	CLUB_PURPLE,
	STUDENT_ORANGE,
	layoutBlueprint,
} from "../../../common/stadium/blueprint.ts";
import { BlueprintSvg, SiteSvg } from "./Blueprint.tsx";

type StadiumProps = View<"teamStadium">;
type Mode = "brush" | "select" | "fill" | "zones" | "info";

const PAINTS: { tool: PaintTool; label: string; fill: string }[] = [
	{ tool: "bench", label: "Bench", fill: BENCH_ORANGE },
	{ tool: "chair", label: "Chair", fill: "#f6b56a" },
	{ tool: "club", label: "Club", fill: CLUB_PURPLE },
	{ tool: "box", label: "Box", fill: BOX_GOLD },
	{ tool: "onFieldSuite", label: "On-field", fill: "#e6b325" },
	{ tool: "student", label: "Student", fill: STUDENT_ORANGE },
	{ tool: "visitor", label: "Visitor", fill: "#c84b4b" },
	{ tool: "band", label: "Band", fill: "#6d4ca8" },
	{ tool: "general", label: "General", fill: BENCH_ORANGE },
];

const STRUCTURE: { tool: BrushTool; label: string }[] = [
	{ tool: "addUpper", label: "Add deck" },
	{ tool: "addStand", label: "Add stand" },
	{ tool: "addTower", label: "Add tower" },
	{ tool: "addBerm", label: "Berm" },
	{ tool: "addParty", label: "Party" },
	{ tool: "addComplex", label: "Complex" },
	{ tool: "addLot", label: "Lot" },
	{ tool: "addGarage", label: "Garage" },
	{ tool: "erase", label: "Erase" },
	{ tool: "removeTrack", label: "Remove track" },
];

const Compass = () => {
	return (
		<svg viewBox="0 0 120 120" width="96" height="96" aria-hidden="true">
			<circle cx="60" cy="60" r="46" fill="#f8fafc" stroke="#94a3b8" />
			<polygon points="60,22 68,60 60,54 52,60" fill="#1d4ed8" />
			<polygon points="60,98 68,60 60,66 52,60" fill="#94a3b8" />
			<text x="60" y="16" textAnchor="middle" fontSize="11" fill="#1f2937">
				N
			</text>
			<text x="108" y="64" textAnchor="middle" fontSize="11" fill="#1f2937">
				E
			</text>
			<text x="60" y="114" textAnchor="middle" fontSize="11" fill="#1f2937">
				S
			</text>
			<text x="12" y="64" textAnchor="middle" fontSize="11" fill="#1f2937">
				W
			</text>
		</svg>
	);
};

const Stadium = (props: StadiumProps) => {
	const [mode, setMode] = useState<Mode>("brush");
	const [swatch, setSwatch] = useState<PaintTool>("bench");
	const [grid, setGrid] = useState(true);
	const [zoom, setZoom] = useState(100);
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [bondYears, setBondYears] = useState(25);
	const [bondProceeds, setBondProceeds] = useState(0);
	const [error, setError] = useState<string | null>(null);
	const tid = "tid" in props ? props.tid : undefined;
	useTitleBar({
		title: "Stadium",
		dropdown:
			tid === undefined
				? undefined
				: {
						view: "teamStadium",
						fields: [{ key: "team", options: { type: "teams" }, value: tid }],
					},
	});

	if ("redirectUrl" in props) {
		return null;
	}
	if (props.missing || !("zones" in props)) {
		return (
			<>
				<MoreLinks type="team" page="team_stadium" tid={props.tid} />
				<p>This school does not have a football stadium yet.</p>
			</>
		);
	}

	const run = async (payload: Record<string, unknown>) => {
		setError(null);
		try {
			await toWorker("main", "updateStadium", payload);
		} catch (error_) {
			setError(
				error_ instanceof Error ? error_.message : "Stadium update failed",
			);
		}
	};

	const plan = layoutBlueprint({
		zones: props.zones,
		track: props.track,
		region: props.region,
		nickname: props.nickname,
	});
	const selected = props.zones.find((zone) => zone.id === selectedId) ?? null;
	const site = zoom <= 68;
	const onZone = (zoneId: string) => {
		setSelectedId(zoneId);
		if (!props.editable) {
			return;
		}
		if (mode === "brush") {
			void run({ type: "brush", tool: swatch, zoneId });
		} else if (mode === "fill") {
			void run({ type: "fill", tool: swatch, zoneId });
		}
	};

	return (
		<>
			<MoreLinks type="team" page="team_stadium" tid={props.tid} />
			{error ? <div className="alert alert-danger">{error}</div> : null}
			<div
				className="mb-3 p-3"
				style={{ background: "#e7f2f6", borderRadius: 16 }}
			>
				<div className="d-flex flex-wrap justify-content-center gap-3 mb-3">
					<div
						className="bg-white border rounded-3 px-3 py-2 text-center"
						style={{ minWidth: 320 }}
					>
						<div className="fw-bold">
							STADIUM DESIGN OVERLAY · {plan.title.toUpperCase()}
						</div>
						<div className="small text-secondary">
							EDIT MODE:{" "}
							{mode === "zones"
								? "SEATING & STRUCTURAL ZONES"
								: "SEATING & ZONES"}{" "}
							· CAPACITY: {helpers.numberWithCommas(props.openSeats)} · GRID:{" "}
							<button
								type="button"
								className="btn btn-link btn-sm p-0 align-baseline"
								onClick={() => setGrid((value) => !value)}
							>
								{grid ? "ON" : "OFF"}
							</button>
						</div>
						{props.editable ? (
							<div className="d-flex flex-wrap justify-content-center gap-1 mt-2">
								{(
									[
										["brush", "Brush"],
										["select", "Select"],
										["fill", "Fill"],
										["zones", "Zones"],
										["info", "Info"],
									] as const
								).map(([id, label]) => (
									<button
										key={id}
										type="button"
										className={`btn btn-sm ${mode === id ? "btn-primary" : "btn-outline-secondary"}`}
										onClick={() => setMode(id)}
									>
										{label}
									</button>
								))}
								<button
									type="button"
									className="btn btn-sm btn-outline-secondary"
									onClick={() => void run({ type: "undo" })}
								>
									Undo
								</button>
							</div>
						) : null}
					</div>
				</div>
				<div className="d-flex flex-wrap gap-3 align-items-start">
					<aside
						className="bg-white border rounded-3 p-3"
						style={{ width: 220 }}
					>
						<div className="fw-bold mb-2">ZONING LEGEND</div>
						{plan.legend.map((entry) => (
							<button
								key={entry.id}
								type="button"
								className="btn btn-sm w-100 text-start mb-1 d-flex align-items-center gap-2"
								disabled={entry.swatch === null}
								onClick={() => {
									if (entry.swatch) {
										setSwatch(entry.swatch);
										setMode("brush");
									}
								}}
							>
								<span
									style={{
										width: 18,
										height: 14,
										background: entry.fill,
										border: "1px solid #94a3b8",
										borderStyle: entry.dashed ? "dashed" : "solid",
										display: "inline-block",
									}}
								/>
								<span className="small">{entry.label}</span>
							</button>
						))}
					</aside>
					<div className="flex-grow-1" style={{ minWidth: 280 }}>
						<div
							className="bg-white border rounded-3 overflow-hidden"
							style={{
								transform: site ? undefined : `scale(${zoom / 100})`,
								transformOrigin: "top center",
							}}
						>
							{site ? (
								<SiteSvg
									parcels={props.parcels}
									parcelId={props.parcelId}
									orientation={props.orientation}
									grid={grid}
									onParcel={
										props.editable
											? (parcelId) => void run({ type: "parcel", parcelId })
											: null
									}
								/>
							) : (
								<BlueprintSvg
									plan={plan}
									region={props.region}
									nickname={props.nickname}
									colors={props.colors}
									logoURL={props.logoURL}
									grid={grid}
									selectedId={selectedId}
									onZone={onZone}
								/>
							)}
						</div>
						{props.editable && (mode === "brush" || mode === "fill") ? (
							<div className="d-flex flex-wrap gap-1 mt-2">
								{PAINTS.map((paint) => (
									<button
										key={paint.tool}
										type="button"
										className={`btn btn-sm ${swatch === paint.tool ? "btn-primary" : "btn-outline-secondary"}`}
										onClick={() => setSwatch(paint.tool)}
									>
										{paint.label}
									</button>
								))}
							</div>
						) : null}
						{props.editable && mode === "zones" ? (
							<div className="d-flex flex-wrap gap-1 mt-2">
								{STRUCTURE.map((item) => (
									<button
										key={item.tool}
										type="button"
										className="btn btn-sm btn-outline-secondary"
										onClick={() =>
											void run({
												type: "brush",
												tool: item.tool,
												zoneId: selectedId,
											})
										}
									>
										{item.label}
									</button>
								))}
							</div>
						) : null}
					</div>
					<aside className="bg-white border rounded-3 p-2 text-center">
						<Compass />
						<div className="d-flex align-items-center gap-1 px-1">
							<button
								type="button"
								className="btn btn-sm btn-outline-secondary"
								onClick={() => setZoom((value) => Math.max(50, value - 8))}
							>
								−
							</button>
							<input
								aria-label="Zoom"
								type="range"
								min={50}
								max={100}
								value={zoom}
								onChange={(event) => setZoom(Number(event.target.value))}
							/>
							<button
								type="button"
								className="btn btn-sm btn-outline-secondary"
								onClick={() => setZoom((value) => Math.min(100, value + 8))}
							>
								+
							</button>
						</div>
						<div className="small text-secondary">
							{site ? "Site" : "Seating"}
						</div>
					</aside>
				</div>
				<div className="small text-secondary mt-2">
					{helpers.numberWithCommas(props.openSeats)} open seats
					{props.track ? " · track" : ""}
					{props.project
						? ` · project, ${props.project.seasonsRemaining} seasons left`
						: ""}
					{" · "}
					Cash {helpers.formatCurrency(props.cash / 1000, "M", 1)}
					{" · "}
					Draft {helpers.formatCurrency(props.cost / 1000, "M", 1)}
					{" · "}
					{props.timelineSeasons} season {props.timelineMode}
				</div>
			</div>
			{selected && (mode === "info" || mode === "select") ? (
				<div className="border rounded p-3 mb-3">
					<strong>
						{selected.kind} {selected.side}{" "}
						{selected.designation !== "none"
							? selected.designation
							: selected.product}
					</strong>
					<div>
						{helpers.numberWithCommas(selected.seats)} seats · condition{" "}
						{Math.round(selected.condition)} · fill{" "}
						{Math.round(selected.expectedFill * 100)}%
					</div>
					<div>
						Price {selected.price} · take{" "}
						{helpers.numberWithCommas(
							Math.round(
								selected.seats * selected.price * selected.expectedFill,
							),
						)}{" "}
						· revenue-max {selected.revenueMaxPrice ?? "lease"}
						{props.editable && selected.revenueMaxPrice !== null ? (
							<button
								className="btn btn-link btn-sm"
								type="button"
								onClick={() =>
									void run({ type: "revenueMax", zoneId: selected.id })
								}
							>
								Use
							</button>
						) : null}
					</div>
				</div>
			) : null}
			<div className="table-responsive">
				<table className="table table-sm">
					<thead>
						<tr>
							<th>Zone</th>
							<th>Seats</th>
							<th>Price</th>
							<th>Fill</th>
							<th>Revenue-max</th>
						</tr>
					</thead>
					<tbody>
						{props.zones.map((zone) => (
							<tr key={zone.id}>
								<td>
									{zone.kind} {zone.side}{" "}
									{zone.designation !== "none"
										? zone.designation
										: zone.product}
								</td>
								<td>{helpers.numberWithCommas(zone.seats)}</td>
								<td>
									{props.editable ? (
										<input
											className="form-control form-control-sm"
											type="number"
											aria-label={`${zone.kind} ${zone.side} price`}
											value={zone.price}
											onChange={(event) => {
												const price = Number(event.target.value);
												if (Number.isFinite(price)) {
													void run({
														type: "setPrice",
														zoneId: zone.id,
														price,
													});
												}
											}}
										/>
									) : (
										zone.price
									)}
								</td>
								<td>{Math.round(zone.expectedFill * 100)}%</td>
								<td>
									{zone.revenueMaxPrice ?? "lease"}
									{props.editable && zone.revenueMaxPrice !== null ? (
										<button
											className="btn btn-link btn-sm"
											type="button"
											onClick={() =>
												void run({ type: "revenueMax", zoneId: zone.id })
											}
										>
											Use
										</button>
									) : null}
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
			<div className="row g-3">
				<div className="col-md-4">
					<h3>Gameday</h3>
					<p>
						Students {helpers.numberWithCommas(props.studentSection)} · visitors{" "}
						{helpers.numberWithCommas(props.visitorSection)} · premium{" "}
						{helpers.numberWithCommas(props.premiumSection)}
					</p>
					<p>
						Press {props.press} / {props.pressRequired}
						{props.pressLegal ? "" : " · tower is short of the rule"}
					</p>
					{props.editable ? (
						<>
							<label className="form-label">
								Concessions
								<select
									className="form-select form-select-sm mb-2"
									value={props.concessionTier}
									onChange={(event) =>
										void run({
											type: "concession",
											tier: event.target.value,
											inHouse: props.concessionInHouse,
										})
									}
								>
									<option value="low">Low</option>
									<option value="standard">Standard</option>
									<option value="high">High</option>
								</select>
							</label>
							<label className="form-label">
								Parking price
								<input
									className="form-control form-control-sm mb-2"
									type="number"
									value={props.parkingPrice}
									onChange={(event) =>
										void run({
											type: "parking",
											price: Number(event.target.value),
										})
									}
								/>
							</label>
							<label className="form-label">
								Upkeep
								<select
									className="form-select form-select-sm"
									value={props.upkeep}
									onChange={(event) =>
										void run({ type: "upkeep", plan: event.target.value })
									}
								>
									<option value="full">Full</option>
									<option value="deferred">Deferred</option>
								</select>
							</label>
						</>
					) : null}
				</div>
				<div className="col-md-4">
					<h3>Funding</h3>
					<p>
						Donor ceiling{" "}
						{helpers.formatCurrency(props.donorCeiling / 1000, "M", 1)}
					</p>
					{props.drive ? (
						<p>
							Drive {helpers.formatCurrency(props.drive.pledged / 1000, "M", 1)}{" "}
							of {helpers.formatCurrency(props.drive.goal / 1000, "M", 1)},{" "}
							{props.drive.seasonsLeft} seasons left
						</p>
					) : null}
					{props.debt ? (
						<p>
							Debt service{" "}
							{helpers.formatCurrency(props.debt.annualPayment / 1000, "M", 1)}{" "}
							for {props.debt.seasonsRemaining} seasons
						</p>
					) : null}
					{props.editable && !props.project ? (
						<>
							<button
								className="btn btn-outline-primary btn-sm me-2"
								type="button"
								disabled={props.fatigue}
								onClick={() => void run({ type: "startDrive", seasons: 2 })}
							>
								Start a two-year drive
							</button>
							<label className="form-label mt-3">
								Bond proceeds (thousands)
								<input
									className="form-control form-control-sm mb-2"
									type="number"
									value={bondProceeds}
									onChange={(event) =>
										setBondProceeds(Number(event.target.value))
									}
								/>
							</label>
							<label className="form-label">
								Bond length
								<input
									className="form-control form-control-sm mb-2"
									type="number"
									min={20}
									max={30}
									value={bondYears}
									onChange={(event) => setBondYears(Number(event.target.value))}
								/>
							</label>
							<button
								className="btn btn-outline-secondary btn-sm me-2"
								type="button"
								onClick={() => void run({ type: "cancelDraft" })}
							>
								Discard draft
							</button>
							<button
								className="btn btn-primary btn-sm me-2"
								type="button"
								onClick={() =>
									void run({
										type: "confirm",
										mode:
											props.timelineMode === "relocate"
												? "relocate"
												: props.timelineMode,
										bondYears,
										bondProceeds,
									})
								}
							>
								Confirm
							</button>
							<button
								className="btn btn-outline-danger btn-sm"
								type="button"
								onClick={() =>
									void run({
										type: "confirm",
										mode: "teardownRent",
										bondYears,
										bondProceeds,
									})
								}
							>
								Tear down and rent
							</button>
						</>
					) : null}
				</div>
				<div className="col-md-4">
					<h3>Alumni pipeline</h3>
					{props.cohorts.length === 0 ? (
						<p>No class has been recorded yet.</p>
					) : null}
					<ul>
						{props.cohorts.slice(-8).map((cohort) => (
							<li key={cohort.season}>
								{cohort.season}: {helpers.numberWithCommas(cohort.engaged)}{" "}
								students, donors in {cohort.season + COHORT_MATURITY_SEASONS}
							</li>
						))}
					</ul>
					{props.distressSeasons >= 2 ? (
						<p>The stadium mortgage is stressing the books.</p>
					) : null}
					{props.godMode ? (
						<label className="form-check">
							<input
								className="form-check-input"
								type="checkbox"
								checked={props.stadiumAi}
								onChange={(event) =>
									void run({
										type: "setStadiumAi",
										enabled: event.target.checked,
									})
								}
							/>
							AI schools can build
						</label>
					) : null}
				</div>
			</div>
		</>
	);
};

export default Stadium;
