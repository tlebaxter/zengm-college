import useTitleBar from "../hooks/useTitleBar.tsx";
import type { View } from "../../common/types.ts";
import { useLocal } from "../util/local.ts";
import { PlayerProfile } from "./Player/PlayerProfile.tsx";
import {
	getPlayerProfileOptions,
	getPlayerProfileUrl,
} from "./Player/playerProfileNav.ts";

const PlayerCollegeCareer = (props: View<"playerCollegeCareer">) => {
	const { collegeLid, gameLogSeason, player, proPid, retired } = props;
	const { challengeNoRatings, season: currentSeason } = useLocal([
		"challengeNoRatings",
		"season",
	]);
	const showRatings = !challengeNoRatings || retired;

	useTitleBar({
		title: player.name,
		dropdownView: "player_college_career",
		dropdownFields: {
			playerProfile: "collegeCareer",
		},
		dropdownCustomOptions: {
			playerProfile: getPlayerProfileOptions({
				showCollegeCareer: true,
				showProCareer: false,
			})!,
		},
		dropdownCustomURL: (fields) => {
			return getPlayerProfileUrl({
				playerProfile: String(fields.playerProfile),
				pid: proPid,
				gameLogSeason,
				collegiateMode: false,
			});
		},
	});

	return (
		<PlayerProfile
			{...props}
			careerLid={collegeLid}
			collegeCareerView
			currentSeason={currentSeason}
			customMenu={undefined}
			showRatings={showRatings}
		/>
	);
};

export default PlayerCollegeCareer;
