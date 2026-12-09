// Thousands of dollars. Older college leagues stored a $15k minimum offer.
export const LEGACY_COLLEGIATE_MIN_CONTRACT = 15;

// College offers start at $0. Only the old stored default is rewritten, so a
// god-mode minimum other than $15k is left alone.
export const upgradeCollegiateMinContract = (
	collegiateMode: boolean,
	minContract: number,
) => {
	if (collegiateMode && minContract === LEGACY_COLLEGIATE_MIN_CONTRACT) {
		return 0;
	}

	return minContract;
};
