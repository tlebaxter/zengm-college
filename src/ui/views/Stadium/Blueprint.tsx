import {
	BLUEPRINT_HEIGHT,
	BLUEPRINT_WIDTH,
	FIELD_DARK,
	FIELD_GREEN,
	type Blueprint,
	type BlueprintSector,
} from "../../../common/stadium/blueprint.ts";

const monogram = (region: string) => {
	const parts = region.split(/\s+/).filter((part) => part !== "&");
	if (parts.length === 0) {
		return "S";
	}
	const only = parts[0];
	if (parts.length === 1 && only) {
		return only.slice(0, 1).toUpperCase();
	}
	return parts
		.map((part) => part[0] ?? "")
		.join("")
		.slice(0, 3)
		.toUpperCase();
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
			<rect x={x} y={y} width={w} height={end} fill={FIELD_DARK} />
			<rect x={x} y={y + h - end} width={w} height={end} fill={FIELD_DARK} />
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
}: {
	sector: BlueprintSector;
	region: string;
	nickname: string;
}) => {
	if (sector.kind === "field") {
		const { x, y, w, h } = sector.bounds;
		const end = h / 12;
		return (
			<g pointerEvents="none">
				<text
					x={x + w / 2}
					y={y + end / 2}
					textAnchor="middle"
					dominantBaseline="middle"
					fill="#f8fafc"
					fontSize={13}
					fontWeight={700}
				>
					{region.toUpperCase()}
				</text>
				<circle
					cx={x + w / 2}
					cy={y + h / 2}
					r={18}
					fill="#145c28"
					stroke="#f8fafc"
				/>
				<text
					x={x + w / 2}
					y={y + h / 2}
					textAnchor="middle"
					dominantBaseline="middle"
					fill="#f8fafc"
					fontSize={12}
					fontWeight={700}
				>
					{monogram(region)}
				</text>
				<text
					x={x + w / 2}
					y={y + h - end / 2}
					textAnchor="middle"
					dominantBaseline="middle"
					fill="#f8fafc"
					fontSize={13}
					fontWeight={700}
				>
					{nickname.toUpperCase()}
				</text>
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
	grid,
	selectedId,
	onZone,
}: {
	plan: Blueprint;
	region: string;
	nickname: string;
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
