import { ResponsiveTableWrapper } from "../components/ResponsiveTableWrapper.tsx";
import useTitleBar from "../hooks/useTitleBar.tsx";
import type { View } from "../../common/types.ts";
import { helpers } from "../util/helpers.ts";
import { toWorker } from "../util/toWorker.ts";
import { useLayoutEffect, useRef, useState } from "react";
import clsx from "clsx";
import { range } from "../../common/utils.ts";
import { PlayoffMatchup } from "../components/PlayoffMatchup.tsx";
import BowlSelectionShow from "../components/BowlSelectionShow.tsx";
import CfpRevealBoard from "../components/CfpRevealBoard.tsx";
import { BowlLogo } from "../components/BowlLogo.tsx";
import { COLLEGIATE_LOGO_MAP } from "../../common/collegeTeamLogos.ts";
import { useLocal } from "../util/local.ts";

type TeamToEdit = View<"playoffs">["teamsToEdit"][number];

const Playoffs = ({
	canEdit,
	confNames,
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
	const fbsRevealDone = !selectionShow || selectionShow.done;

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

			{collegiateMode && bowls && bowls.length > 0 && fbsRevealDone && (
				<div className="mt-5 mb-5">
					<style
						dangerouslySetInnerHTML={{
							__html: `
						.bowl-grid {
							display: grid;
							grid-template-columns: repeat(auto-fit, minmax(310px, 1fr));
							gap: 1.5rem;
						}
						.bowl-card {
							background: rgba(255, 255, 255, 0.04);
							border: 1px solid rgba(255, 255, 255, 0.08);
							backdrop-filter: blur(12px);
							-webkit-backdrop-filter: blur(12px);
							transition: transform 0.3s cubic-bezier(0.25, 0.8, 0.25, 1), box-shadow 0.3s ease, border-color 0.3s ease;
							box-shadow: 0 4px 30px rgba(0, 0, 0, 0.1);
							border-radius: 14px;
							padding: 1.25rem;
						}
						.bowl-card:hover {
							transform: translateY(-4px);
							border-color: rgba(255, 255, 255, 0.2);
							box-shadow: 0 10px 30px rgba(0, 0, 0, 0.25);
						}
						.theme-light .bowl-card {
							background: rgba(0, 0, 0, 0.03);
							border: 1px solid rgba(0, 0, 0, 0.08);
							box-shadow: 0 4px 30px rgba(0, 0, 0, 0.05);
						}
						.theme-light .bowl-card:hover {
							border-color: rgba(0, 0, 0, 0.15);
							box-shadow: 0 10px 30px rgba(0, 0, 0, 0.1);
						}
						.champ-badge {
							background: linear-gradient(135deg, #ffd700, #ffa500);
							color: #000 !important;
							font-weight: 800;
							font-size: 0.65rem;
							padding: 0.15rem 0.45rem;
							border-radius: 4px;
							text-transform: uppercase;
							letter-spacing: 0.05em;
							display: inline-flex;
							align-items: center;
							margin-left: 0.5rem;
							vertical-align: middle;
							box-shadow: 0 0 10px rgba(255, 215, 0, 0.4);
						}
					`,
						}}
					/>
					<h2
						className="mb-4"
						style={{ fontWeight: 800, letterSpacing: "-0.02em" }}
					>
						Postseason Bowl Games
					</h2>
					<div className="bowl-grid">
						{bowls.map((bowl, idx) => {
							const homeWinner =
								bowl.done === true &&
								(bowl.homeScore ?? 0) > (bowl.awayScore ?? 0);
							const awayWinner =
								bowl.done === true &&
								(bowl.awayScore ?? 0) > (bowl.homeScore ?? 0);

							const formatRecord = (team: {
								regularSeason?: {
									won: number;
									lost: number;
									tied?: number;
								};
							}) => {
								if (!team.regularSeason) {
									return "";
								}
								const { won, lost, tied } = team.regularSeason;
								return `${won}-${lost}${tied ? `-${tied}` : ""}`;
							};
							const teamLogo = (team: {
								imgURLSmall?: string;
								region?: string;
							}) =>
								team.imgURLSmall ||
								(team.region ? COLLEGIATE_LOGO_MAP[team.region] : undefined);

							return (
								<div
									key={idx}
									className="bowl-card d-flex flex-column justify-content-between"
								>
									<div>
										<div className="d-flex justify-content-between align-items-center mb-3">
											<div className="d-flex align-items-center gap-2">
												<BowlLogo
													bowlId={bowl.bowlId}
													name={bowl.name}
													size={40}
												/>
												<div>
													<span
														style={{
															fontSize: "0.8rem",
															fontWeight: 700,
															opacity: 0.6,
															letterSpacing: "0.05em",
															textTransform: "uppercase",
														}}
													>
														{bowl.name}
													</span>
													<div className="small fw-normal">
														{[bowl.city, bowl.dateLabel]
															.filter(Boolean)
															.join(" · ")}
														{bowl.tieIn ? <div>{bowl.tieIn}</div> : null}
														{typeof bowl.payout === "number" ? (
															<div>
																{helpers.formatCurrency(
																	bowl.payout / 1000,
																	"M",
																)}{" "}
																per team
															</div>
														) : null}
													</div>
												</div>
											</div>
											{bowl.done ? (
												<span
													className="badge bg-success"
													style={{ fontSize: "0.7rem", fontWeight: 600 }}
												>
													FINAL
												</span>
											) : (
												<span
													className="badge bg-secondary"
													style={{ fontSize: "0.7rem", fontWeight: 600 }}
												>
													SCHEDULED
												</span>
											)}
										</div>

										{/* Away Team */}
										<div className="d-flex align-items-center justify-content-between mb-2">
											<div className="d-flex align-items-center">
												{teamLogo(bowl.away) ? (
													<img
														src={teamLogo(bowl.away)}
														alt={bowl.away.region}
														style={{
															width: 28,
															height: 28,
															marginRight: "0.75rem",
															objectFit: "contain",
														}}
													/>
												) : null}
												<div>
													<span style={{ fontWeight: awayWinner ? 800 : 500 }}>
														{bowl.away.region} {bowl.away.name}
													</span>
													<span
														className="ms-2"
														style={{ fontSize: "0.8rem", opacity: 0.6 }}
													>
														({formatRecord(bowl.away)})
													</span>
													{awayWinner && (
														<span className="champ-badge">CHAMP</span>
													)}
												</div>
											</div>
											<div
												style={{
													fontSize: "1.1rem",
													fontWeight: awayWinner ? 800 : 500,
												}}
											>
												{bowl.done ? bowl.awayScore : ""}
											</div>
										</div>

										{/* Home Team */}
										<div className="d-flex align-items-center justify-content-between">
											<div className="d-flex align-items-center">
												{teamLogo(bowl.home) ? (
													<img
														src={teamLogo(bowl.home)}
														alt={bowl.home.region}
														style={{
															width: 28,
															height: 28,
															marginRight: "0.75rem",
															objectFit: "contain",
														}}
													/>
												) : null}
												<div>
													<span style={{ fontWeight: homeWinner ? 800 : 500 }}>
														{bowl.home.region} {bowl.home.name}
													</span>
													<span
														className="ms-2"
														style={{ fontSize: "0.8rem", opacity: 0.6 }}
													>
														({formatRecord(bowl.home)})
													</span>
													{homeWinner && (
														<span className="champ-badge">CHAMP</span>
													)}
												</div>
											</div>
											<div
												style={{
													fontSize: "1.1rem",
													fontWeight: homeWinner ? 800 : 500,
												}}
											>
												{bowl.done ? bowl.homeScore : ""}
											</div>
										</div>
									</div>
								</div>
							);
						})}
					</div>
				</div>
			)}
		</div>
	);
};

export default Playoffs;
