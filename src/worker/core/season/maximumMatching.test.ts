import { assert, test } from "vitest";
import { makeSeededRandom } from "../../../common/random.ts";
import maximumMatching from "./maximumMatching.ts";

const graphFromEdges = (edges: readonly (readonly [number, number])[]) => {
	const graph = new Map<number, Set<number>>();
	const add = (id: number) => {
		const neighbors = graph.get(id);
		if (neighbors === undefined) {
			graph.set(id, new Set());
		}
	};
	for (const [left, right] of edges) {
		add(left);
		add(right);
		if (left !== right) {
			graph.get(left)!.add(right);
			graph.get(right)!.add(left);
		}
	}
	return graph;
};

const matchedCount = (
	n: number,
	adj: readonly (readonly number[])[],
	countEdges: boolean,
	required: readonly boolean[],
): number => {
	const memo = new Map<number, number>();
	const search = (mask: number): number => {
		const cached = memo.get(mask);
		if (cached !== undefined) {
			return cached;
		}
		let bit = 0;
		while (bit < n && (mask & (1 << bit)) === 0) {
			bit += 1;
		}
		if (bit === n) {
			memo.set(mask, 0);
			return 0;
		}
		let best = search(mask ^ (1 << bit));
		for (const neighbor of adj[bit] ?? []) {
			if ((mask & (1 << neighbor)) === 0) {
				continue;
			}
			const gained = countEdges
				? 1
				: Number(required[bit]) + Number(required[neighbor]);
			const covered = gained + search(mask ^ (1 << bit) ^ (1 << neighbor));
			if (covered > best) {
				best = covered;
			}
		}
		memo.set(mask, best);
		return best;
	};
	return search((1 << n) - 1);
};

test("maximum matching covers a triangle with one edge and a required pair", () => {
	const triangle = graphFromEdges([
		[0, 1],
		[1, 2],
		[2, 0],
	]);
	const pairs = maximumMatching(triangle);
	assert.strictEqual(pairs?.length, 1);

	const covered = maximumMatching(triangle, new Set([0, 1]));
	assert.deepStrictEqual(covered, [[0, 1]]);

	const impossible = maximumMatching(triangle, new Set([0, 1, 2]));
	assert.strictEqual(impossible, undefined);
});

test("maximum matching matches brute force on random general graphs", () => {
	const random = makeSeededRandom(20261212);
	for (let n = 2; n <= 9; n++) {
		for (let sample = 0; sample < 12; sample++) {
			const edges: [number, number][] = [];
			const adj: number[][] = Array.from({ length: n }, () => []);
			for (let left = 0; left < n; left++) {
				for (let right = left + 1; right < n; right++) {
					if (random() < 0.45) {
						edges.push([left, right]);
						adj[left]!.push(right);
						adj[right]!.push(left);
					}
				}
			}
			const graph = graphFromEdges(edges);
			const pairs = maximumMatching(graph);
			assert.ok(pairs);
			const seen = new Set<number>();
			for (const [left, right] of pairs) {
				assert.ok(graph.get(left)?.has(right));
				assert.ok(!seen.has(left) && !seen.has(right));
				seen.add(left);
				seen.add(right);
			}
			assert.strictEqual(
				pairs.length,
				matchedCount(n, adj, true, Array<boolean>(n).fill(false)),
				`size n=${n} sample=${sample}`,
			);

			const requiredFlags = Array.from({ length: n }, () => random() < 0.4);
			const required = new Set(
				requiredFlags.flatMap((flag, id) => (flag ? [id] : [])),
			);
			const best = matchedCount(n, adj, false, requiredFlags);
			const found = maximumMatching(graph, required);
			if (best === required.size) {
				assert.ok(found, `cover n=${n} sample=${sample}`);
				const covered = new Set(found.flat());
				for (const id of required) {
					assert.ok(covered.has(id));
				}
			} else {
				assert.strictEqual(
					found,
					undefined,
					`uncoverable n=${n} sample=${sample}`,
				);
			}
		}
	}
});
