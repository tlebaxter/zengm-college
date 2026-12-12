import useTitleBar from "../hooks/useTitleBar.tsx";
import { helpers } from "../util/helpers.ts";
import { getCols } from "../../common/getCols.ts";
import { DataTable } from "../components/DataTable/index.tsx";
import { MoreLinks } from "../components/MoreLinks.tsx";
import type { View } from "../../common/types.ts";
import { PLAYER } from "../../common/constants.ts";
import { wrappedPlayerNameLabels } from "../components/PlayerNameLabels.tsx";
import type { DataTableRow } from "../components/DataTable/index.tsx";
import {
	ratingWithChangeCol,
	wrappedRatingWithChange,
} from "../components/RatingWithChange.tsx";
import { wrappedStatWithChange } from "../components/StatWithChange.tsx";
import { wrappedTeamAbbrevLink } from "../components/TeamAbbrevLink.tsx";
import { useLocal } from "../util/local.ts";
import { getCol } from "../../common/getCol.ts";
import { Fragment, type ReactNode, useState } from "react";
import { formatPlayerAwardName } from "../../common/awards.ts";
import clsx from "clsx";
import type { getAwardCandidates } from "../../worker/core/awards/getAwardCandidates.ts";
import { wrappedActionCell } from "../components/wrappedActionCell.ts";
import {
	SubdivisionToggle,
	useSubdivision,
} from "../components/SubdivisionToggle.tsx";
import { TeamAbbrevLink } from "../components/TeamAbbrevLink.tsx";
import type { CollegiateSubdivision } from "../../common/collegiateSubdivision.ts";
import { getHonorTeamSectionTitle } from "../../common/awardDisplayNames.ts";
import {
	conferenceSectionsForAwards,
	filterAwardsForSubdivision,
	groupConferenceAwards,
	showCollegiateAwardsLayout,
	splitAwardsByLayout,
	splitIndividualAwards,
} from "../../common/collegiateAwardsLayout.ts";

const MARGIN = 14;

export type InputAward = Awaited<
	ReturnType<typeof getAwardCandidates>
>["awardCandidates"][number][number];

const Title = ({
	asterisk,
	award,
	confs,
	divs,
}: {
	asterisk: boolean;
	award: InputAward;
} & Pick<View<"awardRaces">, "confs" | "divs">) => {
	const group = award.group;
	return (
		<div>
			<h2>
				{formatPlayerAwardName({
					name: award.name,
					numTeams: award.numTeams,
					rank: award.rank ?? 1,
					type: undefined,
					subdivision: award.subdivision,
				})}
				{asterisk ? "*" : null}
			</h2>
			{group && group.type !== "playoffSeries" ? (
				<h3>
					{group.type === "conf"
						? confs[group.cid]?.name
						: divs[group.did]?.name}
				</h3>
			) : null}
		</div>
	);
};

type AwardRaceTeams = Record<
	number,
	{
		seasonAttrs: {
			lost: number;
			otl: number;
			tied: number;
			won: number;
		};
	}
>;

const getRows = ({
	award,
	challengeNoRatings,
	currentSeason,
	season,
	teams,
	userTid,
}: {
	award: InputAward;
	challengeNoRatings: boolean;
	currentSeason: number;
	teams: AwardRaceTeams;
	userTid: number;
} & Pick<View<"awardRaces">, "season">) => {
	const { mip, rookie, players, stats } = award;

	const rows: DataTableRow<"player">[] = players.map((p, j) => {
		const ps = p.currentStats;
		const pr = p.ratings.findLast((row) => row.season === season);

		const abbrev = ps?.abbrev;
		const tid = ps?.tid;
		const t = teams[tid];

		let recordOrPick = null;
		if (rookie) {
			if (p.draft.round > 0) {
				recordOrPick = `${p.draft.round}-${p.draft.pick}`;
				if (p.draft.year !== season - 1) {
					recordOrPick += ` (${p.draft.year})`;
				}
			}
		} else {
			if (t) {
				recordOrPick = helpers.formatRecord(t.seasonAttrs);
			}
		}

		const data: DataTableRow["data"] = [
			j + 1,
			wrappedPlayerNameLabels({
				injury: season === currentSeason ? p.injury : undefined,
				jerseyNumber: ps ? ps.jerseyNumber : undefined,
				pid: p.pid,
				season,
				skills: pr ? pr.skills : [],
				defaultWatch: p.watch,
				firstName: p.firstName,
				firstNameShort: p.firstNameShort,
				lastName: p.lastName,
			}),
			p.pos,
			p.age,
			wrappedTeamAbbrevLink({ tid, abbrev, season }),
			recordOrPick,
		];

		const showRatings = !challengeNoRatings || p.tid === PLAYER.RETIRED;

		if (mip) {
			data.push(
				pr && showRatings ? wrappedRatingWithChange(pr.ovr, pr.dovr) : null,
			);

			const ps2 = p.stats.findLast((row) => {
				if (row.season !== season - 1) {
					return false;
				}

				if (award.statRange === undefined && row.playoffs !== false) {
					return false;
				}
				if (award.statRange === "playoffs" && row.playoffs !== true) {
					return false;
				}
				if (award.statRange === "combined" && row.playoffs !== "combined") {
					return false;
				}

				return true;
			});

			const comparePlayersRange =
				award.statRange === "playoffs"
					? "p"
					: award.statRange === "combined"
						? "c"
						: "r";

			data.push(
				...stats.map((stat) => {
					if (!ps && !ps2) {
						return null;
					}

					if (!ps2 || stat === "score" || stat === "keyStats") {
						return helpers.roundStat(ps[stat], stat);
					}

					return wrappedStatWithChange(ps[stat], ps[stat] - ps2[stat], stat);
				}),
				wrappedActionCell(
					<a
						href={helpers.leagueUrl([
							"compare_players",
							`${p.pid}-${season - 1}-${comparePlayersRange},${p.pid}-${season}-${comparePlayersRange}`,
						])}
					>
						Compare
					</a>,
				),
			);
		} else {
			data.push(pr && showRatings ? pr.ovr : null);
			const statsRow = stats.map((stat) => {
				if (p.opoyOverride && stat === "score") {
					// Hide score from UI if opoyOverride because this player was put at #1 due to a different formula (opoyFormula)
					return {
						value: null,
						sortValue: Infinity,
					};
				}

				return ps
					? helpers.roundStat(
							p.statOverrides ? p.statOverrides[stat] : ps[stat],
							stat,
						)
					: null;
			});
			data.push(...statsRow);
		}

		return {
			key: p.pid,
			metadata: {
				type: "player",
				pid: p.pid,
				season,
				playoffs: "regularSeason",
			},
			data,
			classNames: {
				"table-danger": p.hof,
				"table-info": tid === userTid,
			},
		};
	});

	return rows;
};

type RowsInfo = Pick<
	Parameters<typeof getRows>[0],
	"award" | "season" | "teams"
>;

export const getAwardKey = (
	award: Pick<
		RowsInfo["award"],
		"group" | "numTeams" | "shortName" | "rank"
	> & {
		subdivision?: CollegiateSubdivision;
	},
) => {
	return JSON.stringify([
		award.shortName,
		award.group,
		award.numTeams ? award.rank : undefined,
		award.subdivision,
	]);
};

export const AwardRaceTable = ({
	confs,
	divs,
	rowsInfo: { award, season, teams },
	titleOverride,
}: {
	rowsInfo: RowsInfo;
	titleOverride?: ReactNode;
} & Pick<View<"awardRaces">, "confs" | "divs">) => {
	const { mip, rookie, stats } = award;

	const asterisk =
		__SPORT === "football" &&
		award.numTeams === undefined &&
		award.opoyFormula !== undefined;

	const cols = getCols(
		[
			"#",
			"Name",
			"Pos",
			"Age",
			"Team",
			rookie ? "Pick" : "Record",
			"Ovr",
			...stats.map((stat) => `stat:${stat}`),
		],
		{
			Ovr: ratingWithChangeCol,
		},
	);
	if (mip) {
		cols.push(getCol("Compare"));
	}

	const title = titleOverride ?? (
		<Title asterisk={asterisk} award={award} confs={confs} divs={divs} />
	);

	const {
		challengeNoRatings,
		season: currentSeason,
		userTid,
	} = useLocal(["challengeNoRatings", "season", "userTid"]);

	const rows = getRows({
		award,
		challengeNoRatings,
		currentSeason,
		season,
		teams,
		userTid,
	});

	return (
		<>
			{rows.length > 0 ? (
				<DataTable
					classNameWrapper="mb-1"
					cols={cols}
					controls="menu"
					defaultSort={[0, "asc"]}
					defaultStickyCols={window.mobile ? 0 : 2}
					fluid={!mip}
					name={`AwardRaces${getAwardKey(award)}`}
					rows={rows}
					title={title}
				/>
			) : (
				<>
					{title}
					<p className="mt-2">No candidates yet...</p>
				</>
			)}
			{asterisk ? (
				<div className="text-body-secondary">
					* Exceptional QBs can win both MVP and {award.shortName}
				</div>
			) : null}
		</>
	);
};

const conferenceGridStyle = {
	display: "grid",
	gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))",
	gap: "1rem",
	alignItems: "start",
} as const;

const AwardRaceColumns = ({
	awards,
	confs,
	divs,
	season,
	teams,
}: {
	awards: InputAward[];
} & Pick<View<"awardRaces">, "confs" | "divs" | "season" | "teams">) => (
	<div className="row" style={{ marginTop: -MARGIN }}>
		{awards.map((award) => (
			<Fragment key={getAwardKey(award)}>
				<div
					className={clsx(award.mip ? "col-12 col-lg-9" : "col-12 col-lg-6")}
					style={{ marginTop: MARGIN }}
				>
					<AwardRaceTable
						confs={confs}
						divs={divs}
						rowsInfo={{ award, season, teams }}
					/>
				</div>
			</Fragment>
		))}
	</div>
);

const racePlayerText = (
	player: InputAward["players"][number],
	teams: View<"awardRaces">["teams"],
) => {
	const team = teams[player.currentStats?.tid];
	return `${player.firstName} ${player.lastName} ${player.pos} ${player.currentStats?.abbrev ?? ""} ${team?.seasonAttrs.region ?? ""} ${team?.seasonAttrs.name ?? ""}`.toLowerCase();
};

const firstTeamAwards = (awards: readonly InputAward[]) => {
	const first = awards.filter((award) => award.rank === 1 && !award.rookie);
	if (first.length > 0) {
		return first;
	}
	return awards.filter((award) => award.rank === 1);
};

const CollegiateAwardRaces = ({
	awards,
	confs,
	divs,
	season,
	teams,
	userCid,
	userTid,
}: {
	awards: InputAward[];
	userCid: number | undefined;
	userTid: number;
} & Pick<View<"awardRaces">, "confs" | "divs" | "season" | "teams">) => {
	const [query, setQuery] = useState("");
	const [fullStats, setFullStats] = useState(false);
	const needle = query.trim().toLowerCase();
	const { individual, allLeague, allConference } = splitAwardsByLayout(awards);
	const { major, positional } = splitIndividualAwards(individual);
	const awardsByCid = groupConferenceAwards(allConference);
	const sections = conferenceSectionsForAwards(
		confs,
		[...awardsByCid.keys()],
		userCid,
		undefined,
	).flatMap((section) => {
		const conferences = section.confs.flatMap((conf) => {
			const conferenceAwards = awardsByCid.get(conf.cid) ?? [];
			const nameMatches =
				needle === "" ||
				conf.name.toLowerCase().includes(needle) ||
				(conf.abbrev ?? "").toLowerCase().includes(needle);
			const playerMatches = conferenceAwards.some((award) =>
				award.players.some((player) =>
					racePlayerText(player, teams).includes(needle),
				),
			);
			if (needle !== "" && !nameMatches && !playerMatches) {
				return [];
			}
			return [{ conf, conferenceAwards }];
		});
		if (conferences.length === 0) {
			return [];
		}
		return [{ ...section, conferences }];
	});
	const nationalTeams = allLeague.filter((award) => !award.rookie);
	const freshmanTeams = allLeague.filter((award) => award.rookie === true);

	const nationalIndividuals = positional.length === 0 ? individual : major;

	return (
		<>
			{nationalIndividuals.length > 0 ? (
				<>
					<h2>
						{positional.length === 0 ? "National awards" : "Player of the Year"}
					</h2>
					<AwardRaceColumns
						awards={nationalIndividuals}
						confs={confs}
						divs={divs}
						season={season}
						teams={teams}
					/>
				</>
			) : null}
			{positional.length > 0 ? (
				<>
					<h2>Positional awards</h2>
					<AwardRaceColumns
						awards={positional}
						confs={confs}
						divs={divs}
						season={season}
						teams={teams}
					/>
				</>
			) : null}
			{nationalTeams.length > 0 ? (
				<>
					<h2>{getHonorTeamSectionTitle("allLeague", true)}</h2>
					<AwardRaceColumns
						awards={nationalTeams}
						confs={confs}
						divs={divs}
						season={season}
						teams={teams}
					/>
				</>
			) : null}
			{freshmanTeams.length > 0 ? (
				<>
					<h2>{getHonorTeamSectionTitle("allRookie", true)}</h2>
					<AwardRaceColumns
						awards={freshmanTeams}
						confs={confs}
						divs={divs}
						season={season}
						teams={teams}
					/>
				</>
			) : null}

			<div className="d-flex flex-wrap align-items-center gap-3 mb-3">
				{sections.map((section) => (
					<button
						key={section.tier}
						type="button"
						className="btn btn-link btn-sm p-0"
						onClick={() => {
							document
								.getElementById(`award-races-tier-${section.tier}`)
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
					aria-label="Search schools or players"
					className="form-control form-control-sm ms-md-auto"
					onChange={(event) => {
						setQuery(event.target.value);
					}}
					placeholder="Search schools or players"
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
			{sections.length === 0 && needle !== "" ? <p>No teams match.</p> : null}
			{sections.map((section) => (
				<section
					key={section.tier}
					id={`award-races-tier-${section.tier}`}
					className="mb-4"
				>
					<h2>{section.label}</h2>
					<div style={fullStats ? undefined : conferenceGridStyle}>
						{section.conferences.map(({ conf, conferenceAwards }) => {
							const hideTitle =
								section.conferences.length === 1 && conf.name === section.label;
							const leaders = firstTeamAwards(conferenceAwards);
							const nameMatches =
								needle === "" ||
								conf.name.toLowerCase().includes(needle) ||
								(conf.abbrev ?? "").toLowerCase().includes(needle);
							const compactAwards =
								needle === "" || nameMatches
									? leaders
									: conferenceAwards.flatMap((award) => {
											const players = award.players.filter((player) =>
												racePlayerText(player, teams).includes(needle),
											);
											return players.length === 0
												? []
												: [{ ...award, players }];
										});
							return (
								<div key={conf.cid}>
									{hideTitle ? null : <h3 className="h5">{conf.name}</h3>}
									{fullStats
										? conferenceAwards.map((award) => (
												<AwardRaceTable
													key={getAwardKey(award)}
													confs={confs}
													divs={divs}
													rowsInfo={{ award, season, teams }}
													titleOverride={
														<h3 className="h6">
															{formatPlayerAwardName({
																name: award.name,
																numTeams: award.numTeams,
																rank: award.rank ?? 1,
																type: undefined,
																subdivision: award.subdivision,
															})}
														</h3>
													}
												/>
											))
										: compactAwards.map((award) => {
												const players = award.players;
												return (
													<div key={getAwardKey(award)} className="mb-3">
														{compactAwards.length > 1 ||
														(needle !== "" && !nameMatches) ? (
															<h4 className="h6">
																{formatPlayerAwardName({
																	name: award.name,
																	numTeams: award.numTeams,
																	rank: award.rank ?? 1,
																	type: undefined,
																	subdivision: award.subdivision,
																})}
															</h4>
														) : null}
														{players.length === 0 ? (
															<p className="mt-2">No candidates yet...</p>
														) : (
															players.map((player) => (
																<div key={player.pid}>
																	<span
																		className={
																			player.currentStats?.tid === userTid
																				? "table-info"
																				: undefined
																		}
																	>
																		{player.pos}{" "}
																		<b>
																			<a
																				href={helpers.leagueUrl([
																					"player",
																					player.pid,
																				])}
																			>
																				{player.firstName} {player.lastName}
																			</a>
																		</b>{" "}
																		(
																		<TeamAbbrevLink
																			abbrev={player.currentStats?.abbrev}
																			season={season}
																			tid={player.currentStats?.tid}
																		/>
																		)
																	</span>
																</div>
															))
														)}
													</div>
												);
											})}
								</div>
							);
						})}
					</div>
				</section>
			))}
		</>
	);
};

const AwardRaces = ({
	awardCandidates,
	confs,
	divs,
	season,
	teams,
	userSubdivision,
}: View<"awardRaces">) => {
	useTitleBar({
		title: "Award Races",
		jumpTo: true,
		jumpToSeason: season,
		dropdown: {
			fields: [{ key: "season", options: { type: "seasons" }, value: season }],
			view: "awardRaces",
		},
	});

	const { collegiateMode, userTid } = useLocal(["collegiateMode", "userTid"]);
	const {
		enabled: subdivisionEnabled,
		selected: subdivision,
		setSelected: setSubdivision,
	} = useSubdivision(userSubdivision);
	const shownAwards =
		subdivisionEnabled && subdivision
			? filterAwardsForSubdivision(awardCandidates, subdivision, confs, divs)
			: awardCandidates;

	return (
		<>
			<MoreLinks type="awards" page="award_races" season={season} />
			{subdivisionEnabled && subdivision ? (
				<SubdivisionToggle onChange={setSubdivision} selected={subdivision} />
			) : null}
			{showCollegiateAwardsLayout(collegiateMode) ? (
				<CollegiateAwardRaces
					awards={shownAwards}
					confs={confs}
					divs={divs}
					season={season}
					teams={teams}
					userCid={teams[userTid]?.seasonAttrs.cid}
					userTid={userTid}
				/>
			) : (
				<AwardRaceColumns
					awards={shownAwards}
					confs={confs}
					divs={divs}
					season={season}
					teams={teams}
				/>
			)}
		</>
	);
};

export default AwardRaces;
