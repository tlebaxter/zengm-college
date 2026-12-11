import { bowlMarkFor, type BowlGlyph } from "../../common/bowlMarks.ts";
import { bowlLogoSrc } from "../../common/bowlLogos.ts";

const Glyph = ({ kind }: { kind: BowlGlyph }) => {
	switch (kind) {
		case "alamo":
			return (
				<path d="M32 10l4 10h10l-8 6 3 10-9-6-9 6 3-10-8-6h10z" fill="#fff" />
			);
		case "citrus":
			return (
				<>
					<circle cx="32" cy="28" r="12" fill="#fff" />
					<path d="M32 16v24M20 28h24" stroke="#F28C28" strokeWidth="2" />
				</>
			);
		case "sun":
			return (
				<>
					<circle cx="32" cy="28" r="7" fill="#fff" />
					<path
						d="M32 12v6M32 38v6M16 28h6M42 28h6M20 16l4 4M40 36l4 4M44 16l-4 4M24 36l-4 4"
						stroke="#fff"
						strokeWidth="2"
					/>
				</>
			);
		case "rose":
			return (
				<>
					<circle cx="32" cy="28" r="5" fill="#fff" />
					<circle cx="32" cy="18" r="4" fill="#fff" />
					<circle cx="41" cy="24" r="4" fill="#fff" />
					<circle cx="38" cy="34" r="4" fill="#fff" />
					<circle cx="26" cy="34" r="4" fill="#fff" />
					<circle cx="23" cy="24" r="4" fill="#fff" />
				</>
			);
		case "gator":
			return (
				<path
					d="M14 30c6-10 30-10 36 0-4 2-8 2-12 0 0 8-12 8-12 0-4 2-8 2-12 0z"
					fill="#fff"
				/>
			);
		case "star":
			return (
				<path
					d="M32 12l3.5 9h9.5l-7.5 5.5 3 9L32 30l-8.5 5.5 3-9L19 21h9.5z"
					fill="#fff"
				/>
			);
		case "music":
			return (
				<path
					d="M28 16v20a6 6 0 1 1-4-5.6V16h16v14a6 6 0 1 1-4-5.6V16z"
					fill="#fff"
				/>
			);
		case "shield":
			return (
				<path
					d="M32 12l14 5v12c0 9-6 14-14 17-8-3-14-8-14-17V17z"
					fill="#fff"
				/>
			);
		case "liberty":
			return (
				<path
					d="M32 12c2 8 8 12 14 14-6 2-10 8-12 16-2-8-6-14-12-16 6-2 12-6 10-14z"
					fill="#fff"
				/>
			);
		case "stripe":
			return <path d="M18 16h6l16 24h-6zm8 0h6l16 24h-6z" fill="#fff" />;
		case "palm":
			return (
				<path
					d="M31 46V28M32 28c-8-2-14-10-14-10s8 2 12 8c4-6 12-8 12-8s-6 8-12 10c6-2 14 0 14 0s-6 6-12 8z"
					fill="#fff"
				/>
			);
		case "cactus":
			return (
				<path
					d="M29 46V22h6v24zm-8-16v-8h6v8h-6zm14 2v-10h6v10h-6z"
					fill="#fff"
				/>
			);
		case "potato":
			return <ellipse cx="32" cy="30" rx="14" ry="10" fill="#fff" />;
		case "anchor":
			return (
				<path
					d="M32 14a4 4 0 1 1 0 8 4 4 0 0 1 0-8zm-2 10h4v8c6 1 10 5 10 10h-4c0-3-2-6-6-6v6c6 0 8 4 8 4h-4l-6 6-6-6h-4s2-4 8-4v-6c-4 0-6 3-6 6h-4c0-5 4-9 10-10v-8z"
					fill="#fff"
				/>
			);
		case "flower":
			return (
				<>
					<circle cx="32" cy="28" r="4" fill="#fff" />
					<circle cx="32" cy="18" r="4" fill="#fff" />
					<circle cx="42" cy="28" r="4" fill="#fff" />
					<circle cx="32" cy="38" r="4" fill="#fff" />
					<circle cx="22" cy="28" r="4" fill="#fff" />
				</>
			);
		case "helmet":
			return (
				<path
					d="M18 30c0-10 8-16 18-16 8 0 12 6 12 12v4H28v4h20v4H18z"
					fill="#fff"
				/>
			);
		case "bowl":
			return <path d="M16 24h32v4c0 10-7 16-16 16S16 38 16 28z" fill="#fff" />;
		case "peach":
			return (
				<>
					<circle cx="32" cy="30" r="12" fill="#fff" />
					<path d="M32 16c2 4-2 6 0 8" stroke="#6B2D5B" strokeWidth="2" />
				</>
			);
		case "fiesta":
			return (
				<path
					d="M18 36c4-12 8-12 12 0 4-12 8-12 12 0 2-6 4-8 8-8v6c-4 0-6 2-8 6-4-8-8-8-12 0s-8 8-12 0c-2-4-4-6-8-6v-6c4 0 6 2 8 8z"
					fill="#fff"
				/>
			);
		case "orange":
			return <circle cx="32" cy="30" r="13" fill="#fff" />;
		case "cotton":
			return (
				<>
					<circle cx="24" cy="26" r="7" fill="#fff" />
					<circle cx="36" cy="24" r="8" fill="#fff" />
					<circle cx="32" cy="34" r="7" fill="#fff" />
				</>
			);
		case "trophy":
			return (
				<path
					d="M24 14h16v10a8 8 0 0 1-16 0zm-6 2h6v4c-4 0-6-2-6-4zm22 0h6c0 2-2 4-6 4v-4zM28 36h8v4h-8z"
					fill="#fff"
				/>
			);
		case "wave":
			return (
				<path
					d="M12 30c4-6 8-6 12 0s8 6 12 0 8-6 12 0v6c-4-6-8-6-12 0s-8 6-12 0-8-6-12 0z"
					fill="#fff"
				/>
			);
		case "mountain":
			return <path d="M8 42l14-20 8 10 8-14 18 24z" fill="#fff" />;
		case "flag":
			return <path d="M20 12h4v36h-4zm4 2h22l-4 7 4 7H24z" fill="#fff" />;
		case "football":
			return (
				<>
					<ellipse cx="32" cy="30" rx="16" ry="10" fill="#fff" />
					<path d="M32 22v16M26 30h12" stroke="#5a2a32" strokeWidth="2" />
				</>
			);
		default: {
			const exhaustive: never = kind;
			return exhaustive;
		}
	}
};

export const BowlLogo = ({
	bowlId,
	name,
	size = 36,
}: {
	bowlId?: string;
	name?: string;
	size?: number;
}) => {
	const src = bowlLogoSrc(bowlId) ?? bowlLogoSrc(name);
	if (src) {
		return (
			<img
				src={src}
				width={size}
				height={size}
				alt=""
				style={{ flex: "0 0 auto", objectFit: "contain" }}
			/>
		);
	}
	const mark = bowlMarkFor(bowlId) ?? bowlMarkFor(name);
	if (!mark) {
		return null;
	}
	return (
		<svg
			width={size}
			height={size}
			viewBox="0 0 64 64"
			role="img"
			aria-label={mark.names[0] ?? mark.label}
			style={{ flex: "0 0 auto" }}
		>
			<rect width="64" height="64" rx="14" fill={mark.color} />
			<Glyph kind={mark.glyph} />
		</svg>
	);
};
