import { useState } from "react";
import { toWorker } from "../../util/toWorker.ts";

const LABELS = {
	[-2]: "Very conservative",
	[-1]: "Conservative",
	0: "Standard",
	1: "Aggressive",
	2: "Very aggressive",
} as const;

type Aggressiveness = keyof typeof LABELS;

const isAggressiveness = (value: number): value is Aggressiveness =>
	value === -2 || value === -1 || value === 0 || value === 1 || value === 2;

const FourthDownAggressivenessSlider = ({
	t,
}: {
	t: {
		tid: number;
		fourthDownAggressiveness?: Aggressiveness;
	};
}) => {
	const [value, setValue] = useState<Aggressiveness>(
		t.fourthDownAggressiveness ?? 0,
	);

	return (
		<div className="mt-3">
			<label className="form-label mb-0" htmlFor="fourth-down-aggressiveness">
				Fourth down
			</label>
			<input
				type="range"
				className="form-range"
				id="fourth-down-aggressiveness"
				value={value}
				min={-2}
				max={2}
				step={1}
				onChange={async (event) => {
					const parsed = Number.parseInt(event.target.value, 10);
					if (!isAggressiveness(parsed)) {
						return;
					}
					setValue(parsed);
					await toWorker("main", "updateFourthDownAggressiveness", {
						tid: t.tid,
						value: parsed,
					});
				}}
			/>
			<div style={{ marginTop: -5 }}>{LABELS[value]}</div>
		</div>
	);
};

export default FourthDownAggressivenessSlider;
