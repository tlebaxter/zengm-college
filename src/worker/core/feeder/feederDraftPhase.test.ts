import { assert, test } from "vitest";
import {
	exportStatusAfterPrepare,
	getCollegeDraftLotteryPlayMenuKeys,
	getFeederPausePhaseText,
	getProAfterDraftPlayMenuKeys,
	isFeederAwaitingCollegeResign,
	isFeederDraftExportComplete,
} from "./feederDraftPhase.ts";

test("college lottery play menu shows watch + resign only when linked", () => {
	assert.deepEqual(getCollegeDraftLotteryPlayMenuKeys(true), [
		"watchProDraft",
		"untilResignPlayers",
	]);
	assert.deepEqual(getCollegeDraftLotteryPlayMenuKeys(false), [
		"untilResignPlayers",
	]);
});

test("pro after-draft play menu returns to college while export is open", () => {
	assert.deepEqual(getProAfterDraftPlayMenuKeys(true), [
		"returnToCollegeResign",
	]);
	assert.deepEqual(getProAfterDraftPlayMenuKeys(false), ["untilResignPlayers"]);
});

test("prepare moves pending exports to ingested and never to complete", () => {
	assert.equal(exportStatusAfterPrepare("pending"), "ingested");
	assert.equal(exportStatusAfterPrepare("ingested"), "ingested");
	assert.equal(exportStatusAfterPrepare("complete"), "complete");
	assert.equal(exportStatusAfterPrepare(undefined), undefined);
	assert.equal(
		isFeederDraftExportComplete(exportStatusAfterPrepare("pending")),
		false,
	);
});

test("finish is a no-op when the export is already complete", () => {
	assert.equal(isFeederDraftExportComplete("complete"), true);
	assert.equal(isFeederDraftExportComplete("ingested"), false);
	assert.equal(isFeederDraftExportComplete("pending"), false);
	assert.equal(isFeederDraftExportComplete(undefined), false);
});

test("awaiting college resign covers pending and ingested only", () => {
	assert.equal(isFeederAwaitingCollegeResign("pending"), true);
	assert.equal(isFeederAwaitingCollegeResign("ingested"), true);
	assert.equal(isFeederAwaitingCollegeResign("complete"), false);
	assert.equal(isFeederAwaitingCollegeResign(undefined), false);
});

test("feeder pause phase text is pro draft", () => {
	assert.equal(getFeederPausePhaseText(), "pro draft");
});
