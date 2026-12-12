import { assert, test } from "vitest";
import {
	applyFeederCollegeFromExport,
	applyFeederFrameFromExport,
} from "./importDraftClassPlayers.ts";

test("applyFeederCollegeFromExport keeps the exported college on the pro player", () => {
	const proPlayer = { college: "" };

	applyFeederCollegeFromExport(proPlayer, "Virginia Cavaliers");

	assert.equal(proPlayer.college, "Virginia Cavaliers");
});

test("applyFeederFrameFromExport keeps exported frame weight and outlier status", () => {
	const proPlayer: {
		frameWeight?: number;
		physicalOutlier?: boolean;
	} = {};

	applyFeederFrameFromExport(proPlayer, {
		frameWeight: 318,
		physicalOutlier: true,
	});

	assert.equal(proPlayer.frameWeight, 318);
	assert.equal(proPlayer.physicalOutlier, true);
});

test("applyFeederFrameFromExport leaves a missing frame unset", () => {
	const proPlayer: {
		frameWeight?: number;
		physicalOutlier?: boolean;
	} = { frameWeight: 220 };

	applyFeederFrameFromExport(proPlayer, {});

	assert.equal(proPlayer.frameWeight, 220);
	assert.equal(proPlayer.physicalOutlier, undefined);
});

test("applyFeederCollegeFromExport does not overwrite with an empty college", () => {
	const proPlayer = { college: "Columbia University" };

	applyFeederCollegeFromExport(proPlayer, "");

	assert.equal(proPlayer.college, "Columbia University");
});
