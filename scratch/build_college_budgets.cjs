const fs = require("fs");

// 1. Load ZenGM collegiate default data to get all team region names
const fileContent = fs.readFileSync(
	"/home/trevan/Documents/personal_projects/zengm/src/common/collegeDefaultData.ts",
	"utf8",
);

const teamRegex =
	/\{\s*tid:\s*(\d+),\s*cid:\s*(\d+),\s*did:\s*\d+,\s*region:\s*"([^"]+)",\s*name:\s*"([^"]+)",\s*abbrev:\s*"([^"]+)"[^}]+collegiateTier:\s*"([^"]+)"/g;
let match;
const zengmTeams = [];
while ((match = teamRegex.exec(fileContent)) !== null) {
	zengmTeams.push({
		tid: parseInt(match[1]),
		cid: parseInt(match[2]),
		region: match[3],
		name: match[4],
		abbrev: match[5],
		collegiateTier: match[6],
	});
}

console.log(`Found ${zengmTeams.length} ZenGM teams.`);

// 2. Load sideline JSON
const jsonData = JSON.parse(
	fs.readFileSync(
		"/home/trevan/Documents/personal_projects/zengm/sideline-nil-rankings.json",
		"utf8",
	),
);
const sidelineSchools = jsonData.data;

// 3. Define manual overrides for fuzzy matching
const overrides = {
	"Louisiana-Monroe": "Louisiana Monroe",
	ETSU: "East Tennessee State",
	MVSU: "Mississippi Valley State",
	"SC State": "South Carolina State",
	SEMO: "SE Missouri State",
	UMass: "Massachusetts",
};

const tierFallbacks = {
	P4: 20,
	G6: 5,
	FCS: 1,
	Ivy: 0,
};

// Create normalizer and lookup map
const normalize = (s) =>
	s
		.toLowerCase()
		.trim()
		.replace(/[^a-z0-9]/g, "");

const sidelineMap = new Map();
sidelineSchools.forEach((s) => {
	sidelineMap.set(normalize(s.school), s);
});

const getMatchedSchool = (t) => {
	// Check override
	if (overrides[t.region]) {
		const normOverride = normalize(overrides[t.region]);
		if (sidelineMap.has(normOverride)) {
			return sidelineMap.get(normOverride);
		}
	}

	// Check direct region match
	const normRegion = normalize(t.region);
	if (sidelineMap.has(normRegion)) {
		return sidelineMap.get(normRegion);
	}

	// Check fuzzy match
	for (const [key, s] of sidelineMap.entries()) {
		if (key.includes(normRegion) || normRegion.includes(key)) {
			return s;
		}
	}

	return null;
};

const extractBudget = (matchedSchool) => {
	let football = null;
	let basketball = null;
	let baseball = null;
	let hockey = null;
	const total = matchedSchool.estimatedSpend;

	if (matchedSchool.sports) {
		matchedSchool.sports.forEach((sp) => {
			if (sp.sport === "Football") football = sp.spend;
			if (sp.sport === "Men's Basketball") basketball = sp.spend;
			if (sp.sport === "Baseball") baseball = sp.spend;
			if (sp.sport === "Hockey" || sp.sport === "Ice Hockey") hockey = sp.spend;
		});
	}

	return {
		total,
		football,
		basketball,
		baseball,
		hockey,
	};
};

const matchedByRegion = new Map();
const conferenceBudgets = new Map();
for (const t of zengmTeams) {
	const matchedSchool = getMatchedSchool(t);
	if (!matchedSchool) {
		continue;
	}

	const budget = extractBudget(matchedSchool);
	matchedByRegion.set(t.region, budget);
	if (!conferenceBudgets.has(t.cid)) {
		conferenceBudgets.set(t.cid, []);
	}
	conferenceBudgets.get(t.cid).push(budget);
}

const average = (values) => {
	const valid = values.filter((value) => value !== null && value !== undefined);
	if (valid.length === 0) {
		return null;
	}

	return valid.reduce((sum, value) => sum + value, 0) / valid.length;
};

const conferenceAverages = new Map();
for (const [cid, budgets] of conferenceBudgets.entries()) {
	conferenceAverages.set(cid, {
		total: average(budgets.map((budget) => budget.total)),
		football: average(budgets.map((budget) => budget.football)),
		basketball: average(budgets.map((budget) => budget.basketball)),
		baseball: average(budgets.map((budget) => budget.baseball)),
		hockey: average(budgets.map((budget) => budget.hockey)),
	});
}

// Let's match each ZenGM team
const budgetMap = {};

zengmTeams.forEach((t) => {
	const matchedBudget = matchedByRegion.get(t.region);
	const conferenceAverage = conferenceAverages.get(t.cid);
	const fallback = tierFallbacks[t.collegiateTier] ?? tierFallbacks.G6;
	const total = matchedBudget?.total ?? conferenceAverage?.total ?? fallback;
	const football =
		matchedBudget?.football ?? conferenceAverage?.football ?? total;
	const basketball =
		matchedBudget?.basketball ?? conferenceAverage?.basketball ?? null;
	const baseball =
		matchedBudget?.baseball ?? conferenceAverage?.baseball ?? null;
	const hockey = matchedBudget?.hockey ?? conferenceAverage?.hockey ?? null;

	budgetMap[t.region] = {
		total,
		football,
		basketball,
		baseball,
		hockey,
	};
});

console.log(
	`Matched ${Object.keys(budgetMap).length} / ${zengmTeams.length} teams.`,
);

// Write Src Common College Budgets TS
let fileData = `// This file is auto-generated based on the sideline-nil-rankings.json file.
// Do not edit directly unless modifying the generator.

export interface CollegeBudget {
\ttotal: number;
\tfootball?: number | null;
\tbasketball?: number | null;
\tbaseball?: number | null;
\thockey?: number | null;
}

export const COLLEGIATE_BUDGET_MAP: Record<string, CollegeBudget> = {\n`;

for (const [region, budget] of Object.entries(budgetMap)) {
	fileData += `\t"${region}": {\n`;
	fileData += `\t\ttotal: ${budget.total},\n`;
	if (budget.football !== null)
		fileData += `\t\tfootball: ${budget.football},\n`;
	if (budget.basketball !== null)
		fileData += `\t\tbasketball: ${budget.basketball},\n`;
	if (budget.baseball !== null)
		fileData += `\t\tbaseball: ${budget.baseball},\n`;
	if (budget.hockey !== null) fileData += `\t\thockey: ${budget.hockey},\n`;
	fileData += `\t},\n`;
}

fileData += `};\n`;

fs.writeFileSync(
	"/home/trevan/Documents/personal_projects/zengm/src/common/collegeBudgets.ts",
	fileData,
	"utf8",
);
console.log("Successfully wrote src/common/collegeBudgets.ts!");
