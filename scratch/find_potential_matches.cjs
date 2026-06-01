const fs = require("fs");

const jsonData = JSON.parse(
	fs.readFileSync(
		"/home/trevan/Documents/personal_projects/zengm/sideline-nil-rankings.json",
		"utf8",
	),
);
const sidelineSchools = jsonData.data;

const unmatchedRegions = [
	"Tulsa",
	"Louisiana-Monroe",
	"Elon",
	"Cornell",
	"Columbia",
	"ETSU",
	"TAMU-Commerce",
	"UAPB",
	"MVSU",
	"Colgate",
	"Lehigh",
	"Georgetown",
	"Butler",
	"Marist",
	"Presbyterian",
	"Morehead State",
	"Dayton",
	"Duquesne",
	"Central Connecticut",
	"Wagner",
	"LIU",
	"Saint Francis",
	"Mercyhurst",
	"Stonehill",
	"SEMO",
	"UT Martin",
	"SC State",
];

unmatchedRegions.forEach((region) => {
	console.log(`Potential matches in JSON for "${region}":`);
	const regionLower = region.toLowerCase();

	// Find any school name that has a substring or shared words
	const matches = [];
	sidelineSchools.forEach((s) => {
		const schoolLower = s.school.toLowerCase();

		// Match if any part of the region name is in the school name or vice versa
		let score = 0;
		if (
			schoolLower.includes(regionLower) ||
			regionLower.includes(schoolLower)
		) {
			score += 10;
		}

		// Word matches
		const regionWords = regionLower.split(/[\s-]+/);
		const schoolWords = schoolLower.split(/[\s-]+/);
		regionWords.forEach((w) => {
			if (w.length > 2 && schoolWords.includes(w)) {
				score += 5;
			}
		});

		// Abbreviation matches (e.g., ETSU -> East Tennessee State)
		if (region === "ETSU" && schoolLower.includes("east tennessee"))
			score += 20;
		if (region === "UAPB" && schoolLower.includes("arkansas-pine")) score += 20;
		if (region === "MVSU" && schoolLower.includes("mississippi valley"))
			score += 20;
		if (region === "LIU" && schoolLower.includes("long island")) score += 20;
		if (region === "SEMO" && schoolLower.includes("southeast missouri"))
			score += 20;
		if (region === "SC State" && schoolLower.includes("south carolina state"))
			score += 20;

		if (score > 0) {
			matches.push({ school: s.school, score });
		}
	});

	matches.sort((a, b) => b.score - a.score);
	if (matches.length > 0) {
		matches
			.slice(0, 3)
			.forEach((m) => console.log(`  - ${m.school} (score: ${m.score})`));
	} else {
		console.log(`  - None found`);
	}
	console.log();
});
