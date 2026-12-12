import { assert, test } from "vitest";
import { getSimWorkerUrl, setSimWorkerUrlFromEntry } from "./simWorkerUrl.ts";

test("dev and production entry names map to the sim worker", () => {
	setSimWorkerUrlFromEntry("http://localhost:3000/gen/worker.js?v=171");
	const devUrl = getSimWorkerUrl();
	assert.equal(devUrl.pathname, "/gen/gameSimWorker.js");
	assert.equal(devUrl.search, "?v=171");

	setSimWorkerUrlFromEntry("https://example.com/gen/worker-2026.12.09.1.js");
	assert.equal(
		getSimWorkerUrl().pathname,
		"/gen/gameSimWorker-2026.12.09.1.js",
	);
});
