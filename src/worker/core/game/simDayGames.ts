export type SchedulableGame = {
	index: number;
	homeTid: number;
	awayTid: number;
	forceWin: boolean;
};

export type ParallelGameInput = {
	index: number;
	gid: number;
	day: number | undefined;
	homeTid: number;
	awayTid: number;
	neutralSite: boolean;
	doPlayByPlay: boolean;
	homeCourtFactor: number;
};

const teamsRepeat = (
	games: readonly { homeTid: number; awayTid: number }[],
) => {
	const seen = new Set<number>();
	for (const game of games) {
		if (seen.has(game.homeTid) || seen.has(game.awayTid)) {
			return true;
		}
		seen.add(game.homeTid);
		seen.add(game.awayTid);
	}
	return false;
};

// Indexes of games that can run at the same time. Force-win, live, and single-game
// days stay on the caller. A team playing twice stays serial so the second game
// still sees the first game's mutated roster, which is what the in-process loop does.
export const selectParallelIndexes = ({
	games,
	playByPlay,
	singleGame,
}: {
	games: readonly SchedulableGame[];
	playByPlay: boolean;
	singleGame: boolean;
}): number[] => {
	if (playByPlay || singleGame) {
		return [];
	}

	const normal = games.filter((game) => !game.forceWin);
	if (normal.length < 2 || teamsRepeat(normal)) {
		return [];
	}

	return normal.map((game) => game.index);
};

// Extra workers besides the main worker, which also sims one game at a time.
export const gameSimWorkerCount = (
	gameCount: number,
	hardwareConcurrency: number,
) => {
	if (gameCount < 2) {
		return 0;
	}
	const cores = hardwareConcurrency > 0 ? hardwareConcurrency : 2;
	return Math.min(gameCount, Math.max(cores - 1, 1), 8);
};

// Results line up with `items`. Each slot pulls the next index, so completion
// order can differ from schedule order.
export const runGameSlots = async <T, R>(
	items: readonly T[],
	slots: ReadonlyArray<(item: T) => Promise<R>>,
): Promise<R[]> => {
	const results = new Array<R>(items.length);
	if (items.length === 0) {
		return results;
	}
	if (slots.length === 0) {
		throw new Error("runGameSlots needs a slot");
	}

	let next = 0;
	await Promise.all(
		slots.map(async (run) => {
			while (true) {
				const index = next;
				next += 1;
				if (index >= items.length) {
					return;
				}
				results[index] = await run(items[index]!);
			}
		}),
	);
	return results;
};

export const assembleDayResults = <T>(
	gameCount: number,
	resultsByIndex: ReadonlyMap<number, T>,
): T[] => {
	const results: T[] = [];
	for (let index = 0; index < gameCount; index += 1) {
		if (resultsByIndex.has(index)) {
			results.push(resultsByIndex.get(index)!);
		}
	}
	return results;
};
