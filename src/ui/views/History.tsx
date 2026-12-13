import { MoreLinks } from "../components/MoreLinks.tsx";
import { PlayerChip } from "../components/PlayerChip.tsx";
import { RetiredPlayers } from "../components/RetiredPlayers.tsx";
import { TeamAbbrevLink } from "../components/TeamAbbrevLink.tsx";
import {
	SubdivisionToggle,
	useSubdivision,
} from "../components/SubdivisionToggle.tsx";
import useTitleBar from "../hooks/useTitleBar.tsx";
import type { View } from "../../common/types.ts";
import { getHonorTeamSectionTitle } from "../../common/awardDisplayNames.ts";
import {
	conferenceAwardTitle,
	conferenceSectionsForAwards,
	filterAwardsForSubdivision,
	groupConferenceAwards,
	showCollegiateAwardsLayout,
	splitAwardsByLayout,
	splitIndividualAwards,
} from "../../common/collegiateAwardsLayout.ts";
import { useLocal } from "../util/local.ts";
import { helpers } from "../util/helpers.ts";
import React, { useState } from "react";
import { showStatsByType } from "../../common/awards.ts";
import { getCol } from "../../common/getCol.ts";

type ActualProps = Exclude<
	View<"history">,
	{ invalidSeason: true; season: number }
>;

const NO_WINNER = "No winner";

const Winner = ({
	award,
	chip,
	indentStats,
	p,
	season,
	userTid,
}: {
	award:
		| ActualProps["awards"]["individualAwards"][number]
		| ActualProps["awards"]["teamAwards"][number];
	chip?: boolean;
	indentStats?: boolean;
	p:
		| ActualProps["awards"]["individualAwards"][number]["winner"]
		| { pid?: undefined; pos?: string };
	season: number;
	userTid: number;
}) => {
	const stats = showStatsByType[award.showStats];
	if (!stats) {
		throw new Error("Invalid showStats");
	}

	if (!p) {
		return null;
	}

	if (p.pid === undefined) {
		return (
			<div>
				{p.pos} {NO_WINNER}
				<br />
				<br />
			</div>
		);
	}

	return (
		<>
			{chip ? (
				<PlayerChip
					abbrev={p.stats.abbrev}
					colors={p.stats.colors}
					imgURL={p.stats.imgURL}
					imgURLSmall={p.stats.imgURLSmall}
					name={p.name}
					pid={p.pid}
					pos={p.pos}
					season={season}
					tid={p.stats.tid}
					userTid={userTid}
				/>
			) : (
				<div>
					<span className={p.stats.tid === userTid ? "table-info" : undefined}>
						{p.pos}{" "}
						<b>
							<a href={helpers.leagueUrl(["player", p.pid])}>{p.name}</a>
						</b>{" "}
						(
						<TeamAbbrevLink
							tid={p.stats.tid}
							abbrev={p.stats.abbrev}
							season={season}
						/>
						)
					</span>
				</div>
			)}
			<div className={indentStats ? "ms-3" : undefined}>
				{stats
					.map(
						(stat) =>
							`${helpers.roundStat(p.statOverrides?.[stat] ?? p.stats[stat], stat)}${stat === "keyStats" ? "" : ` ${getCol(`stat:${stat}`).title}`}`,
					)
					.join(", ")}
			</div>
		</>
	);
};

const Teams = ({
	award,
	season,
	userTid,
}: {
	award: ActualProps["awards"]["teamAwards"][number];
	season: number;
	userTid: number;
}) => {
	const multipleTeams = award.winner.length > 1;

	return (
		<>
			{multipleTeams ? <h2>{award.name}</h2> : null}
			{award.winner.map((t, i) => {
				if (t.length === 0) {
					return null;
				}

				return (
					<div key={i} className="mb-3">
						{multipleTeams ? (
							<h3>{helpers.ordinal(i + 1)} team</h3>
						) : (
							<h2>{award.name} team</h2>
						)}
						{t.map((p, i) => {
							return (
								<div key={i}>
									{p ? (
										<Winner
											award={award}
											indentStats
											p={p}
											season={season}
											userTid={userTid}
										/>
									) : null}
								</div>
							);
						})}
					</div>
				);
			})}
		</>
	);
};

const conferenceGridStyle = {
	display: "grid",
	gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))",
	gap: "1rem",
	alignItems: "start",
} as const;

const awardGridStyle = {
	display: "grid",
	gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
	gap: "1rem",
	alignItems: "start",
} as const;

type TeamAward = ActualProps["awards"]["teamAwards"][number];
type TeamPlayer = TeamAward["winner"][number][number];
type BestRecordTeam = ActualProps["bestRecord"];

const isNamedPlayer = (
	p: TeamPlayer,
): p is Extract<TeamPlayer, { pid: number }> =>
	p != null && "pid" in p && typeof p.pid === "number";

const playerSearchText = (p: TeamPlayer) => {
	if (!isNamedPlayer(p)) {
		return "";
	}
	return `${p.name} ${p.stats.abbrev} ${p.stats.region} ${p.stats.teamName}`.toLowerCase();
};

const CompactWinner = ({
	p,
	season,
	userTid,
}: {
	p: TeamPlayer;
	season: number;
	userTid: number;
}) => {
	if (!isNamedPlayer(p)) {
		return p?.pos ? (
			<div className="d-inline-block rounded px-2 py-1 mb-1 text-body-secondary border">
				<span className="fw-bold me-2">{p.pos}</span>
				{NO_WINNER}
			</div>
		) : null;
	}

	return (
		<PlayerChip
			abbrev={p.stats.abbrev}
			colors={p.stats.colors}
			imgURL={p.stats.imgURL}
			imgURLSmall={p.stats.imgURLSmall}
			name={p.name}
			pid={p.pid}
			pos={p.pos}
			season={season}
			tid={p.stats.tid}
			userTid={userTid}
		/>
	);
};

const AwardRoster = ({
	award,
	compact,
	season,
	title,
	userTid,
}: {
	award: TeamAward;
	compact: boolean;
	season: number;
	title?: string;
	userTid: number;
}) => {
	const hasPlayers = award.winner.some((team) => team.length > 0);
	if (!hasPlayers) {
		return null;
	}

	return (
		<div className="mb-3">
			{title ? <h3 className="h6">{title}</h3> : null}
			{award.winner.map((team, i) => {
				if (team.length === 0) {
					return null;
				}
				return (
					<div key={i} className="mb-2">
						{award.winner.length > 1 ? (
							<h4 className="h6 mb-1">{helpers.ordinal(i + 1)} team</h4>
						) : null}
						{team.map((p, j) => (
							<div key={j}>
								{compact ? (
									<CompactWinner p={p} season={season} userTid={userTid} />
								) : p ? (
									<Winner
										award={award}
										chip
										indentStats
										p={p}
										season={season}
										userTid={userTid}
									/>
								) : null}
							</div>
						))}
					</div>
				);
			})}
		</div>
	);
};

const filterRoster = (award: TeamAward, needle: string) => ({
	...award,
	winner: award.winner.map((team) =>
		team.filter((p) => playerSearchText(p).includes(needle)),
	),
});

const rosterHasPlayer = (award: TeamAward) =>
	award.winner.some((team) => team.some((p) => isNamedPlayer(p)));

const bestRecordText = (team: BestRecordTeam) => {
	if (!team) {
		return "";
	}
	return `${team.seasonAttrs.region} ${team.seasonAttrs.name} ${team.seasonAttrs.abbrev}`.toLowerCase();
};

const BestRecordLine = ({
	season,
	team,
	userTid,
}: {
	season: number;
	team: NonNullable<BestRecordTeam>;
	userTid: number;
}) => (
	<div className="mb-2">
		<div>Best record</div>
		<span className={team.tid === userTid ? "table-info" : undefined}>
			<a
				href={helpers.leagueUrl([
					"roster",
					`${team.seasonAttrs.abbrev}_${team.tid}`,
					season,
				])}
			>
				{team.seasonAttrs.region} {team.seasonAttrs.name}
			</a>{" "}
			({helpers.formatRecord(team.seasonAttrs)})
		</span>
	</div>
);

const IndividualAwardCard = ({
	award,
	season,
	userTid,
}: {
	award: ActualProps["awards"]["individualAwards"][number];
	season: number;
	userTid: number;
}) => (
	<div>
		<h3 className="h5">{award.name}</h3>
		{award.winner ? (
			<Winner
				award={award}
				chip
				p={award.winner}
				season={season}
				userTid={userTid}
			/>
		) : (
			NO_WINNER
		)}
	</div>
);

const AwardCardGrid = ({
	awards,
	season,
	title,
	userTid,
}: {
	awards: ActualProps["awards"]["individualAwards"];
	season: number;
	title: string;
	userTid: number;
}) => {
	if (awards.length === 0) {
		return null;
	}
	return (
		<section className="mb-4">
			<h2>{title}</h2>
			<div style={awardGridStyle}>
				{awards.map((award) => (
					<IndividualAwardCard
						key={`${award.subdivision ?? ""}-${award.shortName}`}
						award={award}
						season={season}
						userTid={userTid}
					/>
				))}
			</div>
		</section>
	);
};

const NationalTeamAwards = ({
	awards,
	compact,
	season,
	title,
	userTid,
}: {
	awards: TeamAward[];
	compact: boolean;
	season: number;
	title: string;
	userTid: number;
}) => {
	if (awards.length === 0) {
		return null;
	}
	return (
		<section className="mb-4">
			<h2>{title}</h2>
			{awards.map((award) => (
				<AwardRoster
					key={`${award.subdivision ?? ""}-${award.shortName}`}
					award={award}
					compact={compact}
					season={season}
					title={awards.length > 1 ? award.name : undefined}
					userTid={userTid}
				/>
			))}
		</section>
	);
};

const CollegiateSeasonSummary = ({
	awards,
	bestRecord,
	bestRecordFcs,
	champ,
	champFcs,
	confs,
	retiredPlayers,
	retiredStat,
	season,
	userCid,
	userSubdivision,
	userTid,
}: ActualProps & { userTid: number }) => {
	const [query, setQuery] = useState("");
	const [fullStats, setFullStats] = useState(false);
	const {
		enabled: subdivisionEnabled,
		selected: subdivision,
		setSelected: setSubdivision,
	} = useSubdivision(userSubdivision);
	const selectedSubdivision = subdivisionEnabled ? subdivision : undefined;
	const needle = query.trim().toLowerCase();

	const individual = filterAwardsForSubdivision(
		awards.individualAwards,
		selectedSubdivision,
		confs,
	);
	const { major, positional } = splitIndividualAwards(individual);
	const teamAwards = filterAwardsForSubdivision(
		awards.teamAwards,
		selectedSubdivision,
		confs,
	);
	const { allLeague, allConference } = splitAwardsByLayout(teamAwards);
	const awardsByCid = groupConferenceAwards(allConference);
	const sections = conferenceSectionsForAwards(
		confs,
		[...awardsByCid.keys(), ...awards.bestRecordConfs.keys()],
		userCid,
		selectedSubdivision,
	).flatMap((section) => {
		const conferences = section.confs.flatMap((conf) => {
			const best = awards.bestRecordConfs.get(conf.cid);
			const nameMatches =
				needle === "" ||
				conf.name.toLowerCase().includes(needle) ||
				(conf.abbrev ?? "").toLowerCase().includes(needle) ||
				bestRecordText(best).includes(needle);
			const rosters = (awardsByCid.get(conf.cid) ?? []).flatMap((award) => {
				const roster = nameMatches ? award : filterRoster(award, needle);
				return rosterHasPlayer(roster) ? [roster] : [];
			});
			if (!nameMatches && rosters.length === 0) {
				return [];
			}
			return [{ best, conf, rosters }];
		});
		if (conferences.length === 0) {
			return [];
		}
		return [{ ...section, conferences }];
	});

	const groupedPlayoffAwards = Object.values(
		Object.groupBy(
			awards.individualAwardsPlayoffs,
			(award) => `${award.subdivision ?? ""}:${award.shortName}`,
		),
	);

	return (
		<>
			<MoreLinks type="awards" page="history" season={season} />
			{subdivisionEnabled && subdivision ? (
				<SubdivisionToggle onChange={setSubdivision} selected={subdivision} />
			) : null}

			<div className="row">
				<div className="col-lg-7">
					<h2>{champFcs ? "FBS Champion" : "League Champs"}</h2>
					{champ ? (
						<div className="mb-3">
							<span
								className={champ.tid === userTid ? "table-info" : undefined}
							>
								<b>
									<a
										href={helpers.leagueUrl([
											"roster",
											`${champ.seasonAttrs.abbrev}_${champ.tid}`,
											season,
										])}
									>
										{champ.seasonAttrs.region} {champ.seasonAttrs.name}
									</a>
								</b>
							</span>
							<br />
							<a href={helpers.leagueUrl(["playoffs", season])}>
								Playoff bracket
							</a>
						</div>
					) : (
						<div className="mb-3">{NO_WINNER}</div>
					)}
					{champFcs ? (
						<>
							<h2>FCS Champion</h2>
							<div className="mb-3">
								<span
									className={
										champFcs.tid === userTid ? "table-info" : undefined
									}
								>
									<b>
										<a
											href={helpers.leagueUrl([
												"roster",
												`${champFcs.seasonAttrs.abbrev}_${champFcs.tid}`,
												season,
											])}
										>
											{champFcs.seasonAttrs.region} {champFcs.seasonAttrs.name}
										</a>
									</b>
								</span>
							</div>
						</>
					) : null}
					{groupedPlayoffAwards.map((groupedAwards, i) => {
						const firstAward = groupedAwards?.[0];
						if (!firstAward) {
							return null;
						}
						return (
							<div key={i} className="mb-3">
								<div className="fw-semibold mb-1">
									{helpers.plural(firstAward.name, groupedAwards.length)}
								</div>
								{groupedAwards.map((award, j) =>
									award.winner ? (
										<Winner
											key={j}
											award={award}
											chip
											p={award.winner}
											season={awards.season}
											userTid={userTid}
										/>
									) : (
										NO_WINNER
									),
								)}
							</div>
						);
					})}
					{bestRecordFcs ? (
						<>
							<h2>Best Record</h2>
							{[
								{ label: "FBS", team: bestRecord },
								{ label: "FCS", team: bestRecordFcs },
							].map(({ label, team: bestTeam }) =>
								bestTeam ? (
									<div key={label} className="mb-3">
										<div>{label}</div>
										<span
											className={
												bestTeam.tid === userTid ? "table-info" : undefined
											}
										>
											<a
												href={helpers.leagueUrl([
													"roster",
													`${bestTeam.seasonAttrs.abbrev}_${bestTeam.tid}`,
													season,
												])}
											>
												{bestTeam.seasonAttrs.region}{" "}
												{bestTeam.seasonAttrs.name}
											</a>{" "}
											({helpers.formatRecord(bestTeam.seasonAttrs)})
										</span>
									</div>
								) : null,
							)}
						</>
					) : bestRecord ? (
						<>
							<h2>Best Record</h2>
							<div className="mb-3">
								<span
									className={
										bestRecord.tid === userTid ? "table-info" : undefined
									}
								>
									<a
										href={helpers.leagueUrl([
											"roster",
											`${bestRecord.seasonAttrs.abbrev}_${bestRecord.tid}`,
											season,
										])}
									>
										{bestRecord.seasonAttrs.region}{" "}
										{bestRecord.seasonAttrs.name}
									</a>{" "}
									({helpers.formatRecord(bestRecord.seasonAttrs)})
								</span>
							</div>
						</>
					) : null}
				</div>
				<div className="col-lg-5" style={{ maxHeight: 520, overflow: "auto" }}>
					<RetiredPlayers
						retiredPlayers={retiredPlayers}
						retiredStat={retiredStat}
						season={season}
						userTid={userTid}
					/>
				</div>
			</div>

			<AwardCardGrid
				awards={positional.length === 0 ? individual : major}
				season={awards.season}
				title={
					positional.length === 0 ? "Postseason awards" : "Player of the Year"
				}
				userTid={userTid}
			/>
			<AwardCardGrid
				awards={positional}
				season={awards.season}
				title="Positional awards"
				userTid={userTid}
			/>
			<NationalTeamAwards
				awards={allLeague.filter((award) => !award.rookie)}
				compact={!fullStats}
				season={awards.season}
				title={getHonorTeamSectionTitle("allLeague", true)}
				userTid={userTid}
			/>
			<NationalTeamAwards
				awards={allLeague.filter((award) => award.rookie === true)}
				compact={!fullStats}
				season={awards.season}
				title={getHonorTeamSectionTitle("allRookie", true)}
				userTid={userTid}
			/>

			<div className="d-flex flex-wrap align-items-center gap-3 mb-3">
				{sections.map((section) => (
					<button
						key={section.tier}
						type="button"
						className="btn btn-link btn-sm p-0"
						onClick={() => {
							document
								.getElementById(`awards-tier-${section.tier}`)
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
					id={`awards-tier-${section.tier}`}
					className="mb-4"
				>
					<h2>{section.label}</h2>
					<div style={fullStats ? undefined : conferenceGridStyle}>
						{section.conferences.map(({ best, conf, rosters }) => {
							const hideTitle =
								section.conferences.length === 1 && conf.name === section.label;
							return (
								<div key={conf.cid}>
									{hideTitle ? null : <h3 className="h5">{conf.name}</h3>}
									{best ? (
										<BestRecordLine
											season={season}
											team={best}
											userTid={userTid}
										/>
									) : null}
									{rosters.map((award) => (
										<AwardRoster
											key={award.shortName}
											award={award}
											compact={!fullStats}
											season={awards.season}
											title={conferenceAwardTitle(award.name, conf)}
											userTid={userTid}
										/>
									))}
								</div>
							);
						})}
					</div>
				</section>
			))}
		</>
	);
};

const splitTeamAwards = <T extends { numTeams: number }>(teamAwards: T[]) => {
	let sum = 0;
	for (const row of teamAwards) {
		sum += row.numTeams;
	}
	const target = Math.ceil(sum);
	const teamAwards1: T[] = [];
	const teamAwards2: T[] = [];

	let sum2 = 0;
	for (const row of teamAwards) {
		sum2 += row.numTeams;
		if (teamAwards1.length === 0 || sum2 <= target / 2) {
			teamAwards1.push(row);
		} else {
			teamAwards2.push(row);
		}
	}

	return { teamAwards1, teamAwards2 };
};

const History = (props: View<"history">) => {
	const { invalidSeason, season } = props;

	useTitleBar({
		title: "Season Summary",
		jumpTo: true,
		jumpToSeason: season,
		dropdown: {
			fields: [
				{
					key: "season",
					options: { type: "seasons", completedOnly: true },
					value: season,
				},
			],
			view: "history",
		},
	});
	const { userTid, collegiateMode } = useLocal(["userTid", "collegiateMode"]);

	if (invalidSeason) {
		return (
			<>
				<h2>Error</h2>
				<p>Invalid season.</p>
			</>
		);
	}

	if (showCollegiateAwardsLayout(collegiateMode)) {
		return <CollegiateSeasonSummary {...props} userTid={userTid} />;
	}

	const { awards, champ, confs, retiredPlayers, retiredStat } = props;

	const { teamAwards1, teamAwards2 } = splitTeamAwards(awards.teamAwards);

	const groupedIndividualAwardsPlayoffs = Object.values(
		Object.groupBy(awards.individualAwardsPlayoffs, (award) => award.shortName),
	);

	const bestRecordConfs = Array.from(awards.bestRecordConfs.entries());

	return (
		<>
			<MoreLinks type="awards" page="history" season={season} />

			<div className="row">
				<div className="col-md-3 col-sm-4 col-12">
					<div className="row">
						<div className="col-sm-12 col-6">
							<h2>League Champs</h2>
							{champ ? (
								<div>
									<div className="mb-3">
										<span
											className={
												champ.tid === userTid ? "table-info" : undefined
											}
										>
											<b>
												<a
													href={helpers.leagueUrl([
														"roster",
														`${champ.seasonAttrs.abbrev}_${champ.tid}`,
														season,
													])}
												>
													{champ.seasonAttrs.region} {champ.seasonAttrs.name}
												</a>
											</b>
										</span>
										<br />
										<a href={helpers.leagueUrl(["playoffs", season])}>
											Playoff bracket
										</a>
									</div>
									{groupedIndividualAwardsPlayoffs.map((groupedAwards, i) => {
										const firstAward = groupedAwards?.[0];
										if (!firstAward) {
											return;
										}
										return (
											<React.Fragment key={i}>
												<div className="mb-3">
													{helpers.plural(
														firstAward.name,
														groupedAwards.length,
													)}
													:{" "}
													{groupedAwards.map((award, i) => {
														return award.winner ? (
															<Winner
																key={i}
																award={award}
																p={award.winner}
																season={awards.season}
																userTid={userTid}
															/>
														) : (
															NO_WINNER
														);
													})}
												</div>
											</React.Fragment>
										);
									})}
								</div>
							) : (
								<div className="mb-3">{NO_WINNER}</div>
							)}
							<h2>Best Record</h2>
							{bestRecordConfs.map(([cid, t]) =>
								t ? (
									<div key={cid} className="mb-3">
										{bestRecordConfs.length === 1 ? null : (
											<div>{confs[cid]?.name}:</div>
										)}
										<span
											className={t.tid === userTid ? "table-info" : undefined}
										>
											<a
												href={helpers.leagueUrl([
													"roster",
													`${t.seasonAttrs.abbrev}_${t.tid}`,
													season,
												])}
											>
												{t.seasonAttrs.region} {t.seasonAttrs.name}
											</a>{" "}
											({helpers.formatRecord(t.seasonAttrs)})
										</span>
										<br />
									</div>
								) : null,
							)}
						</div>
						<div className="col-sm-12 col-6">
							{awards.individualAwards.map((award, i) => {
								return (
									<React.Fragment key={i}>
										<h2>{award.name}</h2>
										<div className="mb-3">
											{award.winner ? (
												<Winner
													award={award}
													p={award.winner}
													season={awards.season}
													userTid={userTid}
												/>
											) : (
												NO_WINNER
											)}
										</div>
									</React.Fragment>
								);
							})}
						</div>
					</div>
				</div>
				<div className="col-xl-2 col-md-3 col-sm-4 col-6">
					{teamAwards1.map((award, i) => {
						return (
							<Teams
								key={i}
								award={award}
								season={awards.season}
								userTid={userTid}
							/>
						);
					})}
				</div>
				<div className="col-xl-2 col-md-3 col-sm-4 col-6">
					{teamAwards2.map((award, i) => {
						return (
							<Teams
								key={i}
								award={award}
								season={awards.season}
								userTid={userTid}
							/>
						);
					})}
				</div>
				<div className="col-xl-5 col-md-3 col-sm-12">
					<RetiredPlayers
						retiredPlayers={retiredPlayers}
						retiredStat={retiredStat}
						season={season}
						userTid={userTid}
					/>
				</div>
			</div>
		</>
	);
};

export default History;
