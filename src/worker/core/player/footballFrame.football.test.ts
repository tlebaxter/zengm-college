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
	adjustFootballPotForFrame,
	advanceFootballWeight,
	applyFootballAthleticFeedback,
	deriveFrameWeight,
	footballFrameFit,
	footballLeagueScales,
	footballPhysicalBounds,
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

test("absolute size lowers strength and speed ceilings even when proportions match", () => {
	const averageLineman = footballPhysicalBounds({
		pos: "OL",
		heightInInches: 77,
		weight: 290,
		frameWeight: 312,
	});
	const proportionalShort = footballPhysicalBounds({
		pos: "OL",
		heightInInches: 74,
		weight: 270,
		frameWeight: 291,
	});
	const shortOutlier = footballPhysicalBounds({
		pos: "OL",
		heightInInches: 74,
		weight: 270,
		frameWeight: 291,
		strengthOutlier: true,
	});
	assert.ok(proportionalShort.streCap < averageLineman.streCap);
	assert.ok(proportionalShort.streCap < 70);
	assert.ok(shortOutlier.streCap > proportionalShort.streCap);

	const averageReceiver = footballPhysicalBounds({
		pos: "WR",
		heightInInches: 73,
		weight: 192,
		frameWeight: 200,
	});
	const proportionalHeavy = footballPhysicalBounds({
		pos: "WR",
		heightInInches: 76,
		weight: 212,
		frameWeight: 212,
	});
	const heavyOutlier = footballPhysicalBounds({
		pos: "WR",
		heightInInches: 76,
		weight: 212,
		frameWeight: 212,
		speedOutlier: true,
	});
	assert.ok(proportionalHeavy.spdCap < averageReceiver.spdCap);
	assert.ok(proportionalHeavy.spdCap < 60);
	assert.ok(heavyOutlier.spdCap > proportionalHeavy.spdCap);
});

test("weight changes nudge strength and speed, and new gains stay under the cap", () => {
	const filledOut = applyFootballAthleticFeedback({
		pos: "OL",
		heightInInches: 77,
		weightBefore: 290,
		weightAfter: 304,
		frameWeight: 312,
		streBefore: 50,
		spdBefore: 24,
		stre: 50,
		spd: 24,
	});
	assert.equal(filledOut.stre, 52);
	assert.equal(filledOut.spd, 24);

	const sloppy = applyFootballAthleticFeedback({
		pos: "WR",
		heightInInches: 73,
		weightBefore: 210,
		weightAfter: 220,
		frameWeight: 200,
		streBefore: 20,
		spdBefore: 70,
		stre: 20,
		spd: 70,
	});
	assert.equal(sloppy.spd, 68);

	const cut = applyFootballAthleticFeedback({
		pos: "WR",
		heightInInches: 73,
		weightBefore: 220,
		weightAfter: 208,
		frameWeight: 200,
		streBefore: 20,
		spdBefore: 40,
		stre: 20,
		spd: 40,
	});
	assert.equal(cut.spd, 42);

	const muscleLoss = applyFootballAthleticFeedback({
		pos: "WR",
		heightInInches: 73,
		weightBefore: 190,
		weightAfter: 176,
		frameWeight: 200,
		streBefore: 30,
		spdBefore: 55,
		stre: 30,
		spd: 55,
	});
	assert.equal(muscleLoss.stre, 28);

	const boom = applyFootballAthleticFeedback({
		pos: "OL",
		heightInInches: 77,
		weightBefore: 312,
		weightAfter: 312,
		frameWeight: 312,
		streBefore: 60,
		spdBefore: 20,
		stre: 90,
		spd: 50,
	});
	assert.equal(boom.stre, 68);
	assert.equal(boom.spd, 34);

	const legacy = applyFootballAthleticFeedback({
		pos: "OL",
		heightInInches: 77,
		weightBefore: 312,
		weightAfter: 322,
		frameWeight: 312,
		streBefore: 90,
		spdBefore: 50,
		stre: 92,
		spd: 50,
	});
	assert.equal(legacy.stre, 90);
	assert.equal(legacy.spd, 48);
});

test("college and pro seasons keep new physical gains inside the frame", async () => {
	const run = async (college: boolean) => {
		resetG();
		if (college) {
			g.setWithoutSavingToDB("collegiateMode", true);
		}
		const player = generate(
			PLAYER.FREE_AGENT,
			20,
			g.get("season"),
			true,
			DEFAULT_LEVEL,
		);
		player.pos = "OL";
		const ratings = player.ratings[0]!;
		ratings.pos = "OL";
		ratings.hgt = 100;
		ratings.stre = 40;
		ratings.spd = 15;
		player.hgt = 77;
		player.weight = 290;
		player.frameWeight = 312;
		delete player.physicalOutlier;
		const originalRandom = Math.random;
		Math.random = makeSeededRandom(5);
		try {
			await develop(player, 4, true, DEFAULT_LEVEL, true, DEFAULT_LEVEL);
		} finally {
			Math.random = originalRandom;
		}
		const bounds = footballPhysicalBounds({
			pos: "OL",
			heightInInches: player.hgt,
			weight: player.weight,
			frameWeight: player.frameWeight ?? 312,
		});
		assert.ok(ratings.stre <= bounds.streCap);
		assert.ok(ratings.spd <= bounds.spdCap);
		assert.ok(player.weight > 290);
	};

	await run(true);
	await run(false);
});

test("pro potential follows frame fit and outliers skip the penalty", async () => {
	const good = adjustFootballPotForFrame({
		pot: 60,
		ovr: 40,
		age: 21,
		pos: "OL",
		frameFit: 0.95,
	});
	const bad = adjustFootballPotForFrame({
		pot: 60,
		ovr: 40,
		age: 21,
		pos: "OL",
		frameFit: 0.2,
	});
	const freak = adjustFootballPotForFrame({
		pot: 60,
		ovr: 40,
		age: 21,
		pos: "OL",
		frameFit: 0.2,
		physicalOutlier: true,
	});
	const veteran = adjustFootballPotForFrame({
		pot: 60,
		ovr: 40,
		age: 30,
		pos: "OL",
		frameFit: 0.2,
	});
	const kicker = adjustFootballPotForFrame({
		pot: 74,
		ovr: 50,
		age: 19,
		pos: "K",
		frameFit: 0.99,
	});
	assert.ok(good > 60);
	assert.ok(bad < 60);
	assert.ok(bad >= 40);
	assert.ok(freak > bad);
	assert.equal(veteran, 60);
	assert.ok(kicker <= 75);

	resetG();
	const player = generate(
		PLAYER.FREE_AGENT,
		21,
		g.get("season"),
		true,
		DEFAULT_LEVEL,
	);
	player.pos = "OL";
	const ratings = player.ratings[0]!;
	ratings.pos = "OL";
	const withBody = (
		hgt: number,
		weight: number,
		frameWeight: number,
		physicalOutlier?: boolean,
	) => {
		const copy = structuredClone(player);
		copy.hgt = hgt;
		copy.weight = weight;
		copy.frameWeight = frameWeight;
		if (physicalOutlier) {
			copy.physicalOutlier = true;
		} else {
			delete copy.physicalOutlier;
		}
		copy.pos = "OL";
		copy.ratings[0]!.pos = "OL";
		return copy;
	};
	const developPot = async (prospect: ReturnType<typeof withBody>) => {
		const originalRandom = Math.random;
		Math.random = () => 0.5;
		try {
			await develop(prospect, 0, false, DEFAULT_LEVEL, false);
		} finally {
			Math.random = originalRandom;
		}
		return prospect.ratings[0]!.pot;
	};
	const projectablePot = await developPot(withBody(79, 300, 318));
	const maxedPot = await developPot(withBody(74, 340, 340));
	const outlierPot = await developPot(withBody(74, 340, 340, true));
	assert.ok(projectablePot > maxedPot);
	assert.ok(outlierPot > maxedPot);
});

test("running quarterbacks are faster and lighter than pocket quarterbacks", () => {
	const pocket = [];
	const runners = [];
	for (let i = 0; i < 1500; i++) {
		pocket.push(sampleFootballBody("QB", makeSeededRandom(i)));
		runners.push(
			sampleFootballBody("QB", makeSeededRandom(i + 10000), {
				runningQb: true,
			}),
		);
	}
	const ordinarySpeed = (bodies: ReturnType<typeof sampleFootballBody>[]) => {
		return median(
			bodies.filter((body) => !body.physicalOutlier).map((body) => body.spd),
		);
	};
	const ordinaryWeight = (bodies: ReturnType<typeof sampleFootballBody>[]) => {
		return median(
			bodies.filter((body) => !body.physicalOutlier).map((body) => body.weight),
		);
	};
	assert.ok(ordinarySpeed(runners) >= ordinarySpeed(pocket) + 8);
	assert.ok(ordinaryWeight(runners) <= ordinaryWeight(pocket) - 6);
	const byWeight = runners
		.filter((body) => !body.physicalOutlier)
		.sort((a, b) => a.weight - b.weight);
	const quarter = Math.floor(byWeight.length / 4);
	const lightSpeed = median(byWeight.slice(0, quarter).map((body) => body.spd));
	const heavySpeed = median(
		byWeight.slice(byWeight.length - quarter).map((body) => body.spd),
	);
	assert.ok(heavySpeed < lightSpeed);
});

test("a neglected weight room does not shrink a bad-weight year", () => {
	const rolls = [0, 1, 0, 1, 1];
	const gain = (facilitiesLevel: number) => {
		let index = 0;
		return advanceFootballWeight({
			pos: "WR",
			age: 32,
			weight: 200,
			frameWeight: 200,
			strengthGain: 0,
			missedSeason: false,
			facilitiesLevel,
			random: () => rolls[index++] ?? 0,
		});
	};
	assert.equal(gain(1), gain(100));
	assert.ok(gain(1) >= 210);

	const scaledFloor = advanceFootballWeight({
		pos: "WR",
		age: 30,
		weight: 150,
		frameWeight: 200,
		strengthGain: 0,
		missedSeason: false,
		bodyScale: 2,
		random: () => 0.5,
	});
	assert.equal(scaledFloor, 280);
});

test("development derives frames with the league height and weight scales", async () => {
	const derive = async (
		gender: "female" | "male",
		weightFactor: number,
		heightFactor: number,
	) => {
		resetG();
		g.setWithoutSavingToDB("gender", gender);
		g.setWithoutSavingToDB("weightFactor", weightFactor);
		g.setWithoutSavingToDB("heightFactor", heightFactor);
		const player = generate(
			PLAYER.FREE_AGENT,
			25,
			g.get("season"),
			true,
			DEFAULT_LEVEL,
		);
		player.pos = "OL";
		const ratings = player.ratings[0]!;
		ratings.pos = "OL";
		ratings.hgt = 100;
		const scales = footballLeagueScales();
		player.hgt = Math.round(77 * scales.heightScale);
		delete player.frameWeight;
		const originalRandom = Math.random;
		Math.random = makeSeededRandom(9);
		try {
			await develop(player, 1, true, DEFAULT_LEVEL, true);
		} finally {
			Math.random = originalRandom;
		}
		const unscaledHeight = player.hgt / scales.heightScale;
		return {
			frame: player.frameWeight,
			expected: Math.round(
				deriveFrameWeight("OL", unscaledHeight) * scales.bodyScale,
			),
			unscaledDisplayed: deriveFrameWeight("OL", player.hgt),
		};
	};

	const female = await derive("female", 1, 1);
	assert.equal(female.frame, female.expected);
	assert.notEqual(female.frame, female.unscaledDisplayed);

	const custom = await derive("male", 1.2, 1.1);
	assert.equal(custom.frame, custom.expected);
	assert.notEqual(custom.frame, custom.unscaledDisplayed);
});
