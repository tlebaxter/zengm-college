import { league } from "../core/index.ts";
import { beforeLeague } from "./beforeView.ts";
import { g } from "./index.ts";
import type { Conditions } from "../../common/types.ts";

const runOnLeague = async <T>(
	lid: number,
	fn: () => Promise<T>,
	conditions: Conditions = {},
): Promise<T> => {
	const previousLid = g.get("lid");

	if (previousLid === lid) {
		return fn();
	}

	if (previousLid !== undefined) {
		await league.close(true);
	}

	// Temporary DB switch only — do not rewrite the URL or UI lid (that loops /l/1 ↔ /l/2).
	await beforeLeague(lid, conditions, { skipHeartbeat: true, skipUI: true });

	try {
		return await fn();
	} finally {
		if (previousLid !== undefined && previousLid !== lid) {
			await league.close(true);
			await beforeLeague(previousLid, conditions, {
				skipHeartbeat: true,
				skipUI: true,
			});
		}
	}
};

export default runOnLeague;
