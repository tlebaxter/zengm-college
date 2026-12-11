import { snapshotGameAttributes } from "../../util/g.ts";
import { getSimWorkerUrl } from "../../simWorkerUrl.ts";
import { getGameResult, type GameSimTeamInput } from "./getGameResult.ts";
import type { SimGameRequest, SimWorkerResponse } from "./gameSimMessages.ts";
import {
	gameSimWorkerCount,
	runGameSlots,
	type ParallelGameInput,
} from "./simDayGames.ts";

export class GameSimPoolUnavailable extends Error {
	constructor(message: string) {
		super(message);
		this.name = "GameSimPoolUnavailable";
	}
}

type Pending = {
	resolve: (result: unknown) => void;
	reject: (error: Error) => void;
};

const errorMessage = (error: unknown) => {
	return error instanceof Error ? error.message : String(error);
};

class SimClient {
	private readonly worker: Worker;
	private readonly pending = new Map<number, Pending>();
	private initWaiter: Pending | undefined;
	private nextRequestId = 1;
	private failed = false;

	constructor(url: URL) {
		this.worker = new Worker(url, { type: "module" });
		this.worker.addEventListener("message", (event) => {
			this.onMessage(event.data as SimWorkerResponse);
		});
		this.worker.addEventListener("error", (event) => {
			this.fail(new Error(event.message || "Sim worker failed"));
		});
	}

	init(gameAttributes: Record<string, unknown>) {
		return new Promise<void>((resolve, reject) => {
			this.initWaiter = { resolve: () => resolve(), reject };
			try {
				this.worker.postMessage({ type: "init", gameAttributes });
			} catch (error) {
				this.initWaiter = undefined;
				reject(
					new GameSimPoolUnavailable(
						`Could not start a sim worker: ${errorMessage(error)}`,
					),
				);
			}
		});
	}

	run(request: Omit<SimGameRequest, "requestId">) {
		const requestId = this.nextRequestId;
		this.nextRequestId += 1;
		return new Promise<unknown>((resolve, reject) => {
			this.pending.set(requestId, { resolve, reject });
			try {
				this.worker.postMessage({ type: "game", requestId, ...request });
			} catch (error) {
				this.pending.delete(requestId);
				reject(error instanceof Error ? error : new Error(errorMessage(error)));
			}
		});
	}

	terminate() {
		this.worker.terminate();
	}

	private onMessage(message: SimWorkerResponse) {
		if (message.type === "ready") {
			this.initWaiter?.resolve(undefined);
			this.initWaiter = undefined;
			return;
		}
		if (message.type === "initError") {
			this.initWaiter?.reject(new GameSimPoolUnavailable(message.message));
			this.initWaiter = undefined;
			return;
		}
		const pending = this.pending.get(message.requestId);
		if (!pending) {
			return;
		}
		this.pending.delete(message.requestId);
		if (message.type === "result") {
			pending.resolve(message.result);
			return;
		}
		pending.reject(new Error(message.message));
	}

	private fail(error: Error) {
		if (this.failed) {
			return;
		}
		this.failed = true;
		const initWaiter = this.initWaiter;
		this.initWaiter = undefined;
		initWaiter?.reject(error);
		for (const pending of this.pending.values()) {
			pending.reject(error);
		}
		this.pending.clear();
	}
}

let clients: SimClient[] | undefined;
let poolDisabled = false;

const disablePool = (error: unknown) => {
	if (!poolDisabled) {
		console.error(
			"Game sim workers are unavailable; later days will simulate on the main worker.",
			error,
		);
	}
	poolDisabled = true;
	const existing = clients;
	clients = undefined;
	if (existing) {
		for (const client of existing) {
			client.terminate();
		}
	}
};

const ensurePool = async (
	count: number,
	gameAttributes: Record<string, unknown>,
) => {
	if (poolDisabled) {
		throw new GameSimPoolUnavailable("Sim workers are disabled");
	}
	if (typeof Worker !== "function") {
		// Node tests and other non-browser hosts have no Worker. Stay quiet and
		// use the in-process loop. A Worker that exists and then fails still logs.
		poolDisabled = true;
		throw new GameSimPoolUnavailable("Worker is not available");
	}

	let url: URL;
	try {
		url = getSimWorkerUrl();
	} catch (error) {
		disablePool(error);
		throw new GameSimPoolUnavailable(errorMessage(error));
	}

	if (!clients) {
		clients = [];
	}

	const newcomers: SimClient[] = [];
	try {
		for (let i = clients.length; i < count; i += 1) {
			newcomers.push(new SimClient(url));
		}
		await Promise.all(newcomers.map((client) => client.init(gameAttributes)));
		clients.push(...newcomers);
		await Promise.all(
			clients
				.slice(0, clients.length - newcomers.length)
				.map((client) => client.init(gameAttributes)),
		);
	} catch (error) {
		for (const client of newcomers) {
			client.terminate();
		}
		disablePool(error);
		if (error instanceof GameSimPoolUnavailable) {
			throw error;
		}
		throw new GameSimPoolUnavailable(errorMessage(error));
	}

	return clients;
};

const teamsForGame = (
	game: ParallelGameInput,
	teamsByTid: Readonly<Record<number, unknown>>,
): [GameSimTeamInput, GameSimTeamInput] => {
	const home = teamsByTid[game.homeTid];
	const away = teamsByTid[game.awayTid];
	if (home === undefined || away === undefined) {
		throw new Error(`Missing roster for game ${game.gid}`);
	}
	return [home, away] as [GameSimTeamInput, GameSimTeamInput];
};

const yieldToEventLoop = () => {
	return new Promise<void>((resolve) => {
		setTimeout(resolve, 0);
	});
};

// Runs independent games on the sim-worker pool plus one game at a time on this worker.
// Throws GameSimPoolUnavailable before any game starts when the pool cannot be used.
// A failure after that fails the day and turns the pool off for later days.
export const simulateGamesInPool = async (
	games: readonly ParallelGameInput[],
	teamsByTid: Readonly<Record<number, unknown>>,
): Promise<unknown[]> => {
	const hardwareConcurrency = globalThis.navigator?.hardwareConcurrency ?? 2;
	const workerCount = gameSimWorkerCount(games.length, hardwareConcurrency);
	const gameAttributes = snapshotGameAttributes();
	const pool = await ensurePool(workerCount, gameAttributes);

	const runLocal = async (game: ParallelGameInput) => {
		const result = getGameResult({
			gid: game.gid,
			day: game.day,
			teams: teamsForGame(game, teamsByTid),
			doPlayByPlay: game.doPlayByPlay,
			homeCourtFactor: game.homeCourtFactor,
			neutralSite: game.neutralSite,
		});
		await yieldToEventLoop();
		return result;
	};

	const slots = [
		...pool.map((client) => {
			return (game: ParallelGameInput) => {
				const teams = teamsForGame(game, teamsByTid);
				return client.run({
					gid: game.gid,
					day: game.day,
					teams,
					doPlayByPlay: game.doPlayByPlay,
					homeCourtFactor: game.homeCourtFactor,
					neutralSite: game.neutralSite,
				});
			};
		}),
		runLocal,
	];

	try {
		return await runGameSlots(games, slots);
	} catch (error) {
		disablePool(error);
		throw error;
	}
};
