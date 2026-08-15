import { assert, test } from "vitest";
import { PLAYER } from "../../../common/constants.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { helpers } from "../../../common/helpers.ts";
import { resetG } from "../../../test/helpers.ts";
import { g } from "../../util/index.ts";
import generate from "./generate.ts";
import { pickHometownPlace } from "../../util/loadHometownPlaces.ts";

test("hometown places are city and state with coordinates", async () => {
	const place = await pickHometownPlace();
	assert.match(`${place.name}, ${place.state}`, /^.+, [A-Z]{2}$/);
	assert.strictEqual(
		helpers.getCountry(`${place.name}, ${place.state}`),
		"USA",
	);
	assert.equal(typeof place.lat, "number");
	assert.equal(typeof place.lon, "number");
});

test("generate persists collegiate hometown coordinates", () => {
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

	assert.equal(p.born.loc, "Houston, TX");
	assert.equal(p.born.lat, 29.785743);
	assert.equal(p.born.lon, -95.388806);
	assert.equal(typeof p.proximityWeight, "number");
	assert.equal(typeof p.developmentWeight, "number");
});
