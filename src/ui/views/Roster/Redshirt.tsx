import { useEffect, useState, useId } from "react";
import { OverlayTrigger, Tooltip } from "react-bootstrap";
import { toWorker } from "../../util/toWorker.ts";
import type { View } from "../../../common/types.ts";
import { logEvent } from "../../util/logEvent.ts";

type Player = View<"roster">["players"][number] & {
	redshirt?: "normal" | "medical" | "none";
};

const NormalShirtIcon = ({
	used,
	onClick,
	title,
	disabled,
}: {
	used: boolean;
	onClick: () => void;
	title: string;
	disabled: boolean;
}) => {
	const tooltipId = useId();
	return (
		<OverlayTrigger
			trigger={["hover", "focus"]}
			overlay={<Tooltip id={tooltipId}>{title}</Tooltip>}
		>
			<button
				type="button"
				onClick={disabled ? undefined : onClick}
				className="btn p-1 border-0 d-inline-flex align-items-center justify-content-center"
				style={{
					cursor: disabled ? "not-allowed" : "pointer",
					opacity: disabled && !used ? 0.35 : 1,
					transition: "transform 0.2s ease, opacity 0.2s",
					outline: "none",
					backgroundColor: "transparent",
				}}
				onMouseEnter={(e) => {
					if (!disabled) e.currentTarget.style.transform = "scale(1.15)";
				}}
				onMouseLeave={(e) => {
					if (!disabled) e.currentTarget.style.transform = "scale(1.0)";
				}}
			>
				{used ? (
					<svg
						viewBox="0 0 24 24"
						width="20"
						height="20"
						fill="#dc3545"
						stroke="#dc3545"
						strokeWidth="2"
						strokeLinecap="round"
						strokeLinejoin="round"
					>
						<path d="M6 3h12l4 4-2 2-2-1v11a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V8L4 9 2 7z" />
						<path d="M10 3a2 2 0 0 0 4 0" fill="#fff" stroke="#fff" />
					</svg>
				) : (
					<svg
						viewBox="0 0 24 24"
						width="20"
						height="20"
						fill="none"
						stroke="#6c757d"
						strokeWidth="2"
						strokeLinecap="round"
						strokeLinejoin="round"
					>
						<path d="M6 3h12l4 4-2 2-2-1v11a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V8L4 9 2 7z" />
						<path d="M10 3a2 2 0 0 0 4 0" />
					</svg>
				)}
			</button>
		</OverlayTrigger>
	);
};

const MedicalCrossIcon = ({
	used,
	onClick,
	title,
	disabled,
}: {
	used: boolean;
	onClick: () => void;
	title: string;
	disabled: boolean;
}) => {
	const tooltipId = useId();
	return (
		<OverlayTrigger
			trigger={["hover", "focus"]}
			overlay={<Tooltip id={tooltipId}>{title}</Tooltip>}
		>
			<button
				type="button"
				onClick={disabled ? undefined : onClick}
				className="btn p-1 border-0 d-inline-flex align-items-center justify-content-center"
				style={{
					cursor: disabled ? "not-allowed" : "pointer",
					opacity: disabled && !used ? 0.35 : 1,
					transition: "transform 0.2s ease, opacity 0.2s",
					outline: "none",
					backgroundColor: "transparent",
				}}
				onMouseEnter={(e) => {
					if (!disabled) e.currentTarget.style.transform = "scale(1.15)";
				}}
				onMouseLeave={(e) => {
					if (!disabled) e.currentTarget.style.transform = "scale(1.0)";
				}}
			>
				{used ? (
					<svg
						viewBox="0 0 24 24"
						width="20"
						height="20"
						fill="#dc3545"
						stroke="#dc3545"
						strokeWidth="2"
						strokeLinecap="round"
						strokeLinejoin="round"
					>
						<circle cx="12" cy="12" r="10" fill="#dc3545" stroke="#dc3545" />
						<line
							x1="12"
							y1="8"
							x2="12"
							y2="16"
							stroke="#fff"
							strokeWidth="2.5"
						/>
						<line
							x1="8"
							y1="12"
							x2="16"
							y2="12"
							stroke="#fff"
							strokeWidth="2.5"
						/>
					</svg>
				) : (
					<svg
						viewBox="0 0 24 24"
						width="20"
						height="20"
						fill="none"
						stroke="#6c757d"
						strokeWidth="2"
						strokeLinecap="round"
						strokeLinejoin="round"
					>
						<circle cx="12" cy="12" r="10" />
						<line x1="12" y1="8" x2="12" y2="16" />
						<line x1="8" y1="12" x2="16" y2="12" />
					</svg>
				)}
			</button>
		</OverlayTrigger>
	);
};

const Redshirt = ({
	p,
	userTid,
	season,
}: {
	p: Player;
	userTid: number;
	season: number;
}) => {
	const [value, setValue] = useState<"normal" | "medical" | "none">(() => {
		return p.redshirt ?? "none";
	});

	useEffect(() => {
		setValue(p.redshirt ?? "none");
	}, [p]);

	// Find past redshirts in p.stats
	let pastNormalSeason: number | undefined;
	let pastMedicalSeason: number | undefined;

	if (p.stats) {
		const statsRows = Array.isArray(p.stats) ? p.stats : [p.stats];
		for (const row of statsRows) {
			if (row && row.season < season) {
				if (row.gp === 0 || row.redshirt === "normal") {
					pastNormalSeason = row.season;
				} else if (row.redshirt === "medical") {
					pastMedicalSeason = row.season;
				}
			}
		}
	}

	const isCurrentlyNormal = value === "normal";
	const isCurrentlyMedical = value === "medical";

	const hasNormal = isCurrentlyNormal || pastNormalSeason !== undefined;
	const normalYear = isCurrentlyNormal ? season : pastNormalSeason;

	const hasMedical = isCurrentlyMedical || pastMedicalSeason !== undefined;
	const medicalYear = isCurrentlyMedical ? season : pastMedicalSeason;

	const normalDisabled =
		p.tid !== userTid || (pastNormalSeason !== undefined && !isCurrentlyNormal);
	const medicalDisabled = true;

	let normalTitle = "";
	if (hasNormal) {
		normalTitle = String(normalYear);
	} else if (p.tid !== userTid) {
		normalTitle = "Normal Redshirt: Unused";
	} else {
		normalTitle = `Apply Normal Redshirt (${season})`;
	}

	let medicalTitle = "";
	if (hasMedical) {
		medicalTitle = `Medical Redshirt: ${medicalYear}`;
	} else {
		medicalTitle =
			"Medical Redshirt (Automatically applied based on NCAA criteria)";
	}

	const updateRedshirt = async (newValue: "normal" | "medical" | "none") => {
		if (p.tid !== userTid) {
			return;
		}

		setValue(newValue);

		try {
			await toWorker("main", "updateRedshirt", {
				pid: p.pid,
				redshirt: newValue,
			});
		} catch (error) {
			setValue(value);
			logEvent({
				type: "error",
				text: `Error updating redshirt: ${error.message}`,
				saveToDb: false,
			});
		}
	};

	const handleNormalClick = () => {
		if (isCurrentlyNormal) {
			updateRedshirt("none");
		} else {
			updateRedshirt("normal");
		}
	};

	const handleMedicalClick = () => {
		// Do nothing since medical is automatically applied based on NCAA criteria
	};

	return (
		<div
			className="d-flex align-items-center justify-content-center gap-2"
			style={{ minWidth: "60px" }}
		>
			<NormalShirtIcon
				used={hasNormal}
				onClick={handleNormalClick}
				title={normalTitle}
				disabled={normalDisabled}
			/>
			<MedicalCrossIcon
				used={hasMedical}
				onClick={handleMedicalClick}
				title={medicalTitle}
				disabled={medicalDisabled}
			/>
		</div>
	);
};

export default Redshirt;
