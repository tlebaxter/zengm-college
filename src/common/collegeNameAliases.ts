export const COLLEGE_SCHOOL_NAME_ALIASES: Record<string, string> = {
	USF: "South Florida",
	ULM: "Louisiana-Monroe",
	"Miami (Ohio)": "Miami (OH)",
	WKU: "Western Kentucky",
	"Florida International": "FIU",
};

export const COLLEGE_SKIP_SCHOOLS = new Set(["Merrimack", "Bentley"]);

export const resolveCollegeRegion = (name: string) =>
	COLLEGE_SCHOOL_NAME_ALIASES[name] ?? name;

export const slugifyCollegeName = (name: string) =>
	name
		.toLowerCase()
		.replaceAll("&", "")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");

export const COLLEGIATE_CONFERENCE_LOGOS: Record<string, string> = {
	SEC: "/img/cfb-conferences/southeastern-conference.png",
	"Big Ten": "/img/cfb-conferences/big-ten.png",
	ACC: "/img/cfb-conferences/atlantic-coast-conference.png",
	"Big 12": "/img/cfb-conferences/big-12.png",
	"Mountain West": "/img/cfb-conferences/mountain-west.png",
	"Pac-12": "/img/cfb-conferences/pac-12.png",
	American: "/img/cfb-conferences/american-athletic.png",
	"C-USA": "/img/cfb-conferences/conference-usa.png",
	MAC: "/img/cfb-conferences/mid-american-conference.png",
	"Sun Belt": "/img/cfb-conferences/sun-belt.png",
};

export const COLLEGIATE_CONFERENCE_LOGO_FILES: Record<string, string> = {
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

export type RecruitingRegion =
	| "SE"
	| "FL"
	| "TX"
	| "MIDWEST"
	| "PLAINS"
	| "PACIFIC"
	| "MOUNTAIN"
	| "NORTHEAST"
	| "CA";

export const RECRUITING_REGION_STATES: Record<
	RecruitingRegion,
	readonly string[]
> = {
	SE: ["AL", "GA", "SC", "TN", "MS", "LA", "KY", "AR", "NC", "VA"],
	FL: ["FL"],
	TX: ["TX"],
	MIDWEST: ["OH", "MI", "IN", "IL", "WI", "MN"],
	PLAINS: ["OK", "KS", "NE", "IA", "MO", "ND", "SD"],
	PACIFIC: ["WA", "OR"],
	MOUNTAIN: ["AZ", "CO", "UT", "NV", "NM", "ID", "WY", "MT"],
	NORTHEAST: [
		"PA",
		"NY",
		"NJ",
		"MD",
		"MA",
		"CT",
		"RI",
		"NH",
		"VT",
		"ME",
		"DE",
		"DC",
		"WV",
	],
	CA: ["CA"],
};

export type PipelineClass =
	| "ELITE_FACTORY"
	| "STRONG_FACTORY"
	| "PRODUCER"
	| "OCCASIONAL"
	| "LIMITED";

export const PIPELINE_GEO_FACTOR: Record<PipelineClass, number> = {
	ELITE_FACTORY: 1.35,
	STRONG_FACTORY: 1.22,
	PRODUCER: 1.12,
	OCCASIONAL: 1.04,
	LIMITED: 0.92,
};

export const isHometownInRecruitingRegion = (
	state: string | undefined,
	recruitingRegion: RecruitingRegion,
) => {
	if (state === undefined) {
		return false;
	}
	return RECRUITING_REGION_STATES[recruitingRegion].includes(state);
};
