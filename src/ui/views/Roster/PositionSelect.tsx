import { NOT_REAL_POSITIONS, POSITIONS } from "../../../common/constants.ts";
import { showNotification } from "../../util/showNotification.ts";
import { toWorker } from "../../util/toWorker.ts";

const listedPositions = POSITIONS.filter(
	(pos: string) => !NOT_REAL_POSITIONS.has(pos),
);

const PositionSelect = ({
	ovrByPos,
	pid,
	pos,
	showOvrs,
	tid,
	userTid,
}: {
	ovrByPos: Record<string, number> | undefined;
	pid: number;
	pos: string;
	showOvrs: boolean;
	tid: number;
	userTid: number;
}) => {
	const options = listedPositions.includes(pos)
		? listedPositions
		: [pos, ...listedPositions];

	return (
		<select
			aria-label="Position"
			className="form-select form-select-sm"
			style={{ width: showOvrs ? "6.5rem" : "4.5rem" }}
			value={pos}
			onChange={async (event) => {
				const nextPos = event.currentTarget.value;
				if (nextPos === pos || tid !== userTid) {
					return;
				}

				try {
					await toWorker("main", "changePlayerPosition", {
						pid,
						pos: nextPos,
					});
				} catch (error) {
					const message =
						error instanceof Error ? error.message : "Position change failed.";
					showNotification({
						type: "error",
						text: message,
					});
					throw error;
				}
			}}
		>
			{options.map((option) => {
				const ovr = showOvrs ? ovrByPos?.[option] : undefined;
				const label =
					ovr === undefined ? option : `${option} (${Math.round(ovr)})`;
				return (
					<option key={option} value={option}>
						{label}
					</option>
				);
			})}
		</select>
	);
};

export default PositionSelect;
