import { useState } from "react";
import {
	subdivisionLabel,
	type CollegiateSubdivision,
} from "../../common/collegiateSubdivision.ts";

export const useSubdivision = (
	userSubdivision: CollegiateSubdivision | undefined,
) => {
	const [override, setOverride] = useState<CollegiateSubdivision | undefined>(
		undefined,
	);
	const selected = userSubdivision ? (override ?? userSubdivision) : undefined;

	return {
		enabled: userSubdivision !== undefined,
		selected,
		setSelected: setOverride,
	};
};

export const SubdivisionToggle = ({
	onChange,
	selected,
}: {
	onChange: (subdivision: CollegiateSubdivision) => void;
	selected: CollegiateSubdivision;
}) => {
	return (
		<div className="btn-group mb-3" role="group" aria-label="Subdivision">
			{(["fbs", "fcs"] as const).map((subdivision) => (
				<button
					key={subdivision}
					type="button"
					className={`btn btn-sm ${selected === subdivision ? "btn-primary" : "btn-outline-secondary"}`}
					onClick={() => {
						onChange(subdivision);
					}}
				>
					{subdivisionLabel(subdivision)}
				</button>
			))}
		</div>
	);
};
