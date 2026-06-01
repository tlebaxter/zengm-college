const fs = require("fs");

const jsonData = JSON.parse(
	fs.readFileSync(
		"/home/trevan/Documents/personal_projects/zengm/sideline-nil-rankings.json",
		"utf8",
	),
);
const schools = jsonData.data.map((s) => s.school);

console.log("JSON School count:", schools.length);
console.log("Does JSON contain Cornell?", schools.includes("Cornell"));
console.log("Does JSON contain Columbia?", schools.includes("Columbia"));
console.log("Does JSON contain Georgetown?", schools.includes("Georgetown"));
console.log("Does JSON contain Butler?", schools.includes("Butler"));
console.log("Does JSON contain Lehigh?", schools.includes("Lehigh"));
console.log("Does JSON contain Colgate?", schools.includes("Colgate"));
console.log("Does JSON contain Tulsa?", schools.includes("Tulsa"));

// Let's print schools that start with 'C' or 'T' to see
console.log(
	"Schools starting with T:",
	schools.filter((s) => s.startsWith("T")),
);
console.log(
	"Schools starting with C:",
	schools.filter((s) => s.startsWith("C")),
);
console.log(
	"Schools starting with G:",
	schools.filter((s) => s.startsWith("G")),
);
