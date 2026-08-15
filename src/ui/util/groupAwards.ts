import { bySport } from "../../common/sportFunctions.ts";
import type { Player } from "../../common/types.ts";
import { helpers } from "./helpers.ts";

const awardsOrder = [
	"Inducted into the Hall of Fame",
	"Most Valuable Player",
	"Heisman Trophy",
	"Naismith Trophy",
	"Golden Spikes Award",
	"Hobey Baker Award",
	"Won Championship",
	"Finals MVP",
	"Tournament Most Outstanding Player",
	"Semifinals MVP",
	"Regional Most Outstanding Player",
	"Offensive Player of the Year",
	"Maxwell Award",
	"Protector of the Year",
	"Outland Trophy",
	"Defensive Player of the Year",
	"Bronko Nagurski Trophy",
	"Naismith Defensive Player of the Year",
	"Goalie of the Year",
	"Sixth Man of the Year",
	"Most Improved Player",
	"Rookie of the Year",
	"Freshman of the Year",
	"Offensive Rookie of the Year",
	"Freshman Offensive Player of the Year",
	"Defensive Rookie of the Year",
	"Freshman Defensive Player of the Year",
	"First Team All-League",
	"Second Team All-League",
	"Third Team All-League",
	"First Team All-American",
	"Second Team All-American",
	"Third Team All-American",
	"All-Conference",
	"First Team All-Defensive",
	"Second Team All-Defensive",
	"Third Team All-Defensive",
	"All-Defensive All-American",
	"First Team All-Defensive All-American",
	"Second Team All-Defensive All-American",
	"Third Team All-Defensive All-American",
	"All-Rookie Team",
	"All-Freshman Team",
	"Freshman All-American Team",
	"All-Star MVP",
	"All-Star",
	"Senior Bowl MVP",
	"Senior Bowl",
	"Slam Dunk Contest Winner",
	"College Slam Dunk Champion",
	"Three-Point Contest Winner",
	"College Three-Point Champion",
	...bySport({
		baseball: [
			"League HR Leader",
			"League RBI Leader",
			"League Runs Leader",
			"League Stolen Bases Leader",
			"League Walks Leader",
			"League Wins Leader",
			"League Strikeouts Leader",
			"League WAR Leader",
		],
		basketball: [
			"League Scoring Leader",
			"League Rebounding Leader",
			"League Assists Leader",
			"League Steals Leader",
			"League Blocks Leader",
		],
		football: [
			"League Passing Leader",
			"League Rushing Leader",
			"League Receiving Leader",
			"League Scrimmage Yards Leader",
		],
		hockey: [
			"League Points Leader",
			"League Goals Leader",
			"League Assists Leader",
		],
	}),
];

export const groupAwards = (awards: Player["awards"], shortNames?: boolean) => {
	const getType = (originalType: string) => {
		if (!shortNames) {
			return originalType;
		}

		let type = originalType;

		if (type === "Inducted into the Hall of Fame") {
			type = "Hall of Fame";
		} else if (type === "Most Valuable Player") {
			type = "MVP";
		} else if (type === "Heisman Trophy") {
			type = "Heisman";
		} else if (type === "Naismith Trophy") {
			type = "Naismith";
		} else if (type === "Golden Spikes Award") {
			type = "Golden Spikes";
		} else if (type === "Hobey Baker Award") {
			type = "Hobey Baker";
		} else if (type === "Won Championship") {
			type = "Champion";
		} else if (type === "Finals MVP") {
			type = "FMVP";
		} else if (type === "Tournament Most Outstanding Player") {
			type = "MOP";
		} else if (type === "Playoffs MVP") {
			type = "PMVP";
		} else if (type === "Semifinals MVP") {
			type = "SFMVP";
		} else if (type === "Regional Most Outstanding Player") {
			type = "Reg MOP";
		} else if (type === "Offensive Player of the Year") {
			type = "OPOY";
		} else if (type === "Maxwell Award") {
			type = "Maxwell";
		} else if (type === "Protector of the Year") {
			type = "POY";
		} else if (type === "Outland Trophy") {
			type = "Outland";
		} else if (type === "Defensive Player of the Year") {
			type = "DPOY";
		} else if (type === "Bronko Nagurski Trophy") {
			type = "Nagurski";
		} else if (type === "Naismith Defensive Player of the Year") {
			type = "NDPOY";
		} else if (type === "Defensive Forward of the Year") {
			type = "DFOY";
		} else if (type === "Goalie of the Year") {
			type = "GOY";
		} else if (type === "Sixth Man of the Year") {
			type = "SMOY";
		} else if (type === "Most Improved Player") {
			type = "MIP";
		} else if (type === "Rookie of the Year") {
			type = "ROY";
		} else if (type === "Freshman of the Year") {
			type = "Freshman OY";
		} else if (type === "Offensive Rookie of the Year") {
			type = "OROY";
		} else if (type === "Freshman Offensive Player of the Year") {
			type = "Fr OPOY";
		} else if (type === "Defensive Rookie of the Year") {
			type = "DROY";
		} else if (type === "Freshman Defensive Player of the Year") {
			type = "Fr DPOY";
		} else if (type === "Slam Dunk Contest Winner") {
			type = "Slam Dunk Contest";
		} else if (type === "College Slam Dunk Champion") {
			type = "College Slam Dunk";
		} else if (type === "Three-Point Contest Winner") {
			type = "Three-Point Contest";
		} else if (type === "College Three-Point Champion") {
			type = "College Three-Point";
		} else if (type.includes("All-League")) {
			type = "All-League";
		} else if (type.includes("All-American")) {
			type = "All-American";
		} else if (type.includes("All-Offensive")) {
			type = "All-Offensive";
		} else if (type.includes("All-Defensive")) {
			type = "All-Defensive";
		} else if (type.includes("All-Rookie")) {
			type = "All-Rookie";
		} else if (type.includes("All-Freshman")) {
			type = "All-Freshman";
		} else if (type.includes("Freshman All-American")) {
			type = "Freshman All-American";
		} else if (
			/^(First|Second|Third) Team All-/.test(type) &&
			!type.includes("All-American") &&
			!type.includes("All-League") &&
			!type.includes("All-Defensive") &&
			!type.includes("All-Rookie") &&
			!type.includes("All-Freshman")
		) {
			type = "All-Conference";
		} else if (type.endsWith("Leader")) {
			type = type.replace("League ", "");
		}

		return type;
	};

	// Don't return First Team All-League when the group represents all All-League awards
	const getLong = (type: string, originalType: string) => {
		if (type.startsWith("All-") || type.includes("All-American")) {
			return type;
		}

		return originalType;
	};

	const seen = new Set();
	const awardsGrouped = [];
	const awardsGroupedTemp = Object.groupBy(awards, (award) =>
		getType(award.type),
	);

	for (const originalType of awardsOrder) {
		const type = getType(originalType);
		const long = getLong(type, originalType);

		if (awardsGroupedTemp[type] && !seen.has(type)) {
			awardsGrouped.push({
				type,
				long,
				count: awardsGroupedTemp[type].length,
				seasons: helpers.yearRanges(
					awardsGroupedTemp[type].map((a) => a.season),
				),
			});
			seen.add(type);
		}
	}

	// Handle non-default awards, just for fun if someone wants to add more
	for (const originalType of Object.keys(awardsGroupedTemp).sort()) {
		const type = getType(originalType);
		if (!seen.has(type)) {
			awardsGrouped.push({
				type,
				long: originalType,
				count: awardsGroupedTemp[type]!.length,
				seasons: helpers.yearRanges(
					awardsGroupedTemp[type]!.map((a) => a.season),
				),
			});
			seen.add(type);
		}
	}

	return awardsGrouped;
};
