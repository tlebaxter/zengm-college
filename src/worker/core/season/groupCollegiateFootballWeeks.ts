import { shuffle } from "../../../common/random.ts";
import { COLLEGIATE_SEASON_WEEKS } from "../../../common/collegiateScheduleConventions.ts";
import maximumMatching from "./maximumMatching.ts";

type Matchup = [number, number];

const pairKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);

const spreadByes = (
	total: number,
	weeks: number,
	parity: number,
): number[] | undefined => {
	if (weeks <= 0) {
		return total === 0 ? [] : undefined;
	}
	let base = Math.floor(total / weeks);
	if (Math.abs(base - parity) % 2 !== 0) {
		base -= 1;
	}
	if (base < 0) {
		return undefined;
	}
	let extra = total - base * weeks;
	if (extra < 0 || extra % 2 !== 0) {
		return undefined;
	}
	const targets = Array<number>(weeks).fill(base);
	let index = 0;
	while (extra > 0) {
		const slot = index % weeks;
		targets[slot] = (targets[slot] ?? base) + 2;
		extra -= 2;
		index += 1;
	}
	return targets;
};

const matchedPairs = (matched: Map<number, number>): [number, number][] => {
	const pairs: [number, number][] = [];
	const seen = new Set<number>();
	for (const [home, away] of matched) {
		if (seen.has(home)) {
			continue;
		}
		seen.add(home);
		seen.add(away);
		pairs.push([home, away]);
	}
	return pairs;
};

// Alternating path that flips as few costly matched edges as possible.
// Forbidden matched edges stay in the matching.
const findAlternatingPath = (
	start: number,
	graph: Map<number, Set<number>>,
	matched: Map<number, number>,
	costly: Set<string> | undefined,
	forbidden: Set<string> | undefined,
): number[] | undefined => {
	type Step = {
		id: number;
		// false: leave next on an unused edge. true: leave next on the matched edge.
		viaMatched: boolean;
		cost: number;
	};
	const parentOf = new Map<number, number>();
	const seen = new Set<number>([start]);
	const buckets: Step[][] = [[{ id: start, viaMatched: false, cost: 0 }]];
	let budget = 6000;

	const pathFrom = (end: number, previous: number) => {
		const path = [end];
		let cursor = previous;
		let guard = 0;
		while (cursor !== -1 && guard <= seen.size + 1) {
			path.push(cursor);
			cursor = parentOf.get(cursor) ?? -1;
			guard += 1;
		}
		path.reverse();
		return path;
	};

	for (let cost = 0; cost < buckets.length && budget > 0; cost++) {
		const bucket = buckets[cost];
		if (!bucket) {
			continue;
		}
		for (let index = 0; index < bucket.length && budget > 0; index++) {
			budget -= 1;
			const frame = bucket[index]!;
			if (frame.cost !== cost) {
				continue;
			}
			if (!frame.viaMatched) {
				const mate = matched.get(frame.id);
				const neighbors = Array.from(graph.get(frame.id) ?? []);
				shuffle(neighbors);
				for (const next of neighbors) {
					if (next === mate || seen.has(next)) {
						continue;
					}
					if (!matched.has(next)) {
						return pathFrom(next, frame.id);
					}
					seen.add(next);
					parentOf.set(next, frame.id);
					const nextStep = {
						id: next,
						viaMatched: true,
						cost,
					};
					(buckets[cost] ??= []).push(nextStep);
				}
			} else {
				const mate = matched.get(frame.id);
				if (mate === undefined || seen.has(mate)) {
					continue;
				}
				const key = pairKey(frame.id, mate);
				if (forbidden?.has(key)) {
					continue;
				}
				const nextCost = cost + (costly?.has(key) ? 1 : 0);
				seen.add(mate);
				parentOf.set(mate, frame.id);
				(buckets[nextCost] ??= []).push({
					id: mate,
					viaMatched: false,
					cost: nextCost,
				});
			}
		}
	}

	return undefined;
};

// Swap opponents so more preferred games are in this week's matching.
const restorePreferredEdges = (
	graph: Map<number, Set<number>>,
	matched: Map<number, number>,
	preferKeys: ReadonlySet<string>,
) => {
	for (let guard = 0; guard < 40; guard++) {
		let improved = false;
		const pairs = matchedPairs(matched);
		shuffle(pairs);
		for (const [left, leftMate] of pairs) {
			const neighbors = Array.from(graph.get(left) ?? []);
			shuffle(neighbors);
			for (const right of neighbors) {
				if (right === leftMate || matched.get(left) === right) {
					continue;
				}
				if (!preferKeys.has(pairKey(left, right))) {
					continue;
				}
				const rightMate = matched.get(right);
				if (rightMate === undefined || rightMate === left) {
					continue;
				}
				if (!graph.get(leftMate)?.has(rightMate)) {
					continue;
				}
				if (matched.get(leftMate) === rightMate) {
					continue;
				}
				const lost =
					Number(preferKeys.has(pairKey(left, leftMate))) +
					Number(preferKeys.has(pairKey(right, rightMate)));
				const gained = 1 + Number(preferKeys.has(pairKey(leftMate, rightMate)));
				if (gained <= lost) {
					continue;
				}
				matched.delete(left);
				matched.delete(leftMate);
				matched.delete(right);
				matched.delete(rightMate);
				matched.set(left, right);
				matched.set(right, left);
				matched.set(leftMate, rightMate);
				matched.set(rightMate, leftMate);
				improved = true;
				break;
			}
			if (improved) {
				break;
			}
		}
		if (!improved) {
			return;
		}
	}
};

const flipPath = (path: number[], matched: Map<number, number>) => {
	for (let i = 1; i < path.length - 1; i += 2) {
		const left = path[i]!;
		const right = path[i + 1]!;
		matched.delete(left);
		matched.delete(right);
	}
	for (let i = 0; i < path.length; i += 2) {
		const left = path[i]!;
		const right = path[i + 1]!;
		matched.set(left, right);
		matched.set(right, left);
	}
};

const byeCountOf = (teamCount: number, matched: Map<number, number>) =>
	teamCount - matched.size;

const scheduleWeek = (
	graph: Map<number, Set<number>>,
	teams: number[],
	required: ReadonlySet<number>,
	targetByes: number,
	preferKeys: ReadonlySet<string>,
	lockPrefer: boolean,
): Map<number, number> | undefined => {
	const matched = new Map<number, number>();
	const preferList = Array.from(preferKeys);
	shuffle(preferList);
	for (const key of preferList) {
		const [leftText, rightText] = key.split("-");
		const left = Number(leftText);
		const right = Number(rightText);
		if (!graph.get(left)?.has(right)) {
			continue;
		}
		if (matched.has(left) || matched.has(right)) {
			continue;
		}
		matched.set(left, right);
		matched.set(right, left);
	}

	const freeOrder = [...teams];
	shuffle(freeOrder);
	freeOrder.sort((a, b) => Number(required.has(b)) - Number(required.has(a)));
	for (const tid of freeOrder) {
		if (matched.has(tid)) {
			continue;
		}
		const options = Array.from(graph.get(tid) ?? []).filter(
			(opponent) => !matched.has(opponent),
		);
		if (options.length === 0) {
			continue;
		}
		shuffle(options);
		options.sort((a, b) => Number(required.has(b)) - Number(required.has(a)));
		const choice = options[0]!;
		matched.set(tid, choice);
		matched.set(choice, tid);
	}

	const unmatched = () => teams.filter((tid) => !matched.has(tid));
	const preferred = new Set(preferKeys);
	let guard = 0;
	while (
		byeCountOf(teams.length, matched) > targetByes ||
		unmatched().some((tid) => required.has(tid))
	) {
		const needed = unmatched().filter((tid) => required.has(tid));
		const starts = needed.length > 0 ? needed : unmatched();
		shuffle(starts);
		let progressed = false;
		for (const start of starts) {
			const path = findAlternatingPath(
				start,
				graph,
				matched,
				lockPrefer ? undefined : preferred,
				lockPrefer ? preferred : undefined,
			);
			if (path) {
				flipPath(path, matched);
				progressed = true;
				break;
			}
		}
		if (!progressed || guard > teams.length * 2) {
			break;
		}
		guard += 1;
	}

	if (unmatched().some((tid) => required.has(tid))) {
		return undefined;
	}
	if (byeCountOf(teams.length, matched) > targetByes) {
		return undefined;
	}
	if ((targetByes - byeCountOf(teams.length, matched)) % 2 !== 0) {
		return undefined;
	}

	let unmatchGuard = 0;
	while (byeCountOf(teams.length, matched) < targetByes) {
		const pairs = matchedPairs(matched);
		shuffle(pairs);
		const canDrop = ([left, right]: [number, number]) =>
			!required.has(left) && !required.has(right);
		const victim =
			pairs.find(
				(pair) => canDrop(pair) && !preferKeys.has(pairKey(pair[0], pair[1])),
			) ?? (lockPrefer ? undefined : pairs.find((pair) => canDrop(pair)));
		if (!victim) {
			return undefined;
		}
		matched.delete(victim[0]);
		matched.delete(victim[1]);
		unmatchGuard += 1;
		if (unmatchGuard > teams.length) {
			return undefined;
		}
	}

	if (byeCountOf(teams.length, matched) !== targetByes) {
		return undefined;
	}
	if (!lockPrefer && preferKeys.size > 0) {
		restorePreferredEdges(graph, matched, preferKeys);
	}
	return matched;
};

const commitWeek = (
	graph: Map<number, Set<number>>,
	matched: Map<number, number>,
	directed: Map<string, Matchup>,
): Matchup[] => {
	const games: Matchup[] = [];
	for (const [home, away] of matchedPairs(matched)) {
		graph.get(home)!.delete(away);
		graph.get(away)!.delete(home);
		games.push(directed.get(pairKey(home, away)) ?? [home, away]);
	}
	return games;
};

const orderWeeksForDays = (weeks: Matchup[][]): Matchup[] => {
	const flat: Matchup[] = [];
	let playedPreviously = new Set<number>();
	for (const [index, week] of weeks.entries()) {
		if (week.length === 0) {
			throw new Error(`College week ${index + 1} has no games`);
		}
		const ordered = [...week];
		if (playedPreviously.size > 0) {
			const bridge = ordered.findIndex(
				([home, away]) =>
					playedPreviously.has(home) || playedPreviously.has(away),
			);
			if (bridge < 0) {
				throw new Error(
					`College week ${index + 1} does not connect to the previous week`,
				);
			}
			if (bridge > 0) {
				const [game] = ordered.splice(bridge, 1);
				ordered.unshift(game!);
			}
		}
		flat.push(...ordered);
		playedPreviously = new Set(week.flat());
	}
	return flat;
};

const hideEdges = (
	graph: Map<number, Set<number>>,
	tids: ReadonlySet<number>,
): [number, number][] => {
	const hidden: [number, number][] = [];
	for (const tid of tids) {
		for (const opponent of [...(graph.get(tid) ?? [])]) {
			hidden.push([tid, opponent]);
			graph.get(tid)!.delete(opponent);
			graph.get(opponent)!.delete(tid);
		}
	}
	return hidden;
};

const restoreEdges = (
	graph: Map<number, Set<number>>,
	edges: readonly (readonly [number, number])[],
) => {
	for (const [left, right] of edges) {
		graph.get(left)!.add(right);
		graph.get(right)!.add(left);
	}
};

const tryLayout = (
	directed: Map<string, Matchup>,
	teams: number[],
	fcsTids: ReadonlySet<number>,
	rivalryPairs: ReadonlySet<string>,
	pinnedLastWeek: readonly Matchup[] = [],
): { weeks: Matchup[][] } | { reason: string } => {
	const parity = teams.length % 2;
	const graph = new Map<number, Set<number>>();
	for (const tid of teams) {
		graph.set(tid, new Set());
	}
	for (const [home, away] of directed.values()) {
		graph.get(home)!.add(away);
		graph.get(away)!.add(home);
	}

	const degree = new Map<number, number>();
	for (const tid of teams) {
		degree.set(tid, graph.get(tid)!.size);
	}

	// Flex games are the last Saturday. Those teams stay out of the rivalry
	// matching so they are not given a second game that week.
	const pinnedTeams = new Set(pinnedLastWeek.flat());
	const hidden = hideEdges(graph, pinnedTeams);
	const rivalryPool = teams.filter((tid) => !pinnedTeams.has(tid));
	const rivalryMatched = scheduleWeekRetry(
		graph,
		rivalryPool,
		new Set(),
		rivalryPool.length % 2,
		rivalryPairs,
		true,
	);
	restoreEdges(graph, hidden);
	if (!rivalryMatched) {
		return { reason: "rivalry week" };
	}
	for (const key of rivalryPairs) {
		const [leftText, rightText] = key.split("-");
		const left = Number(leftText);
		const right = Number(rightText);
		if (!graph.get(left)?.has(right)) {
			continue;
		}
		if (rivalryMatched.get(left) !== right) {
			return { reason: `rivalry pair ${key} was not kept` };
		}
	}
	const rivalryBye = new Set(
		rivalryPool.filter((tid) => !rivalryMatched.has(tid)),
	);

	const fcsKeys = new Set<string>();
	for (const [home, away] of directed.values()) {
		const homeFcs = fcsTids.has(home);
		const awayFcs = fcsTids.has(away);
		if (homeFcs !== awayFcs) {
			fcsKeys.add(pairKey(home, away));
		}
	}

	// Build opener on a copy of the graph with rivalry games still present, then
	// remove rivalry games before committing the opener so those edges are gone.
	const openerGraph = new Map<number, Set<number>>();
	for (const [tid, opponents] of graph) {
		openerGraph.set(tid, new Set(opponents));
	}
	for (const [home, away] of matchedPairs(rivalryMatched)) {
		openerGraph.get(home)!.delete(away);
		openerGraph.get(away)!.delete(home);
	}

	const openerMatched = scheduleWeekRetry(
		openerGraph,
		teams,
		rivalryBye,
		parity,
		fcsKeys,
		false,
	);
	if (!openerMatched) {
		return { reason: "opener" };
	}
	if ([...rivalryBye].some((tid) => !openerMatched.has(tid))) {
		return { reason: "opener missed rivalry bye" };
	}

	const weeks: Matchup[][] = Array.from(
		{ length: COLLEGIATE_SEASON_WEEKS },
		() => [],
	);
	weeks[COLLEGIATE_SEASON_WEEKS - 1] = commitWeek(
		graph,
		rivalryMatched,
		directed,
	);
	weeks[0] = commitWeek(graph, openerMatched, directed);

	const byeRemaining = new Map<number, number>();
	for (const tid of teams) {
		let byes = COLLEGIATE_SEASON_WEEKS - (degree.get(tid) ?? 0);
		if (pinnedTeams.has(tid)) {
			byes -= 1;
		}
		if (!openerMatched.has(tid)) {
			byes -= 1;
		}
		if (!rivalryMatched.has(tid) && !pinnedTeams.has(tid)) {
			byes -= 1;
		}
		if (byes < 0) {
			const games = degree.get(tid) ?? 0;
			return { reason: `bookend bye overlap (${games} games)` };
		}
		byeRemaining.set(tid, byes);
	}

	const openerBye = new Set(teams.filter((tid) => !openerMatched.has(tid)));
	const middleWeeks = COLLEGIATE_SEASON_WEEKS - 2;
	const middleBudget = { left: 80 };
	const placeMiddle = (
		offset: number,
		prevBye: ReadonlySet<number>,
	): boolean => {
		if (offset === middleWeeks) {
			return Array.from(graph.values()).every(
				(opponents) => opponents.size === 0,
			);
		}
		const byeSlots = teams.reduce(
			(sum, tid) => sum + (byeRemaining.get(tid) ?? 0),
			0,
		);
		const isLastMiddle = offset === middleWeeks - 1;
		const required = new Set(
			teams.filter(
				(tid) =>
					byeRemaining.get(tid) === 0 ||
					prevBye.has(tid) ||
					(isLastMiddle && rivalryBye.has(tid)),
			),
		);
		const targets = spreadByes(byeSlots, middleWeeks - offset, parity);
		const allowedByes = teams.length - required.size;
		let target = targets?.[0];
		if (target === undefined || target > allowedByes) {
			let capped = Math.min(target ?? allowedByes, allowedByes);
			if (Math.abs(capped - parity) % 2 !== 0) {
				capped -= 1;
			}
			target = capped;
		}
		if (target === undefined || target < 0) {
			return false;
		}
		const seen = new Set<string>();
		for (let attempt = 0; attempt < 4 && middleBudget.left > 0; attempt++) {
			middleBudget.left -= 1;
			const matched = scheduleWeek(
				graph,
				teams,
				required,
				target,
				new Set(),
				false,
			);
			if (!matched) {
				continue;
			}
			const signature = matchedPairs(matched)
				.map(([home, away]) => pairKey(home, away))
				.sort()
				.join("|");
			if (seen.has(signature)) {
				continue;
			}
			seen.add(signature);
			if (
				teams.some(
					(tid) =>
						!matched.has(tid) &&
						((byeRemaining.get(tid) ?? 0) < 1 ||
							prevBye.has(tid) ||
							(isLastMiddle && rivalryBye.has(tid))),
				)
			) {
				continue;
			}
			const savedGraph = new Map(
				Array.from(graph, ([tid, opponents]) => [tid, new Set(opponents)]),
			);
			const savedByes = new Map(byeRemaining);
			const curBye = new Set<number>();
			for (const tid of teams) {
				if (!matched.has(tid)) {
					byeRemaining.set(tid, (byeRemaining.get(tid) ?? 0) - 1);
					curBye.add(tid);
				}
			}
			weeks[offset + 1] = commitWeek(graph, matched, directed);
			if (placeMiddle(offset + 1, curBye)) {
				return true;
			}
			for (const [tid, opponents] of savedGraph) {
				graph.set(tid, opponents);
			}
			for (const [tid, byes] of savedByes) {
				byeRemaining.set(tid, byes);
			}
			weeks[offset + 1] = [];
		}
		return false;
	};
	if (!placeMiddle(0, openerBye)) {
		const placed = placeFlexibleMiddle(
			graph,
			teams,
			directed,
			weeks,
			byeRemaining,
			new Set(openerMatched.keys()),
			new Set(rivalryMatched.keys()),
		);
		if (!placed) {
			return { reason: "middle weeks" };
		}
	}

	for (const opponents of graph.values()) {
		if (opponents.size > 0) {
			return { reason: "unplaced games" };
		}
	}
	for (const byes of byeRemaining.values()) {
		if (byes !== 0) {
			return { reason: "unused bye" };
		}
	}
	for (const tid of teams) {
		const played =
			Number(openerMatched.has(tid)) +
			Number(rivalryMatched.has(tid)) +
			weeks
				.slice(1, -1)
				.filter((week) => week.some((game) => game.includes(tid))).length;
		if (played !== degree.get(tid)) {
			return { reason: `played ${played} expected ${degree.get(tid)}` };
		}
	}

	weeks[COLLEGIATE_SEASON_WEEKS - 1]!.push(...pinnedLastWeek);
	return { weeks };
};

const teamsInGames = (games: readonly Matchup[]) => {
	const ids = new Set<number>();
	for (const [home, away] of games) {
		ids.add(home);
		ids.add(away);
	}
	return ids;
};

const setsOverlap = (left: ReadonlySet<number>, right: ReadonlySet<number>) => {
	for (const id of left) {
		if (right.has(id)) {
			return true;
		}
	}
	return false;
};

const mergeMatchings = (
	rounds: Matchup[][],
	limit: number,
): Matchup[][] | undefined => {
	const slots = rounds.map((games) => [...games]);
	while (slots.length > limit) {
		let merged = false;
		for (let left = 0; left < slots.length && !merged; left++) {
			const leftTeams = teamsInGames(slots[left] ?? []);
			for (let right = left + 1; right < slots.length; right++) {
				if (setsOverlap(leftTeams, teamsInGames(slots[right] ?? []))) {
					continue;
				}
				slots[left]?.push(...(slots[right] ?? []));
				slots.splice(right, 1);
				merged = true;
				break;
			}
		}
		if (!merged) {
			return undefined;
		}
	}
	return slots;
};

const chainMiddleWeeks = (
	slots: readonly Matchup[][],
	openerTeams: ReadonlySet<number>,
	rivalryTeams: ReadonlySet<number>,
): Matchup[][] | undefined => {
	const sets = slots.map((week) => teamsInGames(week));
	const used = Array<boolean>(slots.length).fill(false);
	const order: number[] = [];
	let budget = 50000;
	const overlaps = (index: number, teams: ReadonlySet<number>) =>
		setsOverlap(sets[index] ?? new Set(), teams);
	const search = (previous: ReadonlySet<number>): boolean => {
		if (budget <= 0) {
			return false;
		}
		budget -= 1;
		if (order.length === slots.length) {
			return true;
		}
		const remaining = slots.length - order.length;
		const candidates: number[] = [];
		for (let index = 0; index < slots.length; index++) {
			if (used[index]) {
				continue;
			}
			const anchor = order.length === 0 ? openerTeams : previous;
			if (!overlaps(index, anchor)) {
				continue;
			}
			if (remaining === 1 && !overlaps(index, rivalryTeams)) {
				continue;
			}
			candidates.push(index);
		}
		candidates.sort((left, right) => {
			if (remaining > 1) {
				const rivalryBias =
					Number(overlaps(left, rivalryTeams)) -
					Number(overlaps(right, rivalryTeams));
				if (rivalryBias !== 0) {
					return rivalryBias;
				}
			}
			let leftLinks = 0;
			let rightLinks = 0;
			for (let other = 0; other < slots.length; other++) {
				if (used[other]) {
					continue;
				}
				if (other !== left && overlaps(left, sets[other] ?? new Set())) {
					leftLinks += 1;
				}
				if (other !== right && overlaps(right, sets[other] ?? new Set())) {
					rightLinks += 1;
				}
			}
			return leftLinks - rightLinks;
		});
		for (const index of candidates) {
			used[index] = true;
			order.push(index);
			if (search(sets[index] ?? new Set())) {
				return true;
			}
			order.pop();
			used[index] = false;
		}
		return false;
	};
	if (!search(openerTeams)) {
		return undefined;
	}
	return order.map((index) => slots[index] ?? []);
};

// The strict search keeps byes off back-to-back Saturdays. A short round robin
// cannot do that and still play every Saturday, so this packs the same games
// into 13 non-empty weeks and allows adjacent byes.
const placeFlexibleMiddle = (
	graph: Map<number, Set<number>>,
	teams: readonly number[],
	directed: Map<string, Matchup>,
	weeks: Matchup[][],
	byeRemaining: Map<number, number>,
	openerTeams: ReadonlySet<number>,
	rivalryTeams: ReadonlySet<number>,
): boolean => {
	const middleWeeks = COLLEGIATE_SEASON_WEEKS - 2;
	const working = new Map(
		Array.from(graph, ([tid, opponents]) => [tid, new Set(opponents)]),
	);
	const rounds: Matchup[][] = [];
	while (rounds.length < middleWeeks * 2) {
		const remainingEdges = Array.from(working.values()).some(
			(opponents) => opponents.size > 0,
		);
		if (!remainingEdges) {
			break;
		}
		const slotsLeft = middleWeeks - rounds.length;
		const required = new Set<number>();
		for (const tid of teams) {
			const degree = working.get(tid)?.size ?? 0;
			if (slotsLeft > 0 && degree > slotsLeft) {
				return false;
			}
			if (slotsLeft > 0 && degree > 0 && degree === slotsLeft) {
				required.add(tid);
			}
		}
		const pairs = maximumMatching(
			working,
			required.size > 0 ? required : undefined,
		);
		if (pairs === undefined || pairs.length === 0) {
			return false;
		}
		const matched = new Map<number, number>();
		for (const [left, right] of pairs) {
			matched.set(left, right);
			matched.set(right, left);
		}
		rounds.push(commitWeek(working, matched, directed));
	}
	if (Array.from(working.values()).some((opponents) => opponents.size > 0)) {
		return false;
	}
	const merged = mergeMatchings(rounds, middleWeeks);
	if (merged === undefined) {
		return false;
	}
	for (let attempt = 0; attempt < 24; attempt++) {
		const seeded = merged.map((games) => {
			const copy = [...games];
			shuffle(copy);
			return copy;
		});
		shuffle(seeded);
		const slots = seeded.map((games) => [...games]);
		let stuck = false;
		while (slots.length < middleWeeks) {
			let donor: Matchup[] | undefined;
			for (const games of slots) {
				if (
					games.length >= 2 &&
					(donor === undefined || games.length > donor.length)
				) {
					donor = games;
				}
			}
			const game = donor?.pop();
			if (game === undefined) {
				stuck = true;
				break;
			}
			slots.push([game]);
		}
		if (stuck) {
			continue;
		}
		const ordered = chainMiddleWeeks(slots, openerTeams, rivalryTeams);
		if (ordered === undefined) {
			continue;
		}
		for (let index = 0; index < ordered.length; index++) {
			weeks[index + 1] = ordered[index] ?? [];
		}
		for (const opponents of graph.values()) {
			opponents.clear();
		}
		for (const tid of teams) {
			byeRemaining.set(tid, 0);
		}
		return true;
	}
	return false;
};

const scheduleWeekRetry = (
	graph: Map<number, Set<number>>,
	teams: number[],
	required: ReadonlySet<number>,
	targetByes: number,
	preferKeys: ReadonlySet<string>,
	lockPrefer: boolean,
): Map<number, number> | undefined => {
	for (let attempt = 0; attempt < 8; attempt++) {
		const matched = scheduleWeek(
			graph,
			teams,
			required,
			targetByes,
			preferKeys,
			lockPrefer,
		);
		if (matched) {
			return matched;
		}
	}
	return undefined;
};

const hasAdjacentBye = (
	weeks: readonly Matchup[][],
	teamIds: readonly number[],
) => {
	const byeWeeks = new Map<number, number[]>();
	for (const [index, week] of weeks.entries()) {
		const playing = new Set(week.flat());
		for (const tid of teamIds) {
			if (playing.has(tid)) {
				continue;
			}
			const list = byeWeeks.get(tid) ?? [];
			list.push(index);
			byeWeeks.set(tid, list);
		}
	}
	for (const indexes of byeWeeks.values()) {
		for (let index = 1; index < indexes.length; index++) {
			if ((indexes[index] ?? 0) - (indexes[index - 1] ?? 0) === 1) {
				return true;
			}
		}
	}
	return false;
};

// 13 Saturdays: FCS-heavy openers, one midseason bye, rivalry games on the last Saturday.
const groupCollegiateFootballWeeks = (
	matchups: Matchup[],
	fcsTids: ReadonlySet<number>,
	rivalryPairs: ReadonlySet<string>,
	pinnedLastWeek: readonly Matchup[] = [],
): Matchup[] => {
	if (matchups.length === 0) {
		return [];
	}

	const directed = new Map<string, Matchup>();
	for (const matchup of matchups) {
		directed.set(pairKey(matchup[0], matchup[1]), matchup);
	}
	const teams = Array.from(new Set(matchups.flat()));

	const reasons = new Map<string, number>();
	let relaxed: Matchup[] | undefined;
	for (let attempt = 0; attempt < 20; attempt++) {
		const layout = tryLayout(
			directed,
			teams,
			fcsTids,
			rivalryPairs,
			pinnedLastWeek,
		);
		if ("reason" in layout) {
			reasons.set(layout.reason, (reasons.get(layout.reason) ?? 0) + 1);
			continue;
		}
		try {
			const flat = orderWeeksForDays(layout.weeks);
			if (!hasAdjacentBye(layout.weeks, teams)) {
				return flat;
			}
			relaxed ??= flat;
		} catch (error) {
			const message = error instanceof Error ? error.message : "bridge";
			reasons.set(message, (reasons.get(message) ?? 0) + 1);
		}
	}
	if (relaxed) {
		return relaxed;
	}

	throw new Error(
		`Could not lay out a ${COLLEGIATE_SEASON_WEEKS}-week college football schedule (${Array.from(
			reasons.entries(),
		)
			.map(([reason, count]) => `${count} ${reason}`)
			.join("; ")})`,
	);
};

export default groupCollegiateFootballWeeks;
