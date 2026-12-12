import { useRef } from "react";
import {
	BLUEPRINT_HEIGHT,
	BLUEPRINT_WIDTH,
	FIELD_GREEN,
	type Blueprint,
	type BlueprintSector,
} from "../../../common/stadium/blueprint.ts";
import type { GhostSlot } from "../../../common/stadium/slots.ts";

export type SheetCamera = {
	x: number;
	y: number;
	w: number;
	h: number;
};

const channel = (hex: string, index: number) => {
	const body = hex.trim().replace("#", "");
	const pair =
		body.length === 3
			? `${body[index] ?? "0"}${body[index] ?? "0"}`
			: body.slice(index * 2, index * 2 + 2);
	const value = Number.parseInt(pair, 16);
	return Number.isFinite(value) ? value : 0;
};

const luminance = (hex: string) => {
	return (
		0.2126 * (channel(hex, 0) / 255) +
		0.7152 * (channel(hex, 1) / 255) +
		0.0722 * (channel(hex, 2) / 255)
	);
};

const inkOn = (background: string, preferred: string, alternate: string) => {
	const base = luminance(background);
	if (Math.abs(luminance(preferred) - base) > 0.32) {
		return preferred;
	}
	if (Math.abs(luminance(alternate) - base) > 0.32) {
		return alternate;
	}
	return base > 0.6 ? "#111111" : "#ffffff";
};

const YardLines = ({ sector }: { sector: BlueprintSector }) => {
	const { x, y, w, h } = sector.bounds;
	const end = h / 12;
	const lines: number[] = [];
	for (let yard = 10; yard < 110; yard += 10) {
		const lineY = y + end + ((h - end * 2) * yard) / 100;
		lines.push(lineY);
	}
	return (
		<g>
			{lines.map((lineY) => (
				<line
					key={lineY}
					x1={x + 8}
					x2={x + w - 8}
					y1={lineY}
					y2={lineY}
					stroke="#e8ffe8"
					strokeWidth={1.5}
				/>
			))}
		</g>
	);
};

const Endzone = ({
	x,
	y,
	w,
	h,
	label,
	logoURL,
	colors,
	goalAtBottom,
}: {
	x: number;
	y: number;
	w: number;
	h: number;
	label: string;
	logoURL: string | null;
	colors: readonly [string, string, string];
	goalAtBottom: boolean;
}) => {
	const background = colors[0];
	const ink = inkOn(background, colors[1], colors[2]);
	const stripe = colors[2] !== background ? colors[2] : colors[1];
	const logo = Math.min(h * 0.84, 28);
	const pad = 3;
	const textWidth = w - pad * 2 - (logoURL ? logo + 4 : 0);
	const fontSize = Math.max(
		7,
		Math.min(h * 0.46, textWidth / Math.max(label.length, 1) / 0.58),
	);
	const textX = logoURL ? x + pad + logo + 4 + textWidth / 2 : x + w / 2;
	return (
		<g>
			<rect x={x} y={y} width={w} height={h} fill={background} />
			<rect
				x={x}
				y={goalAtBottom ? y + h - 3 : y}
				width={w}
				height={3}
				fill={stripe}
			/>
			{logoURL ? (
				<image
					href={logoURL}
					x={x + pad}
					y={y + (h - logo) / 2}
					width={logo}
					height={logo}
				/>
			) : null}
			<text
				x={textX}
				y={y + h / 2}
				textAnchor="middle"
				dominantBaseline="middle"
				fill={ink}
				fontSize={fontSize}
				fontWeight={800}
			>
				{label}
			</text>
		</g>
	);
};

const SectorShape = ({
	sector,
	selected,
	preview,
	staged,
	hatch,
	onZone,
	onHover,
}: {
	sector: BlueprintSector;
	selected: boolean;
	preview: boolean;
	staged: boolean;
	hatch: boolean;
	onZone: ((zoneId: string) => void) | null;
	onHover: (zoneId: string | null) => void;
}) => {
	const clickable = sector.zoneId !== null && onZone !== null;
	const proposed = staged && !selected;
	return (
		<g opacity={sector.closed ? 0.4 : 1}>
			{sector.rows !== "none" ? (
				<clipPath id={`clip-${sector.key}`}>
					<path d={sector.d} />
				</clipPath>
			) : null}
			<path
				d={sector.d}
				data-kind={sector.kind}
				fill={sector.fill}
				fillRule={sector.evenOdd ? "evenodd" : "nonzero"}
				stroke={
					selected
						? "#111827"
						: proposed
							? "#b45309"
							: preview
								? "#0f172a"
								: sector.stroke
				}
				strokeWidth={
					selected
						? 3
						: proposed || preview
							? 2.4
							: sector.fill === "none"
								? 1.25
								: 1
				}
				strokeDasharray={
					proposed || (preview && !selected)
						? "6 4"
						: sector.dashed
							? "7 5"
							: undefined
				}
				style={{ cursor: clickable ? "pointer" : "default" }}
				onMouseEnter={() => {
					if (sector.zoneId) {
						onHover(sector.zoneId);
					}
				}}
				onMouseLeave={() => {
					onHover(null);
				}}
				onClick={() => {
					if (clickable && sector.zoneId && onZone) {
						onZone(sector.zoneId);
					}
				}}
			/>
			{hatch ? (
				<path
					d={sector.d}
					fill="url(#stadium-closed-hatch)"
					pointerEvents="none"
				/>
			) : null}
			{sector.rows !== "none" ? (
				<g clipPath={`url(#clip-${sector.key})`} pointerEvents="none">
					{Array.from({ length: 11 }, (_, index) => {
						const t = (index + 1) / 12;
						if (sector.rows === "horizontal") {
							const y = sector.bounds.y + sector.bounds.h * t;
							return (
								<line
									key={index}
									x1={sector.bounds.x}
									x2={sector.bounds.x + sector.bounds.w}
									y1={y}
									y2={y}
									stroke="#ffffff"
									strokeOpacity={0.45}
									strokeWidth={1}
								/>
							);
						}
						const x = sector.bounds.x + sector.bounds.w * t;
						return (
							<line
								key={index}
								x1={x}
								x2={x}
								y1={sector.bounds.y}
								y2={sector.bounds.y + sector.bounds.h}
								stroke="#ffffff"
								strokeOpacity={0.45}
								strokeWidth={1}
							/>
						);
					})}
				</g>
			) : null}
			{sector.kind === "field" ? <YardLines sector={sector} /> : null}
		</g>
	);
};

const SectorLabel = ({
	sector,
	region,
	nickname,
	colors,
	logoURL,
}: {
	sector: BlueprintSector;
	region: string;
	nickname: string;
	colors: readonly [string, string, string];
	logoURL: string | null;
}) => {
	if (sector.kind === "field") {
		const { x, y, w, h } = sector.bounds;
		const end = h / 12;
		return (
			<g pointerEvents="none">
				<Endzone
					x={x}
					y={y}
					w={w}
					h={end}
					label={region.toUpperCase()}
					logoURL={logoURL}
					colors={colors}
					goalAtBottom
				/>
				<Endzone
					x={x}
					y={y + h - end}
					w={w}
					h={end}
					label={nickname.toUpperCase()}
					logoURL={logoURL}
					colors={colors}
					goalAtBottom={false}
				/>
			</g>
		);
	}
	if (!sector.label || sector.kind === "lane" || sector.kind === "concourse") {
		return null;
	}
	const parts = sector.label.split(" (");
	const title = parts[0] ?? sector.label;
	const detail = parts[1];
	const longSide = Math.max(sector.bounds.w, sector.bounds.h);
	const fontSize = longSide < 80 ? 9 : 12;
	const lines = [title];
	if (detail) {
		lines.push(`(${detail}`);
	}
	if (sector.count) {
		lines.push(sector.count);
	}
	const plated =
		sector.kind !== "bench" && sector.kind !== "field" && longSide >= 48;
	const plateW =
		lines.reduce((widest, line) => Math.max(widest, line.length), 0) *
			fontSize *
			0.62 +
		14;
	const lineGap = fontSize + 2;
	const plateH = lines.length * lineGap + 8;
	return (
		<g
			transform={`rotate(${sector.rotate} ${sector.lx} ${sector.ly})`}
			pointerEvents="none"
		>
			{plated ? (
				<rect
					x={sector.lx - plateW / 2}
					y={sector.ly - plateH / 2}
					width={plateW}
					height={plateH}
					rx={3}
					fill="#0f172a"
					fillOpacity={0.62}
				/>
			) : null}
			<text
				x={sector.lx}
				y={sector.ly}
				textAnchor="middle"
				dominantBaseline="middle"
				fill={plated || sector.ink === "white" ? "#f8fafc" : "#1f2937"}
				fontSize={fontSize}
				fontWeight={700}
			>
				{lines.map((line, index) => (
					<tspan
						key={`${line}-${index}`}
						x={sector.lx}
						dy={index === 0 ? -((lines.length - 1) * lineGap) / 2 : lineGap}
					>
						{line}
					</tspan>
				))}
			</text>
		</g>
	);
};

const SheetFrame = ({
	title,
	capacityLabel,
}: {
	title: string;
	capacityLabel: string;
}) => {
	return (
		<g pointerEvents="none">
			<rect
				x={16}
				y={16}
				width={BLUEPRINT_WIDTH - 32}
				height={BLUEPRINT_HEIGHT - 32}
				fill="none"
				stroke="var(--stadium-rule)"
				strokeWidth={1.4}
			/>
			<rect
				x={22}
				y={22}
				width={BLUEPRINT_WIDTH - 44}
				height={BLUEPRINT_HEIGHT - 44}
				fill="none"
				stroke="var(--stadium-rule)"
				strokeWidth={0.4}
			/>
			<path
				d="M16 44 V16 H44 M956 16 H984 V44 M16 776 V804 H44 M984 776 V804 H956"
				fill="none"
				stroke="var(--stadium-rule)"
				strokeWidth={1.4}
			/>
			<rect
				x={28}
				y={748}
				width={280}
				height={54}
				fill="var(--stadium-plate)"
				stroke="var(--stadium-rule)"
			/>
			<text
				x={40}
				y={770}
				fill="var(--stadium-ink-strong)"
				fontSize={11}
				fontWeight={700}
				letterSpacing="0.04em"
			>
				{title.toUpperCase()}
			</text>
			<text x={40} y={788} fill="var(--stadium-plate-muted)" fontSize={11}>
				{capacityLabel}
			</text>
			<polygon points="274,778 280,792 268,792" fill="#1d4ed8" />
			<text
				x={286}
				y={790}
				fill="var(--stadium-ink)"
				fontSize={10}
				fontWeight={700}
			>
				N
			</text>
		</g>
	);
};

export const BlueprintSvg = ({
	plan,
	region,
	nickname,
	colors,
	logoURL,
	grid,
	selectedId,
	previewIds,
	stagedIds,
	hatchClosed,
	ghosts,
	camera,
	capacityLabel,
	onZone,
	onHover,
	onGhost,
	onPan,
	onFieldDrag,
}: {
	plan: Blueprint;
	region: string;
	nickname: string;
	colors: readonly [string, string, string];
	logoURL: string | null;
	grid: boolean;
	selectedId: string | null;
	previewIds: readonly string[];
	stagedIds: readonly string[];
	hatchClosed: boolean;
	ghosts: readonly GhostSlot[];
	camera: SheetCamera;
	capacityLabel: string;
	onZone: ((zoneId: string) => void) | null;
	onHover: (zoneId: string | null) => void;
	onGhost: ((slot: GhostSlot) => void) | null;
	onPan: (dx: number, dy: number) => void;
	onFieldDrag: ((dx: number, dy: number, done: boolean) => void) | null;
}) => {
	const drag = useRef<{
		id: number;
		x: number;
		y: number;
		field: boolean;
	} | null>(null);
	return (
		<svg
			viewBox={`${camera.x} ${camera.y} ${camera.w} ${camera.h}`}
			className="w-100"
			role="img"
			aria-label={plan.title}
			style={{ cursor: "grab", touchAction: "none", userSelect: "none" }}
			onPointerDown={(event) => {
				const target = event.target;
				if (
					onFieldDrag &&
					target instanceof SVGElement &&
					target.dataset.kind === "field"
				) {
					drag.current = {
						id: event.pointerId,
						x: event.clientX,
						y: event.clientY,
						field: true,
					};
					event.currentTarget.setPointerCapture(event.pointerId);
					return;
				}
				if (target instanceof SVGElement && target.tagName === "path") {
					return;
				}
				drag.current = {
					id: event.pointerId,
					x: event.clientX,
					y: event.clientY,
					field: false,
				};
				event.currentTarget.setPointerCapture(event.pointerId);
			}}
			onPointerMove={(event) => {
				const active = drag.current;
				if (!active || active.id !== event.pointerId) {
					return;
				}
				const rect = event.currentTarget.getBoundingClientRect();
				if (rect.width === 0 || rect.height === 0) {
					return;
				}
				const dx = ((event.clientX - active.x) / rect.width) * camera.w;
				const dy = ((event.clientY - active.y) / rect.height) * camera.h;
				active.x = event.clientX;
				active.y = event.clientY;
				if (dx !== 0 || dy !== 0) {
					if (active.field && onFieldDrag) {
						onFieldDrag(dx, dy, false);
					} else if (!active.field) {
						onPan(dx, dy);
					}
				}
			}}
			onPointerUp={() => {
				if (drag.current?.field && onFieldDrag) {
					onFieldDrag(0, 0, true);
				}
				drag.current = null;
			}}
		>
			<defs>
				<pattern
					id="stadium-grid"
					width="20"
					height="20"
					patternUnits="userSpaceOnUse"
				>
					<path
						d="M 20 0 L 0 0 0 20"
						fill="none"
						stroke="var(--stadium-grid)"
						strokeWidth="1"
					/>
				</pattern>
				<pattern
					id="stadium-closed-hatch"
					width="8"
					height="8"
					patternUnits="userSpaceOnUse"
					patternTransform="rotate(45)"
				>
					<line
						x1="0"
						y1="0"
						x2="0"
						y2="8"
						stroke="var(--stadium-hatch)"
						strokeWidth="2"
					/>
				</pattern>
			</defs>
			<rect
				width={BLUEPRINT_WIDTH}
				height={BLUEPRINT_HEIGHT}
				fill="var(--stadium-paper)"
			/>
			{grid ? (
				<rect
					width={BLUEPRINT_WIDTH}
					height={BLUEPRINT_HEIGHT}
					fill="url(#stadium-grid)"
				/>
			) : null}
			{plan.sectors.map((sector) => (
				<SectorShape
					key={sector.key}
					sector={sector}
					selected={sector.zoneId !== null && sector.zoneId === selectedId}
					preview={sector.zoneId !== null && previewIds.includes(sector.zoneId)}
					staged={sector.zoneId !== null && stagedIds.includes(sector.zoneId)}
					hatch={hatchClosed && sector.closed}
					onZone={onZone}
					onHover={onHover}
				/>
			))}
			{plan.sectors.map((sector) => (
				<SectorLabel
					key={`${sector.key}-label`}
					sector={sector}
					region={region}
					nickname={nickname}
					colors={colors}
					logoURL={logoURL}
				/>
			))}
			{ghosts.map((slot) => {
				const { x, y, w, h } = slot.bounds;
				const place =
					slot.side === "west"
						? { x: Math.max(x - 6, 36), y: y + h / 2, anchor: "end" as const }
						: slot.side === "east"
							? {
									x: Math.min(x + w + 6, BLUEPRINT_WIDTH - 36),
									y: y + h / 2,
									anchor: "start" as const,
								}
							: slot.side === "north"
								? {
										x: x + w / 2,
										y: Math.max(36, y + 14),
										anchor: "middle" as const,
									}
								: {
										x: x + w / 2,
										y: Math.min(y + h + 14, BLUEPRINT_HEIGHT - 36),
										anchor: "middle" as const,
									};
				const plateWidth = slot.label.length * 8 + 10;
				const plateX =
					place.anchor === "end"
						? place.x - plateWidth
						: place.anchor === "start"
							? place.x
							: place.x - plateWidth / 2;
				return (
					<g key={slot.id}>
						<path
							d={slot.d}
							fill="rgba(180, 83, 9, 0.14)"
							stroke="#b45309"
							strokeWidth={2}
							strokeDasharray="5 4"
							style={{ cursor: onGhost ? "pointer" : "default" }}
							onClick={() => {
								if (onGhost) {
									onGhost(slot);
								}
							}}
						/>
						<rect
							x={plateX}
							y={place.y - 9}
							width={plateWidth}
							height={16}
							rx={3}
							fill="var(--stadium-ghost-fill)"
							stroke="#b45309"
							pointerEvents="none"
						/>
						<text
							x={
								place.anchor === "end"
									? place.x - 5
									: place.anchor === "start"
										? place.x + 5
										: place.x
							}
							y={place.y}
							textAnchor={place.anchor}
							dominantBaseline="middle"
							fill="var(--stadium-ghost-ink)"
							fontSize="11"
							fontWeight={700}
							pointerEvents="none"
						>
							{slot.label}
						</text>
					</g>
				);
			})}
			<SheetFrame title={plan.title} capacityLabel={capacityLabel} />
		</svg>
	);
};

export const SiteSvg = ({
	parcels,
	parcelId,
	orientation,
	onParcel,
	grid,
}: {
	parcels: readonly { id: string; name: string; acres: number }[];
	parcelId: string;
	orientation: number;
	onParcel: ((parcelId: string) => void) | null;
	grid: boolean;
}) => {
	return (
		<svg
			viewBox={`0 0 ${BLUEPRINT_WIDTH} ${BLUEPRINT_HEIGHT}`}
			className="w-100"
			role="img"
			aria-label="Stadium site"
		>
			<defs>
				<pattern
					id="stadium-site-grid"
					width="24"
					height="24"
					patternUnits="userSpaceOnUse"
				>
					<path
						d="M 24 0 L 0 0 0 24"
						fill="none"
						stroke="var(--stadium-grid-site)"
						strokeWidth="1"
					/>
				</pattern>
			</defs>
			<rect
				width={BLUEPRINT_WIDTH}
				height={BLUEPRINT_HEIGHT}
				fill="var(--stadium-paper)"
			/>
			{grid ? (
				<rect
					width={BLUEPRINT_WIDTH}
					height={BLUEPRINT_HEIGHT}
					fill="url(#stadium-site-grid)"
				/>
			) : null}
			<g transform={`rotate(${orientation} 390 410)`}>
				<rect
					x="320"
					y="270"
					width="140"
					height="280"
					rx="40"
					fill={FIELD_GREEN}
					stroke="#145c28"
				/>
				<text
					x="390"
					y="410"
					textAnchor="middle"
					fill="#f8fafc"
					fontSize="16"
					fontWeight={700}
				>
					BOWL
				</text>
			</g>
			{parcels.map((parcel, index) => {
				const y = 140 + index * 150;
				const current = parcel.id === parcelId;
				return (
					<g
						key={parcel.id}
						onClick={() => {
							if (onParcel) {
								onParcel(parcel.id);
							}
						}}
						style={{ cursor: onParcel ? "pointer" : "default" }}
					>
						<rect
							x="640"
							y={y}
							width="280"
							height="120"
							rx="14"
							fill={
								current
									? "var(--stadium-parcel-current)"
									: "var(--stadium-parcel)"
							}
							stroke={
								current
									? "var(--stadium-parcel-current-stroke)"
									: "var(--stadium-parcel-stroke)"
							}
							strokeWidth={current ? 3 : 1}
						/>
						<text
							x="780"
							y={y + 48}
							textAnchor="middle"
							fill="var(--stadium-parcel-ink)"
							fontSize="16"
							fontWeight={700}
						>
							{parcel.name}
						</text>
						<text
							x="780"
							y={y + 76}
							textAnchor="middle"
							fill="var(--stadium-parcel-muted)"
							fontSize="13"
						>
							{Math.round(parcel.acres)} acres
							{current ? " · current site" : ""}
						</text>
					</g>
				);
			})}
			<SheetFrame title="Site plan" capacityLabel="Parcels and orientation" />
		</svg>
	);
};
