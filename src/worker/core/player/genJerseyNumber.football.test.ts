import { assert, beforeEach, describe, test } from "vitest";
import { resetCache, resetG } from "../../../test/helpers.ts";
import { player } from "../index.ts";
import genJerseyNumber, {
	getFootballJerseyNumberSide,
	isCollegeJerseyNumberAllowed,
} from "./genJerseyNumber.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { g } from "../../util/index.ts";
import { range } from "../../../common/utils.ts";

const makePlayer = (tid: number, pos: string, jerseyNumber?: string) => {
	const p = player.generate(tid, 20, 2020, true, DEFAULT_LEVEL);
	p.ratings.at(-1)!.pos = pos;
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

	test("never assigns a number outside 0-99", async () => {
		const wr = makePlayer(0, "WR", "119");
		const jerseyNumber = await genJerseyNumber(wr, range(0, 100).map(String));
		assert.notStrictEqual(jerseyNumber, "119");
		assert.isAtLeast(Number(jerseyNumber), 0);
		assert.isAtMost(Number(jerseyNumber), 99);

		const fresh = makePlayer(0, "QB");
		const assigned = Number(
			await genJerseyNumber(fresh, range(0, 100).map(String)),
		);
		assert.isAtLeast(assigned, 0);
		assert.isAtMost(assigned, 99);
	});

	test("keeps a legal number and replaces one the position cannot wear", async () => {
		const receiver = makePlayer(0, "WR", "49");
		assert.strictEqual(await genJerseyNumber(receiver, []), "49");

		const ineligible = makePlayer(0, "WR", "55");
		const next = await genJerseyNumber(ineligible, []);
		assert.notStrictEqual(next, "55");
		assert.isTrue(isCollegeJerseyNumberAllowed("WR", next));

		const lineman = makePlayer(0, "OL", "7");
		const linemanNumber = Number(await genJerseyNumber(lineman, []));
		assert.isAtLeast(linemanNumber, 50);
		assert.isAtMost(linemanNumber, 79);
	});

	test("offensive skill players stay out of 50-79 while those numbers are the only ones left for linemen", async () => {
		for (let i = 0; i < 20; i++) {
			const wr = makePlayer(0, "WR");
			const jerseyNumber = Number(
				await genJerseyNumber(wr, range(50, 80).map(String)),
			);
			assert.isTrue(jerseyNumber <= 49 || jerseyNumber >= 80);
		}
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
