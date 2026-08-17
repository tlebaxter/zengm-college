import { assert, test } from "vitest";
import { TARGETING_PENALTY_NAME } from "../../../common/collegiateFootballRules.ts";
import { g } from "../../util/index.ts";
import { getPenalties } from "./penalties.ts";

test("college penalties use NCAA DPI, holding, targeting, and no illegal contact", () => {
	g.setWithoutSavingToDB("collegiateMode", true);

	const penalties = getPenalties();
	const dpi = penalties.find(
		(pen) => pen.name === "Pass interference" && pen.side === "defense",
	);
	const holding = penalties.find(
		(pen) => pen.name === "Holding" && pen.side === "defense",
	);
	const targeting = penalties.find((pen) => pen.name === TARGETING_PENALTY_NAME);
	const illegalContact = penalties.find((pen) => pen.name === "Illegal contact");
	const helmet = penalties.find(
		(pen) => pen.name === "Lowering the head to initiate contact",
	);

	assert.strictEqual(dpi?.yds, 15);
	assert.strictEqual(dpi?.spotFoul, undefined);
	assert.strictEqual(dpi?.automaticFirstDown, true);
	assert.strictEqual(holding?.yds, 10);
	assert.strictEqual(targeting?.yds, 15);
	assert.strictEqual(targeting?.eject, true);
	assert.strictEqual(illegalContact, undefined);
	assert.strictEqual(helmet, undefined);

	g.setWithoutSavingToDB("collegiateMode", false);

	const nfl = getPenalties();
	assert.strictEqual(
		nfl.find((pen) => pen.name === "Pass interference" && pen.side === "defense")
			?.spotFoul,
		true,
	);
	assert.strictEqual(
		nfl.find((pen) => pen.name === "Holding" && pen.side === "defense")?.yds,
		5,
	);
	assert(nfl.some((pen) => pen.name === "Illegal contact"));
});
