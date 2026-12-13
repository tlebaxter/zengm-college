import { useRef, useState } from "react";
import useTitleBar from "../../hooks/useTitleBar.tsx";
import { MoreLinks } from "../../components/MoreLinks.tsx";
import { helpers } from "../../util/helpers.ts";
import { toWorker } from "../../util/toWorker.ts";
import type { View } from "../../../common/types.ts";
import {
	availableCashForCapital,
	underwriteCapitalPlan,
} from "../../../common/stadium/funding.ts";
import { ghostSlots, stagedZoneIds } from "../../../common/stadium/slots.ts";
import {
	type ProjectMode,
	type StadiumProject,
} from "../../../common/stadium/types.ts";
import {
	BLUEPRINT_HEIGHT,
	BLUEPRINT_WIDTH,
	layoutBlueprint,
	type ColorMode,
} from "../../../common/stadium/blueprint.ts";
import type { PaintTool } from "../../../common/stadium/brush.ts";
import { BlueprintSvg, SiteSvg, type SheetCamera } from "./Blueprint.tsx";

type StadiumProps = View<"teamStadium">;
type Sheet = "draft" | "built";
type Tab = "inspector" | "capital" | "analytics";

const money = (cash: number) => helpers.formatCurrency(cash / 1000, "M", 2);

const signed = (value: number) => {
	const text = helpers.numberWithCommas(Math.abs(Math.round(value)));
	if (value > 0) {
		return `+${text}`;
	}
	if (value < 0) {
		return `-${text}`;
	}
	return "0";
};

const snapTo = (value: number, targets: readonly number[]) => {
	for (const target of targets) {
		if (Math.abs(value - target) <= 8) {
			return target;
		}
	}
	return Math.round(value);
};

const cameraFor = (
	zoom: number,
	pan: { x: number; y: number },
): SheetCamera => {
	const w = BLUEPRINT_WIDTH / (zoom / 100);
	const h = BLUEPRINT_HEIGHT / (zoom / 100);
	if (w >= BLUEPRINT_WIDTH || h >= BLUEPRINT_HEIGHT) {
		return {
			x: (BLUEPRINT_WIDTH - w) / 2,
			y: (BLUEPRINT_HEIGHT - h) / 2,
			w,
			h,
		};
	}
	return {
		x: Math.min(Math.max(0, pan.x), BLUEPRINT_WIDTH - w),
		y: Math.min(Math.max(0, pan.y), BLUEPRINT_HEIGHT - h),
		w,
		h,
	};
};

const projectPlaying = (project: StadiumProject) => {
	if (project.mode === "teardownRent") {
		return `Playing in a rented ground, ${helpers.numberWithCommas(project.temporarySeats)} seats`;
	}
	if (project.mode === "relocate") {
		return "Playing in a temporary ground while the new parcel is built";
	}
	if (project.mode === "teardownOnParcel") {
		return "Playing on a temporary ground on this parcel";
	}
	return "Playing in the current bowl";
};

const cardStyle = {
	background: "var(--stadium-card)",
	border: "1px solid var(--stadium-border)",
	borderRadius: 10,
	padding: 12,
	color: "var(--stadium-ink)",
};

const Stadium = (props: StadiumProps) => {
	const [tab, setTab] = useState<Tab>("inspector");
	const [colorMode, setColorMode] = useState<ColorMode>("seatType");
	const [paint, setPaint] = useState<PaintTool | null>(null);
	const [site, setSite] = useState(false);
	const [zoom, setZoom] = useState(100);
	const [pan, setPan] = useState({ x: 0, y: 0 });
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [hoveredId, setHoveredId] = useState<string | null>(null);
	const [pointer, setPointer] = useState({ x: 0, y: 0 });
	const [bondYears, setBondYears] = useState(25);
	const [cashChoice, setCashChoice] = useState<{
		tid: number;
		amount: number;
	} | null>(null);
	const [pendingConfirm, setPendingConfirm] = useState<ProjectMode | null>(
		null,
	);
	const [error, setError] = useState<string | null>(null);
	const [drag, setDrag] = useState({ x: 0, y: 0 });
	const dragRef = useRef(drag);
	const projectKey =
		"project" in props && props.project
			? `${props.project.startedSeason}-${props.project.mode}`
			: "";
	const [sheetChoice, setSheetChoice] = useState<{
		key: string;
		sheet: Sheet;
	} | null>(null);
	const sheet: Sheet =
		sheetChoice?.key === projectKey
			? sheetChoice.sheet
			: projectKey
				? "built"
				: "draft";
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

	const canEdit = props.editable && !props.project;
	const showingBuilt = sheet === "built";
	const drawZones = showingBuilt ? props.builtZones : props.zones;
	const drawTrack = showingBuilt ? props.builtTrack : props.track;
	const baseLayout = showingBuilt ? props.builtFieldLayout : props.fieldLayout;
	const liveLayout = {
		offsetX: baseLayout.offsetX + (showingBuilt ? 0 : drag.x),
		offsetY: baseLayout.offsetY + (showingBuilt ? 0 : drag.y),
		snapEastTight: baseLayout.snapEastTight,
	};
	const plan = layoutBlueprint({
		zones: drawZones,
		track: drawTrack,
		region: props.region,
		nickname: props.nickname,
		colorMode,
		fieldLayout: liveLayout,
	});
	const ghosts = ghostSlots({
		zones: props.zones,
		track: props.track,
		region: props.region,
		nickname: props.nickname,
		enabled: canEdit && !showingBuilt,
	});
	const stagedIds = showingBuilt
		? []
		: stagedZoneIds(props.builtZones, props.zones);
	const metrics = showingBuilt ? props.builtProjection : props.draftProjection;
	const escrowOnHand = Math.max(0, props.donorEscrow);
	const costAfterEscrow = Math.max(
		0,
		props.cost - Math.min(escrowOnHand, props.cost),
	);
	const maxCash = Math.min(
		availableCashForCapital(props.cash, props.tier),
		costAfterEscrow,
	);
	const chosenCash =
		cashChoice?.tid === props.tid ? cashChoice.amount : undefined;
	const underwriting = underwriteCapitalPlan({
		totalCapitalCost: props.cost,
		hasConstruction: props.capitalSummary.hasConstruction,
		cash: props.cash,
		donorEscrow: props.donorEscrow,
		creditLineBalance: props.creditLineBalance,
		existingDebt: props.underwriting.existingDebt,
		existingDebtService: props.underwriting.existingDebtService,
		tier: props.tier,
		prestige: props.hype * 100,
		bondTerm: bondYears,
		projectedNoi: props.draftProjection.noi,
		trailingRevenue: props.trailingRevenue,
		pressLegal: props.pressLegal,
		inConstruction: props.project !== null,
		cashToUse: chosenCash,
	});
	const bondFloor = Math.max(0, costAfterEscrow - maxCash);
	const selected = props.zones.find((zone) => zone.id === selectedId) ?? null;
	const hovered =
		drawZones.find((zone) => zone.id === hoveredId) ??
		props.zones.find((zone) => zone.id === hoveredId) ??
		null;
	const seatDelta = props.openSeats - props.builtSeats;
	const draftChanged =
		seatDelta !== 0 || props.cost !== 0 || props.track !== props.builtTrack;
	const camera = cameraFor(zoom, pan);
	const debtNow =
		props.bonds.reduce(
			(sum, bond) =>
				sum +
				bond.principal * (bond.remainingYears / Math.max(1, bond.totalYears)),
			0,
		) + props.creditLineBalance;

	const onZone = (zoneId: string) => {
		setSelectedId(zoneId);
		setTab("inspector");
		if (!canEdit || showingBuilt || !paint) {
			return;
		}
		void run({ type: "brush", tool: paint, zoneId });
	};

	const commitField = () => {
		const next = {
			offsetX: snapTo(
				props.fieldLayout.offsetX + dragRef.current.x,
				[-54, 0, 54],
			),
			offsetY: snapTo(
				props.fieldLayout.offsetY + dragRef.current.y,
				[-40, 0, 40],
			),
			snapEastTight: props.fieldLayout.snapEastTight,
		};
		dragRef.current = { x: 0, y: 0 };
		setDrag({ x: 0, y: 0 });
		void run({ type: "setFieldLayout", ...next });
	};

	return (
		<div style={{ color: "var(--stadium-ink)" }}>
			<MoreLinks type="team" page="team_stadium" tid={props.tid} />
			{error ? <div className="alert alert-danger">{error}</div> : null}
			<div
				className="d-flex flex-wrap justify-content-between gap-3 px-3 py-2"
				style={{
					background: "var(--stadium-panel)",
					border: "1px solid var(--stadium-border)",
					borderRadius: 12,
				}}
			>
				<div>
					<div className="fw-bold">{props.teamName}</div>
					<div className="small" style={{ color: "var(--stadium-ink-muted)" }}>
						Season {props.season} · {props.won}-{props.lost}
					</div>
				</div>
				<div className="d-flex flex-wrap gap-4">
					<Kpi
						label="Cash"
						value={money(props.cash)}
						hint={`Floor ${money(props.reserveFloor)}`}
					/>
					{props.donorEscrow > 0 ? (
						<Kpi label="Donor escrow" value={money(props.donorEscrow)} />
					) : null}
					<Kpi
						label="Debt / cap"
						value={`${money(debtNow)} / ${money(props.debtCap)}`}
						hint={
							props.creditLineBalance > 0
								? `Credit line ${money(props.creditLineBalance)}`
								: undefined
						}
					/>
					<Kpi label="Record" value={`${props.won}–${props.lost}`} />
				</div>
			</div>
			<div className="d-flex flex-wrap gap-3 mt-3 align-items-start">
				<section
					className="flex-grow-1"
					style={{ minWidth: 320, flexBasis: "58%" }}
				>
					<div className="d-flex flex-wrap gap-2 mb-2">
						{(
							[
								["draft", "Draft blueprint"],
								["built", "Active built stadium"],
							] as const
						).map(([id, label]) => (
							<button
								key={id}
								type="button"
								className={`btn btn-sm ${!site && sheet === id ? "btn-primary" : "btn-outline-secondary"}`}
								onClick={() => {
									setSite(false);
									setSheetChoice({ key: projectKey, sheet: id });
								}}
							>
								{label}
							</button>
						))}
						<button
							type="button"
							className={`btn btn-sm ${colorMode === "seatType" ? "btn-primary" : "btn-outline-secondary"}`}
							onClick={() => setColorMode("seatType")}
						>
							Color: seat type
						</button>
						<button
							type="button"
							className={`btn btn-sm ${colorMode === "occupant" ? "btn-primary" : "btn-outline-secondary"}`}
							onClick={() => setColorMode("occupant")}
						>
							Color: occupant
						</button>
						<button
							type="button"
							className={`btn btn-sm ${site ? "btn-primary" : "btn-outline-secondary"}`}
							onClick={() => setSite((value) => !value)}
						>
							Site
						</button>
						<button
							type="button"
							className="btn btn-sm btn-outline-secondary"
							onClick={() => setZoom((value) => Math.min(180, value + 10))}
						>
							Zoom +
						</button>
						<button
							type="button"
							className="btn btn-sm btn-outline-secondary"
							onClick={() => setZoom((value) => Math.max(50, value - 10))}
						>
							Zoom −
						</button>
					</div>
					<div className="d-flex flex-wrap gap-2 mb-2 small">
						{plan.legend.map((entry) => (
							<button
								key={entry.id}
								type="button"
								className="btn btn-sm btn-outline-secondary"
								disabled={entry.swatch === null || !canEdit}
								onClick={() => {
									if (entry.swatch) {
										setPaint(entry.swatch);
									}
								}}
							>
								<span
									style={{
										display: "inline-block",
										width: 10,
										height: 10,
										background: entry.fill,
										marginRight: 6,
									}}
								/>
								{entry.label}
							</button>
						))}
					</div>
					{props.project ? (
						<div className="alert alert-warning py-2">
							Under construction. {props.project.seasonsRemaining} season
							{props.project.seasonsRemaining === 1 ? "" : "s"} left.{" "}
							{projectPlaying(props.project)}.
						</div>
					) : null}
					<div
						className="position-relative border rounded-3 overflow-hidden"
						style={{
							background: "var(--stadium-paper)",
							backgroundImage:
								"linear-gradient(to right, var(--stadium-grid) 1px, transparent 1px), linear-gradient(to bottom, var(--stadium-grid) 1px, transparent 1px)",
							backgroundSize: "20px 20px",
						}}
						onMouseMove={(event) => {
							const rect = event.currentTarget.getBoundingClientRect();
							setPointer({
								x: event.clientX - rect.left + 12,
								y: event.clientY - rect.top + 12,
							});
						}}
					>
						{site ? (
							<SiteSvg
								parcels={props.parcels}
								parcelId={props.parcelId}
								orientation={props.orientation}
								grid
								onParcel={
									canEdit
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
								grid
								selectedId={selectedId}
								previewIds={[]}
								stagedIds={stagedIds}
								hatchClosed={showingBuilt}
								ghosts={ghosts}
								camera={camera}
								capacityLabel={`${helpers.numberWithCommas(showingBuilt ? props.builtSeats : props.openSeats)} open seats`}
								onZone={onZone}
								onHover={setHoveredId}
								onGhost={
									canEdit
										? (slot) =>
												void run({
													type: "brush",
													tool: slot.tool,
													zoneId: slot.zoneId,
													side: slot.side,
												})
										: null
								}
								onPan={(dx, dy) => {
									setPan((current) => {
										const next = cameraFor(zoom, {
											x: current.x - dx,
											y: current.y - dy,
										});
										return { x: next.x, y: next.y };
									});
								}}
								onFieldDrag={
									canEdit && !showingBuilt && !props.track
										? (dx, dy, done) => {
												if (done) {
													commitField();
													return;
												}
												dragRef.current = {
													x: dragRef.current.x + dx,
													y: dragRef.current.y + dy,
												};
												setDrag({ ...dragRef.current });
											}
										: null
								}
							/>
						)}
						{hovered ? (
							<div
								className="position-absolute small px-2 py-1 rounded"
								style={{
									left: pointer.x,
									top: pointer.y,
									background: "var(--stadium-hover-bg)",
									color: "var(--stadium-hover-fg)",
									pointerEvents: "none",
									maxWidth: 240,
								}}
							>
								<strong>
									{hovered.kind} {hovered.side}
								</strong>
								<div>
									{helpers.numberWithCommas(hovered.seats)} {hovered.product} ·{" "}
									{hovered.designation} · ${hovered.price}
								</div>
							</div>
						) : null}
					</div>
					<div
						className="d-flex flex-wrap justify-content-between gap-3 mt-2 px-2 py-2"
						style={{
							background: draftChanged
								? "rgba(245, 158, 11, 0.16)"
								: "var(--stadium-panel)",
							border: "1px solid var(--stadium-border)",
							borderRadius: 10,
						}}
					>
						<div>
							<div
								className="small"
								style={{ color: "var(--stadium-ink-muted)" }}
							>
								Draft total
							</div>
							<strong>{money(props.capitalSummary.totalCash)}</strong>
						</div>
						<div>
							<div
								className="small"
								style={{ color: "var(--stadium-ink-muted)" }}
							>
								Fit-out
							</div>
							<strong>{money(props.capitalSummary.fitOutCash)}</strong>
						</div>
						<div>
							<div
								className="small"
								style={{ color: "var(--stadium-ink-muted)" }}
							>
								Build +10%
							</div>
							<strong>
								{money(props.capitalSummary.totalBuildCash)} ·{" "}
								{props.timelineSeasons} season
								{props.timelineSeasons === 1 ? "" : "s"}
							</strong>
						</div>
						<div>
							<div
								className="small"
								style={{ color: "var(--stadium-ink-muted)" }}
							>
								Seats / funding
							</div>
							<strong>
								{signed(seatDelta)} ·{" "}
								{underwriting.bondPrincipal > 0
									? `Needs ${money(underwriting.bondPrincipal)} bond`
									: "Covered by cash and escrow"}
							</strong>
						</div>
						<div className="d-flex gap-2 align-items-center">
							<button
								type="button"
								className="btn btn-sm btn-primary"
								onClick={() => setTab("capital")}
							>
								Capital plan
							</button>
							<button
								type="button"
								className="btn btn-sm btn-outline-secondary"
								disabled={!canEdit}
								onClick={() => void run({ type: "cancelDraft" })}
							>
								Reset
							</button>
						</div>
					</div>
					<div className="row g-2 mt-2">
						<Tile
							title="Projected Saturday attendance"
							badge={`${metrics.fillPct}% fill`}
							value={helpers.numberWithCommas(metrics.attendance)}
							sub={`Capacity ${helpers.numberWithCommas(metrics.capacity)} · Parking ${helpers.numberWithCommas(metrics.parkedCars)}/${helpers.numberWithCommas(metrics.parkingSpaces)}`}
						/>
						<Tile
							title="Projected annual cashflow"
							badge={
								metrics.dscr === null
									? "DSCR ∞"
									: `DSCR ${metrics.dscr.toFixed(2)}x`
							}
							value={money(metrics.netCashflow)}
							sub={`Rev ${money(metrics.revenues.totalRevenue)} · OpEx ${money(metrics.expenses.totalOpEx)} · Debt ${money(metrics.expenses.debtService)}`}
						/>
						<Tile
							title="Home-field edge"
							badge={`${metrics.atmosphere.crowdDb} dB`}
							value={`${metrics.atmosphere.totalOvrDelta >= 0 ? "+" : ""}${metrics.atmosphere.totalOvrDelta.toFixed(1)} ovr`}
							sub={`+${metrics.atmosphere.winProbBoostPct.toFixed(1)}% home win boost`}
						/>
					</div>
				</section>
				<aside style={{ width: 380, maxWidth: "100%", flex: "1 1 340px" }}>
					<div className="btn-group w-100 mb-2">
						{(
							[
								["inspector", "1. Draft & site"],
								["capital", "2. Capital plan"],
								["analytics", "3. P&L"],
							] as const
						).map(([id, label]) => (
							<button
								key={id}
								type="button"
								className={`btn btn-sm ${tab === id ? "btn-primary" : "btn-outline-secondary"}`}
								onClick={() => setTab(id)}
							>
								{label}
							</button>
						))}
					</div>
					{tab === "inspector" ? (
						<div className="d-flex flex-column gap-2">
							<div style={cardStyle}>
								<div className="fw-bold mb-2">
									{selected
										? `${selected.kind} ${selected.side}`
										: "Select a section"}
								</div>
								{selected ? (
									<>
										<div className="small mb-2">
											{helpers.numberWithCommas(selected.seats)} seats · fill{" "}
											{Math.round(selected.expectedFill * 100)}% · revenue-max{" "}
											{selected.revenueMaxPrice ?? "lease"}
										</div>
										<div className="small mb-1">Seat configuration</div>
										<div className="d-flex flex-wrap gap-1 mb-2">
											{(
												[
													"bench",
													"chair",
													"club",
													"box",
													"onFieldSuite",
												] as const
											).map((tool) => (
												<button
													key={tool}
													type="button"
													className={`btn btn-sm ${selected.product === tool ? "btn-primary" : "btn-outline-secondary"}`}
													disabled={!canEdit}
													onClick={() =>
														void run({
															type: "brush",
															tool,
															zoneId: selected.id,
														})
													}
												>
													{tool}
												</button>
											))}
										</div>
										<div className="small mb-1">Occupant</div>
										<div className="d-flex flex-wrap gap-1 mb-2">
											{(["general", "student", "visitor", "band"] as const).map(
												(tool) => (
													<button
														key={tool}
														type="button"
														className={`btn btn-sm ${selected.designation === tool ? "btn-primary" : "btn-outline-secondary"}`}
														disabled={!canEdit}
														onClick={() =>
															void run({
																type: "brush",
																tool,
																zoneId: selected.id,
															})
														}
													>
														{tool}
													</button>
												),
											)}
										</div>
										<label className="small d-block">
											Ticket price ${selected.price}
											<input
												className="form-range"
												type="range"
												min={0}
												max={400}
												value={selected.price}
												disabled={!canEdit || selected.designation === "band"}
												onChange={(event) =>
													void run({
														type: "setPrice",
														zoneId: selected.id,
														price: Number(event.target.value),
													})
												}
											/>
										</label>
										{canEdit && selected.revenueMaxPrice !== null ? (
											<button
												type="button"
												className="btn btn-sm btn-outline-secondary"
												onClick={() =>
													void run({ type: "revenueMax", zoneId: selected.id })
												}
											>
												Use revenue-max
											</button>
										) : null}
									</>
								) : (
									<p className="small mb-0">
										Click a stand, or a dashed slot, to stage it.
									</p>
								)}
							</div>
							<div style={cardStyle}>
								<div className="fw-bold mb-2">Site and bowl</div>
								<p className="small">
									Press {props.press} / {props.pressRequired}.{" "}
									{props.pressLegal
										? "Tower meets the rule."
										: "Tower is short."}
								</p>
								<div className="d-flex flex-wrap gap-1 mb-2">
									<button
										type="button"
										className="btn btn-sm btn-outline-secondary"
										disabled={!canEdit}
										onClick={() =>
											void run({
												type: "brush",
												tool: "addBerm",
												zoneId: null,
												side: "north",
											})
										}
									>
										North berm
									</button>
									<button
										type="button"
										className="btn btn-sm btn-outline-secondary"
										disabled={!canEdit}
										onClick={() =>
											void run({
												type: "brush",
												tool: "addParty",
												zoneId: null,
												side: "south",
											})
										}
									>
										Party deck
									</button>
									<button
										type="button"
										className="btn btn-sm btn-outline-secondary"
										disabled={!canEdit}
										onClick={() =>
											void run({ type: "brush", tool: "addLot", zoneId: null })
										}
									>
										+ lot
									</button>
									<button
										type="button"
										className="btn btn-sm btn-outline-secondary"
										disabled={!canEdit}
										onClick={() =>
											void run({
												type: "brush",
												tool: "addGarage",
												zoneId: null,
											})
										}
									>
										+ deck
									</button>
									<button
										type="button"
										className="btn btn-sm btn-outline-secondary"
										disabled={!canEdit || !props.track}
										onClick={() =>
											void run({
												type: "brush",
												tool: "removeTrack",
												zoneId: null,
											})
										}
									>
										{props.track ? "Remove track" : "Track removed"}
									</button>
								</div>
								{!props.track && canEdit ? (
									<div className="d-flex flex-wrap gap-1">
										<button
											type="button"
											className="btn btn-sm btn-outline-secondary"
											onClick={() =>
												void run({
													type: "setFieldLayout",
													offsetX: -54,
													offsetY: 0,
													snapEastTight: false,
												})
											}
										>
											Flush west
										</button>
										<button
											type="button"
											className="btn btn-sm btn-outline-secondary"
											onClick={() =>
												void run({
													type: "setFieldLayout",
													offsetX: 0,
													offsetY: 0,
													snapEastTight: false,
												})
											}
										>
											Center
										</button>
										<button
											type="button"
											className="btn btn-sm btn-outline-secondary"
											onClick={() =>
												void run({
													type: "setFieldLayout",
													offsetX: 54,
													offsetY: 0,
													snapEastTight: true,
												})
											}
										>
											Flush east
										</button>
									</div>
								) : null}
								<label className="small d-block mt-2">
									Concessions
									<select
										className="form-select form-select-sm"
										value={props.concessionTier}
										disabled={!props.editable}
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
								<label className="small d-block">
									Parking price
									<input
										className="form-control form-control-sm"
										type="number"
										value={props.parkingPrice}
										disabled={!props.editable}
										onChange={(event) =>
											void run({
												type: "parking",
												price: Number(event.target.value),
											})
										}
									/>
								</label>
								<label className="small d-block">
									Upkeep
									<select
										className="form-select form-select-sm"
										value={props.upkeep}
										disabled={!props.editable}
										onChange={(event) =>
											void run({ type: "upkeep", plan: event.target.value })
										}
									>
										<option value="full">Full</option>
										<option value="deferred">Deferred</option>
									</select>
								</label>
							</div>
						</div>
					) : null}
					{tab === "capital" ? (
						<div className="d-flex flex-column gap-2">
							<div style={cardStyle}>
								<div className="fw-bold mb-2">Pre-commit scope</div>
								{props.capitalLines.length === 0 ? (
									<p className="small mb-0">No capital changes drafted.</p>
								) : (
									props.capitalLines.map((line, index) => (
										<div
											key={`${line.label}-${index}`}
											className="d-flex justify-content-between small"
										>
											<span>
												{line.label}{" "}
												<span className="badge text-bg-secondary">
													{line.kind}
												</span>
											</span>
											<span>{money(line.cash)}</span>
										</div>
									))
								)}
								<div className="d-flex justify-content-between mt-2">
									<strong>Total</strong>
									<strong>{money(props.cost)}</strong>
								</div>
								<div className="small">
									Seats {signed(seatDelta)} · Press{" "}
									{props.pressLegal ? "compliant" : "violation"}
								</div>
							</div>
							<div style={cardStyle}>
								<div className="fw-bold mb-2">Capital stack</div>
								{props.donorEscrow > 0 ? (
									<div className="small">
										Escrow {money(underwriting.escrowUsed)}
									</div>
								) : null}
								<label className="small d-block mt-2">
									Cash {money(underwriting.cashUsed)}
									<input
										className="form-range"
										type="range"
										min={0}
										max={maxCash}
										step="any"
										value={underwriting.cashUsed}
										disabled={!canEdit || maxCash <= 0}
										aria-label="Cash used"
										onChange={(event) => {
											setCashChoice({
												tid: props.tid,
												amount: Number(event.target.value),
											});
										}}
									/>
								</label>
								<label className="small d-block">
									Bond {money(underwriting.rawShortfall)}
									<input
										className="form-range"
										type="range"
										min={bondFloor}
										max={costAfterEscrow}
										step="any"
										value={underwriting.rawShortfall}
										disabled={!canEdit || costAfterEscrow <= 0}
										aria-label="Bond proceeds before the issuance fee"
										onChange={(event) => {
											const bond = Number(event.target.value);
											setCashChoice({
												tid: props.tid,
												amount: Math.min(
													maxCash,
													Math.max(0, costAfterEscrow - bond),
												),
											});
										}}
									/>
								</label>
								<div className="small">
									Bond +2% fee {money(underwriting.bondPrincipal)}
								</div>
								<div className="btn-group btn-group-sm my-2">
									{([20, 25, 30] as const).map((years) => (
										<button
											key={years}
											type="button"
											className={`btn ${bondYears === years ? "btn-primary" : "btn-outline-secondary"}`}
											onClick={() => setBondYears(years)}
										>
											{years}
										</button>
									))}
								</div>
								<div className="small">
									Rate {(underwriting.rate * 100).toFixed(2)}% · payment{" "}
									{money(underwriting.newAnnualPayment)} / yr · DSCR{" "}
									{Number.isFinite(underwriting.projectedDscr)
										? `${underwriting.projectedDscr.toFixed(2)}x`
										: "∞"}
								</div>
								{underwriting.blockers.map((reason) => (
									<div
										key={reason}
										className="alert alert-danger py-1 small mt-2"
									>
										{reason}
									</div>
								))}
								<div className="d-flex flex-wrap gap-2 mt-2">
									<button
										type="button"
										className="btn btn-sm btn-primary"
										disabled={!canEdit || underwriting.blockers.length > 0}
										onClick={() =>
											setPendingConfirm(
												props.timelineMode === "relocate" ||
													props.timelineMode === "teardownOnParcel" ||
													props.timelineMode === "phased" ||
													props.timelineMode === "fitOut"
													? props.timelineMode
													: "fitOut",
											)
										}
									>
										{props.capitalSummary.hasConstruction
											? "Break ground"
											: "Apply fit-out"}
									</button>
									<button
										type="button"
										className="btn btn-sm btn-outline-danger"
										disabled={!canEdit}
										onClick={() => setPendingConfirm("teardownRent")}
									>
										Tear down and rent
									</button>
								</div>
								{pendingConfirm ? (
									<div className="border rounded p-2 mt-2">
										<strong>
											{pendingConfirm === "teardownRent"
												? "Tear down and rent"
												: "Build this draft"}
										</strong>
										<div className="d-flex gap-2 mt-2">
											<button
												type="button"
												className="btn btn-sm btn-outline-secondary"
												onClick={() => setPendingConfirm(null)}
											>
												Back
											</button>
											<button
												type="button"
												className="btn btn-sm btn-primary"
												onClick={() => {
													const mode = pendingConfirm;
													setPendingConfirm(null);
													void run({
														type: "confirm",
														mode,
														bondYears:
															underwriting.bondPrincipal > 0 ? bondYears : 0,
														cashToUse: underwriting.cashUsed,
													});
												}}
											>
												Confirm
											</button>
										</div>
									</div>
								) : null}
							</div>
							<div style={cardStyle}>
								<div className="fw-bold mb-2">Active bonds</div>
								{props.bonds.length === 0 ? (
									<p className="small mb-0">No active municipal bonds.</p>
								) : (
									props.bonds.map((bond) => (
										<div key={bond.id} className="small">
											{bond.id} · {bond.remainingYears}/{bond.totalYears} yr ·{" "}
											{money(bond.annualPayment)}/yr
										</div>
									))
								)}
							</div>
						</div>
					) : null}
					{tab === "analytics" ? (
						<div className="d-flex flex-column gap-2">
							<div style={cardStyle}>
								<div className="fw-bold mb-2">
									Annual operating P&L ({showingBuilt ? "active" : "draft"})
								</div>
								<Row
									label="Tickets"
									value={money(metrics.revenues.ticketAnnual)}
								/>
								<Row
									label="Premium leases"
									value={money(metrics.revenues.leaseAnnual)}
								/>
								<Row
									label="Concessions"
									value={money(metrics.revenues.concessionAnnual)}
								/>
								<Row
									label="Parking"
									value={money(metrics.revenues.parkingAnnual)}
								/>
								<Row
									label="Upkeep"
									value={money(metrics.expenses.upkeepAnnual)}
								/>
								<Row label="Rent" value={money(metrics.expenses.rentAnnual)} />
								<Row
									label="Debt service"
									value={money(metrics.expenses.debtService)}
								/>
								<Row label="Net cashflow" value={money(metrics.netCashflow)} />
							</div>
							<div style={cardStyle}>
								<div className="fw-bold mb-2">Home-field edge</div>
								<Row
									label="Students"
									value={metrics.atmosphere.studentCrowd.toFixed(2)}
								/>
								<Row label="Band" value={metrics.atmosphere.band.toFixed(2)} />
								<Row
									label="Visitors"
									value={metrics.atmosphere.visitors.toFixed(2)}
								/>
								<Row
									label="Track"
									value={metrics.atmosphere.track.toFixed(2)}
								/>
								<Row
									label="Proximity"
									value={metrics.atmosphere.proximity.toFixed(2)}
								/>
								<Row
									label="Disruption"
									value={metrics.atmosphere.disruption.toFixed(2)}
								/>
							</div>
							<div style={cardStyle}>
								<div className="fw-bold mb-2">Recent seasons</div>
								{props.ledger.length === 0 ? (
									<p className="small mb-0">No season has been recorded yet.</p>
								) : (
									props.ledger.map((row) => (
										<div key={row.season} className="small">
											{row.season}: {row.won}-{row.lost} · att{" "}
											{helpers.numberWithCommas(row.att)} · stadium{" "}
											{money(row.netCash)}
										</div>
									))
								)}
								{props.godMode ? (
									<label className="form-check mt-2">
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
					) : null}
				</aside>
			</div>
		</div>
	);
};

const Kpi = ({
	label,
	value,
	hint,
}: {
	label: string;
	value: string;
	hint?: string;
}) => (
	<div>
		<div
			className="small text-uppercase"
			style={{ color: "var(--stadium-ink-muted)", letterSpacing: "0.04em" }}
		>
			{label}
		</div>
		<div className="fw-bold">{value}</div>
		{hint ? (
			<div className="small" style={{ color: "var(--stadium-ink-muted)" }}>
				{hint}
			</div>
		) : null}
	</div>
);

const Tile = ({
	title,
	badge,
	value,
	sub,
}: {
	title: string;
	badge: string;
	value: string;
	sub: string;
}) => (
	<div className="col-md-4">
		<div style={cardStyle}>
			<div className="d-flex justify-content-between small">
				<span style={{ color: "var(--stadium-ink-muted)" }}>{title}</span>
				<span>{badge}</span>
			</div>
			<div className="fs-5 fw-bold">{value}</div>
			<div className="small" style={{ color: "var(--stadium-ink-muted)" }}>
				{sub}
			</div>
		</div>
	</div>
);

const Row = ({ label, value }: { label: string; value: string }) => (
	<div className="d-flex justify-content-between small">
		<span>{label}</span>
		<span>{value}</span>
	</div>
);

export default Stadium;
