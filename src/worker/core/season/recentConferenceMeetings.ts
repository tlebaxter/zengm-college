import { idb } from "../../db/index.ts";

// Pair key to the most recent regular season those two schools played.
// The current season is excluded: its head-to-head row is created after the
// schedule, and it has no results yet.
export const loadRecentConferenceMeetings = async (season: number) => {
	const meetings = new Map<string, number>();
	for (let past = season - 3; past < season; past++) {
		if (past < 0) {
			continue;
		}
		const row = await idb.merged.headToHeads.get(past);
		if (!row) {
			continue;
		}
		for (const [leftText, opponents] of Object.entries(row.regularSeason)) {
			for (const rightText of Object.keys(opponents)) {
				const left = Number(leftText);
				const right = Number(rightText);
				if (!Number.isInteger(left) || !Number.isInteger(right)) {
					continue;
				}
				const key = left < right ? `${left}-${right}` : `${right}-${left}`;
				const previous = meetings.get(key);
				if (previous === undefined || past > previous) {
					meetings.set(key, past);
				}
			}
		}
	}
	return meetings;
};
