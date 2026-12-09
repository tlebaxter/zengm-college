type StatRow = {
	playoffs?: boolean | "combined";
	[key: string]: unknown;
};

const sumStat = (stats: readonly StatRow[], key: string) => {
	let total = 0;
	for (const row of stats) {
		if (row.playoffs) {
			continue;
		}
		const value = row[key];
		if (typeof value === "number") {
			total += value;
		}
	}
	return total;
};

export const careerCountingLine = (stats: readonly StatRow[]) => {
	const parts: string[] = [];
	const add = (key: string, label: string) => {
		const value = Math.round(sumStat(stats, key));
		if (value > 0) {
			parts.push(`${value} ${label}`);
		}
	};
	add("pssYds", "pass yds");
	add("rusYds", "rush yds");
	add("recYds", "rec yds");
	add("defSk", "sacks");
	add("defInt", "INT");
	add("defTck", "tck");
	return parts.slice(0, 3).join(", ");
};

export const proAlumniDraftText = (round: number, pick: number) => {
	if (round > 0) {
		return `Round ${round}, Pick ${pick}`;
	}
	return "UDFA";
};

export const proPlayerUrl = (proLid: number, proPid: number) => {
	return `/l/${proLid}/player/${proPid}`;
};

export type ProAlumniRow = {
	collegeStatLine: string;
	name: string;
	pick: number;
	pid: number;
	proLid: number;
	proOvr?: number;
	proPid?: number;
	proStatLine: string;
	proTeam: string;
	round: number;
};
