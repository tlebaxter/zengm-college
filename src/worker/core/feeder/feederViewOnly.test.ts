import { assert, test } from "vitest";
import { PHASE } from "../../../common/constants.ts";
import { resetG } from "../../../test/helpers.ts";
import { g, local } from "../../util/index.ts";
import {
	feederViewOnlyAllowsApi,
	isFeederViewOnlyLeague,
} from "./feederViewOnly.ts";
import {
	holdLinkedProSimGate,
	releaseLinkedProSimGate,
	waitForLinkedProSync,
} from "./linkedProSimGate.ts";
import { withLinkedProSim } from "./syncLinkedProWithCollege.ts";

test("a normal league can play and edit", () => {
	resetG();
	g.setWithoutSavingToDB("feederViewOnly", false);

	assert.equal(isFeederViewOnlyLeague(), false);
	assert.equal(feederViewOnlyAllowsApi("playMenu", "week"), true);
	assert.equal(feederViewOnlyAllowsApi("main", "releasePlayer"), true);
	assert.equal(feederViewOnlyAllowsApi("toolsMenu", "autoPlaySeasons"), true);
});

test("a linked pro league can be viewed but not played or edited", () => {
	resetG();
	g.setWithoutSavingToDB("feederViewOnly", true);

	assert.equal(isFeederViewOnlyLeague(), true);
	assert.equal(feederViewOnlyAllowsApi("playMenu", "week"), false);
	assert.equal(feederViewOnlyAllowsApi("playMenu", "onePick"), false);
	assert.equal(feederViewOnlyAllowsApi("playMenu", "untilEnd"), false);
	assert.equal(feederViewOnlyAllowsApi("playMenu", "untilYourNextPick"), false);
	assert.equal(feederViewOnlyAllowsApi("actions", "untilPick"), false);
	assert.equal(
		feederViewOnlyAllowsApi("playMenu", "returnToCollegeResign"),
		true,
	);
	assert.equal(feederViewOnlyAllowsApi("playMenu", "stop"), true);
	assert.equal(feederViewOnlyAllowsApi("actions", "simGame"), false);
	assert.equal(feederViewOnlyAllowsApi("actions", "liveGame"), false);
	assert.equal(feederViewOnlyAllowsApi("toolsMenu", "autoPlaySeasons"), false);
	assert.equal(feederViewOnlyAllowsApi("toolsMenu", "skipToPlayoffs"), false);
	assert.equal(feederViewOnlyAllowsApi("main", "releasePlayer"), false);
	assert.equal(feederViewOnlyAllowsApi("main", "updateTrade"), false);
	assert.equal(feederViewOnlyAllowsApi("main", "updateGameAttributes"), false);
	assert.equal(
		feederViewOnlyAllowsApi("main", "updateGameAttributesGodMode"),
		false,
	);
	assert.equal(feederViewOnlyAllowsApi("main", "draftUser"), false);
	assert.equal(feederViewOnlyAllowsApi("main", "reorderRosterDrag"), false);
	assert.equal(feederViewOnlyAllowsApi("main", "getLeagueName"), true);
	assert.equal(feederViewOnlyAllowsApi("main", "beforeView"), true);
	assert.equal(feederViewOnlyAllowsApi("main", "runBeforeLeague"), true);
});

test("a linked pro draft can be watched one pick at a time", () => {
	resetG();
	g.setWithoutSavingToDB("feederViewOnly", true);
	g.setWithoutSavingToDB("phase", PHASE.DRAFT);

	assert.equal(feederViewOnlyAllowsApi("playMenu", "onePick"), true);
	assert.equal(feederViewOnlyAllowsApi("playMenu", "untilEnd"), true);
	assert.equal(feederViewOnlyAllowsApi("actions", "untilPick"), true);
	assert.equal(feederViewOnlyAllowsApi("playMenu", "untilYourNextPick"), false);
	assert.equal(feederViewOnlyAllowsApi("playMenu", "week"), false);
	assert.equal(feederViewOnlyAllowsApi("main", "draftUser"), false);

	g.setWithoutSavingToDB("phase", PHASE.PRESEASON);
	assert.equal(feederViewOnlyAllowsApi("playMenu", "onePick"), false);
	assert.equal(feederViewOnlyAllowsApi("playMenu", "untilEnd"), false);
	assert.equal(feederViewOnlyAllowsApi("actions", "untilPick"), false);
});

test("a college page refresh waits until the pro database is closed", async () => {
	let releaseSim: () => void = () => {};
	const sim = withLinkedProSim(
		() =>
			new Promise<void>((resolve) => {
				releaseSim = resolve;
			}),
	);

	let refreshed = false;
	const refresh = waitForLinkedProSync().then(() => {
		refreshed = true;
	});

	await Promise.resolve();
	assert.equal(refreshed, false);

	releaseSim();
	await sim;
	await refresh;
	assert.equal(refreshed, true);

	holdLinkedProSimGate();
	const second = waitForLinkedProSync();
	let secondDone = false;
	void second.then(() => {
		secondDone = true;
	});
	await Promise.resolve();
	assert.equal(secondDone, false);
	releaseLinkedProSimGate();
	await second;
	assert.equal(secondDone, true);
});

test("switching leagues during a pro sim still hides that sim from the college page", () => {
	local.suppressToUI = true;
	local.skipPhaseRedirect = true;
	holdLinkedProSimGate();
	local.reset();
	assert.equal(local.suppressToUI, true);
	assert.equal(local.skipPhaseRedirect, true);
	releaseLinkedProSimGate();

	local.suppressToUI = true;
	local.skipPhaseRedirect = true;
	local.reset();
	assert.equal(local.suppressToUI, false);
	assert.equal(local.skipPhaseRedirect, false);
});
