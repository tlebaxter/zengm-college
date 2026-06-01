import { assert, describe, test } from "vitest";
import type { Player } from "../../../common/types.ts";
import { computeStarBoosts } from "./computeStarBoosts.ts";

const makePlayer = ({
	awards = [],
	stats = [],
	tid,
}: {
	awards?: Pick<Player["awards"][number], "season" | "type">[];
	stats?: { season: number; playoffs?: boolean; rusYds?: number }[];
	tid: number;
}) =>
	({
		awards,
		stats,
		tid,
	}) as Pick<Player, "tid" | "awards" | "stats">;

describe("computeStarBoosts", () => {
	test("adds a G6 Jeanty-style breakout boost", () => {
		const boost = computeStarBoosts({
			team: {
				tid: 1,
				collegiateTier: "G6",
			},
			teamSeason: {
				won: 9,
				lost: 3,
				tied: 0,
				otl: 0,
				playoffRoundsWon: -1,
			},
			players: [
				makePlayer({
					tid: 1,
					stats: [{ season: 2026, rusYds: 2400 }],
				}),
				makePlayer({
					tid: 2,
					stats: [{ season: 2026, rusYds: 1500 }],
				}),
			],
			season: 2026,
			numPlayoffRounds: 4,
		});

		assert.strictEqual(boost, 15);
	});

	test("adds award and title boosts without changing alumni wealth", () => {
		const boost = computeStarBoosts({
			team: {
				tid: 1,
				collegiateTier: "P4",
			},
			teamSeason: {
				won: 14,
				lost: 0,
				tied: 0,
				otl: 0,
				playoffRoundsWon: 4,
			},
			players: [
				makePlayer({
					tid: 1,
					awards: [{ season: 2026, type: "First Team All-American" }],
				}),
			],
			awards: {
				mvp: {
					tid: 1,
				},
			},
			season: 2026,
			numPlayoffRounds: 4,
		});

		assert.strictEqual(boost, 53);
	});
});
