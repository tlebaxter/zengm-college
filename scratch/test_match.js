const fs = require("fs");

// Load ZenGM collegiate default data
const fileContent = fs.readFileSync(
	"/home/trevan/Documents/personal_projects/zengm/src/common/collegeDefaultData.ts",
	"utf8",
);

// Let's parse out COLLEGIATE_TEAMS using regex or simple evaluation
// COLLEGIATE_TEAMS is defined as an array of TeamBasic:
// { tid: 0, cid: 0, did: 0, region: "Alabama", name: "Crimson Tide", abbrev: "BAMA", pop: 4.9, colors: [...], collegiateTier: "P4" }

const teamRegex =
	/\{\s*tid:\s*(\d+),\s*cid:\s*\d+,\s*did:\s*\d+,\s*region:\s*"([^"]+)",\s*name:\s*"([^"]+)",\s*abbrev:\s*"([^"]+)"[^}]+collegiateTier:\s*"([^"]+)"/g;
let match;
const zengmTeams = [];
while ((match = teamRegex.exec(fileContent)) !== null) {
	zengmTeams.push({
		tid: parseInt(match[1]),
		region: match[2],
		name: match[3],
		abbrev: match[4],
		collegiateTier: match[5],
	});
}

console.log(`Found ${zengmTeams.length} teams in collegeDefaultData.ts`);

// Load JSON data from user
const jsonData = JSON.parse(
	fs.readFileSync(
		"/home/trevan/Documents/personal_projects/zengm/sideline-nil-rankings.json",
		"utf8",
	),
);
const sidelineSchools = jsonData.data;
console.log(
	`Found ${sidelineSchools.length} schools in sideline-nil-rankings.json`,
);

// Create a lookup map for sideline schools (lowercased, normalized)
const sidelineMap = new Map();
sidelineSchools.forEach((s) => {
	sidelineMap.set(s.school.toLowerCase().trim(), s);
});

// Let's match and find unmatched teams
let matchedCount = 0;
const unmatched = [];
zengmTeams.forEach((t) => {
	const normRegion = t.region.toLowerCase().trim();
	if (sidelineMap.has(normRegion)) {
		matchedCount++;
	} else {
		// Try some manual replacements or substrings
		let found = false;
		for (const s of sidelineSchools) {
			const normSchool = s.school.toLowerCase().trim();
			if (normSchool.includes(normRegion) || normRegion.includes(normSchool)) {
				found = true;
				sidelineMap.set(normRegion, s);
				matchedCount++;
				break;
			}
		}
		if (!found) {
			unmatched.push(t);
		}
	}
});

console.log(
	`Successfully matched ${matchedCount} / ${zengmTeams.length} teams.`,
);
console.log(`Unmatched count: ${unmatched.length}`);
console.log(
	"Unmatched ZenGM teams (first 30):",
	unmatched.slice(0, 30).map((u) => `${u.region} (${u.collegiateTier})`),
);
