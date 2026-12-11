import {
	getGameResult,
	type GameSimTeamInput,
} from "./core/game/getGameResult.ts";
import type {
	SimWorkerRequest,
	SimWorkerResponse,
} from "./core/game/gameSimMessages.ts";
import { installGameAttributes } from "./util/g.ts";

const scope = globalThis as unknown as {
	onmessage: ((event: MessageEvent<SimWorkerRequest>) => void) | null;
	postMessage: (message: SimWorkerResponse) => void;
};

const errorMessage = (error: unknown) => {
	return error instanceof Error ? error.message : String(error);
};

scope.onmessage = (event) => {
	const message = event.data;
	if (message.type === "init") {
		try {
			installGameAttributes(message.gameAttributes);
			scope.postMessage({ type: "ready" });
		} catch (error) {
			scope.postMessage({ type: "initError", message: errorMessage(error) });
		}
		return;
	}

	try {
		const result = getGameResult({
			gid: message.gid,
			day: message.day,
			teams: message.teams as [GameSimTeamInput, GameSimTeamInput],
			doPlayByPlay: message.doPlayByPlay,
			homeCourtFactor: message.homeCourtFactor,
			neutralSite: message.neutralSite,
		});
		scope.postMessage({ type: "result", requestId: message.requestId, result });
	} catch (error) {
		scope.postMessage({
			type: "error",
			requestId: message.requestId,
			message: errorMessage(error),
		});
	}
};
