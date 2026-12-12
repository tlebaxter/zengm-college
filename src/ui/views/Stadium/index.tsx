import { useState } from "react";
import useTitleBar from "../../hooks/useTitleBar.tsx";
import { MoreLinks } from "../../components/MoreLinks.tsx";
import { helpers } from "../../util/helpers.ts";
import { toWorker } from "../../util/toWorker.ts";
import type { View } from "../../../common/types.ts";
import {
	paintTargets,
	previewStadium,
	type PaintTool,
} from "../../../common/stadium/brush.ts";
import { saturdaySeats } from "../../../common/stadium/capacity.ts";
import {
	annualBondPayment,
	bondIsLegal,
	bondRate,
} from "../../../common/stadium/funding.ts";
import { ghostSlots, stagedZoneIds } from "../../../common/stadium/slots.ts";
import {
	COHORT_MATURITY_SEASONS,
	type ProjectMode,
	type StadiumProject,
} from "../../../common/stadium/types.ts";
import {
	BENCH_ORANGE,
	BLUEPRINT_HEIGHT,
	BLUEPRINT_WIDTH,
	BOX_GOLD,
	CLUB_PURPLE,
	GENERAL_SLATE,
	STUDENT_ORANGE,
	layoutBlueprint,
} from "../../../common/stadium/blueprint.ts";
import { BlueprintSvg, SiteSvg } from "./Blueprint.tsx";

type StadiumProps = View<"teamStadium">;
type Mode = "brush" | "select" | "fill" | "info";
type Sheet = "draft" | "built";

const PAINT_GROUPS: {
	title: string;
	paints: { tool: PaintTool; label: string; fill: string }[];
}[] = [
	{
		title: "Seating",
		paints: [
			{ tool: "bench", label: "Bench", fill: BENCH_ORANGE },
			{ tool: "chair", label: "Chair", fill: "#f6b56a" },
		],
	},
	{
		title: "Who sits there",
		paints: [
			{ tool: "student", label: "Student", fill: STUDENT_ORANGE },
			{ tool: "visitor", label: "Visitor", fill: "#c84b4b" },
			{ tool: "band", label: "Band", fill: "#6d4ca8" },
			{ tool: "general", label: "General", fill: GENERAL_SLATE },
		],
	},
	{
		title: "Premium",
		paints: [
			{ tool: "club", label: "Club", fill: CLUB_PURPLE },
			{ tool: "box", label: "Box", fill: BOX_GOLD },
			{ tool: "onFieldSuite", label: "On-field", fill: "#e6b325" },
		],
	},
];

const cameraFor = (zoom: number, pan: { x: number; y: number }) => {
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

const ZonePriceInput = ({
	zoneId,
	price,
	label,
	onCommit,
}: {
	zoneId: string;
	price: number;
	label: string;
	onCommit: (price: number) => void;
}) => {
	return (
		<input
			key={`${zoneId}:${price}`}
			className="form-control form-control-sm"
			type="number"
			aria-label={label}
			defaultValue={price}
			onClick={(event) => event.stopPropagation()}
			onBlur={(event) => {
				const next = Number(event.currentTarget.value);
				if (Number.isFinite(next) && next !== price) {
					onCommit(next);
				}
			}}
			onKeyDown={(event) => {
				if (event.key === "Enter") {
					event.currentTarget.blur();
				}
			}}
		/>
	);
};

const projectPlaying = (project: StadiumProject) => {
	const seats = helpers.numberWithCommas(project.temporarySeats);
	const rent = helpers.formatCurrency(project.rentPerSeason / 1000, "M", 1);
	if (project.mode === "teardownRent") {
		return `Playing in a rented ground, ${seats} seats, ${rent} a season`;
	}
	if (project.mode === "relocate") {
		return "Playing in a temporary ground while the new parcel is built";
	}
	if (project.mode === "teardownOnParcel") {
		return `Playing on a temporary ground on this parcel, ${seats} seats`;
	}
	return "Playing in the current bowl";
};

const Compass = () => {
	return (
		<svg viewBox="0 0 120 120" width="96" height="96" aria-hidden="true">
			<circle
				cx="60"
				cy="60"
				r="46"
				fill="var(--stadium-plate)"
				stroke="var(--stadium-line)"
			/>
			<polygon points="60,22 68,60 60,54 52,60" fill="#1d4ed8" />
			<polygon points="60,98 68,60 60,66 52,60" fill="var(--stadium-line)" />
			<text
				x="60"
				y="16"
				textAnchor="middle"
				fontSize="11"
				fill="var(--stadium-ink-strong)"
			>
				N
			</text>
			<text
				x="108"
				y="64"
				textAnchor="middle"
				fontSize="11"
				fill="var(--stadium-ink-strong)"
			>
				E
			</text>
			<text
				x="60"
				y="114"
				textAnchor="middle"
				fontSize="11"
				fill="var(--stadium-ink-strong)"
			>
				S
			</text>
			<text
				x="12"
				y="64"
				textAnchor="middle"
				fontSize="11"
				fill="var(--stadium-ink-strong)"
			>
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
	const [pan, setPan] = useState({ x: 0, y: 0 });
	const [site, setSite] = useState(false);
	const [hoveredId, setHoveredId] = useState<string | null>(null);
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [pendingConfirm, setPendingConfirm] = useState<ProjectMode | null>(
		null,
	);
	const [bondYears, setBondYears] = useState(25);
	const [error, setError] = useState<string | null>(null);
	const projectKey =
		"project" in props && props.project
			? `${props.project.startedSeason}-${props.project.mode}-${props.project.totalSeasons}`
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
	const draftZones = props.project ? props.project.nextZones : props.zones;
	const draftTrack = props.project ? props.project.nextTrack : props.track;
	const drawZones = showingBuilt ? props.builtZones : draftZones;
	const drawTrack = showingBuilt ? props.builtTrack : draftTrack;
	const stagedIds = showingBuilt
		? []
		: stagedZoneIds(props.builtZones, draftZones);
	const plan = layoutBlueprint({
		zones: drawZones,
		track: drawTrack,
		region: props.region,
		nickname: props.nickname,
	});
	const ghosts = ghostSlots({
		zones: props.zones,
		track: props.track,
		region: props.region,
		nickname: props.nickname,
		enabled: canEdit && !showingBuilt,
	});
	const shownSeats = showingBuilt
		? props.builtSeats
		: props.project
			? saturdaySeats(props.project.nextZones)
			: props.openSeats;
	const bondProceeds = Math.max(0, props.cost - props.cash);
	const bondTerm = bondYears === 20 || bondYears === 30 ? bondYears : 25;
	const existingPayment = props.debt?.annualPayment ?? 0;
	const serviceRatio =
		props.trailingRevenue > 0 ? existingPayment / props.trailingRevenue : 0;
	const pricedBond =
		bondProceeds > 0
			? annualBondPayment(
					bondProceeds,
					bondRate(props.tier, props.hype * 100, serviceRatio),
					bondTerm,
				)
			: 0;
	const bondLegal = bondIsLegal(
		pricedBond,
		existingPayment,
		props.trailingRevenue,
	);
	const commitBlockers = [
		props.pressLegal ? null : "The press tower is short of the rule.",
		bondLegal ? null : "That bond would push debt service past the cap.",
	].filter((reason): reason is string => reason !== null);
	const selected = props.zones.find((zone) => zone.id === selectedId) ?? null;
	const selectedStand =
		selected?.kind === "stand" && selected.side !== "none" ? selected : null;
	const camera = cameraFor(zoom, pan);
	const previewSource = previewStadium(props.zones, props.track);
	const swatchFits = (tool: PaintTool) => {
		if (!selectedStand) {
			return true;
		}
		return paintTargets(
			previewSource,
			tool,
			selectedStand.id,
			props.builtSeason,
			false,
		).ok;
	};
	const preview = (() => {
		if (
			!hoveredId ||
			!canEdit ||
			showingBuilt ||
			(mode !== "brush" && mode !== "fill")
		) {
			return { ids: [] as string[], error: null as string | null };
		}
		const result = paintTargets(
			previewSource,
			swatch,
			hoveredId,
			props.builtSeason,
			mode === "fill",
		);
		if (!result.ok) {
			return { ids: [] as string[], error: result.error };
		}
		return { ids: result.zoneIds, error: null };
	})();
	const hovered =
		drawZones.find((zone) => zone.id === hoveredId) ??
		props.zones.find((zone) => zone.id === hoveredId) ??
		null;
	const hoveredSector =
		plan.sectors.find((sector) => sector.zoneId === hoveredId) ?? null;
	const hoverPlate =
		hovered && hoveredSector
			? {
					title: `${hovered.kind} · ${hovered.side} ${hovered.layer}`,
					detail:
						preview.error ??
						`${helpers.numberWithCommas(hovered.seats)} seats · $${hovered.price}`,
				}
			: null;
	const seatDelta = props.openSeats - props.builtSeats;
	const studentDelta = props.studentSection - props.builtStudents;
	const visitorDelta = props.visitorSection - props.builtVisitors;
	const draftChanged =
		seatDelta !== 0 ||
		studentDelta !== 0 ||
		visitorDelta !== 0 ||
		props.press !== props.builtPress ||
		props.cost !== 0;
	const confirmMode = (): ProjectMode => {
		if (props.timelineMode === "relocate") {
			return "relocate";
		}
		if (
			props.timelineMode === "phased" ||
			props.timelineMode === "teardownOnParcel" ||
			props.timelineMode === "fitOut"
		) {
			return props.timelineMode;
		}
		return "fitOut";
	};
	const onZone = (zoneId: string) => {
		setSelectedId(zoneId);
		if (!canEdit || showingBuilt) {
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
				style={{ background: "var(--stadium-paper)", borderRadius: 16 }}
			>
				{props.project ? (
					<div className="alert alert-warning py-2 mb-3" role="status">
						<strong>Under construction.</strong>{" "}
						{props.project.seasonsRemaining}{" "}
						{props.project.seasonsRemaining === 1 ? "season" : "seasons"} left.{" "}
						{projectPlaying(props.project)}.
					</div>
				) : null}
				<div className="d-flex flex-wrap justify-content-center gap-3 mb-3">
					<div
						className="bg-white border rounded-3 px-3 py-2 text-center"
						style={{ minWidth: 320 }}
					>
						<div className="fw-bold">
							STADIUM DESIGN OVERLAY · {plan.title.toUpperCase()}
						</div>
						<div className="small text-secondary">
							{showingBuilt ? "BUILT STADIUM" : "DRAFT BLUEPRINT"} · CAPACITY:{" "}
							{helpers.numberWithCommas(shownSeats)} · GRID:{" "}
							<button
								type="button"
								className="btn btn-link btn-sm p-0 align-baseline"
								onClick={() => setGrid((value) => !value)}
							>
								{grid ? "ON" : "OFF"}
							</button>
						</div>
						<div className="d-flex flex-wrap justify-content-center gap-1 mt-2">
							{(
								[
									["draft", "Draft"],
									["built", "Built"],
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
								className={`btn btn-sm ${site ? "btn-primary" : "btn-outline-secondary"}`}
								onClick={() => setSite((value) => !value)}
							>
								Site
							</button>
							{canEdit ? (
								<>
									{(
										[
											["brush", "Brush"],
											["select", "Select"],
											["fill", "Fill"],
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
								</>
							) : null}
						</div>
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
								disabled={entry.swatch === null}
								className={`btn btn-sm w-100 text-start mb-1 d-flex align-items-center gap-2 ${entry.swatch === swatch && entry.id === swatch ? "btn-primary" : "btn-outline-secondary"}`}
								onClick={() => {
									if (entry.swatch) {
										setSwatch(entry.swatch);
										setMode("brush");
										setSite(false);
									}
								}}
							>
								<span
									style={{
										width: 18,
										height: 14,
										background: entry.fill,
										border: "1px solid var(--stadium-line)",
										borderStyle: entry.dashed ? "dashed" : "solid",
										display: "inline-block",
									}}
								/>
								<span className="small">{entry.label}</span>
							</button>
						))}
					</aside>
					<div className="flex-grow-1" style={{ minWidth: 280 }}>
						<div className="bg-white border rounded-3 overflow-hidden">
							{site ? (
								<SiteSvg
									parcels={props.parcels}
									parcelId={props.parcelId}
									orientation={props.orientation}
									grid={grid}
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
									grid={grid}
									selectedId={selectedId}
									previewIds={preview.ids}
									stagedIds={stagedIds}
									hatchClosed={showingBuilt}
									ghosts={ghosts}
									camera={camera}
									capacityLabel={`${helpers.numberWithCommas(shownSeats)} open seats`}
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
								/>
							)}
						</div>
						{site && canEdit ? (
							<div className="d-flex flex-wrap gap-1 mt-2">
								<button
									type="button"
									className="btn btn-sm btn-outline-secondary"
									onClick={() =>
										void run({ type: "brush", tool: "addLot", zoneId: null })
									}
								>
									Add lot
								</button>
								<button
									type="button"
									className="btn btn-sm btn-outline-secondary"
									onClick={() =>
										void run({
											type: "brush",
											tool: "addGarage",
											zoneId: null,
										})
									}
								>
									Add garage
								</button>
							</div>
						) : null}
						{canEdit &&
						!showingBuilt &&
						(mode === "brush" || mode === "fill" || mode === "select") ? (
							<div className="d-flex flex-wrap gap-3 mt-2">
								{PAINT_GROUPS.map((group) => (
									<div key={group.title}>
										<div className="small text-secondary mb-1">
											{group.title}
										</div>
										<div className="d-flex flex-wrap gap-1">
											{group.paints.map((paint) => {
												const allowed = swatchFits(paint.tool);
												return (
													<button
														key={paint.tool}
														type="button"
														className={`btn btn-sm d-flex align-items-center gap-1 ${swatch === paint.tool ? "btn-primary" : "btn-outline-secondary"}`}
														disabled={!allowed}
														onClick={() => setSwatch(paint.tool)}
													>
														<span
															style={{
																width: 12,
																height: 12,
																background: paint.fill,
																border: "1px solid var(--stadium-line)",
																display: "inline-block",
															}}
														/>
														{paint.label}
													</button>
												);
											})}
										</div>
									</div>
								))}
							</div>
						) : null}
						<div
							className="small mt-2 px-2 py-1 rounded-1 d-inline-block"
							style={{
								background: hoverPlate
									? "var(--stadium-hover-bg)"
									: "transparent",
								color: hoverPlate
									? "var(--stadium-hover-fg)"
									: "var(--stadium-hover-idle)",
							}}
						>
							{hoverPlate ? (
								<>
									<strong>{hoverPlate.title}</strong>
									<span className="ms-2">{hoverPlate.detail}</span>
								</>
							) : (
								"Hover a zone"
							)}
						</div>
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
								max={180}
								value={zoom}
								onChange={(event) => setZoom(Number(event.target.value))}
							/>
							<button
								type="button"
								className="btn btn-sm btn-outline-secondary"
								onClick={() => setZoom((value) => Math.min(180, value + 8))}
							>
								+
							</button>
						</div>
						<div className="small text-secondary">
							{site
								? "Site"
								: zoom > 100
									? "Drag the sheet to pan"
									: "Zoom in to pan"}
						</div>
					</aside>
				</div>
				<div className="small text-secondary mt-2">
					{props.project ? (
						<>
							Construction has {props.project.seasonsRemaining}{" "}
							{props.project.seasonsRemaining === 1 ? "season" : "seasons"}{" "}
							left. The draft waits until it finishes.
						</>
					) : draftChanged ? (
						<>
							{showingBuilt ? "Draft · " : null}
							<strong>
								{helpers.formatCurrency(props.cost / 1000, "M", 1)}
							</strong>
							{" · "}
							{signed(seatDelta)} seats · {props.timelineSeasons}{" "}
							{props.timelineSeasons === 1 ? "season" : "seasons"} ·{" "}
							{bondProceeds > 0
								? `Needs ${helpers.formatCurrency(bondProceeds / 1000, "M", 1)} bond`
								: "Covered by cash"}
							{" · students "}
							{signed(studentDelta)} · visitors {signed(visitorDelta)} · press{" "}
							{props.pressLegal ? "meets the rule" : "is short of the rule"}
						</>
					) : (
						"Draft matches the built stadium"
					)}
					{" · "}
					Cash {helpers.formatCurrency(props.cash / 1000, "M", 1)}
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
						{canEdit && selected.revenueMaxPrice !== null ? (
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
					{canEdit ? (
						<div className="mt-2">
							<button
								className="btn btn-sm btn-outline-secondary me-2"
								type="button"
								onClick={() =>
									void run({
										type: "brush",
										tool: "erase",
										zoneId: selected.id,
									})
								}
							>
								Erase
							</button>
							{props.track ? (
								<button
									className="btn btn-sm btn-outline-secondary"
									type="button"
									onClick={() =>
										void run({
											type: "brush",
											tool: "removeTrack",
											zoneId: selected.id,
										})
									}
								>
									Remove track
								</button>
							) : null}
						</div>
					) : null}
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
							<tr
								key={zone.id}
								className={zone.id === selectedId ? "table-primary" : undefined}
								onClick={() => setSelectedId(zone.id)}
								style={{ cursor: "pointer" }}
							>
								<td>
									{zone.kind} {zone.side}{" "}
									{zone.designation !== "none"
										? zone.designation
										: zone.product}
								</td>
								<td>{helpers.numberWithCommas(zone.seats)}</td>
								<td>
									{canEdit ? (
										<ZonePriceInput
											zoneId={zone.id}
											price={zone.price}
											label={`${zone.kind} ${zone.side} ${zone.id} price`}
											onCommit={(price) =>
												void run({
													type: "setPrice",
													zoneId: zone.id,
													price,
												})
											}
										/>
									) : (
										zone.price
									)}
								</td>
								<td>{Math.round(zone.expectedFill * 100)}%</td>
								<td>
									{zone.revenueMaxPrice ?? "lease"}
									{canEdit && zone.revenueMaxPrice !== null ? (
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
					{props.project ? (
						<p>
							Construction has {props.project.seasonsRemaining}{" "}
							{props.project.seasonsRemaining === 1 ? "season" : "seasons"}{" "}
							left. Confirm stays closed until the project finishes.
						</p>
					) : null}
					{canEdit ? (
						<>
							{props.capitalLines.length > 0 ? (
								<ul className="list-unstyled small mb-2">
									{props.capitalLines.map((line, index) => (
										<li key={`${line.kind}-${line.label}-${index}`}>
											{line.label}{" "}
											{helpers.formatCurrency(line.cash / 1000, "M", 1)}
										</li>
									))}
								</ul>
							) : null}
							<button
								className="btn btn-outline-primary btn-sm me-2"
								type="button"
								disabled={props.fatigue}
								onClick={() => void run({ type: "startDrive", seasons: 2 })}
							>
								Start a two-year drive
							</button>
							{bondProceeds > 0 ? (
								<div className="mt-3 mb-2">
									<div className="form-label">Bond length</div>
									<div className="btn-group btn-group-sm">
										{([20, 25, 30] as const).map((years) => (
											<button
												key={years}
												type="button"
												className={`btn ${bondTerm === years ? "btn-primary" : "btn-outline-secondary"}`}
												onClick={() => setBondYears(years)}
											>
												{years}
											</button>
										))}
									</div>
									<div className="small text-secondary">
										{helpers.formatCurrency(bondProceeds / 1000, "M", 1)} ·{" "}
										{helpers.formatCurrency(pricedBond / 1000, "M", 1)} a season
									</div>
								</div>
							) : (
								<p className="small text-secondary mb-2">Covered by cash.</p>
							)}
							<button
								className="btn btn-outline-secondary btn-sm me-2"
								type="button"
								onClick={() => void run({ type: "cancelDraft" })}
							>
								Discard draft
							</button>
							{commitBlockers.map((reason) => (
								<p key={reason} className="text-danger small mb-1">
									{reason}
								</p>
							))}
							<button
								className="btn btn-primary btn-sm me-2"
								type="button"
								disabled={commitBlockers.length > 0}
								onClick={() => setPendingConfirm(confirmMode())}
							>
								Confirm
							</button>
							<button
								className="btn btn-outline-danger btn-sm"
								type="button"
								onClick={() => setPendingConfirm("teardownRent")}
							>
								Tear down and rent
							</button>
							{pendingConfirm ? (
								<div className="border rounded p-2 mt-3">
									<strong>
										{pendingConfirm === "teardownRent"
											? "Tear down and rent"
											: "Build this draft"}
									</strong>
									<p className="mb-2">
										{pendingConfirm === "teardownRent"
											? "The bowl comes down and the school rents a temporary stadium."
											: draftChanged
												? `${signed(seatDelta)} seats, ${helpers.formatCurrency(props.cost / 1000, "M", 1)}, ${props.timelineSeasons} ${props.timelineSeasons === 1 ? "season" : "seasons"}. Students ${signed(studentDelta)}, visitors ${signed(visitorDelta)}. Press ${props.pressLegal ? "meets the rule" : "is short of the rule"}.`
												: "This draft matches the built stadium."}
									</p>
									<button
										className="btn btn-sm btn-outline-secondary me-2"
										type="button"
										onClick={() => setPendingConfirm(null)}
									>
										Back
									</button>
									<button
										className="btn btn-sm btn-primary"
										type="button"
										onClick={() => {
											const modeToSend = pendingConfirm;
											setPendingConfirm(null);
											void run({
												type: "confirm",
												mode: modeToSend,
												bondYears: bondProceeds > 0 ? bondTerm : 0,
												bondProceeds,
											});
										}}
									>
										Confirm
									</button>
								</div>
							) : null}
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
