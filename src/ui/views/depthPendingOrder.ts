export const samePidList = (a: readonly number[], b: readonly number[]) => {
	if (a.length !== b.length) {
		return false;
	}

	return a.every((pid, i) => pid === b[i]);
};

const samePidSet = (a: readonly number[], b: readonly number[]) => {
	if (a.length !== b.length) {
		return false;
	}

	const pids = new Set(a);
	if (pids.size !== a.length) {
		return false;
	}

	return b.every((pid) => pids.has(pid));
};

// A drop that has not been confirmed yet should stay on screen when an older
// refresh arrives with the same players in a different order. Clear it once the
// refresh matches, or when the roster itself changed.
export const shouldClearPendingDepthOrder = (
	pending: readonly number[] | undefined,
	incoming: readonly number[],
) => {
	if (pending === undefined) {
		return true;
	}

	if (samePidList(incoming, pending)) {
		return true;
	}

	return !samePidSet(incoming, pending);
};
