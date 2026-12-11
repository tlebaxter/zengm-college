export type GameAttributesSnapshot = Record<string, unknown>;

export type SimGameRequest = {
	requestId: number;
	gid: number;
	day: number | undefined;
	teams: [unknown, unknown];
	doPlayByPlay: boolean;
	homeCourtFactor: number;
	neutralSite: boolean;
};

export type SimWorkerRequest =
	| { type: "init"; gameAttributes: GameAttributesSnapshot }
	| ({ type: "game" } & SimGameRequest);

export type SimWorkerResponse =
	| { type: "ready" }
	| { type: "initError"; message: string }
	| { type: "result"; requestId: number; result: unknown }
	| { type: "error"; requestId: number; message: string };
