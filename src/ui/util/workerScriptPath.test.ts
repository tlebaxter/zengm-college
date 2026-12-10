import { assert, test } from "vitest";
import { getWorkerScriptPath } from "./workerScriptPath.ts";

test("production workers are versioned so a deploy starts a new shared worker", () => {
	assert.strictEqual(
		getWorkerScriptPath("production", "2026.12.09.1", "1710000000000"),
		"/gen/worker-2026.12.09.1.js",
	);
});

test("dev workers include the build token so a reload drops the previous shared worker", () => {
	assert.strictEqual(
		getWorkerScriptPath("development", "dev", "1710000000000"),
		"/gen/worker.js?v=1710000000000",
	);
});

test("dev without a build token keeps the stable worker URL", () => {
	assert.strictEqual(
		getWorkerScriptPath("development", "dev", undefined),
		"/gen/worker.js",
	);
	assert.strictEqual(getWorkerScriptPath("test", "dev", ""), "/gen/worker.js");
});
