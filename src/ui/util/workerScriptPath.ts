// Dev always serves /gen/worker.js. A SharedWorker stays alive for that exact
// URL across reloads, so a rebuilt worker would keep the previous rules. The
// build token makes the next reload start a new worker.
export const getWorkerScriptPath = (
	nodeEnv: "development" | "production" | "test",
	bbgmVersion: string,
	devWorkerVersion: string | undefined,
) => {
	if (nodeEnv === "production") {
		return `/gen/worker-${bbgmVersion}.js`;
	}

	if (devWorkerVersion) {
		return `/gen/worker.js?v=${encodeURIComponent(devWorkerVersion)}`;
	}

	return "/gen/worker.js";
};
