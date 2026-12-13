import { useState } from "react";
import { dropdownOptions } from "../hooks/useDropdownOptions.tsx";
import useTitleBar from "../hooks/useTitleBar.tsx";
import { helpers } from "../util/helpers.ts";
import { getCols } from "../../common/getCols.ts";
import { DataTable } from "../components/DataTable/index.tsx";
import type { View } from "../../common/types.ts";
import type { TeamOdds } from "../../worker/core/team/getTeamOdds.ts";
import { POSITIONS, RATINGS } from "../../common/constants.ts";
import { formatOdds, getOddsSortValue } from "../../common/gamePrediction.ts";
import { TextUnderlineBar } from "../components/TextUnderlineBar.tsx";
import {
	teamMovOrDiffStat,
	wrappedTeamMovOrDiff,
} from "../components/MovOrDiff.tsx";
import { wrappedTeamLogoAndName } from "../components/TeamLogoAndName.tsx";
import { bySport } from "../../common/sportFunctions.ts";
import { useLocal } from "../util/local.ts";
import {
	SubdivisionToggle,
	useSubdivision,
} from "../components/SubdivisionToggle.tsx";

const Other = ({
	actualShowHealthy,
	current,
	healthy,
}: {
	actualShowHealthy: boolean;
	current: number;
	healthy: number;
}) => {
	if (actualShowHealthy || current === healthy) {
		return <>{healthy}</>;
	}

	return (
		<>
			<span className={healthy > current ? "text-success" : "text-danger"}>
				{current}
			</span>
		</>
	);
};

const PowerRankings = ({
	confs,
	divs,
	playoffs,
	season,
	teams,
	ties,
	teamOdds,
	teamOddsAvailable,
	otl,
}: View<"powerRankings">) => {
	useTitleBar({
		title: "Power Rankings",
		dropdown: {
			view: "powerRankings",
			fields: [
				{ key: "season", options: { type: "seasons" }, value: season },
				...(__SPORT === "basketball"
					? [
							{
								key: "playoffs",
								label: "Regular season or playoffs",
								options: dropdownOptions.playoffs,
								value: playoffs,
							} as const,
						]
					: []),
			],
		},
	});

	const {
		challengeNoRatings,
		collegiateMode,
		season: currentSeason,
		userTid,
	} = useLocal(["challengeNoRatings", "collegiateMode", "season", "userTid"]);

	const userSubdivision = teams.find((t) => t.tid === userTid)?.subdivision;
	const {
		enabled: subdivisionEnabled,
		selected: subdivision,
		setSelected: setSubdivision,
	} = useSubdivision(userSubdivision);
	const shownTeams =
		subdivisionEnabled && subdivision
			? teams.filter((t) => t.subdivision === subdivision)
			: teams;

	const [showHealthy, setShowHealthy] = useState(true);
	const actualShowHealthy = showHealthy || currentSeason !== season;

	const [otherKeys, otherKeysTitle, otherKeysPrefix] = bySport({
		baseball: [
			POSITIONS.filter((pos) => pos !== "DH"),
			"Position Ranks",
			"pos",
		],
		basketball: [RATINGS, "Rating Ranks", "rating"],
		football: [
			POSITIONS.filter((pos) => pos !== "KR" && pos !== "PR"),
			"Position Ranks",
			"pos",
		],
		hockey: [POSITIONS, "Position Ranks", "pos"],
	});

	const superCols = [
		{
			title: "",
			colspan: 4,
		},
		{
			title: "Team Rating",
			colspan: 2,
		},
		...(teamOddsAvailable ? [{ title: "Odds", colspan: 2 }] : []),
		{
			title: "",
			colspan: 5 + (ties ? 1 : 0) + (otl ? 1 : 0) + (collegiateMode ? 1 : 0),
		},
		{
			title: (
				<>
					{otherKeysTitle}
					{currentSeason === season ? (
						<button
							type="button"
							className="btn btn-link p-0 border-0 align-baseline fw-bold ms-2"
							onClick={() => {
								setShowHealthy((val) => !val);
							}}
						>
							{showHealthy ? "(Show with injuries)" : "(Show without injuries)"}
						</button>
					) : null}
				</>
			),
			colspan: otherKeys.length,
		},
	];

	const colNames = [
		"#",
		"Team",
		"Conference",
		"Division",
		"Current",
		"Healthy",
		...(teamOddsAvailable ? ["Playoff Odds", "Title Odds"] : []),
		"W",
		"L",
		...(otl ? ["OTL"] : []),
		...(ties ? ["T"] : []),
		"L10",
		`stat:${teamMovOrDiffStat}`,
		...(collegiateMode ? ["SOS"] : []),
		"AvgAge",
		...otherKeys.map((key) => `${otherKeysPrefix}:${key}`),
	];

	// The "Odds" super column already says what these are
	const cols = getCols(colNames, {
		"Playoff Odds": { title: "Playoffs" },
		"Title Odds": { title: "Title" },
	});

	if (__SPORT === "basketball") {
		for (const [colName, col] of Iterator.zip([colNames, cols], {
			mode: "strict",
		})) {
			if (colName.startsWith("rating:")) {
				col.sortSequence = ["asc", "desc"];
			}
		}
	}

	const getOddsCell = (
		tid: number,
		rank: number,
		type: keyof TeamOdds[number],
	) => {
		const odds = teamOdds?.[tid]?.[type];
		const text = odds ? formatOdds(odds.prob, odds.resolved) : "N/A";

		return {
			value: (
				<TextUnderlineBar
					barClassName="bg-success"
					percent={(odds?.prob ?? 0) * 100}
				>
					{text}
				</TextUnderlineBar>
			),
			searchValue: text,

			// Rank is the tiebreaker. Teams with no odds sort below any real value.
			sortValue:
				(odds ? getOddsSortValue(odds.prob, odds.resolved) : -2) - rank * 1e-6,
		};
	};

	const rows = shownTeams.map((t) => {
		const conf = confs.find((conf) => conf.cid === t.seasonAttrs.cid);
		const div = divs.find((div) => div.did === t.seasonAttrs.did);

		return {
			key: t.tid,
			data: [
				t.powerRankings.rank,
				wrappedTeamLogoAndName(
					t,
					helpers.leagueUrl([
						"roster",
						`${t.seasonAttrs.abbrev}_${t.tid}`,
						season,
					]),
				),
				conf ? conf.name.replace(" Conference", "") : null,
				div ? div.name : null,
				!challengeNoRatings
					? t.powerRankings.ovr !== t.powerRankings.ovrCurrent
						? {
								value: (
									<span className="text-danger">
										{t.powerRankings.ovrCurrent}
									</span>
								),
								searchValue: t.powerRankings.ovrCurrent,
								sortValue: t.powerRankings.ovrCurrent,
							}
						: t.powerRankings.ovrCurrent
					: null,
				!challengeNoRatings ? t.powerRankings.ovr : null,
				...(teamOddsAvailable
					? [
							getOddsCell(t.tid, t.powerRankings.rank, "playoffs"),
							getOddsCell(t.tid, t.powerRankings.rank, "title"),
						]
					: []),
				t.seasonAttrs.won,
				t.seasonAttrs.lost,
				...(otl ? [t.seasonAttrs.otl] : []),
				...(ties ? [t.seasonAttrs.tied] : []),
				t.seasonAttrs.lastTen,
				wrappedTeamMovOrDiff(t.stats),
				...(collegiateMode
					? [
							{
								value:
									t.powerRankings.sos !== undefined
										? t.powerRankings.sos.toFixed(2)
										: null,
								sortValue: t.powerRankings.sos ?? Number.NEGATIVE_INFINITY,
							},
						]
					: []),
				t.powerRankings.avgAge?.toFixed(1),
				...otherKeys.map((key) => ({
					value: (
						<Other
							actualShowHealthy={actualShowHealthy}
							current={t.powerRankings.otherCurrent[key]!}
							healthy={t.powerRankings.other[key]!}
						/>
					),
					searchValue: actualShowHealthy
						? t.powerRankings.other[key]
						: t.powerRankings.otherCurrent[key],
					sortValue: actualShowHealthy
						? t.powerRankings.other[key]
						: t.powerRankings.otherCurrent[key],
				})),
			],
			classNames: {
				"table-info": t.tid === userTid,
			},
		};
	});

	return (
		<>
			{collegiateMode && __SPORT === "football" ? (
				<p>
					This is the AP poll for FBS teams. Voters weigh each win and loss by
					the opponent, a capped margin, how the last ten games went, and
					preseason reputation that fades as the season is played. Last week's
					ballot sticks, so one ordinary loss costs several spots and a loss to
					an FCS opponent costs more. FCS teams are ranked separately and are
					not in the AP top 25. From week 10, standings can switch that list to
					the CFP top 25, which ignores margin and follows the selection
					committee's resume.
				</p>
			) : (
				<p>
					The power ranking is a combination of recent performance, margin of
					victory
					{collegiateMode
						? ", team rating, and strength of schedule"
						: ", and team rating"}
					. Team rating is based only on the ratings of players on each team.
					{collegiateMode
						? " Strength of schedule is the average conference tier of each opponent (P4, G6, or FCS)."
						: ""}
				</p>
			)}
			{playoffs === "playoffs" && __SPORT === "basketball" ? (
				<p>
					In the playoffs, rotations get shorter and players play harder, so
					some teams get higher or lower ratings.
				</p>
			) : null}
			{subdivisionEnabled && subdivision ? (
				<SubdivisionToggle onChange={setSubdivision} selected={subdivision} />
			) : null}
			{shownTeams.length === 0 ? <p>No teams.</p> : null}

			<DataTable
				cols={cols}
				defaultSort={[0, "asc"]}
				defaultStickyCols={2}
				name={teamOddsAvailable ? "PowerRankingsOdds" : "PowerRankings"}
				rows={rows}
				superCols={superCols}
			/>
		</>
	);
};

export default PowerRankings;
