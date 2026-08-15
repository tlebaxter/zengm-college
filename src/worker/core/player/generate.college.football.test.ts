import { assert, test } from "vitest";
import { PLAYER } from "../../../common/constants.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { resetG } from "../../../test/helpers.ts";
import { g } from "../../util/index.ts";
import generate from "./generate.ts";

test("generate persists a football recruit profile in collegiate mode", () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);

	const p = generate(
		PLAYER.FREE_AGENT,
		18,
		g.get("season"),
		true,
		DEFAULT_LEVEL,
		{
			college: "",
			country: "Houston, TX",
			firstName: "Test",
			lastName: "Player",
			race: "white",
			lat: 29.785743,
			lon: -95.388806,
		},
	);

	assert.ok(
		p.recruitStars === 2 ||
			p.recruitStars === 3 ||
			p.recruitStars === 4 ||
			p.recruitStars === 5,
	);
	assert.equal(typeof p.proCeiling, "number");
	assert.ok(
		p.collegeGrowthArchetype === "bust" ||
			p.collegeGrowthArchetype === "normal" ||
			p.collegeGrowthArchetype === "boom" ||
			p.collegeGrowthArchetype === "earlyStar",
	);
	assert.ok(p.ratings[0]!.pot >= 50);
});
