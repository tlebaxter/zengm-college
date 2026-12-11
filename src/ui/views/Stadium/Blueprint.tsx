import {
	BLUEPRINT_HEIGHT,
	BLUEPRINT_WIDTH,
	FIELD_GREEN,
	type Blueprint,
	type BlueprintSector,
} from "../../../common/stadium/blueprint.ts";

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
	onZone,
}: {
	sector: BlueprintSector;
	selected: boolean;
	onZone: ((zoneId: string) => void) | null;
}) => {
	const clickable = sector.zoneId !== null && onZone !== null;
	return (
		<g opacity={sector.closed ? 0.4 : 1}>
			{sector.rows !== "none" ? (
				<clipPath id={`clip-${sector.key}`}>
					<path d={sector.d} />
				</clipPath>
			) : null}
			<path
				d={sector.d}
				fill={sector.fill}
				fillRule={sector.evenOdd ? "evenodd" : "nonzero"}
				stroke={selected ? "#111827" : sector.stroke}
				strokeWidth={selected ? 3 : sector.fill === "none" ? 1.25 : 1}
				strokeDasharray={sector.dashed ? "7 5" : undefined}
				style={{ cursor: clickable ? "pointer" : "default" }}
				onClick={() => {
					if (clickable && sector.zoneId && onZone) {
						onZone(sector.zoneId);
					}
				}}
			/>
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
	const [title, detail] = sector.label.split(" (");
	const longSide = Math.max(sector.bounds.w, sector.bounds.h);
	return (
		<text
			x={sector.lx}
			y={sector.ly}
			textAnchor="middle"
			dominantBaseline="middle"
			fill={sector.ink === "dark" ? "#1f2937" : "#f8fafc"}
			fontSize={longSide < 80 ? 9 : 12}
			fontWeight={700}
			transform={`rotate(${sector.rotate} ${sector.lx} ${sector.ly})`}
			pointerEvents="none"
		>
			<tspan x={sector.lx} dy={detail ? -6 : 0}>
				{title}
			</tspan>
			{detail ? (
				<tspan x={sector.lx} dy={12}>
					{`(${detail}`}
				</tspan>
			) : null}
		</text>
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
	onZone,
}: {
	plan: Blueprint;
	region: string;
	nickname: string;
	colors: readonly [string, string, string];
	logoURL: string | null;
	grid: boolean;
	selectedId: string | null;
	onZone: ((zoneId: string) => void) | null;
}) => {
	return (
		<svg
			viewBox={`0 0 ${BLUEPRINT_WIDTH} ${BLUEPRINT_HEIGHT}`}
			className="w-100"
			role="img"
			aria-label={plan.title}
		>
			<defs>
				<pattern
					id="stadium-grid"
					width="24"
					height="24"
					patternUnits="userSpaceOnUse"
				>
					<path
						d="M 24 0 L 0 0 0 24"
						fill="none"
						stroke="#c5d7e2"
						strokeWidth="1"
					/>
				</pattern>
			</defs>
			<rect width={BLUEPRINT_WIDTH} height={BLUEPRINT_HEIGHT} fill="#e7f2f6" />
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
					onZone={onZone}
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
						stroke="#c5d7e2"
						strokeWidth="1"
					/>
				</pattern>
			</defs>
			<rect width={BLUEPRINT_WIDTH} height={BLUEPRINT_HEIGHT} fill="#e7f2f6" />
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
							fill={current ? "#dbeafe" : "#ffffff"}
							stroke={current ? "#1d4ed8" : "#334155"}
							strokeWidth={current ? 3 : 1}
						/>
						<text
							x="780"
							y={y + 48}
							textAnchor="middle"
							fill="#1f2937"
							fontSize="16"
							fontWeight={700}
						>
							{parcel.name}
						</text>
						<text
							x="780"
							y={y + 76}
							textAnchor="middle"
							fill="#475569"
							fontSize="13"
						>
							{Math.round(parcel.acres)} acres
							{current ? " · current site" : ""}
						</text>
					</g>
				);
			})}
		</svg>
	);
};
