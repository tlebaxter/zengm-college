import { idb } from "../db/index.ts";
import type { PlayerAward } from "../../common/types.ts"; // Keep in sync with Dropdown.js
import { defineView, keepType } from "../util/defineView.ts";
import { bySport } from "../../common/sportFunctions.ts";
import addFirstNameShort from "../util/addFirstNameShort.ts";
import { countBy, maxBy, range } from "../../common/utils.ts";
import type { DropdownOption } from "../../ui/hooks/useDropdownOptions.tsx";
import {
	formatPlayerAwardName,
	leaderAwardCategories,
} from "../../common/awards.ts";
import type { RouteParams } from "../../ui/router/types.ts";
import { player } from "../core/index.ts";
import type { CollegiateSubdivision } from "../../common/collegiateSubdivision.ts";
import { subdivisionLabel } from "../../common/collegiateSubdivision.ts";

const processInputs = (params: RouteParams<"awardsRecords">) => {
	return {
		awardType: params.awardType ?? "champion",
	};
};

const nonCustomAwardsList = [
	{
		label: "All-Star",
		key: "all_star",
	},
	{
		label: "All-Star MVP",
		key: "all_star_mvp",
	},
	{
		label: "Won Championship",
		key: "champion",
	},
	...bySport({
		baseball: [],
		basketball: [
			{
				label: "Slam Dunk Contest Winner",
				key: "dunk",
			},
			{
				label: "Three-Point Contest Winner",
				key: "three",
			},
		],
		football: [],
		hockey: [],
	}),
];

nonCustomAwardsList.push(
	...leaderAwardCategories.map((x) => {
		return {
			label: x.name,
			key: `${x.stat}_leader`,
		};
	}),
);

const nonCustomAwards: Record<string, string> = {};
for (const row of nonCustomAwardsList) {
	nonCustomAwards[row.key] = row.label;
}

const DELIMITER = "~";

type LocalPlayer = {
	awards: PlayerAward[];
	draft: { round: number; pick: number; year: number };
	firstName: string;
	hof: boolean;
	lastName: string;
	pid: number;
	retiredYear: number;
	ratings: {
		pos: string;
		season: number;
	}[];
	stats: {
		abbrev: string;
		season: number;
	}[];
};

const parseAwardKey = (key: string) => {
	const parts = key.split(DELIMITER);
	let subdivision: CollegiateSubdivision | undefined;
	const tail = parts.at(-1);
	if (tail === "fbs" || tail === "fcs") {
		subdivision = tail;
		parts.pop();
	}

	let rank: number | undefined;
	const maybeRank = Number.parseInt(parts.at(-1) ?? "");
	if (parts.length > 1 && !Number.isNaN(maybeRank)) {
		rank = maybeRank;
		parts.pop();
	}

	return {
		shortName: parts.join(DELIMITER),
		rank,
		subdivision,
	};
};

const awardMatchesSubdivision = (
	award: PlayerAward,
	subdivision: CollegiateSubdivision | undefined,
) =>
	subdivision === undefined
		? award.subdivision === undefined
		: award.subdivision === subdivision;

const getPlayerAwards = (p: LocalPlayer, key: string) => {
	const parsed = parseAwardKey(key);
	let filter: (award: PlayerAward) => boolean;
	if (
		nonCustomAwards[parsed.shortName] !== undefined &&
		parsed.rank === undefined
	) {
		filter = (award) =>
			award.type === nonCustomAwards[parsed.shortName] &&
			awardMatchesSubdivision(award, parsed.subdivision);
	} else if (parsed.rank !== undefined) {
		// Return all players on the Nth team only
		filter = (award) =>
			award.type === undefined &&
			award.shortName === parsed.shortName &&
			award.numTeams !== undefined &&
			award.rank === parsed.rank &&
			awardMatchesSubdivision(award, parsed.subdivision);
	} else {
		// Return all players on all teams if numTeams, otherwise return only award winner
		filter = (award) =>
			award.type === undefined &&
			award.shortName === parsed.shortName &&
			awardMatchesSubdivision(award, parsed.subdivision) &&
			(award.numTeams !== undefined ||
				(award.numTeams === undefined && award.rank === 1));
	}

	const getTeam = (season: number) => {
		return p.stats.findLast((row) => row.season === season)?.abbrev ?? "???";
	};

	const awards = p.awards.filter(filter);

	if (awards.length === 0) {
		return;
	}

	const years = awards.map((a) => {
		return {
			team: getTeam(a.season),
			season: a.season,
		};
	});
	const lastYear = Math.max(...years.map((y) => y.season));

	// Find most common pos that this player had for this type of award
	let maxPos;
	const yearsSet = new Set(years.map((row) => row.season));
	const allPos = p.ratings.filter((row) => yearsSet.has(row.season));
	if (allPos.length > 0) {
		const posCounts = Object.entries(countBy(allPos, "pos"));
		maxPos = maxBy(posCounts, 1)![0];
	}

	return {
		firstName: p.firstName,
		lastName: p.lastName,
		pid: p.pid,
		count: awards.length,
		years,
		lastYear,
		retired: p.retiredYear !== Infinity,
		hof: p.hof,
		pos: maxPos,
		draft: p.draft,
	};
};

type AwardType = {
	maxNumTeams?: number;
	name: string;
	shortName: string;
	subdivision?: CollegiateSubdivision;
};

// awardTypes is expensive to compute, so it's computed once when the page loads and then reused
const keepPrevOutput = {
	awardTypes: keepType<AwardType[]>(),
};

export default defineView({
	id: "awardsRecords",
	processInputs,
	keepPrevOutput,
	load: async ({ inputs, updateEvents, prevInputs, prevOutput }) => {
		let awardTypes: AwardType[];
		if (!prevOutput.awardTypes) {
			const awards = await idb.merged.awards.getAll();
			awards.reverse();
			awardTypes = [];

			// Number contains the number of teams
			const seenAwardTypes = new Map<string, AwardType>();

			for (const row of awards) {
				for (const award of row.awards) {
					const typeKey = award.subdivision
						? `${award.shortName}${DELIMITER}${award.subdivision}`
						: award.shortName;
					const info = seenAwardTypes.get(typeKey);
					if (!info) {
						const newInfo: AwardType = {
							name: award.name,
							shortName: award.shortName,
							subdivision: award.subdivision,
						};
						if (award.numTeams !== undefined) {
							newInfo.maxNumTeams = award.numTeams;
						}
						seenAwardTypes.set(typeKey, newInfo);
						awardTypes.push(newInfo);
					} else if (
						award.numTeams !== undefined &&
						(info.maxNumTeams === undefined ||
							award.numTeams > info.maxNumTeams)
					) {
						info.maxNumTeams = award.numTeams;
					}
				}
			}
		} else {
			awardTypes = prevOutput.awardTypes;
		}

		if (
			updateEvents.has("firstRun") ||
			inputs.awardType !== prevInputs?.awardType
		) {
			const formatOptions = {
				attrs: [
					"awards",
					"firstName",
					"lastName",
					"pid",
					"retiredYear",
					"hof",
					"draft",
				],
				ratings: ["pos", "season"],
				stats: ["abbrev", "season"],
			} as const;
			const abbrevs = await player.loadAbbrevs(formatOptions);
			const formatPlayer = player.createFormatter(formatOptions, abbrevs);
			const awardType = inputs.awardType;

			const playersAwards = (
				await idb.merged.players.getAll(
					{ activeAndRetired: true },
					{
						filter: (p) => p.awards.length > 0,
						map: (pRaw) => {
							const p: LocalPlayer | undefined = formatPlayer(pRaw);
							if (!p) {
								return;
							}
							return getPlayerAwards(p, awardType);
						},
					},
				)
			).filter((p) => p !== undefined);

			const awardsRecords = addFirstNameShort(playersAwards);

			const awardOption = (row: AwardType, rank?: number): DropdownOption => {
				const suffix = row.subdivision ? `${DELIMITER}${row.subdivision}` : "";
				const key =
					rank === undefined
						? `${row.shortName}${suffix}`
						: `${row.shortName}${DELIMITER}${rank}${suffix}`;
				const label = formatPlayerAwardName({
					name: row.name,
					numTeams: rank === undefined ? undefined : row.maxNumTeams,
					rank: rank ?? 1,
					type: undefined,
					subdivision: row.subdivision,
				});
				return { key, label };
			};

			const splitNonCustom: DropdownOption[] = awardTypes.some(
				(row) => row.subdivision !== undefined,
			)
				? nonCustomAwardsList.flatMap((row) =>
						(["fbs", "fcs"] as const).map((subdivision) => ({
							key: `${row.key}${DELIMITER}${subdivision}`,
							label: `${subdivisionLabel(subdivision)} ${row.label}`,
						})),
					)
				: [];

			const awardTypeOptions: DropdownOption[] = [
				...awardTypes.flatMap((row) => {
					if (row.maxNumTeams !== undefined && row.maxNumTeams > 1) {
						return [
							...range(1, row.maxNumTeams + 1).map((rank) =>
								awardOption(row, rank),
							),
							awardOption(row),
						];
					}

					return awardOption(row);
				}),
				...nonCustomAwardsList,
				...splitNonCustom,
			];

			return {
				awardsRecords,
				awardType,
				awardTypeOptions,

				// This is just for prevOutput.awardTypes so it doesn't need to be recomputed every time
				awardTypes,
			};
		}
	},
});
