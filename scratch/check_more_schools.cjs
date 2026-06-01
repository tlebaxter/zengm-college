const fs = require("fs");

const jsonData = JSON.parse(
	fs.readFileSync(
		"/home/trevan/Documents/personal_projects/zengm/sideline-nil-rankings.json",
		"utf8",
	),
);
const schools = jsonData.data.map((s) => s.school);

const searchTerms = [
	"pine",
	"commerce",
	"martin",
	"francis",
	"st.",
	"saint",
	"dayton",
	"duquesne",
	"wagner",
	"liu",
	"mercyhurst",
	"stonehill",
	"presbyterian",
	"morehead",
	"lehigh",
	"colgate",
];

searchTerms.forEach((term) => {
	const matches = schools.filter((s) => s.toLowerCase().includes(term));
	console.log(`Schools containing "${term}":`, matches);
});
