import { ResponsiveTableWrapper } from "../components/ResponsiveTableWrapper.tsx";
import useTitleBar from "../hooks/useTitleBar.tsx";
import type { View } from "../../common/types.ts";
import { helpers } from "../util/helpers.ts";
import { toWorker } from "../util/toWorker.ts";
import { useLayoutEffect, useRef, useState } from "react";
import clsx from "clsx";
import { range } from "../../common/utils.ts";
import { PlayoffMatchup } from "../components/PlayoffMatchup.tsx";
import BowlBidCards, { type BowlBidSlot } from "../components/BowlBidCards.tsx";
import BowlSelectionShow from "../components/BowlSelectionShow.tsx";
import CfpRevealBoard from "../components/CfpRevealBoard.tsx";
import { BowlLogo } from "../components/BowlLogo.tsx";
import { COLLEGIATE_CONFERENCE_LOGOS } from "../../common/collegeNameAliases.ts";
import { COLLEGIATE_LOGO_MAP } from "../../common/collegeTeamLogos.ts";
import { useLocal } from "../util/local.ts";

type TeamToEdit = View<"playoffs">["teamsToEdit"][number];
type BowlTeam = NonNullable<View<"playoffs">["bowls"]>[number]["home"];

const Playoffs = ({
	canEdit,
	confNames,
	conferences,
	finalMatchups,
	matchups,
	numGamesPlayoffSeries,
	numGamesToWinSeries,
	playIns,
	playoffsByConf,
	season,
	series,
	extraSeries,
	teamsToEdit,
	bowls,
	selectionShow,
	fcsSelectionShow,
	mainSubdivision,
}: View<"playoffs">) => {
	useTitleBar({
		title: "Playoffs",
		jumpTo: true,
		jumpToSeason: season,
		dropdown: {
			fields: [{ key: "season", options: { type: "seasons" }, value: season }],
			view: "playoffs",
		},
	});
	const { userTid, collegiateMode } = useLocal(["userTid", "collegiateMode"]);

	const [editing, setEditing] = useState(false);
	const [teamsEdited, setTeamsEdited] = useState(teamsToEdit);
	const [selectedSubdivision, setSelectedSubdivision] = useState<
		"main" | "extra"
	>("main");
	const actuallyEditing = canEdit && editing;

	const currentDisplaySeries =
		selectedSubdivision === "main" ? series : (extraSeries ?? series);

	const numRounds = currentDisplaySeries.length;

	const numGamesPlayoffSeriesReflected: (number | undefined)[] = [
		...numGamesPlayoffSeries,
		...[...numGamesPlayoffSeries].reverse().slice(1),
	];
	for (const [i, row] of currentDisplaySeries.entries()) {
		if (row.length === 0) {
			numGamesPlayoffSeriesReflected[i] = undefined;
			numGamesPlayoffSeriesReflected[
				numGamesPlayoffSeriesReflected.length - 1 - i
			] = undefined;
		}
	}

	// Championship banner is placed with position relative, which overflows the ResponsiveTableWrapper in some cases unless this height is manually specified
	const tableRef = useRef<HTMLTableElement>(null);
	const [minTableHeight, setMinTableHeight] = useState(0);
	{
		let showingBanner = false;
		if (numRounds === numGamesPlayoffSeries.length) {
			const finals = series.at(-1)?.[0];
			if (finals) {
				const toWin = numGamesToWinSeries.at(-1);
				const homeWon = !finals.away || finals.home.won === toWin;
				const awayWon = finals.away?.won === toWin;
				if (homeWon || awayWon) {
					showingBanner = true;
				}
			}
		}
		useLayoutEffect(() => {
			const updateHeight = () => {
				if (tableRef.current) {
					const tableHeight = tableRef.current.scrollHeight;
					setMinTableHeight(tableHeight);
				} else {
					setMinTableHeight(0);
				}
			};
			updateHeight();

			window.addEventListener("optimizedResize", updateHeight);
			return () => {
				window.removeEventListener("optimizedResize", updateHeight);
			};
		}, [season, showingBanner]);
	}

	if (numRounds === 0) {
		return finalMatchups ? (
			<p>There were no playoffs this season.</p>
		) : (
			<p>
				Your league is configured to not have any playoff series. The league
				champion will be the 1st place team in the regular season. If you would
				like to change this, go to{" "}
				<a href={helpers.leagueUrl(["settings"])}>league settings</a> and change
				the "# Playoff Games" setting.
			</p>
		);
	}

	// HACK!! if you have a play-in tournament and one playoff round
	const numRoundsWithPlayIn = playIns && numRounds === 1 ? 1.5 : numRounds;

	const maxWidth = 210 * (2 * numRoundsWithPlayIn - 1);

	const tdStyle = { width: `${100 / (numRoundsWithPlayIn * 2 - 1)}%` };

	let maxNumCols = 0;

	const editingInfo = actuallyEditing
		? {
				byConf: playoffsByConf,
				onChange: (prevTeam: TeamToEdit, newTeam: TeamToEdit) => {
					// Swap seeds of these two teams
					setTeamsEdited((teams) =>
						teams.map((t) => {
							if (t.tid === prevTeam.tid) {
								return {
									...t,
									seed: newTeam.seed,
								};
							}

							if (t.tid === newTeam.tid) {
								return {
									...t,
									seed: prevTeam.seed,
								};
							}

							return t;
						}),
					);
				},
				teams: teamsEdited,
			}
		: undefined;

	// Hide "Best of X" footer if it's the same number of games every series
	const showFooter = numGamesPlayoffSeries.some(
		(numGames) => numGames !== numGamesPlayoffSeries[0],
	);

	const showCfpRounds = currentDisplaySeries.some((round) =>
		round.some((game) => game.name !== undefined),
	);
	const roundTitles = [
		"First round",
		"Second round",
		"Quarterfinals",
		"Semifinals",
		"National championship",
	];

	const mainShow = mainSubdivision === "fcs" ? fcsSelectionShow : selectionShow;
	const extraShow =
		mainSubdivision === "fcs" ? selectionShow : fcsSelectionShow;
	const activeShow = selectedSubdivision === "extra" ? extraShow : mainShow;
	const mainLabel = mainSubdivision === "fcs" ? "FCS Playoffs" : "FBS Playoffs";
	const extraLabel =
		mainSubdivision === "fcs" ? "FBS Playoffs" : "FCS Playoffs";
	const fbsBoardVisible = activeShow?.subdivision === "fbs";
	const fbsRevealInProgress = Boolean(selectionShow && !selectionShow.done);
	const fallbackBowlSlots: BowlBidSlot[] | undefined =
		collegiateMode &&
		bowls &&
		bowls.length > 0 &&
		!fbsBoardVisible &&
		!fbsRevealInProgress
			? bowls.map((bowl) => {
					const chipTeam = (
						team: BowlTeam,
					): NonNullable<BowlBidSlot["home"]> => {
						const conference =
							conferences.find((conf) => conf.cid === team.cid)?.name ?? "";
						const conferenceLogo = COLLEGIATE_CONFERENCE_LOGOS[conference];
						const imgURL =
							team.imgURLSmall ||
							team.imgURL ||
							(team.region ? COLLEGIATE_LOGO_MAP[team.region] : undefined);
						return {
							region: team.region,
							color: team.colors[0] ?? "#0C2340",
							won: team.regularSeason.won,
							lost: team.regularSeason.lost,
							tied: team.regularSeason.tied ?? 0,
							conference,
							userTeam: team.tid === userTid,
							...(imgURL ? { imgURL } : {}),
							...(conferenceLogo ? { conferenceLogo } : {}),
						};
					};
					const homeScore = bowl.homeScore;
					const awayScore = bowl.awayScore;
					const finished =
						bowl.done === true &&
						typeof homeScore === "number" &&
						typeof awayScore === "number";
					return {
						...(bowl.bowlId ? { bowlId: bowl.bowlId } : {}),
						name: bowl.name,
						...(bowl.city ? { city: bowl.city } : {}),
						...(bowl.dateLabel ? { dateLabel: bowl.dateLabel } : {}),
						...(finished ? { done: true, homeScore, awayScore } : {}),
						away: chipTeam(bowl.away),
						home: chipTeam(bowl.home),
					};
				})
			: undefined;

	return (
		<div style={{ maxWidth }}>
			{collegiateMode &&
			(extraShow || extraSeries?.some((round) => round.length > 0)) ? (
				<>
					<style
						dangerouslySetInnerHTML={{
							__html: `
						.playoff-tabs {
							display: flex;
							gap: 0.5rem;
							margin-bottom: 2rem;
							background: rgba(255, 255, 255, 0.03);
							border: 1px solid rgba(255, 255, 255, 0.08);
							padding: 0.4rem;
							border-radius: 12px;
							width: fit-content;
							backdrop-filter: blur(10px);
							-webkit-backdrop-filter: blur(10px);
						}
						.theme-light .playoff-tabs {
							background: rgba(0, 0, 0, 0.02);
							border: 1px solid rgba(0, 0, 0, 0.06);
						}
						.playoff-tab-btn {
							background: transparent;
							border: none;
							color: var(--bs-body-color);
							opacity: 0.6;
							padding: 0.6rem 1.5rem;
							font-weight: 700;
							font-size: 0.9rem;
							border-radius: 8px;
							cursor: pointer;
							transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
							display: flex;
							align-items: center;
							gap: 0.5rem;
						}
						.playoff-tab-btn:hover {
							opacity: 0.9;
							background: rgba(255, 255, 255, 0.05);
							transform: translateY(-1px);
						}
						.theme-light .playoff-tab-btn:hover {
							background: rgba(0, 0, 0, 0.03);
						}
						.playoff-tab-btn.active {
							opacity: 1;
							background: linear-gradient(135deg, #1e3c72, #2a5298);
							color: #fff !important;
							box-shadow: 0 4px 15px rgba(30, 60, 114, 0.4);
						}
						.theme-light .playoff-tab-btn.active {
							background: linear-gradient(135deg, #0052d4, #4364f7);
							box-shadow: 0 4px 15px rgba(67, 100, 247, 0.3);
						}
					`,
						}}
					/>
					<div className="playoff-tabs">
						<button
							className={clsx(
								"playoff-tab-btn",
								selectedSubdivision === "main" && "active",
							)}
							onClick={() => setSelectedSubdivision("main")}
						>
							{mainLabel}
						</button>
						<button
							className={clsx(
								"playoff-tab-btn",
								selectedSubdivision === "extra" && "active",
							)}
							onClick={() => setSelectedSubdivision("extra")}
						>
							{extraLabel}
						</button>
					</div>
				</>
			) : null}

			{!finalMatchups ? (
				<p>
					This is what the playoff matchups would be if the season ended right
					now.
				</p>
			) : canEdit ? (
				<div className="mb-3">
					<button
						className={clsx("btn", editing ? "btn-primary" : "btn-god-mode")}
						onClick={async () => {
							if (!editing) {
								setEditing(true);
							} else {
								await toWorker("main", "updatePlayoffTeams", teamsEdited);
								setEditing(false);
							}
						}}
					>
						{editing ? "Save changes" : "Edit playoff teams"}
					</button>
					{editing ? (
						<button
							className="btn btn-secondary ms-2"
							onClick={() => {
								setEditing(false);
								setTeamsEdited(teamsToEdit);
							}}
						>
							Cancel
						</button>
					) : null}
				</div>
			) : null}

			{(playoffsByConf === 2 || playoffsByConf === 4) && numRounds > 1 ? (
				<h2 className="d-none d-sm-block mb-2">
					{confNames[playoffsByConf === 2 ? 1 : 2]}{" "}
					<span className="float-end">{confNames[0]}</span>
				</h2>
			) : null}

			{activeShow && !activeShow.done ? (
				<BowlSelectionShow show={activeShow} />
			) : activeShow ? (
				<CfpRevealBoard show={activeShow} />
			) : showCfpRounds ? (
				<div className="mb-4">
					{currentDisplaySeries.map((round, roundIndex) =>
						round.length === 0 ? null : (
							<div key={roundIndex} className="mb-3">
								<h3 className="h5">{roundTitles[roundIndex] ?? "Playoff"}</h3>
								<div className="d-flex flex-wrap gap-3">
									{round.map((game, gameIndex) => (
										<div key={gameIndex} style={{ minWidth: 260 }}>
											<div className="small text-body-secondary d-flex align-items-center gap-1">
												<BowlLogo name={game.name} size={18} />
												<span>
													{game.name}
													{game.city ? ` · ${game.city}` : ""}
													{game.dateLabel ? ` · ${game.dateLabel}` : ""}
												</span>
											</div>
											<PlayoffMatchup
												numGamesToWinSeries={
													numGamesToWinSeries[roundIndex] ?? 1
												}
												season={season}
												series={game}
												userTid={userTid}
											/>
										</div>
									))}
								</div>
							</div>
						),
					)}
				</div>
			) : (
				<ResponsiveTableWrapper
					className={showFooter ? "mb-1" : "mb-3"}
					style={{ minHeight: minTableHeight, overflowY: "clip" }}
				>
					<table className="table-sm w-100" ref={tableRef}>
						<tbody>
							{matchups.map((row, i) => (
								<tr key={i}>
									{row.map((m, j) => {
										if (j + 1 > maxNumCols) {
											// eslint-disable-next-line react-hooks/immutability -- https://github.com/react/react/issues/31569
											maxNumCols = j + 1;
										}
										const finals =
											m.matchup[0] === numGamesPlayoffSeries.length - 1;

										return (
											<td key={j} rowSpan={m.rowspan} style={tdStyle}>
												<PlayoffMatchup
													bannerForWinner={finals}
													numGamesToWinSeries={
														numGamesToWinSeries[m.matchup[0]]
													}
													season={season}
													series={
														currentDisplaySeries[m.matchup[0]]![m.matchup[1]]
													}
													userTid={userTid}
													editing={editingInfo}
												/>
											</td>
										);
									})}
								</tr>
							))}
						</tbody>
						{showFooter ? (
							<tfoot>
								<tr className="text-center text-body-secondary">
									{numGamesPlayoffSeriesReflected.map((numGames, i) => {
										let text = null;
										if (numGames !== undefined) {
											text = `Best of ${numGames}`;
										}

										// Div wrapper is needed if you have a play-in tournament and one playoff round
										return (
											<td key={i}>
												<div
													style={
														numRoundsWithPlayIn === 1.5 ? tdStyle : undefined
													}
												>
													{text}
												</div>
											</td>
										);
									})}
								</tr>
							</tfoot>
						) : null}
					</table>
				</ResponsiveTableWrapper>
			)}

			{playoffsByConf === 4 ? (
				<h2 className="d-none d-sm-block mb-3">
					{confNames[3]} <span className="float-end">{confNames[1]}</span>
				</h2>
			) : (
				<div className="mb-3" />
			)}

			{playIns ? (
				<>
					<h2>Play-In Tournament</h2>
					<p className="mb-2">
						The {helpers.plural("winner", playIns.length)} of the{" "}
						{playIns[0]![0].home.seed}/{playIns[0]![0].away.seed}{" "}
						{helpers.plural("game makes", playIns.length, "games make")} the{" "}
						playoffs. Then the{" "}
						{helpers.plural("loser plays", playIns.length, "losers play")} the{" "}
						{helpers.plural("winner", playIns.length)} of the{" "}
						{playIns[0]![1].home.seed}/{playIns[0]![1].away.seed}{" "}
						{helpers.plural("game", playIns.length)} for the final playoffs{" "}
						spot.
					</p>
					{[...playIns].reverse().map((playIn, i) => {
						return (
							<ResponsiveTableWrapper key={i}>
								<table className="table-sm w-100">
									<tbody>
										<tr>
											<td style={tdStyle}>
												<PlayoffMatchup
													numGamesToWinSeries={1}
													season={season}
													series={playIn[0]}
													userTid={userTid}
													extraHighlight
													editing={editingInfo}
												/>
											</td>
											<td style={tdStyle} rowSpan={2}>
												{playIn[2] ? (
													<PlayoffMatchup
														numGamesToWinSeries={1}
														season={season}
														series={playIn[2]}
														userTid={userTid}
														extraHighlight
													/>
												) : null}
											</td>
											{range(maxNumCols - 2).map((j) => (
												<td key={j} style={tdStyle} />
											))}
										</tr>
										<tr>
											<td style={tdStyle}>
												<PlayoffMatchup
													numGamesToWinSeries={1}
													season={season}
													series={playIn[1]}
													userTid={userTid}
													editing={editingInfo}
												/>
											</td>
										</tr>
									</tbody>
								</table>
							</ResponsiveTableWrapper>
						);
					})}
				</>
			) : null}

			{fallbackBowlSlots ? (
				<div className="mt-5 mb-5">
					<BowlBidCards slots={fallbackBowlSlots} />
				</div>
			) : null}
		</div>
	);
};

export default Playoffs;
