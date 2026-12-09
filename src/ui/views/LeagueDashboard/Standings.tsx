import clsx from "clsx";
import { helpers } from "../../util/helpers.ts";
import { ColHeader, getPtsOrGBCol, TeamColumn } from "../Standings.tsx";
import type { View } from "../../../common/types.ts";
import { getColAlignClass } from "../../util/getColAlignClass.ts";
import { useLocal } from "../../util/local.ts";

const width100 = {
	width: "100%",
};

const Standings = ({
	conferenceName,
	conferenceStandings,
	confOrAllTeams,
	maxPlayoffSeed,
	maxPlayoffSeedNoPlayIn,
	playoffsByConf,
	pointsFormula,
	tid,
	usePts,
}: Pick<
	View<"leagueDashboard">,
	| "conferenceName"
	| "conferenceStandings"
	| "confOrAllTeams"
	| "maxPlayoffSeed"
	| "maxPlayoffSeedNoPlayIn"
	| "playoffsByConf"
	| "pointsFormula"
	| "tid"
	| "usePts"
>) => {
	const { season } = useLocal(["season"]);
	const maxRank = Math.max(
		...confOrAllTeams.map((t: (typeof confOrAllTeams)[number]) => t.rank),
	);
	const ptsOrGBCol = getPtsOrGBCol({ pointsFormula, usePts });
	const standingsLabel =
		conferenceName ?? (conferenceStandings ? "Conference" : "League");
	// A line marks the playoff cutoff only when these rows are the playoff
	// seeds. Conference position is not a national seed.
	const showPlayoffSeparator = playoffsByConf !== false || !conferenceStandings;

	return (
		<>
			<table className="table table-striped table-borderless table-sm mb-1">
				<thead>
					<tr>
						<th style={width100}>{standingsLabel}</th>
						<ColHeader col={ptsOrGBCol} />
					</tr>
				</thead>
				<tbody>
					{confOrAllTeams.map(
						(t: (typeof confOrAllTeams)[number], i: number) => {
							return (
								<tr
									key={t.tid}
									className={clsx({
										separator:
											showPlayoffSeparator &&
											(i === maxPlayoffSeed - 1 ||
												i === maxPlayoffSeedNoPlayIn - 1) &&
											i < confOrAllTeams.length - 1,
										"table-info": t.tid === tid,
									})}
								>
									<TeamColumn rank={t.rank} maxRank={maxRank} t={t} />
									<td className={getColAlignClass(ptsOrGBCol)}>
										{usePts ? Math.round(t.seasonAttrs.pts) : t.gb}
									</td>
								</tr>
							);
						},
					)}
				</tbody>
			</table>
			<a
				href={helpers.leagueUrl(
					conferenceStandings ? ["standings", season, "conf"] : ["standings"],
				)}
			>
				» {conferenceStandings ? "Conference" : "League"} Standings
			</a>
		</>
	);
};

export default Standings;
