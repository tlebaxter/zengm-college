let proSimDepth = 0;
let releaseProSimWaiters = () => {};
let proSimGate: Promise<void> = Promise.resolve();

// College page refreshes have to wait while the worker database is the pro league.
export const waitForLinkedProSync = (): Promise<void> => proSimGate;

export const isLinkedProSimActive = (): boolean => proSimDepth > 0;

export const holdLinkedProSimGate = () => {
	proSimDepth += 1;
	if (proSimDepth === 1) {
		proSimGate = new Promise((resolve) => {
			releaseProSimWaiters = resolve;
		});
	}
};

export const releaseLinkedProSimGate = () => {
	proSimDepth = Math.max(0, proSimDepth - 1);
	if (proSimDepth === 0) {
		releaseProSimWaiters();
		proSimGate = Promise.resolve();
	}
};
