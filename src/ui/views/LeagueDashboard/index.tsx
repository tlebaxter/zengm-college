import useTitleBar from "../../hooks/useTitleBar.tsx";
import { helpers } from "../../util/helpers.ts";
import { PlayoffMatchup } from "../../components/PlayoffMatchup.tsx";
import Leaders from "./Leaders.tsx";
import Standings from "./Standings.tsx";
import StartingLineup from "./StartingLineup.tsx";
import TeamStats from "./TeamStats.tsx";
import type { View } from "../../../common/types.ts";
import Headlines from "./Headlines.tsx";
import { Inbox } from "./Inbox.tsx";
import { useLocal } from "../../util/local.ts";

const LeagueDashboard = ({
	abbrev,
	att,
	cash,
	conferenceName,
	conferenceStandings,
	confOrAllTeams,
	events,
	leagueLeaders,
	lost,
	maxPlayoffSeed,
	maxPlayoffSeedNoPlayIn,
	messages,
	numGamesToWinSeries,
	numPlayersOnCourt,
	otl,
	payroll,
	playoffRoundsWon,
	playoffsByConf,
	pointsFormula,
	profit,
	rank,
	revenue,
	roundsWonText,
	series,
	seriesTitle,
	showPlayoffSeries,
	starters,
	startersStats,
	teamLeaders,
	teamStats,
	teams,
	tid,
	tied,
	usePts,
	won,
	alumniWealth,
	boosterStrength,
	nilPoolLimit,
	nilPoolLimitDelta,
	prestige,
	feeder,
}: View<"leagueDashboard">) => {
	useTitleBar({
		title: "Dashboard",
		dropdown: {
			view: "leagueDashboard",
			fields: [{ key: "team", options: { type: "teams" }, value: tid }],
		},
	});

	const { luxuryPayroll, salaryCap, salaryCapType, season, collegiateMode } =
		useLocal([
			"luxuryPayroll",
			"salaryCap",
			"salaryCapType",
			"season",
			"collegiateMode",
		]);

	const teamUrlPart = `${abbrev}_${tid}`;

	return (
		<>
			<div className="row">
				<div className="col-xl-7 col-lg-8">
					<div className="row">
						<div className="col-sm-4 mb-sm-3">
							{showPlayoffSeries && series ? (
								<>
									<div className="mb-1 mt-2">
										<b>{seriesTitle}</b>
									</div>
									<PlayoffMatchup
										expandTeamNames
										numGamesToWinSeries={numGamesToWinSeries}
										season={season}
										series={series}
										userTid={tid}
									/>
									<div className="mt-1 mb-sm-3">
										<a href={helpers.leagueUrl(["playoffs"])}>» Playoffs</a>
									</div>
								</>
							) : null}
							<div className="d-none d-sm-block mt-2">
								<Standings
									conferenceName={conferenceName}
									conferenceStandings={conferenceStandings}
									confOrAllTeams={confOrAllTeams}
									maxPlayoffSeed={maxPlayoffSeed}
									maxPlayoffSeedNoPlayIn={maxPlayoffSeedNoPlayIn}
									playoffsByConf={playoffsByConf}
									pointsFormula={pointsFormula}
									usePts={usePts}
									tid={tid}
								/>
							</div>
						</div>
						<div className="col-sm-8">
							<div className="text-center mb-3">
								<span style={{ fontSize: "3rem" }}>
									{won}-{lost}
									{otl > 0 ? <>-{otl}</> : null}
									{tied > 0 ? <>-{tied}</> : null}
								</span>
								<br />
								<span style={{ fontSize: "1.5rem" }}>
									{playoffRoundsWon < 0 && !roundsWonText ? (
										<span>
											{helpers.ordinal(rank)} in{" "}
											{conferenceName ??
												(conferenceStandings ? "conference" : "league")}
										</span>
									) : (
										<span className="d-none d-sm-inline">{roundsWonText}</span>
									)}
								</span>
							</div>

							<div className="row">
								<div className="col-6">
									<Leaders
										leagueLeaders={leagueLeaders}
										teamLeaders={teamLeaders}
										teamUrlPart={teamUrlPart}
									/>
									{messages ? <Inbox messages={messages} /> : null}
								</div>
								<div className="col-6">
									<TeamStats teamStats={teamStats} />
									<h2>Finances</h2>
									<div className="mb-3">
										Avg Attendance: {helpers.numberWithCommas(Math.round(att))}
										<br />
										Revenue (YTD): {helpers.formatCurrency(revenue, "M")}
										<br />
										Profit (YTD): {helpers.formatCurrency(profit, "M")}
										<br />
										Cash: {helpers.formatCurrency(cash / 1000, "M")}
										<br />
										{collegiateMode ? (
											<>
												Roster NIL Payroll:{" "}
												{helpers.formatCurrency(payroll / 1000, "M")}
												<br />
												Booster NIL Pool:{" "}
												{helpers.formatCurrency(
													(nilPoolLimit ?? 0) / 1000,
													"M",
												)}
												{nilPoolLimitDelta !== undefined ? (
													<>
														{" "}
														({nilPoolLimitDelta >= 0 ? "+" : ""}
														{helpers.formatCurrency(
															nilPoolLimitDelta / 1000,
															"M",
														)}{" "}
														vs last season)
													</>
												) : null}
												<br />
												Prestige: {Math.round(prestige)} | Alumni Wealth:{" "}
												{Math.round(alumniWealth)} | Booster Momentum:{" "}
												{Math.round(boosterStrength)}
											</>
										) : (
											<>
												Payroll: {helpers.formatCurrency(payroll / 1000, "M")}
												<br />
												{salaryCapType === "none" ? (
													<>
														Luxury Tax:{" "}
														{helpers.formatCurrency(luxuryPayroll / 1000, "M")}
													</>
												) : (
													<>
														Salary Cap:{" "}
														{helpers.formatCurrency(salaryCap / 1000, "M")}
													</>
												)}
											</>
										)}
										<br />
										<a href={helpers.leagueUrl(["team_finances", teamUrlPart])}>
											» Team Finances
										</a>
										<br />
										<a href={helpers.leagueUrl(["league_finances"])}>
											» League Finances
										</a>
									</div>
									{feeder ? (
										<>
											<h2>Alumni Pro Draft</h2>
											<div className="mb-3">
												{feeder.schoolCount} from your program in the{" "}
												{feeder.season} pro draft class
												{feeder.exportStatus === "complete"
													? ` (${feeder.draftedCount} drafted)`
													: feeder.exportStatus
														? ` (status: ${feeder.exportStatus})`
														: null}
												<br />
												<a href={helpers.leagueUrl(["feeder_alumni"])}>
													» Alumni board
												</a>
												{feeder.proLid !== undefined ? (
													<>
														<br />
														<a href={`/l/${feeder.proLid}`}>
															» Open pro league
														</a>
													</>
												) : null}
											</div>
										</>
									) : null}
								</div>
							</div>
						</div>
					</div>
					<StartingLineup
						numPlayersOnCourt={numPlayersOnCourt}
						starters={starters}
						startersStats={startersStats}
						teamUrlPart={teamUrlPart}
					/>
				</div>
				<div className="col-xl-5 col-lg-4 mb-3">
					<Headlines events={events} season={season} teams={teams} tid={tid} />
				</div>
			</div>
		</>
	);
};

export default LeagueDashboard;
