import { assert, test } from "vitest";
import { applyFeederCollegeFromExport } from "./importDraftClassPlayers.ts";

test("applyFeederCollegeFromExport keeps the exported college on the pro player", () => {
	const proPlayer = { college: "" };

	applyFeederCollegeFromExport(proPlayer, "Virginia Cavaliers");

	assert.equal(proPlayer.college, "Virginia Cavaliers");
});

test("applyFeederCollegeFromExport does not overwrite with an empty college", () => {
	const proPlayer = { college: "Columbia University" };

	applyFeederCollegeFromExport(proPlayer, "");

	assert.equal(proPlayer.college, "Columbia University");
});
