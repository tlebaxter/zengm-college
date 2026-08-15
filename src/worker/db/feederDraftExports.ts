import type { FeederDraftExport } from "../../common/types.ts";
import { idb } from "./index.ts";

export const getFeederDraftExport = async (
	collegeLid: number,
	season: number,
): Promise<FeederDraftExport | undefined> => {
	const tx = await idb.meta.transaction("feederDraftExports");
	const index = tx.store.index("collegeLid, season");
	return index.get([collegeLid, season]);
};

export const appendToFeederDraftExport = async (
	collegeLid: number,
	proLid: number,
	season: number,
	newPlayers: FeederDraftExport["players"],
): Promise<FeederDraftExport> => {
	const existing = await getFeederDraftExport(collegeLid, season);
	if (existing && existing.status === "pending") {
		existing.players.push(...newPlayers);
		await updateFeederDraftExport(existing);
		return existing;
	}

	const exportRow: Omit<FeederDraftExport, "id"> = {
		collegeLid,
		players: newPlayers,
		proLid,
		season,
		status: "pending",
	};
	const id = await putFeederDraftExport(exportRow);
	return { ...exportRow, id };
};

export const putFeederDraftExport = async (
	exportRow: Omit<FeederDraftExport, "id"> & { id?: number },
): Promise<number> => {
	const tx = await idb.meta.transaction("feederDraftExports", "readwrite");
	const id = await tx.store.put(exportRow);
	await tx.done;
	return id as number;
};

export const updateFeederDraftExport = async (exportRow: FeederDraftExport) => {
	const tx = await idb.meta.transaction("feederDraftExports", "readwrite");
	await tx.store.put(exportRow);
	await tx.done;
};
