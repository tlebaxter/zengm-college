const fs = require("fs");

const jsonData = JSON.parse(
	fs.readFileSync(
		"/home/trevan/Documents/personal_projects/zengm/sideline-nil-rankings.json",
		"utf8",
	),
);

const sportsSet = new Set();
jsonData.data.forEach((school) => {
	if (school.sports) {
		school.sports.forEach((sp) => {
			sportsSet.add(sp.sport);
		});
	}
});

console.log("All sports in JSON:", Array.from(sportsSet));
