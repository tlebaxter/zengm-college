import { assert, test } from "vitest";
import {
	DEFAULT_LEVEL,
	facilitiesEffectWeight,
} from "../../../common/budgetLevels.ts";
import { PLAYER } from "../../../common/constants.ts";
import { makeSeededRandom } from "../../../common/random.ts";
import type { PlayerRatings } from "../../../common/types.football.ts";
import { resetG } from "../../../test/helpers.ts";
import { g } from "../../util/index.ts";
import develop from "./develop.ts";
import {
	advanceFootballWeight,
	footballFrameFit,
	sampleFootballBody,
} from "./footballFrame.ts";
import generate from "./generate.ts";
import genRatings from "./genRatings.ts";
import ovr from "./ovr.ts";

const median = (values: number[]) => {
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[Math.floor(sorted.length / 2)]!;
};

const percentile = (values: number[], fraction: number) => {
	const sorted = [...values].sort((a, b) => a - b);
	const index = Math.min(
		sorted.length - 1,
		Math.max(0, Math.ceil(fraction * sorted.length) - 1),
	);
	return sorted[index]!;
};

test("facilities spending speeds moves toward the frame and not away from it", () => {
	assert.equal(facilitiesEffectWeight(34), 1);
	assert.ok(facilitiesEffectWeight(100) > 1.4);
	assert.ok(facilitiesEffectWeight(100) < 1.6);
	assert.ok(facilitiesEffectWeight(1) > 0.45);
	assert.ok(facilitiesEffectWeight(1) < 0.55);

	const fill = (facilitiesLevel: number) => {
		return advanceFootballWeight({
			pos: "OL",
			age: 19,
			weight: 285,
			frameWeight: 312,
			strengthGain: 0,
			missedSeason: false,
			facilitiesLevel,
			random: () => 0.5,
		});
	};
	const neglected = fill(1);
	const normal = fill(34);
	const invested = fill(100);
	assert.ok(invested > normal);
	assert.ok(normal > neglected);

	const cut = (facilitiesLevel: number) => {
		return advanceFootballWeight({
			pos: "WR",
			age: 22,
			weight: 230,
			frameWeight: 200,
			strengthGain: 0,
			missedSeason: false,
			facilitiesLevel,
			random: () => 0.5,
		});
	};
	assert.ok(cut(100) < cut(34));
	assert.ok(cut(34) < cut(1));

	const outOfShape = (facilitiesLevel: number) => {
		return advanceFootballWeight({
			pos: "WR",
			age: 30,
			weight: 200,
			frameWeight: 200,
			strengthGain: 0,
			missedSeason: false,
			facilitiesLevel,
			random: () => 0.1,
		});
	};
	assert.equal(outOfShape(1), outOfShape(100));
	assert.ok(outOfShape(100) > 200);
});

test("weight can rise while a player fills out and move both ways later", () => {
	const random = makeSeededRandom(11);
	let weight = 285;
	for (let age = 18; age < 22; age++) {
		weight = advanceFootballWeight({
			pos: "OL",
			age,
			weight,
			frameWeight: 312,
			strengthGain: 0,
			missedSeason: false,
			random,
		});
	}
	assert.ok(weight >= 305);
	assert.ok(weight <= 322);

	let gains = 0;
	let losses = 0;
	for (let i = 0; i < 80; i++) {
		const next = advanceFootballWeight({
			pos: "WR",
			age: 30,
			weight: 200,
			frameWeight: 200,
			strengthGain: 0,
			missedSeason: false,
			random,
		});
		if (next > 200) {
			gains += 1;
		}
		if (next < 200) {
			losses += 1;
		}
	}
	assert.ok(gains > 0);
	assert.ok(losses > 0);
});

test("offensive linemen are tall, and size stays tied to strength and speed", () => {
	const random = makeSeededRandom(42);
	const linemen = [];
	for (let i = 0; i < 8000; i++) {
		linemen.push(sampleFootballBody("OL", random));
	}
	const heights = linemen.map((body) => body.heightInInches);
	assert.ok(median(heights) >= 76);
	assert.ok(median(heights) <= 78);
	const short = heights.filter((inches) => inches < 73).length / heights.length;
	assert.ok(short < 0.005);

	const ordinary = linemen.filter((body) => !body.physicalOutlier);
	assert.ok(Math.max(...ordinary.map((body) => body.spd)) <= 36);
	assert.ok(Math.max(...ordinary.map((body) => body.stre)) <= 78);
	const shortLinemen = ordinary.filter((body) => body.heightInInches <= 75);
	assert.ok(shortLinemen.length > 0);
	assert.ok(Math.max(...shortLinemen.map((body) => body.stre)) < 80);

	const receivers = [];
	const receiverRandom = makeSeededRandom(7);
	for (let i = 0; i < 4000; i++) {
		receivers.push(sampleFootballBody("WR", receiverRandom));
	}
	const ordinaryReceivers = receivers.filter((body) => !body.physicalOutlier);
	const byWeight = [...ordinaryReceivers].sort((a, b) => a.weight - b.weight);
	const quarter = Math.floor(byWeight.length / 4);
	const light = byWeight.slice(0, quarter);
	const heavy = byWeight.slice(byWeight.length - quarter);
	const heavySpeed = percentile(
		heavy.map((body) => body.spd),
		0.95,
	);
	const heavyMedian = percentile(
		heavy.map((body) => body.spd),
		0.5,
	);
	const lightMedian = percentile(
		light.map((body) => body.spd),
		0.5,
	);
	assert.ok(heavySpeed < 64, `heavy receiver speed ${heavySpeed}`);
	assert.ok(
		heavyMedian < lightMedian,
		`heavy median speed ${heavyMedian} vs light ${lightMedian}`,
	);
	const shortReceivers = ordinaryReceivers.filter(
		(body) =>
			body.heightInInches <=
			percentile(
				ordinaryReceivers.map((body) => body.heightInInches),
				0.25,
			),
	);
	assert.ok(Math.max(...shortReceivers.map((body) => body.stre)) < 40);

	assert.ok(linemen.some((body) => body.physicalOutlier));
	const freak = linemen.find(
		(body) =>
			body.physicalOutlier && (body.heightInInches <= 73 || body.spd >= 40),
	);
	assert.ok(freak);
});

test("a projectable offensive line frame outranks a short maxed-out one", () => {
	const projectable = footballFrameFit({
		pos: "OL",
		heightInInches: 79,
		weight: 290,
		frameWeight: 318,
	});
	const maxedOut = footballFrameFit({
		pos: "OL",
		heightInInches: 75,
		weight: 330,
		frameWeight: 330,
	});
	assert.ok(projectable > maxedOut);
	assert.ok(projectable >= 0.9);
	assert.ok(maxedOut < 0.75);
});

const BASELINE_OVR: Record<string, number> = {
	QB: 33,
	RB: 27,
	WR: 28,
	TE: 24,
	OL: 29,
	DL: 31,
	LB: 23,
	CB: 34,
	S: 28,
	K: 26,
	P: 28,
};

test("position overall medians stay near the previous bodies", () => {
	resetG();
	const byPos = new Map<string, number[]>();
	for (let i = 0; i < 8000; i++) {
		const generated = genRatings(2026, DEFAULT_LEVEL);
		const ratings = generated.ratings as PlayerRatings;
		assert.equal(generated.footballBody?.pos, ratings.pos);
		assert.equal(
			generated.heightInInches,
			generated.footballBody?.heightInInches,
		);
		assert.equal(ratings.hgt, generated.footballBody?.hgt);
		assert.equal(ratings.stre, generated.footballBody?.stre);
		assert.equal(ratings.spd, generated.footballBody?.spd);
		const list = byPos.get(ratings.pos) ?? [];
		list.push(ovr(ratings));
		byPos.set(ratings.pos, list);
	}
	const mismatches = [];
	for (const [pos, baseline] of Object.entries(BASELINE_OVR)) {
		const values = byPos.get(pos) ?? [];
		const tolerance = values.length < 200 ? 4 : 3;
		const actual = median(values);
		if (Math.abs(actual - baseline) > tolerance) {
			mismatches.push(`${pos} ${actual} vs ${baseline} (n=${values.length})`);
		}
	}
	assert.deepEqual(mismatches, []);
});

test("college seasons fill out a light offensive lineman faster in a better weight room", async () => {
	const run = async (facilitiesLevel: number) => {
		resetG();
		g.setWithoutSavingToDB("collegiateMode", true);
		const player = generate(
			PLAYER.FREE_AGENT,
			18,
			g.get("season"),
			true,
			DEFAULT_LEVEL,
		);
		const ratings = player.ratings[0]!;
		ratings.pos = "OL";
		player.pos = "OL";
		player.weight = 285;
		player.frameWeight = 312;
		const originalRandom = Math.random;
		Math.random = makeSeededRandom(3);
		try {
			await develop(player, 4, true, DEFAULT_LEVEL, true, facilitiesLevel);
		} finally {
			Math.random = originalRandom;
		}
		return player.weight;
	};

	const neglected = await run(1);
	const normal = await run(34);
	const invested = await run(100);
	assert.ok(invested > normal);
	assert.ok(normal > neglected);
	assert.ok(normal > 285);
});
