import { assert, test } from "vitest";
import { PLAYER } from "../../../common/constants.ts";
import { getCollegiatePreseasonFreeAgentDemand } from "./applyCollegiatePreseasonFreeAgentDiscounts.ts";

const makePlayer = ({
	amount = 130,
	stats = [],
	value,
}: {
	amount?: number;
	stats?: { gp: number; season: number }[];
	value: number;
}) => ({
	contractDemand: {
		amount,
		exp: 2025,
	},
	draft: {
		year: 2020,
	},
	stats,
	tid: PLAYER.FREE_AGENT,
	value,
});

test("drops low-value unsigned collegiate preseason free agents to zero", () => {
	const p = makePlayer({ value: 40 });

	assert.strictEqual(getCollegiatePreseasonFreeAgentDemand(p, 2023, true), 0);
});

test("drops modest one-year eligibility role players to zero", () => {
	const oneYearPlayer = makePlayer({
		value: 48,
		stats: [
			{ gp: 1, season: 2020 },
			{ gp: 1, season: 2021 },
			{ gp: 1, season: 2022 },
			{ gp: 1, season: 2023 },
		],
	});

	assert.strictEqual(
		getCollegiatePreseasonFreeAgentDemand(oneYearPlayer, 2024, true),
		0,
	);
});

test("keeps starter-level one-year rentals at their portal ask", () => {
	const oneYearStarter = makePlayer({
		amount: 200,
		value: 55,
		stats: [
			{ gp: 1, season: 2020 },
			{ gp: 1, season: 2021 },
			{ gp: 1, season: 2022 },
			{ gp: 1, season: 2023 },
		],
	});

	assert.strictEqual(
		getCollegiatePreseasonFreeAgentDemand(oneYearStarter, 2024, true),
		200,
	);
});

test("keeps four-year role players nonzero but modest", () => {
	const fourYearPlayer = {
		...makePlayer({
			value: 48,
		}),
		highSchoolClassYear: 2023,
	};
	const amount = getCollegiatePreseasonFreeAgentDemand(
		fourYearPlayer,
		2023,
		true,
	);

	assert(amount > 0);
	assert(amount < fourYearPlayer.contractDemand.amount);
});

test("keeps high-value collegiate players at their portal ask", () => {
	const p = makePlayer({ amount: 2000, value: 75 });
	const amount = getCollegiatePreseasonFreeAgentDemand(p, 2023, true);

	assert.strictEqual(amount, p.contractDemand.amount);
});

test("does not change non-collegiate free agent demands", () => {
	const p = makePlayer({ value: 10 });

	assert.strictEqual(
		getCollegiatePreseasonFreeAgentDemand(p, 2023, false),
		p.contractDemand.amount,
	);
});
