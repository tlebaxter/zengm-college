import { assert, test } from "vitest";
import { honorsSplitBySubdivision } from "./collegiateSubdivision.ts";

test("honors split only for collegiate football that includes FCS", () => {
	assert.strictEqual(
		honorsSplitBySubdivision({
			collegiateMode: true,
			collegiateIncludeFcs: undefined,
		}),
		true,
	);
	assert.strictEqual(
		honorsSplitBySubdivision({
			collegiateMode: true,
			collegiateIncludeFcs: true,
		}),
		true,
	);
	assert.strictEqual(
		honorsSplitBySubdivision({
			collegiateMode: true,
			collegiateIncludeFcs: false,
		}),
		false,
	);
	assert.strictEqual(
		honorsSplitBySubdivision({
			collegiateMode: false,
			collegiateIncludeFcs: true,
		}),
		false,
	);
});
