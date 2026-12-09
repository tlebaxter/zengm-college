export const getExhibitionGameName = (collegiateMode?: boolean) =>
	collegiateMode ? "Senior Bowl" : "All-Star Game";

export const getExhibitionAwardType = (collegiateMode?: boolean) =>
	collegiateMode ? "Senior Bowl" : "All-Star";

export const getExhibitionMvpAwardType = (collegiateMode?: boolean) =>
	collegiateMode ? "Senior Bowl MVP" : "All-Star MVP";

export const getExhibitionTeamNamesDefault = (
	collegiateMode?: boolean,
): [string, string] =>
	collegiateMode ? ["East", "West"] : ["All-Stars 1", "All-Stars 2"];

// Box scores and compact scoreboards use this short label. East/West become EAST/WEST.
export const getExhibitionTeamAbbrev = (teamName: string) =>
	teamName.slice(0, 4).toUpperCase();

export type ExhibitionSide = "east" | "west";

export type SchoolLongitude = {
	tid: number;
	lon: number | undefined;
};

// East is the half at or east of the median campus longitude. A school with no
// longitude joins whichever side currently has fewer schools. A tie goes East.
export const splitSchoolsEastWest = (
	schools: readonly SchoolLongitude[],
): Map<number, ExhibitionSide> | undefined => {
	const knownLongitudes = schools
		.flatMap((school) => (school.lon === undefined ? [] : [school.lon]))
		.toSorted((a, b) => a - b);
	if (knownLongitudes.length === 0) {
		return undefined;
	}

	const mid = Math.floor(knownLongitudes.length / 2);
	const median =
		knownLongitudes.length % 2 === 1
			? knownLongitudes[mid]!
			: (knownLongitudes[mid - 1]! + knownLongitudes[mid]!) / 2;

	const sides = new Map<number, ExhibitionSide>();
	let eastCount = 0;
	let westCount = 0;
	const unknownTids: number[] = [];

	for (const school of schools) {
		if (school.lon === undefined) {
			unknownTids.push(school.tid);
			continue;
		}

		const side: ExhibitionSide = school.lon >= median ? "east" : "west";
		sides.set(school.tid, side);
		if (side === "east") {
			eastCount += 1;
		} else {
			westCount += 1;
		}
	}

	for (const tid of unknownTids) {
		const side: ExhibitionSide = westCount < eastCount ? "west" : "east";
		sides.set(tid, side);
		if (side === "east") {
			eastCount += 1;
		} else {
			westCount += 1;
		}
	}

	return sides;
};

export const isExhibitionGameTids = (homeTid: number, awayTid: number) =>
	homeTid === -1 && awayTid === -2;
