import { assert, test } from "vitest";
import {
	CELEBRATION_BOWL,
	CFP_SITES,
	FBS_BOWLS_2026,
} from "./collegiateBowls2026.ts";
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
	}
});
