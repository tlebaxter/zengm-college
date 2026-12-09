// A sign or cut changes a handful of players. Rebuilding mood and stats for every
// player on a college roster, or every player in the portal, is the slow part.
const MAX_MOVED_PLAYERS = 30;

export const planPlayerReuse = <T extends { pid: number }>(
	prev: readonly T[],
	nextPids: readonly number[],
	maxMovedPlayers = MAX_MOVED_PLAYERS,
): { kept: T[]; addedPids: number[] } | undefined => {
	const nextSet = new Set(nextPids);
	if (nextSet.size !== nextPids.length) {
		return undefined;
	}

	const prevSet = new Set<number>();
	for (const row of prev) {
		if (prevSet.has(row.pid)) {
			return undefined;
		}
		prevSet.add(row.pid);
	}

	let removed = 0;
	for (const pid of prevSet) {
		if (!nextSet.has(pid)) {
			removed += 1;
		}
	}

	const addedPids: number[] = [];
	for (const pid of nextPids) {
		if (!prevSet.has(pid)) {
			addedPids.push(pid);
		}
	}

	const moved = removed + addedPids.length;
	if (moved === 0 || moved > maxMovedPlayers) {
		return undefined;
	}

	return {
		kept: prev.filter((row) => nextSet.has(row.pid)),
		addedPids,
	};
};

// Asks on the players who stayed. A free-agency day changes every ask, and those
// rows have to be rebuilt. A single signing does not.
export const sameContractAmounts = (
	rows: readonly { pid: number; contractAmountBeforeMood?: number }[],
	amountByPid: ReadonlyMap<number, number>,
) => {
	for (const row of rows) {
		const amount = amountByPid.get(row.pid);
		if (
			row.contractAmountBeforeMood === undefined ||
			amount !== row.contractAmountBeforeMood
		) {
			return false;
		}
	}

	return true;
};
