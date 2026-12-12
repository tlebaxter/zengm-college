import { DEFAULT_TEAM_COLORS } from "../../common/constants.ts";
import { helpers } from "../util/helpers.ts";
import { TeamAbbrevLink } from "./TeamAbbrevLink.tsx";
import { TeamLogoInline } from "./TeamLogoInline.tsx";

const chipColors = (
	colors: readonly string[] | undefined,
): [string, string, string] => {
	const next: [string, string, string] = [...DEFAULT_TEAM_COLORS];
	if (!colors) {
		return next;
	}
	for (let i = 0; i < 3; i++) {
		const color = colors[i];
		if (typeof color === "string" && color !== "") {
			next[i] = color;
		}
	}
	return next;
};

const srgbChannel = (hexPair: string) => {
	const value = Number.parseInt(hexPair, 16) / 255;
	if (Number.isNaN(value)) {
		return;
	}
	return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};

const relativeLuminance = (color: string) => {
	const hex = color.trim().replace("#", "");
	const normalized =
		hex.length === 3
			? `${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`
			: hex;
	if (normalized.length !== 6) {
		return;
	}
	const red = srgbChannel(normalized.slice(0, 2));
	const green = srgbChannel(normalized.slice(2, 4));
	const blue = srgbChannel(normalized.slice(4, 6));
	if (red === undefined || green === undefined || blue === undefined) {
		return;
	}
	return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

const contrastRatio = (first: number, second: number) => {
	const lighter = Math.max(first, second);
	const darker = Math.min(first, second);
	return (lighter + 0.05) / (darker + 0.05);
};

// Team secondary colors are sometimes too close to the primary to read at this size.
const readableTextColor = (background: string, preferred: string) => {
	const backgroundLuminance = relativeLuminance(background);
	const preferredLuminance = relativeLuminance(preferred);
	if (backgroundLuminance === undefined || preferredLuminance === undefined) {
		return preferred;
	}
	if (contrastRatio(backgroundLuminance, preferredLuminance) >= 4.5) {
		return preferred;
	}
	const white = contrastRatio(backgroundLuminance, 1);
	const black = contrastRatio(backgroundLuminance, 0);
	return white >= black ? "#ffffff" : "#000000";
};

export const PlayerChip = ({
	abbrev,
	colors,
	imgURL,
	imgURLSmall,
	name,
	pid,
	pos,
	season,
	tid,
	userTid,
}: {
	abbrev?: string;
	colors?: readonly string[];
	imgURL?: string;
	imgURLSmall?: string;
	name: string;
	pid: number;
	pos?: string;
	season: number;
	tid?: number;
	userTid: number;
}) => {
	const [primary, secondary, tertiary] = chipColors(colors);
	const textColor = readableTextColor(primary, secondary);
	const yours = tid !== undefined && tid === userTid;
	const hasLogo = imgURL !== undefined || imgURLSmall !== undefined;

	return (
		<div
			className="d-flex align-items-center gap-2 rounded px-2 py-1 mb-1"
			style={{
				backgroundColor: primary,
				border: `1px solid ${tertiary}`,
				boxShadow: yours ? "0 0 0 2px var(--bs-body-color)" : undefined,
				color: textColor,
				minWidth: 0,
			}}
			title={yours ? `${name}, your team` : name}
		>
			{hasLogo ? (
				<span
					className="d-inline-flex align-items-center justify-content-center rounded-circle flex-shrink-0"
					style={{
						backgroundColor: "#fff",
						boxShadow: `inset 0 0 0 1px ${textColor}`,
						height: 22,
						width: 22,
					}}
				>
					<TeamLogoInline imgURL={imgURL} imgURLSmall={imgURLSmall} size={16} />
				</span>
			) : null}
			{pos ? (
				<span className="fw-bold flex-shrink-0" style={{ minWidth: "1.75rem" }}>
					{pos}
				</span>
			) : null}
			<a
				className="fw-semibold text-truncate text-reset text-decoration-none"
				href={helpers.leagueUrl(["player", pid])}
				style={{ minWidth: 0 }}
			>
				{name}
			</a>
			<span className="ms-auto flex-shrink-0">
				<TeamAbbrevLink
					abbrev={abbrev}
					className="fw-semibold text-reset text-decoration-none"
					season={season}
					tid={tid}
				/>
			</span>
		</div>
	);
};
