import { MoreLinks } from "../../components/MoreLinks.tsx";
import { RetiredPlayers } from "../../components/RetiredPlayers.tsx";
import useTitleBar from "../../hooks/useTitleBar.tsx";
import AwardsAndChamp from "./AwardsAndChamp.tsx";
import Team from "./Team.tsx";
import type { View } from "../../../common/types.ts";
import { useLocal } from "../../util/local.ts";
import {
	getAllConferenceSectionTitle,
	getHonorTeamTierLabel,
	getHonorTeamSectionTitle,
} from "../../../common/awardDisplayNames.ts";
export type ActualProps = Exclude<
	View<"history">,
	{ invalidSeason: true; season: number }
> & { userTid: number };

const History = (props: View<"history">) => {
	const { invalidSeason, season } = props;

	useTitleBar({
		title: "Season Summary",
		jumpTo: true,
		jumpToSeason: season,
		dropdownView: "history",
		dropdownFields: {
			seasonsHistory: season,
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

	const { awards, champ, confs, retiredPlayers, retiredStat } =
		props as ActualProps;

	return (
		<>
			<MoreLinks type="awards" page="history" season={season} />

			<div className="row">
				<div className="col-md-3 col-sm-4 col-12">
					<AwardsAndChamp
						awards={awards}
						champ={champ}
						confs={confs}
						season={season}
						userTid={userTid}
					/>
				</div>
				<div className="col-xl-2 col-md-3 col-sm-4 col-6">
					<Team
						className="mb-3"
						name={getHonorTeamTierLabel(
							awards.allLeague[0].title,
							"allLeague",
							collegiateMode,
						)}
						season={season}
						team={awards.allLeague[0].players}
						userTid={userTid}
					/>
					<Team
						className="mb-3"
						name={getHonorTeamTierLabel(
							awards.allLeague[1].title,
							"allLeague",
							collegiateMode,
						)}
						season={season}
						team={awards.allLeague[1].players}
						userTid={userTid}
					/>
				</div>
				<div className="col-xl-2 col-md-3 col-sm-4 col-6">
					<Team
						className="mb-3"
						name={getHonorTeamSectionTitle("allRookie", collegiateMode)}
						season={season}
						team={awards.allRookie}
						userTid={userTid}
					/>
				</div>
				{collegiateMode && awards.allConference?.length > 0 ? (
					<div className="col-md-3 col-sm-4 col-6">
						{awards.allConference.map((conf) => (
							<Team
								key={conf.cid}
								className="mb-3"
								name={getAllConferenceSectionTitle(conf.name)}
								nested
								season={season}
								team={conf.teams}
								userTid={userTid}
							/>
						))}
					</div>
				) : null}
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
