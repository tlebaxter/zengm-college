// Edmonds' blossom algorithm for maximum cardinality matching in a general graph.
// A required vertex is matched whenever any matching can match every required vertex.

const compressIds = (
	vertices: readonly number[],
	required: ReadonlySet<number> | undefined,
): number[] => {
	if (required === undefined || required.size === 0) {
		return [...vertices].sort((left, right) => left - right);
	}
	const preferred: number[] = [];
	const rest: number[] = [];
	for (const id of [...vertices].sort((left, right) => left - right)) {
		if (required.has(id)) {
			preferred.push(id);
		} else {
			rest.push(id);
		}
	}
	return [...preferred, ...rest];
};

const maximumMatching = (
	graph: ReadonlyMap<number, ReadonlySet<number>>,
	required?: ReadonlySet<number>,
): [number, number][] | undefined => {
	for (const id of required ?? []) {
		if ((graph.get(id)?.size ?? 0) === 0) {
			return undefined;
		}
	}

	const ids = compressIds(Array.from(graph.keys()), required);
	const indexOf = new Map(ids.map((id, index) => [id, index]));
	const n = ids.length;
	const adj: number[][] = Array.from({ length: n }, () => []);
	for (const [id, neighbors] of graph) {
		const from = indexOf.get(id);
		if (from === undefined) {
			continue;
		}
		for (const neighbor of neighbors) {
			const to = indexOf.get(neighbor);
			if (to === undefined || to === from) {
				continue;
			}
			adj[from]!.push(to);
		}
	}
	for (const [from, neighbors] of adj.entries()) {
		neighbors.sort((left, right) => {
			const leftId = ids[left]!;
			const rightId = ids[right]!;
			const prefer =
				Number(required?.has(rightId) ?? false) -
				Number(required?.has(leftId) ?? false);
			if (prefer !== 0) {
				return prefer;
			}
			return left - right;
		});
		const unique: number[] = [];
		for (const neighbor of neighbors) {
			if (unique.at(-1) !== neighbor) {
				unique.push(neighbor);
			}
		}
		adj[from] = unique;
	}

	const match = Array<number>(n).fill(-1);
	const parent = Array<number>(n).fill(-1);
	const base = Array<number>(n).fill(0);
	const used = Array<boolean>(n).fill(false);
	const blossom = Array<boolean>(n).fill(false);

	const lca = (start: number, other: number): number => {
		const seen = Array<boolean>(n).fill(false);
		let left = start;
		for (let guard = 0; guard <= n; guard++) {
			left = base[left]!;
			seen[left] = true;
			if (match[left] === -1) {
				break;
			}
			const previous = parent[match[left]!]!;
			if (previous < 0) {
				break;
			}
			left = previous;
		}
		let right = other;
		for (let guard = 0; guard <= n; guard++) {
			right = base[right]!;
			if (seen[right]) {
				return right;
			}
			if (match[right] === -1) {
				break;
			}
			const previous = parent[match[right]!]!;
			if (previous < 0) {
				break;
			}
			right = previous;
		}
		return -1;
	};

	const markPath = (start: number, blossomBase: number, child: number) => {
		let vertex = start;
		let nextChild = child;
		for (let guard = 0; guard <= n; guard++) {
			if (base[vertex] === blossomBase) {
				return true;
			}
			const mate = match[vertex]!;
			if (mate < 0) {
				return false;
			}
			blossom[base[vertex]!] = true;
			blossom[base[mate]!] = true;
			parent[vertex] = nextChild;
			nextChild = mate;
			const previous = parent[mate]!;
			if (previous < 0) {
				return false;
			}
			vertex = previous;
		}
		return false;
	};

	const findPath = (root: number): boolean => {
		used.fill(false);
		parent.fill(-1);
		for (let i = 0; i < n; i++) {
			base[i] = i;
		}
		const queue = [root];
		used[root] = true;
		for (let head = 0; head < queue.length; head++) {
			const vertex = queue[head]!;
			for (const neighbor of adj[vertex] ?? []) {
				if (base[vertex] === base[neighbor] || match[vertex] === neighbor) {
					continue;
				}
				if (
					neighbor === root ||
					(match[neighbor] !== -1 && parent[match[neighbor]!] !== -1)
				) {
					const curBase = lca(vertex, neighbor);
					if (curBase < 0) {
						continue;
					}
					blossom.fill(false);
					if (
						!markPath(vertex, curBase, neighbor) ||
						!markPath(neighbor, curBase, vertex)
					) {
						continue;
					}
					for (let i = 0; i < n; i++) {
						if (!blossom[base[i]!]) {
							continue;
						}
						base[i] = curBase;
						if (!used[i]) {
							used[i] = true;
							queue.push(i);
						}
					}
				} else if (parent[neighbor] === -1) {
					parent[neighbor] = vertex;
					if (match[neighbor] === -1) {
						let current = neighbor;
						while (current !== -1) {
							const previous = parent[current]!;
							const next = previous === -1 ? -1 : match[previous]!;
							match[current] = previous;
							if (previous !== -1) {
								match[previous] = current;
							}
							current = next;
						}
						return true;
					}
					const mate = match[neighbor]!;
					used[mate] = true;
					queue.push(mate);
				}
			}
		}
		return false;
	};

	for (let i = 0; i < n; i++) {
		if (match[i] === -1) {
			findPath(i);
		}
	}

	if (required !== undefined) {
		for (const id of required) {
			const index = indexOf.get(id);
			if (index === undefined || match[index] === -1) {
				return undefined;
			}
		}
	}

	const pairs: [number, number][] = [];
	for (let i = 0; i < n; i++) {
		const mate = match[i]!;
		if (mate > i) {
			pairs.push([ids[i]!, ids[mate]!]);
		}
	}
	return pairs;
};

export default maximumMatching;
