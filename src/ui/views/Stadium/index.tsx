import { useState } from "react";
import useTitleBar from "../../hooks/useTitleBar.tsx";
import { MoreLinks } from "../../components/MoreLinks.tsx";
import { helpers } from "../../util/helpers.ts";
import { toWorker } from "../../util/toWorker.ts";
import type { View } from "../../../common/types.ts";
import type { BrushTool } from "../../../common/stadium/brush.ts";
import { COHORT_MATURITY_SEASONS } from "../../../common/stadium/types.ts";

type StadiumProps = View<"teamStadium">;

const productColor = (product: string, designation: string) => {
	if (designation === "student") {
		return "#1d4ed8";
	}
	if (designation === "visitor") {
		return "#b91c1c";
	}
	if (designation === "band") {
		return "#7c3aed";
	}
	if (product === "club") {
		return "#0f766e";
	}
	if (product === "box" || product === "onFieldSuite") {
		return "#a16207";
	}
	if (product === "bench") {
		return "#64748b";
	}
	if (product === "chair") {
		return "#334155";
	}
	return "#94a3b8";
};

const rectFor = (side: string, layer: string) => {
	const upper = layer === "upper" ? 22 : 0;
	const tower = layer === "tower" ? 48 : 0;
	if (side === "west") {
		return { x: 36 - upper - tower, y: 90, width: 48, height: 180 };
	}
	if (side === "east") {
		return { x: 316 + upper + tower, y: 90, width: 48, height: 180 };
	}
	if (side === "north") {
		return { x: 90, y: 28 - upper - tower, width: 220, height: 48 };
	}
	if (side === "south") {
		return { x: 90, y: 284 + upper + tower, width: 220, height: 48 };
	}
	return { x: 150, y: 150, width: 80, height: 40 };
};

const Stadium = (props: StadiumProps) => {
	const [layer, setLayer] = useState<"lower" | "upper" | "tower" | "site">(
		"lower",
	);
	const [tool, setTool] = useState<BrushTool>("chair");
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

	const tools: { tool: BrushTool; label: string }[] = [
		{ tool: "chair", label: "Chair" },
		{ tool: "bench", label: "Bench" },
		{ tool: "club", label: "Club" },
		{ tool: "box", label: "Box" },
		{ tool: "onFieldSuite", label: "On-field" },
		{ tool: "student", label: "Student" },
		{ tool: "visitor", label: "Visitor" },
		{ tool: "band", label: "Band" },
		{ tool: "general", label: "General" },
		{ tool: "addUpper", label: "Add deck" },
		{ tool: "addStand", label: "Add stand" },
		{ tool: "addTower", label: "Add tower" },
		{ tool: "addBerm", label: "Berm" },
		{ tool: "addParty", label: "Party" },
		{ tool: "addComplex", label: "Complex" },
		{ tool: "addLot", label: "Lot" },
		{ tool: "addGarage", label: "Garage" },
		{ tool: "erase", label: "Erase" },
		{ tool: "removeTrack", label: "Pull bowl in" },
	];

	return (
		<>
			<MoreLinks type="team" page="team_stadium" tid={props.tid} />
			<div className="d-flex flex-wrap justify-content-between gap-3 mb-3">
				<div>
					<h2 className="mb-1">{props.teamName}</h2>
					<div>
						{helpers.numberWithCommas(props.openSeats)} open seats
						{props.track ? " · track" : ""}
						{props.project
							? ` · project, ${props.project.seasonsRemaining} seasons left`
							: ""}
					</div>
				</div>
				<div className="text-end">
					<div>Cash {helpers.formatCurrency(props.cash / 1000, "M", 1)}</div>
					<div>Draft {helpers.formatCurrency(props.cost / 1000, "M", 1)}</div>
					<div>
						{props.timelineSeasons} season {props.timelineMode}
					</div>
				</div>
			</div>
			{error ? <div className="alert alert-danger">{error}</div> : null}
			<div className="btn-group mb-3">
				{(["lower", "upper", "tower", "site"] as const).map((item) => (
					<button
						key={item}
						className={`btn btn-sm ${layer === item ? "btn-primary" : "btn-outline-secondary"}`}
						onClick={() => setLayer(item)}
						type="button"
					>
						{item}
					</button>
				))}
			</div>
			{layer === "site" ? (
				<div className="row g-3">
					<div className="col-md-5">
						<svg viewBox="0 0 200 200" className="w-100 border bg-light">
							<g transform={`rotate(${props.orientation} 100 100)`}>
								<rect x="70" y="60" width="60" height="80" fill="#166534" />
								<text
									x="100"
									y="104"
									textAnchor="middle"
									fill="white"
									fontSize="10"
								>
									Bowl
								</text>
							</g>
						</svg>
					</div>
					<div className="col-md-7">
						{props.parcels.map((parcel) => (
							<div key={parcel.id} className="border rounded p-2 mb-2">
								<strong>{parcel.name}</strong>
								{parcel.estimated ? " (estimated)" : ""}
								<div>
									{Math.round(parcel.acres)} acres · {parcel.walkMinutes} min
									walk · land {helpers.formatCurrency(parcel.landPrice, "M", 1)}
								</div>
								{props.editable ? (
									<button
										className="btn btn-sm btn-outline-primary mt-2"
										type="button"
										onClick={() => run({ type: "parcel", parcelId: parcel.id })}
									>
										{props.parcelId === parcel.id
											? "Current site"
											: "Move the bowl here"}
									</button>
								) : null}
							</div>
						))}
					</div>
				</div>
			) : (
				<svg viewBox="0 0 420 380" className="w-100 border bg-light">
					<rect x="108" y="96" width="184" height="168" fill="#15803d" />
					{props.track ? (
						<ellipse
							cx="200"
							cy="180"
							rx="130"
							ry="110"
							fill="none"
							stroke="#a16207"
							strokeWidth="10"
						/>
					) : null}
					{props.zones
						.filter(
							(zone) =>
								zone.layer === layer &&
								zone.kind !== "lot" &&
								zone.kind !== "garage",
						)
						.map((zone) => {
							const box = rectFor(zone.side, zone.layer);
							return (
								<g key={zone.id}>
									<rect
										{...box}
										fill={productColor(zone.product, zone.designation)}
										opacity={zone.closed ? 0.35 : 0.9}
										stroke="#0f172a"
										onClick={() => {
											if (props.editable) {
												run({ type: "brush", tool, zoneId: zone.id });
											}
										}}
									/>
									<text x={box.x + 4} y={box.y + 16} fill="white" fontSize="11">
										{zone.seats > 0
											? helpers.numberWithCommas(zone.seats)
											: zone.kind}
									</text>
								</g>
							);
						})}
				</svg>
			)}
			{props.editable ? (
				<div className="d-flex flex-wrap gap-1 my-3">
					{tools.map((item) => (
						<button
							key={item.tool}
							className={`btn btn-sm ${tool === item.tool ? "btn-primary" : "btn-outline-secondary"}`}
							type="button"
							onClick={() => {
								setTool(item.tool);
								if (
									item.tool.startsWith("add") ||
									item.tool === "removeTrack"
								) {
									run({ type: "brush", tool: item.tool, zoneId: null });
								}
							}}
						>
							{item.label}
						</button>
					))}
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
											value={zone.price}
											onChange={(event) => {
												const price = Number(event.target.value);
												if (Number.isFinite(price)) {
													run({ type: "setPrice", zoneId: zone.id, price });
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
												run({ type: "revenueMax", zoneId: zone.id })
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
										run({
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
										run({ type: "parking", price: Number(event.target.value) })
									}
								/>
							</label>
							<label className="form-label">
								Upkeep
								<select
									className="form-select form-select-sm"
									value={props.upkeep}
									onChange={(event) =>
										run({ type: "upkeep", plan: event.target.value })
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
								onClick={() => run({ type: "startDrive", seasons: 2 })}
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
								onClick={() => run({ type: "cancelDraft" })}
							>
								Discard draft
							</button>
							<button
								className="btn btn-primary btn-sm me-2"
								type="button"
								onClick={() =>
									run({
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
									run({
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
									run({ type: "setStadiumAi", enabled: event.target.checked })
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
