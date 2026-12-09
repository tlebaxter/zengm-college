const bound = (value: number, min: number, max: number) =>
	Math.max(min, Math.min(max, value));

// One season moves prestige a few points off the stored baseline. A title or a
// collapse can move it more. City size and one empty draft class cannot replace it.
export const driftCollegiatePrestige = ({
	baseline,
	madePostseason,
	winp,
	wonTitle,
}: {
	baseline: number;
	madePostseason: boolean;
	winp: number;
	wonTitle: boolean;
}) => {
	const winDelta = Math.round((winp - 0.5) * 12);
	const extra = wonTitle ? 3 : madePostseason ? 1 : 0;
	const delta = bound(winDelta + extra, -8, 8);
	return Math.round(bound(baseline + delta, 15, 99));
};
