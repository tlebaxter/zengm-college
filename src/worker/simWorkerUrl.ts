let simWorkerUrl: URL | undefined;

// The entry script is worker.js or worker-<version>.js. The sim worker is the sibling file.
export const setSimWorkerUrlFromEntry = (entryUrl: string) => {
	const url = new URL(entryUrl);
	const slash = url.pathname.lastIndexOf("/");
	const file = url.pathname.slice(slash + 1);
	const simFile = file.startsWith("worker")
		? `gameSimWorker${file.slice("worker".length)}`
		: "gameSimWorker.js";
	url.pathname = `${url.pathname.slice(0, slash + 1)}${simFile}`;
	url.hash = "";
	simWorkerUrl = url;
};

export const getSimWorkerUrl = () => {
	if (!simWorkerUrl) {
		throw new Error("Sim worker URL is not set");
	}
	return simWorkerUrl;
};
