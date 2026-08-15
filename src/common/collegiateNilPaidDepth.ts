export const COLLEGIATE_NIL_TWO_DEEP: Record<string, number> = {
	QB: 2,
	RB: 3,
	WR: 6,
	TE: 3,
	OL: 9,
	DL: 8,
	LB: 6,
	CB: 5,
	S: 4,
	K: 0,
	P: 0,
};

export const COLLEGIATE_NIL_STARTERS: Record<string, number> = {
	QB: 1,
	RB: 1,
	WR: 3,
	TE: 1,
	OL: 5,
	DL: 4,
	LB: 3,
	CB: 2,
	S: 2,
	K: 0,
	P: 0,
};

export const COLLEGIATE_NIL_RICH_DEPTH: Record<string, number> = {
	QB: 4,
	RB: 5,
	WR: 10,
	TE: 5,
	OL: 13,
	DL: 13,
	LB: 9,
	CB: 8,
	S: 6,
	K: 1,
	P: 1,
};

export const COLLEGIATE_NIL_TINY_POOL_PAID_LIMIT = 4;
export const COLLEGIATE_NIL_PROSPECT_POOL = 15000;
export const COLLEGIATE_NIL_PROSPECT_POT = 72;
export const COLLEGIATE_NIL_PROSPECT_MIN_STARS = 4;

const interpolateSlots = (from: number, to: number, t: number) => {
	return Math.round(from + t * (to - from));
};

export const getCollegiateNilPaidSlotCount = (
	pos: string,
	nilPoolLimit: number,
) => {
	const rich = COLLEGIATE_NIL_RICH_DEPTH[pos] ?? 0;
	const twoDeep = COLLEGIATE_NIL_TWO_DEEP[pos] ?? 0;
	const starters = COLLEGIATE_NIL_STARTERS[pos] ?? 0;

	if (nilPoolLimit >= 40000) {
		return rich;
	}
	if (nilPoolLimit >= 15000) {
		const t = (nilPoolLimit - 15000) / 25000;
		return interpolateSlots(twoDeep, rich, t);
	}
	if (nilPoolLimit >= 5000) {
		const t = (nilPoolLimit - 5000) / 10000;
		return interpolateSlots(starters, twoDeep, t);
	}
	return starters;
};

export const getCollegiateNilTinyPoolPaidLimit = (nilPoolLimit: number) => {
	if (nilPoolLimit < 1000) {
		return COLLEGIATE_NIL_TINY_POOL_PAID_LIMIT;
	}
	return Number.POSITIVE_INFINITY;
};

export const isCollegiateNilProspect = ({
	pot,
	recruitStars,
}: {
	pot?: number;
	recruitStars?: number;
}) => {
	return (
		(pot ?? 0) >= COLLEGIATE_NIL_PROSPECT_POT ||
		(recruitStars ?? 0) >= COLLEGIATE_NIL_PROSPECT_MIN_STARS
	);
};
