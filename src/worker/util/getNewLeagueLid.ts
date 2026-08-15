import { idb } from "../db/index.ts";

export const getNewLeagueLid = async () => {
	const cursor = await (
		await idb.meta.transaction("leagues")
	).store.openCursor(undefined, "prev");
	if (cursor) {
		return cursor.value.lid + 1;
	}

	return 1;
};

// Both leagues of a feeder pair are created before either one is written to meta, so the pro lid has to be derived rather than looked up again
export const getFeederLidPair = (nextLid: number) => ({
	collegeLid: nextLid,
	proLid: nextLid + 1,
});
