import { assert, beforeEach, describe, test } from "vitest";
import { resetCache, resetG } from "../../../test/helpers.ts";
import { player } from "../index.ts";
import genJerseyNumber, {
	getFootballJerseyNumberSide,
} from "./genJerseyNumber.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { g } from "../../util/index.ts";
import { range } from "../../../common/utils.ts";

const makePlayer = (tid: number, pos: string, jerseyNumber?: string) => {
	const p = player.generate(tid, 20, 2020, true, DEFAULT_LEVEL);
	p.ratings[p.ratings.length - 1]!.pos = pos;
	if (jerseyNumber !== undefined) {
		p.jerseyNumber = jerseyNumber;
	}
	return p;
};

beforeEach(async () => {
	resetG();
	await resetCache({
		players: [],
	});
});

describe("getFootballJerseyNumberSide", () => {
	test("puts specialists on offense and front seven / secondary on defense", () => {
		assert.strictEqual(getFootballJerseyNumberSide("QB"), "offense");
		assert.strictEqual(getFootballJerseyNumberSide("K"), "offense");
		assert.strictEqual(getFootballJerseyNumberSide("P"), "offense");
		assert.strictEqual(getFootballJerseyNumberSide("KR"), "offense");
		assert.strictEqual(getFootballJerseyNumberSide("CB"), "defense");
		assert.strictEqual(getFootballJerseyNumberSide("DL"), "defense");
	});
});

describe("collegiate split jersey pools", () => {
	beforeEach(() => {
		g.setWithoutSavingToDB("collegiateMode", true);
	});

	test("allows the same number on offense and defense", async () => {
		await resetCache({
			players: [makePlayer(0, "WR", "1")],
		});

		const cb = makePlayer(0, "CB", "1");
		assert.strictEqual(await genJerseyNumber(cb), "1");
	});

	test("does not allow two offense players to share a number", async () => {
		await resetCache({
			players: [makePlayer(0, "WR", "1")],
		});

		const rb = makePlayer(0, "RB", "1");
		assert.notStrictEqual(await genJerseyNumber(rb), "1");
	});

	test("treats kickers as offense, not defense", async () => {
		await resetCache({
			players: [makePlayer(0, "WR", "1"), makePlayer(0, "CB", "5")],
		});

		const kicker = makePlayer(0, "K", "1");
		assert.notStrictEqual(await genJerseyNumber(kicker), "1");

		const punter = makePlayer(0, "P", "5");
		assert.strictEqual(await genJerseyNumber(punter), "5");
	});

	test("can assign 0 when 1-99 are taken on that side", async () => {
		const wr = makePlayer(0, "WR");
		assert.strictEqual(
			await genJerseyNumber(wr, range(1, 100).map(String)),
			"0",
		);
	});
});

describe("pro football jersey uniqueness", () => {
	test("blocks the same number across offense and defense", async () => {
		g.setWithoutSavingToDB("collegiateMode", false);
		await resetCache({
			players: [makePlayer(0, "WR", "1")],
		});

		const cb = makePlayer(0, "CB", "1");
		assert.notStrictEqual(await genJerseyNumber(cb), "1");
	});
});
