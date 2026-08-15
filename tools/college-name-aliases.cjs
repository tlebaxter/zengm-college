const COLLEGE_SCHOOL_NAME_ALIASES = {
	USF: "South Florida",
	ULM: "Louisiana-Monroe",
	"Miami (Ohio)": "Miami (OH)",
	WKU: "Western Kentucky",
	"Florida International": "FIU",
};

const COLLEGE_SKIP_SCHOOLS = new Set(["Merrimack", "Bentley"]);

const resolveCollegeRegion = (name) =>
	COLLEGE_SCHOOL_NAME_ALIASES[name] ?? name;

const slugifyCollegeName = (name) =>
	name
		.toLowerCase()
		.replaceAll("&", "")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");

const slugifyConferenceLogoFilename = (filename) =>
	`${filename
		.replace(/\.png$/i, "")
		.toLowerCase()
		.replaceAll("_", "-")
		.replace(/[^a-z0-9-]+/g, "-")
		.replace(/^-|-$/g, "")}.png`;

const COLLEGIATE_CONFERENCE_LOGO_FILES = {
	SEC: "Southeastern_Conference.png",
	"Big Ten": "Big_Ten.png",
	ACC: "Atlantic_Coast_Conference.png",
	"Big 12": "Big_12.png",
	"Mountain West": "Mountain_West.png",
	"Pac-12": "Pac-12.png",
	American: "American_Athletic.png",
	"C-USA": "Conference_USA.png",
	MAC: "Mid-American_Conference.png",
	"Sun Belt": "Sun_Belt.png",
};

const parseCollegeTeams = (fileContent) => {
	const teamRegex =
		/\{\s*tid:\s*(\d+),\s*cid:\s*(\d+),\s*did:\s*\d+,\s*region:\s*"([^"]+)",\s*name:\s*"([^"]+)",\s*abbrev:\s*"([^"]+)"[^}]+collegiateTier:\s*"([^"]+)"/g;
	const teams = [];
	let match;
	while ((match = teamRegex.exec(fileContent)) !== null) {
		teams.push({
			tid: Number.parseInt(match[1], 10),
			cid: Number.parseInt(match[2], 10),
			region: match[3],
			name: match[4],
			abbrev: match[5],
			collegiateTier: match[6],
		});
	}
	return teams;
};

module.exports = {
	COLLEGE_SCHOOL_NAME_ALIASES,
	COLLEGE_SKIP_SCHOOLS,
	COLLEGIATE_CONFERENCE_LOGO_FILES,
	parseCollegeTeams,
	resolveCollegeRegion,
	slugifyCollegeName,
	slugifyConferenceLogoFilename,
};
