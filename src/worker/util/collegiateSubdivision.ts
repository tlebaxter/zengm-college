import {
	honorsSplitBySubdivision,
	teamSubdivision,
	type CollegiateSubdivision,
} from "../../common/collegiateSubdivision.ts";
import { idb } from "../db/index.ts";
import g from "./g.ts";

export const getHonorsSplit = () =>
	honorsSplitBySubdivision({
		collegiateMode: g.get("collegiateMode"),
		collegiateIncludeFcs: g.get("collegiateIncludeFcs"),
	});

export const loadSubdivisionByTid = async () => {
	if (!getHonorsSplit()) {
		return undefined;
	}

	const teams = await idb.cache.teams.getAll();
	return new Map<number, CollegiateSubdivision>(
		teams.map((team) => [team.tid, teamSubdivision(team)]),
	);
};

export const subdivisionForUser = (
	byTid: ReadonlyMap<number, CollegiateSubdivision> | undefined,
) => {
	if (!byTid) {
		return undefined;
	}
	return byTid.get(g.get("userTid")) ?? "fbs";
};
