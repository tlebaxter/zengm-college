import clsx from "clsx";
import { dropdownOptions } from "../hooks/useDropdownOptions.tsx";
import { Fragment, useState, type CSSProperties, type ReactNode } from "react";
import { TeamLogoInline } from "../components/TeamLogoInline.tsx";
import useTitleBar from "../hooks/useTitleBar.tsx";
import { helpers } from "../util/helpers.ts";
import useClickable from "../hooks/useClickable.tsx";
import type { ByConf, Col, TeamSeason, View } from "../../common/types.ts";
import { TIEBREAKERS } from "../../common/constants.ts";
import { TeamMovOrDiff, teamMovOrDiffStat } from "../components/MovOrDiff.tsx";
import { ResponsiveTableWrapper } from "../components/ResponsiveTableWrapper.tsx";
import { getCol } from "../../common/getCol.ts";
import { useLocal } from "../util/local.ts";
import { getColAlignClass } from "../util/getColAlignClass.ts";
import {
	clinchMarkForStandingsTable,
	everyConferenceHasOneDivision,
	groupConferencesByTier,
	nationalStandingsAreCapped,
	NATIONAL_STANDINGS_TOP,
	splitNationalColumns,
	takeNationalStandings,
	takePollStandings,
} from "../../common/collegiateStandings.ts";
import {
	SubdivisionToggle,
	useSubdivision,
} from "../components/SubdivisionToggle.tsx";

type StandingsTeam =
	View<"standings">["rankingGroups"]["league"][number][number];

const record = (
	seasonAttrs: StandingsTeam["seasonAttrs"],
	type: "Home" | "Away" | "Div" | "Conf",
) => {
	const won = `won${type}` as const;
	const lost = `lost${type}` as const;
	const otl = `otl${type}` as const;
	const tied = `tied${type}` as const;

	let text = `${seasonAttrs[won]}-${seasonAttrs[lost]}`;
	if (seasonAttrs[otl] > 0) {
		text += `-${seasonAttrs[otl]}`;
	}
	if (seasonAttrs[tied] > 0) {
		text += `-${seasonAttrs[tied]}`;
	}
	return text;
};

// These styles, and flex-nowrap, are to handle overflow for long region names on the dashboard like https://stackoverflow.com/a/11877033/786644
const tdStyle = {
	maxWidth: 0,
};

export const TeamColumn = ({
	includeName,
	maxRank,
	rank,
	season,
	standingsTable = "conference",
	t,
	truncate = true,
}: {
	includeName?: boolean;
	maxRank: number;
	rank: number | null;
	season?: number;
	standingsTable?: "conference" | "poll";
	t: {
		tid: number;
		seasonAttrs: Pick<
			TeamSeason,
			"abbrev" | "clinchedPlayoffs" | "imgURL" | "imgURLSmall" | "region"
		> & {
			// Only required with includeName
			name?: string;
		};
	};
	truncate?: boolean;
}) => {
	const rankMinWidth = 8 + 7 * (String(maxRank).length - 1);
	const clinchMark = clinchMarkForStandingsTable(
		t.seasonAttrs.clinchedPlayoffs,
		standingsTable,
	);

	// Why is this one column, rather than two (one for rank, one for team) which would be simpler and avoid rankMinWidth? Because the header on the dashboard table - colspan 2 works weirdly, and colspan 1 leaves padding on the left.
	return (
		<td style={truncate ? tdStyle : undefined}>
			<div
				className={clsx(
					"d-flex align-items-center",
					truncate && "overflow-hidden",
				)}
			>
				<div
					className="text-end"
					style={{
						minWidth: rankMinWidth,
					}}
				>
					{rank !== null ? rank : null}
				</div>
				<TeamLogoInline
					imgURL={t.seasonAttrs.imgURL}
					imgURLSmall={t.seasonAttrs.imgURLSmall}
					className="mx-1 flex-shrink-0"
				/>
				<div
					className={truncate ? "text-truncate" : undefined}
					style={truncate ? { minWidth: 0 } : undefined}
				>
					<a
						href={helpers.leagueUrl([
							"roster",
							`${t.seasonAttrs.abbrev}_${t.tid}`,
							season,
						])}
						title={t.seasonAttrs.region}
					>
						<span className="d-none d-sm-inline">
							{t.seasonAttrs.region}
							{includeName ? ` ${t.seasonAttrs.name}` : null}
						</span>
						<span className="d-sm-none">{t.seasonAttrs.abbrev}</span>
					</a>
					{clinchMark ? ` ${clinchMark}` : null}
				</div>
			</div>
		</td>
	);
};

const GroupStandingsRow = ({
	cols,
	includeName,
	maxRank,
	rankSource,
	season,
	separator,
	showTiebreakerColumn,
	showTiebreakers,
	t,
	truncate,
	userTid,
}: Pick<View<"standings">, "season" | "showTiebreakers"> & {
	cols: StandingsCol[];
	includeName: boolean;
	maxRank: number;
	rankSource: GroupRankSource;
	separator: boolean;
	showTiebreakerColumn: boolean;
	t: StandingsTeam;
	truncate: boolean;
	userTid: number;
}) => {
	const { clicked, toggleClicked } = useClickable();

	return (
		<tr
			key={t.tid}
			className={clsx({
				"table-info": t.tid === userTid,
				"table-warning": clicked,
				separator,
			})}
			onClick={toggleClicked}
		>
			<TeamColumn
				includeName={includeName}
				maxRank={maxRank}
				rank={groupRank(t, rankSource)}
				season={season}
				t={t}
				truncate={truncate}
			/>
			{cols.map(({ col, value }) => (
				<td key={col.title} className={getColAlignClass(col)}>
					{value(t)}
				</td>
			))}
			{showTiebreakerColumn ? (
				<td>
					{showTiebreakers && t.tiebreaker ? TIEBREAKERS[t.tiebreaker] : null}
				</td>
			) : null}
		</tr>
	);
};

export const getPtsOrGBCol = ({
	pointsFormula,
	usePts,
}: Pick<View<"standings">, "pointsFormula" | "usePts">) => {
	if (usePts) {
		return getCol("PTS", { desc: `Points (${pointsFormula})` });
	}
	return getCol("GB");
};

export const ColHeader = ({
	col,
	style,
}: {
	col: Col;
	style?: CSSProperties;
}) => {
	return (
		<th className={getColAlignClass(col)} style={style} title={col.desc}>
			{col.title}
		</th>
	);
};

// A column of the main standings table, after the team column
type StandingsCol = {
	col: Col;
	value: (t: StandingsTeam) => ReactNode;
};

type StandingsGbKey = keyof StandingsTeam["gb"];

type GroupRankSource = "playoffs" | "conf" | "subdivision";

type SmallRankSource = "league" | "conf" | "subdivision";

const COMPACT_STANDINGS_TITLES = new Set(["W", "L", "OTL", "T", "Conf"]);

const groupRank = (t: StandingsTeam, source: GroupRankSource) => {
	if (source === "conf") {
		return t.rank.conf;
	}
	if (source === "subdivision") {
		return t.rank.subdivision;
	}
	return t.rank.playoffs > 0 ? t.rank.playoffs : null;
};

const getStandingsCols = ({
	compact,
	gbKey,
	otl,
	pointsFormula,
	ties,
	type,
	usePts,
}: Pick<
	View<"standings">,
	"otl" | "pointsFormula" | "ties" | "type" | "usePts"
> & {
	compact?: boolean;
	gbKey?: StandingsGbKey;
}) => {
	const gamesBackKey = gbKey ?? type;
	const cols: (StandingsCol | false)[] = [
		{ col: getCol("W"), value: (t) => t.seasonAttrs.won },
		{ col: getCol("L"), value: (t) => t.seasonAttrs.lost },
		otl && { col: getCol("OTL"), value: (t) => t.seasonAttrs.otl },
		ties && { col: getCol("T"), value: (t) => t.seasonAttrs.tied },
		!usePts &&
			!compact && {
				col: getCol("%"),
				value: (t) => helpers.roundWinp(t.seasonAttrs.winp),
			},
		!compact && {
			col: getPtsOrGBCol({ pointsFormula, usePts }),
			value: (t) =>
				usePts ? Math.round(t.seasonAttrs.pts) : t.gb[gamesBackKey],
		},
		usePts && {
			col: getCol("PTS%"),
			value: (t) => helpers.roundWinp(t.seasonAttrs.ptsPct),
		},
		{
			col: getCol("Home Record"),
			value: (t) => record(t.seasonAttrs, "Home"),
		},
		{
			col: getCol("Road Record"),
			value: (t) => record(t.seasonAttrs, "Away"),
		},
		{ col: getCol("Div Record"), value: (t) => record(t.seasonAttrs, "Div") },
		{
			col: getCol("Conf Record"),
			value: (t) => record(t.seasonAttrs, "Conf"),
		},
		{ col: getCol("PS"), value: (t) => helpers.roundStat(t.stats.pts, "pts") },
		{
			col: getCol("PA"),
			value: (t) => helpers.roundStat(t.stats.oppPts, "oppPts"),
		},
		{
			col: getCol(`stat:${teamMovOrDiffStat}`),
			value: (t) => <TeamMovOrDiff stats={t.stats} />,
		},
		{ col: getCol("Streak"), value: (t) => t.seasonAttrs.streak },
		{ col: getCol("L10"), value: (t) => t.seasonAttrs.lastTen },
	];

	const visible = cols.filter((col) => col !== false);
	if (!compact) {
		return visible;
	}
	return visible.filter(({ col }) => COMPACT_STANDINGS_TITLES.has(col.title));
};

const width100 = {
	width: "100%",
};

const GroupStandings = ({
	compact,
	gbKey,
	name,
	pointsFormula,
	rankSource = "playoffs",
	season,
	separatorIndexes,
	showTiebreakers,
	teams,
	ties,
	otl,
	type,
	usePts,
	userTid,
}: Pick<
	View<"standings">,
	| "pointsFormula"
	| "season"
	| "showTiebreakers"
	| "ties"
	| "otl"
	| "usePts"
	| "type"
> & {
	compact?: boolean;
	gbKey?: StandingsGbKey;
	name?: string;
	rankSource?: GroupRankSource;
	separatorIndexes: number[];
	teams: StandingsTeam[];
	userTid: number;
}) => {
	const ranks = teams
		.map((t) => groupRank(t, rankSource))
		.filter((rank) => rank !== null);
	const maxRank = ranks.length === 0 ? 1 : Math.max(...ranks);
	const cols = getStandingsCols({
		compact,
		gbKey,
		otl,
		pointsFormula,
		ties,
		type,
		usePts,
	});

	return (
		<ResponsiveTableWrapper>
			<table
				className="table table-striped table-borderless table-sm table-hover sticky-x"
				style={compact ? { tableLayout: "fixed", width: "100%" } : undefined}
			>
				<thead>
					<tr>
						<th
							className={compact ? undefined : "standings-name"}
							style={compact ? { width: "100%" } : undefined}
						>
							{name ?? (compact ? "Team" : null)}
						</th>
						{cols.map(({ col }) => (
							<ColHeader
								key={col.title}
								col={col}
								style={compact ? { width: "3.25rem" } : undefined}
							/>
						))}
						{compact ? null : <th style={{ minWidth: 191 }}>Tiebreaker</th>}
					</tr>
				</thead>
				<tbody>
					{teams.map((t, i) => (
						<GroupStandingsRow
							key={t.tid}
							cols={cols}
							includeName={!compact}
							maxRank={maxRank}
							rankSource={rankSource}
							t={t}
							season={season}
							separator={separatorIndexes.includes(i)}
							showTiebreakerColumn={!compact}
							showTiebreakers={showTiebreakers}
							truncate
							userTid={userTid}
						/>
					))}
				</tbody>
			</table>
		</ResponsiveTableWrapper>
	);
};

const smallRank = (
	t: StandingsTeam,
	source: SmallRankSource | undefined,
	playoffsByConf: ByConf,
) => {
	if (source === "subdivision") {
		return t.rank.subdivision;
	}
	if (source === "league") {
		return t.rank.league;
	}
	if (source === "conf") {
		return t.rank.conf;
	}
	return playoffsByConf !== false ? t.rank.conf : t.rank.league;
};

const listedRank = (
	t: StandingsTeam,
	pollRanks: ReadonlyMap<number, number> | undefined,
	source: SmallRankSource | undefined,
	playoffsByConf: ByConf,
): number | null => {
	if (pollRanks) {
		return pollRanks.get(t.tid) ?? null;
	}
	return smallRank(t, source, playoffsByConf);
};

const smallGamesBack = (
	t: StandingsTeam,
	source: SmallRankSource | undefined,
	playoffsByConf: ByConf,
) => {
	if (source === "subdivision") {
		return t.gb.subdivision;
	}
	if (source === "league") {
		return t.gb.league;
	}
	if (source === "conf") {
		return t.gb.conf;
	}
	return playoffsByConf !== false ? t.gb.conf : t.gb.league;
};

const SmallStandingsRow = ({
	gbSource,
	i,
	maxPlayoffSeed,
	maxPlayoffSeedNoPlayIn,
	maxRank,
	playoffsByConf,
	pollRanks,
	ptsOrGBCol,
	rankSource,
	rowOffset,
	season,
	t,
	usePts,
	userTid,
}: {
	gbSource?: SmallRankSource;
	i: number;
	maxPlayoffSeed: number;
	maxPlayoffSeedNoPlayIn: number;
	maxRank: number;
	playoffsByConf: ByConf;
	pollRanks?: ReadonlyMap<number, number>;
	ptsOrGBCol: Col;
	rankSource?: SmallRankSource;
	rowOffset: number;
	season: number;
	t: StandingsTeam;
	usePts: boolean;
	userTid: number;
}) => {
	const { clicked, toggleClicked } = useClickable();
	const rowIndex = i + rowOffset;

	return (
		<tr
			key={t.tid}
			className={clsx({
				"table-info": t.tid === userTid,
				"table-warning": clicked,
				separator:
					rowIndex === maxPlayoffSeed - 1 ||
					rowIndex === maxPlayoffSeedNoPlayIn - 1,
			})}
			onClick={toggleClicked}
		>
			<TeamColumn
				maxRank={maxRank}
				rank={listedRank(t, pollRanks, rankSource, playoffsByConf)}
				season={season}
				standingsTable={pollRanks ? "poll" : "conference"}
				t={t}
			/>
			<td className={getColAlignClass(ptsOrGBCol)}>
				{usePts
					? Math.round(t.seasonAttrs.pts)
					: smallGamesBack(t, gbSource ?? rankSource, playoffsByConf)}
			</td>
		</tr>
	);
};

const SmallStandings = ({
	gbSource,
	maxPlayoffSeed,
	maxPlayoffSeedNoPlayIn,
	maxRank: maxRankOverride,
	playoffsByConf,
	pointsFormula,
	pollRanks,
	rankSource,
	rowOffset = 0,
	season,
	teams,
	userTid,
	usePts,
}: Pick<
	View<"standings">,
	| "maxPlayoffSeed"
	| "maxPlayoffSeedNoPlayIn"
	| "playoffsByConf"
	| "pointsFormula"
	| "season"
	| "usePts"
> & {
	gbSource?: SmallRankSource;
	maxRank?: number;
	pollRanks?: ReadonlyMap<number, number>;
	rankSource?: SmallRankSource;
	rowOffset?: number;
	teams: StandingsTeam[];
	userTid: number;
}) => {
	const computedMaxRank = Math.max(
		0,
		...teams.map(
			(t) => listedRank(t, pollRanks, rankSource, playoffsByConf) ?? 0,
		),
	);
	const maxRank = maxRankOverride ?? computedMaxRank;
	const ptsOrGBCol = getPtsOrGBCol({ pointsFormula, usePts });

	return (
		<table className="table table-striped table-borderless table-hover table-sm">
			<thead>
				<tr>
					<th style={width100}>Team</th>
					<ColHeader col={ptsOrGBCol} />
				</tr>
			</thead>
			<tbody>
				{teams.map((t, i) => (
					<SmallStandingsRow
						key={t.tid}
						gbSource={gbSource}
						i={i}
						maxPlayoffSeed={maxPlayoffSeed}
						maxPlayoffSeedNoPlayIn={maxPlayoffSeedNoPlayIn}
						maxRank={maxRank}
						playoffsByConf={playoffsByConf}
						pollRanks={pollRanks}
						ptsOrGBCol={ptsOrGBCol}
						rankSource={rankSource}
						rowOffset={rowOffset}
						season={season}
						t={t}
						usePts={usePts}
						userTid={userTid}
					/>
				))}
			</tbody>
		</table>
	);
};

const conferenceGridStyle = {
	display: "grid",
	gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))",
	gap: "1rem",
	alignItems: "start",
};

const schoolMatchesQuery = (t: StandingsTeam, query: string) => {
	const needle = query.trim().toLowerCase();
	if (needle === "") {
		return true;
	}
	const { abbrev, name, region } = t.seasonAttrs;
	return `${region} ${name ?? ""} ${abbrev}`.toLowerCase().includes(needle);
};

const playoffPrefixSeparator = (teams: readonly StandingsTeam[]) => {
	let lastPlayoff = -1;
	for (const [i, t] of teams.entries()) {
		if (t.rank.playoffs > 0) {
			lastPlayoff = i;
		} else {
			break;
		}
	}
	if (lastPlayoff >= 0 && lastPlayoff < teams.length - 1) {
		return [lastPlayoff];
	}
	return [];
};

const NationalStandings = ({
	gbSource,
	heading,
	maxPlayoffSeed,
	maxPlayoffSeedNoPlayIn,
	playoffsByConf,
	pointsFormula,
	pollRanks,
	rankSource,
	season,
	teams,
	usePts,
	userTid,
}: Pick<
	View<"standings">,
	| "maxPlayoffSeed"
	| "maxPlayoffSeedNoPlayIn"
	| "playoffsByConf"
	| "pointsFormula"
	| "season"
	| "usePts"
> & {
	gbSource?: SmallRankSource;
	heading?: string;
	pollRanks?: ReadonlyMap<number, number>;
	rankSource: SmallRankSource;
	teams: StandingsTeam[];
	userTid: number;
}) => {
	const ordered = pollRanks
		? [...teams].sort(
				(a, b) =>
					(pollRanks.get(a.tid) ?? Number.POSITIVE_INFINITY) -
					(pollRanks.get(b.tid) ?? Number.POSITIVE_INFINITY),
			)
		: teams;
	const capped = ordered.length > NATIONAL_STANDINGS_TOP;
	const shown = pollRanks
		? takePollStandings(ordered, (t) => pollRanks.get(t.tid))
		: capped
			? takeNationalStandings(ordered, userTid, (t) =>
					smallRank(t, rankSource, playoffsByConf),
				)
			: ordered;
	const { leading, trailing } = splitNationalColumns(shown);
	const maxRank = Math.max(
		0,
		...shown.map(
			(t) => listedRank(t, pollRanks, rankSource, playoffsByConf) ?? 0,
		),
	);
	const tableProps = {
		gbSource,
		maxPlayoffSeed: pollRanks ? 0 : maxPlayoffSeed,
		maxPlayoffSeedNoPlayIn: pollRanks ? 0 : maxPlayoffSeedNoPlayIn,
		maxRank,
		playoffsByConf,
		pointsFormula,
		pollRanks,
		rankSource,
		season,
		usePts,
		userTid,
	};

	return (
		<div className="mb-3">
			<div className="d-flex align-items-baseline gap-3">
				<h2 className="mb-2">{heading ?? (capped ? "Top 25" : "National")}</h2>
				<a href={helpers.leagueUrl(["standings", season, "league"])}>
					League standings
				</a>
			</div>
			{shown.length === 0 ? (
				<p>No teams.</p>
			) : (
				<div className="row">
					<div className="col-lg-6">
						<SmallStandings {...tableProps} rowOffset={0} teams={leading} />
					</div>
					{trailing.length > 0 ? (
						<div className="col-lg-6">
							<SmallStandings
								{...tableProps}
								rowOffset={leading.length}
								teams={trailing}
							/>
						</div>
					) : null}
				</div>
			)}
		</div>
	);
};

const CollegiateConferenceBoard = ({
	conferenceSeparatorIndexes,
	confs,
	otl,
	pointsFormula,
	rankingGroups,
	season,
	showTiebreakers,
	ties,
	type,
	usePts,
	userCid,
	userTid,
}: Pick<
	View<"standings">,
	| "confs"
	| "otl"
	| "pointsFormula"
	| "rankingGroups"
	| "season"
	| "showTiebreakers"
	| "ties"
	| "type"
	| "usePts"
> & {
	conferenceSeparatorIndexes: number[];
	userCid: number | undefined;
	userTid: number;
}) => {
	const [query, setQuery] = useState("");
	const [fullStats, setFullStats] = useState(false);
	const searching = query.trim() !== "";
	const confIndex = new Map(confs.map((conf, index) => [conf.cid, index]));
	const sections = groupConferencesByTier(confs, userCid).flatMap((section) => {
		const conferences = section.confs.flatMap((conf) => {
			const index = confIndex.get(conf.cid);
			const allTeams =
				index === undefined ? [] : (rankingGroups.conf[index] ?? []);
			const teams = allTeams.filter((t) => schoolMatchesQuery(t, query));
			if (teams.length === 0) {
				return [];
			}
			return [{ conf, teams }];
		});
		if (conferences.length === 0) {
			return [];
		}
		return [{ tier: section.tier, label: section.label, conferences }];
	});

	return (
		<>
			<div className="d-flex flex-wrap align-items-center gap-3 mb-3">
				{sections.map((section) => (
					<button
						key={section.tier}
						type="button"
						className="btn btn-link btn-sm p-0"
						onClick={() => {
							document
								.getElementById(`standings-tier-${section.tier}`)
								?.scrollIntoView({
									behavior: "smooth",
									block: "start",
								});
						}}
					>
						{section.label}
					</button>
				))}
				<input
					aria-label="Search schools"
					className="form-control form-control-sm ms-md-auto"
					onChange={(event) => {
						setQuery(event.target.value);
					}}
					placeholder="Search schools"
					style={{ maxWidth: 240 }}
					type="search"
					value={query}
				/>
				<button
					type="button"
					className="btn btn-sm btn-outline-secondary"
					onClick={() => {
						setFullStats((value) => !value);
					}}
				>
					{fullStats ? "Compact" : "Full stats"}
				</button>
			</div>
			{sections.length === 0 ? <p>No teams match.</p> : null}
			{sections.map((section) => (
				<section
					key={section.tier}
					id={`standings-tier-${section.tier}`}
					className="mb-4"
				>
					<h2 className="d-flex align-items-center gap-2">
						{section.conferences.length === 1 &&
						section.conferences[0]?.conf.name === section.label &&
						section.conferences[0].conf.imgURL ? (
							<TeamLogoInline
								imgURL={section.conferences[0].conf.imgURL}
								size={32}
								alt=""
							/>
						) : null}
						{section.label}
					</h2>
					<div style={fullStats ? undefined : conferenceGridStyle}>
						{section.conferences.map(({ conf, teams }) => (
							<div key={conf.cid}>
								{section.conferences.length === 1 &&
								conf.name === section.label ? null : (
									<h3 className="h5 d-flex align-items-center gap-2">
										{conf.imgURL ? (
											<TeamLogoInline imgURL={conf.imgURL} size={24} alt="" />
										) : null}
										{conf.name}
									</h3>
								)}
								<GroupStandings
									compact={!fullStats}
									name="Team"
									otl={otl}
									pointsFormula={pointsFormula}
									rankSource="conf"
									season={season}
									separatorIndexes={searching ? [] : conferenceSeparatorIndexes}
									showTiebreakers={showTiebreakers}
									teams={teams}
									ties={ties}
									type={type}
									usePts={usePts}
									userTid={userTid}
								/>
							</div>
						))}
					</div>
				</section>
			))}
		</>
	);
};

type PollChoice = "ap" | "cfp";

const PollToggle = ({
	cfpAvailable,
	onChange,
	selected,
}: {
	cfpAvailable: boolean;
	onChange: (poll: PollChoice) => void;
	selected: PollChoice;
}) => {
	return (
		<div className="btn-group mb-3" role="group" aria-label="Poll">
			{(["ap", "cfp"] as const).map((poll) => {
				const unavailable = poll === "cfp" && !cfpAvailable;
				return (
					<button
						key={poll}
						type="button"
						className={`btn btn-sm ${selected === poll ? "btn-primary" : "btn-outline-secondary"}`}
						disabled={unavailable}
						title={unavailable ? "CFP rankings begin in week 10" : undefined}
						onClick={() => {
							onChange(poll);
						}}
					>
						{poll === "ap" ? "AP" : "CFP"}
					</button>
				);
			})}
		</div>
	);
};

const Standings = ({
	cfpAvailable,
	confs,
	divs,
	maxPlayoffSeed,
	maxPlayoffSeedNoPlayIn,
	numPlayoffByes,
	playIn,
	playoffsByConf,
	pointsFormula,
	polls,
	rankingGroups,
	season,
	showTiebreakers,
	tiebreakers,
	ties,
	otl,
	type,
	usePts,
}: View<"standings">) => {
	const { collegiateMode, userTid } = useLocal(["collegiateMode", "userTid"]);
	const leagueTeams = rankingGroups.league[0] ?? [];
	const userTeam = leagueTeams.find((t) => t.tid === userTid);
	const {
		enabled: subdivisionEnabled,
		selected: subdivision,
		setSelected: setSubdivision,
	} = useSubdivision(userTeam?.subdivision);
	const usingSubdivision = subdivisionEnabled && subdivision !== undefined;
	const scopedLeagueTeams = usingSubdivision
		? leagueTeams.filter((t) => t.subdivision === subdivision)
		: leagueTeams;
	const nationalRankSource: SmallRankSource = usingSubdivision
		? "subdivision"
		: "league";
	const hideDivision =
		collegiateMode && everyConferenceHasOneDivision(confs, divs);
	const standingsTypeOptions = hideDivision
		? dropdownOptions.standingsType.filter((option) => option.key !== "div")
		: dropdownOptions.standingsType;
	const [pollChoice, setPollChoice] = useState<PollChoice>("ap");
	const fbsPolls =
		usingSubdivision && subdivision === "fbs" ? polls : undefined;
	const selectedPoll: PollChoice =
		fbsPolls && pollChoice === "cfp" && cfpAvailable ? "cfp" : "ap";
	const activePoll = fbsPolls
		? selectedPoll === "cfp"
			? fbsPolls.cfp
			: fbsPolls.ap
		: undefined;
	const pollRanks = activePoll
		? new Map(activePoll.map((row) => [row.tid, row.rank]))
		: undefined;
	const pollHeading = selectedPoll === "cfp" ? "CFP Top 25" : "AP Top 25";
	const subdivisionToggle =
		usingSubdivision && subdivision ? (
			<SubdivisionToggle onChange={setSubdivision} selected={subdivision} />
		) : null;
	const pollToggle = fbsPolls ? (
		<PollToggle
			cfpAvailable={cfpAvailable}
			onChange={setPollChoice}
			selected={selectedPoll}
		/>
	) : null;
	const standingsToggles =
		subdivisionToggle || pollToggle ? (
			<div className="d-flex flex-wrap align-items-center gap-2">
				{subdivisionToggle}
				{pollToggle}
			</div>
		) : null;

	useTitleBar({
		title: "Standings",
		jumpTo: true,
		jumpToSeason: season,
		dropdown: {
			fields: [
				{ key: "season", options: { type: "seasons" }, value: season },
				{
					key: "type",
					label: "Standings type",
					options: standingsTypeOptions,
					value: type,
				},
			],
			view: "standings",
		},
	});

	// Show small playoff standings if we're currently viewing the division standings and if the playoff standings differ from the division standings (like multiple divisions get grouped together to determine playoff ranking)
	const confHasMultipleDivs = confs.some(
		(conf) => divs.filter((div) => div.cid === conf.cid).length > 1,
	);
	const showSmallPlayoffStandings =
		type === "div" &&
		((playoffsByConf && confHasMultipleDivs) ||
			(!playoffsByConf && divs.length > 1));

	const conferenceSeparatorIndexes: number[] = [];
	if (playoffsByConf || confs.length === 1) {
		conferenceSeparatorIndexes.push(maxPlayoffSeed - 1);
		if (maxPlayoffSeed !== maxPlayoffSeedNoPlayIn) {
			conferenceSeparatorIndexes.push(maxPlayoffSeedNoPlayIn - 1);
		}
	}

	let groups: {
		name?: string;
		imgURL?: string;
		subgroups: {
			name?: string;
			separatorIndexes: number[];
			teams: StandingsTeam[];
		}[];
	}[];
	if (type === "league") {
		const separatorIndexes: number[] = [];
		if (usingSubdivision) {
			separatorIndexes.push(...playoffPrefixSeparator(scopedLeagueTeams));
		} else if (!playoffsByConf) {
			separatorIndexes.push(maxPlayoffSeed - 1);
			if (maxPlayoffSeed !== maxPlayoffSeedNoPlayIn) {
				separatorIndexes.push(maxPlayoffSeedNoPlayIn - 1);
			}
		}
		groups = [
			{
				subgroups: [
					{
						separatorIndexes,
						teams: scopedLeagueTeams,
					},
				],
			},
		];
	} else if (type === "conf") {
		const separatorIndexes = conferenceSeparatorIndexes;
		groups = confs.map((conf, i) => ({
			name: conf.name,
			imgURL: conf.imgURL,
			subgroups: [
				{
					separatorIndexes,
					teams: rankingGroups.conf[i]!,
				},
			],
		}));
	} else {
		const separatorIndexes: number[] = [];
		if ((playoffsByConf && !confHasMultipleDivs) || divs.length === 1) {
			separatorIndexes.push(maxPlayoffSeed - 1);
			if (maxPlayoffSeed !== maxPlayoffSeedNoPlayIn) {
				separatorIndexes.push(maxPlayoffSeedNoPlayIn - 1);
			}
		}
		groups = confs.map((conf) => ({
			name: conf.name,
			imgURL: conf.imgURL,
			subgroups: divs
				.filter((div) => div.cid === conf.cid)
				.map((div) => {
					const j = divs.indexOf(div);
					return {
						name: div.name,
						separatorIndexes,
						teams: rankingGroups.div[j]!,
					};
				}),
		}));
	}

	const footer = (
		<>
			<div className="float-md-start">
				z - clinched {playoffsByConf ? "a" : "the"} #1 seed
				<br />
				{numPlayoffByes > 0 ? (
					<>
						y - clinched first round bye
						<br />
					</>
				) : null}
				x - clinched playoffs
				<br />
				{playIn ? (
					<>
						w - clinched play-in tournament
						<br />
					</>
				) : null}
				o - eliminated from playoff contention
			</div>
			<div className="float-md-end mt-3 mt-md-0" style={{ maxWidth: 400 }}>
				<p>Tiebreakers for the {season} season:</p>
				<ol>
					{tiebreakers.map((key) => (
						<li key={key}>{TIEBREAKERS[key]}</li>
					))}
				</ol>
				<p>
					The value shown in the "Tiebreaker" column above means "reason this
					team is ahead of all the tied teams below it, for this level of
					standings". You can switch between{" "}
					{hideDivision
						? "conference and league"
						: "division, conference, and league"}{" "}
					standings to view the tiebreaker results at different levels.
				</p>
			</div>
		</>
	);

	const groupStandings = groups.map(({ name, imgURL, subgroups }, i) => (
		<Fragment key={i}>
			{name ? (
				<h2 className="d-flex align-items-center gap-2">
					{imgURL ? (
						<TeamLogoInline imgURL={imgURL} size={32} alt={name} />
					) : null}
					{name}
				</h2>
			) : null}
			{subgroups.map((subgroup, j) => (
				<GroupStandings
					key={j}
					{...subgroup}
					gbKey={
						usingSubdivision && type === "league" ? "subdivision" : undefined
					}
					pointsFormula={pointsFormula}
					rankSource={
						usingSubdivision && type === "league" ? "subdivision" : "playoffs"
					}
					season={season}
					showTiebreakers={showTiebreakers}
					otl={otl}
					ties={ties}
					type={type}
					usePts={usePts}
					userTid={userTid}
				/>
			))}
			{i === groups.length - 1 ? footer : null}
		</Fragment>
	));

	const nationalStandings = (
		<NationalStandings
			gbSource={nationalRankSource}
			heading={pollRanks ? pollHeading : undefined}
			maxPlayoffSeed={maxPlayoffSeed}
			maxPlayoffSeedNoPlayIn={maxPlayoffSeedNoPlayIn}
			playoffsByConf={playoffsByConf}
			pointsFormula={pointsFormula}
			pollRanks={pollRanks}
			rankSource={nationalRankSource}
			season={season}
			teams={scopedLeagueTeams}
			usePts={usePts}
			userTid={userTid}
		/>
	);

	if (collegiateMode && type === "conf") {
		return (
			<>
				{standingsToggles}
				{nationalStandings}
				<CollegiateConferenceBoard
					conferenceSeparatorIndexes={conferenceSeparatorIndexes}
					confs={confs}
					otl={otl}
					pointsFormula={pointsFormula}
					rankingGroups={rankingGroups}
					season={season}
					showTiebreakers={showTiebreakers}
					ties={ties}
					type={type}
					usePts={usePts}
					userCid={userTeam?.seasonAttrs.cid}
					userTid={userTid}
				/>
				{footer}
			</>
		);
	}

	const SMALL_STANDINGS_WIDTH = 200;

	let allStandings;

	if (!showSmallPlayoffStandings) {
		// No small standings
		allStandings = (
			<>
				{type === "league" ? subdivisionToggle : null}
				<div className="d-flex">
					<div style={{ minWidth: 0 }}>{groupStandings}</div>
				</div>
			</>
		);
	} else if (playoffsByConf !== false) {
		// Show small standings alongside each conference
		allStandings = (
			<Fragment>
				{groupStandings.map((confStandings, i) => {
					return (
						<div className="d-flex" key={i}>
							<div style={{ minWidth: 0 }}>{confStandings}</div>
							<div
								className="d-none d-md-block ms-3"
								style={{ minWidth: SMALL_STANDINGS_WIDTH }}
							>
								<h2>&nbsp;</h2>
								<SmallStandings
									maxPlayoffSeed={maxPlayoffSeed}
									maxPlayoffSeedNoPlayIn={maxPlayoffSeedNoPlayIn}
									playoffsByConf={playoffsByConf}
									pointsFormula={pointsFormula}
									season={season}
									teams={rankingGroups.conf[i]!}
									userTid={userTid}
									usePts={usePts}
								/>
							</div>
						</div>
					);
				})}
			</Fragment>
		);
	} else if (nationalStandingsAreCapped(scopedLeagueTeams.length)) {
		allStandings = (
			<>
				{standingsToggles}
				{nationalStandings}
				<div style={{ minWidth: 0 }}>{groupStandings}</div>
			</>
		);
	} else {
		// Show small standings for whole league
		allStandings = (
			<>
				{standingsToggles}
				<div className="d-flex">
					<div>{groupStandings}</div>
					<div
						className="d-none d-md-block ms-3"
						style={{ minWidth: SMALL_STANDINGS_WIDTH }}
					>
						<h2>&nbsp;</h2>
						<SmallStandings
							gbSource={nationalRankSource}
							maxPlayoffSeed={maxPlayoffSeed}
							maxPlayoffSeedNoPlayIn={maxPlayoffSeedNoPlayIn}
							playoffsByConf={playoffsByConf}
							pointsFormula={pointsFormula}
							rankSource={nationalRankSource}
							season={season}
							teams={scopedLeagueTeams}
							userTid={userTid}
							usePts={usePts}
						/>
					</div>
				</div>
			</>
		);
	}

	return allStandings;
};

export default Standings;
