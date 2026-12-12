import { useState } from "react";
import { DEFAULT_TEAM_COLORS } from "../../common/constants.ts";
import { helpers } from "../util/helpers.ts";
import { TeamAbbrevLink } from "./TeamAbbrevLink.tsx";
import { TeamLogoInline } from "./TeamLogoInline.tsx";

const logoColorCache = new Map<string, string>();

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

const hexChannels = (color: string): [number, number, number] | undefined => {
	const hex = color.trim().replace("#", "");
	const normalized =
		hex.length === 3
			? `${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`
			: hex;
	if (normalized.length !== 6) {
		return;
	}
	const red = Number.parseInt(normalized.slice(0, 2), 16);
	const green = Number.parseInt(normalized.slice(2, 4), 16);
	const blue = Number.parseInt(normalized.slice(4, 6), 16);
	if (Number.isNaN(red) || Number.isNaN(green) || Number.isNaN(blue)) {
		return;
	}
	return [red, green, blue];
};

const mixHex = (from: string, to: string, amount: number) => {
	const start = hexChannels(from);
	const end = hexChannels(to);
	if (!start || !end) {
		return to;
	}
	const channel = (index: 0 | 1 | 2) =>
		Math.round(start[index] + (end[index] - start[index]) * amount)
			.toString(16)
			.padStart(2, "0");
	return `#${channel(0)}${channel(1)}${channel(2)}`;
};

const contrastAgainst = (background: string, candidate: string) => {
	const backgroundLuminance = relativeLuminance(background);
	const candidateLuminance = relativeLuminance(candidate);
	if (backgroundLuminance === undefined || candidateLuminance === undefined) {
		return 0;
	}
	return contrastRatio(backgroundLuminance, candidateLuminance);
};

const labelColor = (background: string, preferred: string) => {
	if (contrastAgainst(background, preferred) >= 4.5) {
		return preferred;
	}
	const white = contrastAgainst(background, "#ffffff");
	const black = contrastAgainst(background, "#000000");
	return white >= black ? "#ffffff" : "#000000";
};

// Fade toward a second team color only while the label still clears it.
const gradientEnd = (from: string, toward: string, text: string) => {
	let best = 0;
	for (let step = 0; step <= 16; step++) {
		const amount = step / 16;
		if (contrastAgainst(mixHex(from, toward, amount), text) < 4.5) {
			break;
		}
		best = amount;
	}
	return {
		amount: best,
		color: mixHex(from, toward, best),
	};
};

const sampleLogoColor = (image: HTMLImageElement) => {
	const size = 24;
	const canvas = document.createElement("canvas");
	canvas.width = size;
	canvas.height = size;
	const context = canvas.getContext("2d", { willReadFrequently: true });
	if (!context) {
		return;
	}
	context.drawImage(image, 0, 0, size, size);
	let pixels: ImageData;
	try {
		pixels = context.getImageData(0, 0, size, size);
	} catch {
		return;
	}
	let red = 0;
	let green = 0;
	let blue = 0;
	let weight = 0;
	for (let i = 0; i < pixels.data.length; i += 4) {
		const alpha = pixels.data[i + 3] ?? 0;
		if (alpha < 40) {
			continue;
		}
		const coverage = alpha / 255;
		red += (pixels.data[i] ?? 0) * coverage;
		green += (pixels.data[i + 1] ?? 0) * coverage;
		blue += (pixels.data[i + 2] ?? 0) * coverage;
		weight += coverage;
	}
	if (weight === 0) {
		return;
	}
	const channel = (value: number) =>
		Math.round(value / weight)
			.toString(16)
			.padStart(2, "0");
	return `#${channel(red)}${channel(green)}${channel(blue)}`;
};

const colorBesideLogo = (
	options: readonly string[],
	logoColor: string | undefined,
	fallback: string,
) => {
	if (!logoColor) {
		return fallback;
	}
	let best = fallback;
	let bestScore = -1;
	for (const option of options) {
		const score = contrastAgainst(option, logoColor);
		if (score > bestScore) {
			best = option;
			bestScore = score;
		}
	}
	return best;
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
	const logoURL = imgURLSmall ?? imgURL;
	const [logoColor, setLogoColor] = useState<string | undefined>(() =>
		logoURL ? logoColorCache.get(logoURL) : undefined,
	);
	const besideLogo = colorBesideLogo(
		[primary, secondary, tertiary],
		logoColor,
		primary,
	);
	const textColor = labelColor(besideLogo, secondary);
	const fadeTargets = [primary, secondary, tertiary].filter(
		(color) => color.toLowerCase() !== besideLogo.toLowerCase(),
	);
	let end = besideLogo;
	let bestFade = 0;
	for (const target of fadeTargets) {
		const fade = gradientEnd(besideLogo, target, textColor);
		if (fade.amount > bestFade) {
			bestFade = fade.amount;
			end = fade.color;
		}
	}
	const yours = tid !== undefined && tid === userTid;

	return (
		<div
			className="d-flex align-items-center gap-2 rounded px-2 py-1 mb-1"
			style={{
				backgroundImage: `linear-gradient(90deg, ${besideLogo} 0%, ${end} 100%)`,
				border: `1px solid ${tertiary}`,
				boxShadow: yours ? "0 0 0 2px var(--bs-body-color)" : undefined,
				color: textColor,
				maxWidth: "100%",
				width: "max-content",
			}}
			title={yours ? `${name}, your team` : name}
		>
			<TeamLogoInline
				className="flex-shrink-0"
				imgURL={imgURL}
				imgURLSmall={imgURLSmall}
				size={18}
				onLoad={(image) => {
					if (!logoURL) {
						return;
					}
					const sampled = sampleLogoColor(image);
					if (!sampled) {
						return;
					}
					logoColorCache.set(logoURL, sampled);
					setLogoColor(sampled);
				}}
			/>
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
			<span className="flex-shrink-0">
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
