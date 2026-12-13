import { assert, test } from "vitest";
import {
	CELEBRATION_BOWL,
	CFP_SITES,
	FBS_BOWLS_2026,
	officialBowlName,
} from "./collegiateBowls2026.ts";
import { bowlLogoSrc } from "./bowlLogos.ts";
import { bowlMarkFor } from "./bowlMarks.ts";

test("every 2026 bowl and playoff site has a logo", () => {
	const bowls = [
		...FBS_BOWLS_2026,
		CELEBRATION_BOWL,
		...Object.values(CFP_SITES),
	];
	for (const bowl of bowls) {
		assert.ok(bowlMarkFor(bowl.id), bowl.id);
		assert.equal(bowlMarkFor(bowl.name)?.id, bowl.id, bowl.name);
		assert.ok(bowlLogoSrc(bowl.id), bowl.id);
		assert.equal(bowlLogoSrc(bowl.name), bowlLogoSrc(bowl.id), bowl.name);
	}
});

test("bowl titles use the 2026 sponsors shown on the logos", () => {
	const name = (id: string) =>
		FBS_BOWLS_2026.find((bowl) => bowl.id === id)?.name;
	assert.equal(name("citrus"), "Ethos Citrus Bowl");
	assert.equal(name("holiday"), "The Onion Holiday Bowl");
	assert.equal(name("sun"), "Old El Paso Sun Bowl");
	assert.equal(name("new-orleans"), "AWM New Orleans Bowl");
	assert.equal(name("poinsettia"), "SDCCU Poinsettia Bowl");
	assert.equal(name("frisco"), "Frisco Bowl");
	assert.equal(name("puerto-rico"), "Sanders Grossman Law Puerto Rico Bowl");

	assert.equal(
		officialBowlName("holiday", "Trust and Will Holiday Bowl"),
		"The Onion Holiday Bowl",
	);
	assert.equal(
		officialBowlName(undefined, "Scooter's Coffee Frisco Bowl"),
		"Frisco Bowl",
	);
	assert.equal(
		officialBowlName(undefined, "Tony the Tiger Sun Bowl"),
		"Old El Paso Sun Bowl",
	);
	assert.equal(
		bowlLogoSrc("Trust and Will Holiday Bowl"),
		bowlLogoSrc("holiday"),
	);
	assert.equal(bowlMarkFor("R+L Carriers New Orleans Bowl")?.id, "new-orleans");
	assert.equal(bowlMarkFor("Poinsettia Bowl")?.id, "poinsettia");
});
