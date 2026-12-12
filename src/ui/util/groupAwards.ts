import { displayConferenceFreshmanAwardName } from "../../common/awardDisplayNames.ts";
import {
	formatPlayerAwardName,
	leaderAwardCategories,
} from "../../common/awards.ts";
import type { PlayerAwardSimple } from "../../common/types.ts";
import { orderBy } from "../../common/utils.ts";
import type { PlayerAwardBuiltInWithPrefix } from "../../worker/views/player.ts";
import { helpers } from "./helpers.ts";

// These are "awards" not stored in awards table to show before/after normal awards
const awardsStart = ["Inducted into the Hall of Fame", "Won Championship"];
const awardsEnd = [
	"All-Star MVP",
	"All-Star",
	"Senior Bowl MVP",
	"Senior Bowl",
	"Slam Dunk Contest Winner",
	"College Slam Dunk Champion",
	"Three-Point Contest Winner",
	"College Three-Point Champion",
	...leaderAwardCategories.map((x) => x.name),
];

const formatNameLong = (
	award: Omit<PlayerAwardSimple, "season"> | PlayerAwardBuiltInWithPrefix,
	hideTeamName: boolean,
) => {
	return formatPlayerAwardName(award, {
		groupPrefix: award.type === undefined ? award.groupPrefix : undefined,
		hideTeamName,
	});
};

const getName = (
	award: Omit<PlayerAwardSimple, "season"> | PlayerAwardBuiltInWithPrefix,
	short: boolean | undefined,
) => {
	if (!short || award.subdivision) {
		return formatNameLong(award, false);
	}

	if (award.type === undefined) {
		const name = displayConferenceFreshmanAwardName(award.name);
		return name.length <= 15 ? name : award.shortName;
	}

	let type = award.type;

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
	} else if (type === "Walter Payton Award") {
		type = "Payton";
	} else if (type === "Jerry Rice Award") {
		type = "Rice";
	} else if (type === "Protector of the Year") {
		type = "POY";
	} else if (type === "Outland Trophy") {
		type = "Outland";
	} else if (type === "Defensive Player of the Year") {
		type = "DPOY";
	} else if (type === "Bronko Nagurski Trophy") {
		type = "Nagurski";
	} else if (type === "Buck Buchanan Award") {
		type = "Buchanan";
	} else if (type === "Davey O'Brien Award") {
		type = "O'Brien";
	} else if (type === "Doak Walker Award") {
		type = "Walker";
	} else if (type === "Fred Biletnikoff Award") {
		type = "Biletnikoff";
	} else if (type === "John Mackey Award") {
		type = "Mackey";
	} else if (type === "Dick Butkus Award") {
		type = "Butkus";
	} else if (type === "Jim Thorpe Award") {
		type = "Thorpe";
	} else if (type === "Lou Groza Award") {
		type = "Groza";
	} else if (type === "Ray Guy Award") {
		type = "Guy";
	} else if (type === "Jet Award") {
		type = "Jet";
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
		type.startsWith("All-Conference") ||
		(type.startsWith("All-") && type.includes("All-Conference"))
	) {
		type = "All-Conference";
	} else if (type.endsWith("Leader")) {
		type = type.replace("League ", "");
	}

	return type;
};

// Don't return First Team All-League when the group represents all All-League awards
const getLongWithoutTeamNumber = (type: string, originalType: string) => {
	if (type.startsWith("All-")) {
		return type;
	}

	return originalType;
};

export const groupAwards = (
	awards: (PlayerAwardSimple | PlayerAwardBuiltInWithPrefix)[],
	shortNames?: boolean,
) => {
	type AwardGroup = {
		type: string;
		long: string;
		count: number;
		seasons: Record<string, number[]>;
		averageIndex?: number;
	};

	const awardsGroupedByType = new Map<string, AwardGroup>();
	const awardsGrouped: AwardGroup[] = [];
	const awardsGroupedTemp = Object.groupBy(
		awards.filter((award) => {
			if (
				award.type === undefined &&
				award.numTeams === undefined &&
				award.rank > 1
			) {
				// Non-1st finish for individual award
				return false;
			}
			return true;
		}),
		(award) => getName(award, shortNames),
	);

	const processFakeAwards = (names: string[]) => {
		for (const originalType of names) {
			const type = getName({ type: originalType }, shortNames);
			const long = getLongWithoutTeamNumber(type, originalType);

			if (awardsGroupedTemp[type] && !awardsGroupedByType.has(type)) {
				const awardGroup: AwardGroup = {
					type,
					long,
					count: awardsGroupedTemp[type].length,
					seasons: {
						[long]: awardsGroupedTemp[type].map((a) => a.season),
					},
				};
				awardsGrouped.push(awardGroup);
				awardsGroupedByType.set(type, awardGroup);
			}
		}
	};

	processFakeAwards(awardsStart);

	// Any entry with a "real" award handle here
	const realAwardsGrouped: AwardGroup[] = [];
	for (const [type, awardsTemp] of Object.entries(awardsGroupedTemp)) {
		const awards = awardsTemp!;
		const awardsReal = awards.filter((award) => award.type === undefined);
		if (!awardsGroupedByType.has(type) && awardsReal[0]) {
			const averageIndex =
				Math.sumPrecise(awardsReal.map((award) => award.index)) /
				awardsReal.length;

			const seasons: Record<string, number[]> = {};
			for (const award of awardsReal) {
				// type is already formatNameLong output if !shortNames
				const name = formatNameLong(award, true);

				seasons[name] ??= [];
				seasons[name].push(award.season);
			}

			const awardGroup: AwardGroup = {
				type,
				long: displayConferenceFreshmanAwardName(awardsReal[0].name),
				count: awardsReal.length,
				seasons,
				averageIndex,
			};
			realAwardsGrouped.push(awardGroup);
			awardsGroupedByType.set(type, awardGroup);
		}
	}

	// Sort real awards based on average index
	awardsGrouped.push(
		...orderBy(realAwardsGrouped, ["averageIndex", "type"], ["asc", "asc"]),
	);

	processFakeAwards(awardsEnd);

	// Handle non-default awards, just for fun if someone wants to add more
	for (const [type, awardsTemp] of Object.entries(awardsGroupedTemp)) {
		const awards = awardsTemp!.filter((award) => award.type !== undefined);
		if (awards.length === 0) {
			continue;
		}

		const awardGroup = awardsGroupedByType.get(type);

		if (!awardGroup) {
			const long = getLongWithoutTeamNumber(type, type);
			if (awardsStart.includes(long) || awardsEnd.includes(long)) {
				// Already handled above
				continue;
			}

			const awardGroup: AwardGroup = {
				type,
				long,
				count: awards.length,
				seasons: {
					[long]: awards.map((a) => a.season),
				},
			};
			awardsGrouped.push(awardGroup);
			awardsGroupedByType.set(type, awardGroup);
		} else {
			const long = awardGroup.long;
			if (awardsStart.includes(long) || awardsEnd.includes(long)) {
				// Already handled above
				continue;
			}

			awardGroup.seasons[long] ??= [];
			awardGroup.count += awards.length;
			awardGroup.seasons[long].push(...awards.map((a) => a.season));
		}
	}

	return awardsGrouped.map((awardGroup) => {
		const seasons: Record<string, string[]> = {};
		for (const [name, awardSeasons] of Object.entries(awardGroup.seasons)) {
			seasons[name] = helpers.yearRanges(awardSeasons);
		}

		return {
			...awardGroup,
			seasons,
		};
	});
};
