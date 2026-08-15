import { assert, beforeEach, test } from "vitest";
import { resetG } from "../../../test/helpers.ts";
import { g } from "../../util/index.ts";
import { idb } from "../../db/index.ts";
import hasLinkedProLeague, {
	hasLinkedProAttributes,
} from "./hasLinkedProLeague.ts";

beforeEach(() => {
	resetG();
});

test("hasLinkedProAttributes is false when collegiate mode is off", () => {
	g.setWithoutSavingToDB("collegiateMode", false);
	g.setWithoutSavingToDB("feederEnabled", true);
	g.setWithoutSavingToDB("feederProLid", 2);
	assert.equal(hasLinkedProAttributes(), false);
});

test("hasLinkedProAttributes is false when feeder is off", () => {
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("feederEnabled", false);
	g.setWithoutSavingToDB("feederProLid", 2);
	assert.equal(hasLinkedProAttributes(), false);
});

test("hasLinkedProAttributes is false when feederProLid is missing", () => {
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("feederEnabled", true);
	g.setWithoutSavingToDB("feederProLid", undefined);
	assert.equal(hasLinkedProAttributes(), false);
});

test("hasLinkedProAttributes is true when college is linked", () => {
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("feederEnabled", true);
	g.setWithoutSavingToDB("feederProLid", 2);
	assert.equal(hasLinkedProAttributes(), true);
});

test("hasLinkedProLeague is false when pro meta is missing", async () => {
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("feederEnabled", true);
	g.setWithoutSavingToDB("feederProLid", 99);

	const originalGet = idb.meta.get.bind(idb.meta);
	idb.meta.get = (async () => undefined) as typeof idb.meta.get;
	try {
		assert.equal(await hasLinkedProLeague(), false);
	} finally {
		idb.meta.get = originalGet;
	}
});

test("hasLinkedProLeague is true when attributes and pro meta exist", async () => {
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("feederEnabled", true);
	g.setWithoutSavingToDB("feederProLid", 2);

	const originalGet = idb.meta.get.bind(idb.meta);
	idb.meta.get = (async () => ({
		lid: 2,
		name: "Pro",
	})) as typeof idb.meta.get;
	try {
		assert.equal(await hasLinkedProLeague(), true);
	} finally {
		idb.meta.get = originalGet;
	}
});
