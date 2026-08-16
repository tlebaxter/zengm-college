import useTitleBar from "../../hooks/useTitleBar.tsx";
import type { View } from "../../../common/types.ts";
import { PLAYER } from "../../../common/constants.ts";
import { useLocal } from "../../util/local.ts";
import { PlayerProfile } from "./PlayerProfile.tsx";
import {
	getPlayerProfileOptions,
	getPlayerProfileUrl,
	hasLinkedCollegeCareer,
	hasLinkedProCareer,
} from "./playerProfileNav.ts";

const Player2 = (props: View<"player">) => {
	const { customMenu, player, retired } = props;
	const {
		challengeNoRatings,
		collegiateMode,
		season: currentSeason,
	} = useLocal(["challengeNoRatings", "collegiateMode", "season"]);
	const showRatings = !challengeNoRatings || retired;
	const showCollegeCareer = hasLinkedCollegeCareer(
		player.feederCareer,
		collegiateMode,
	);
	const showProCareer = hasLinkedProCareer(player.feederCareer, collegiateMode);
	const playerProfileOptions = getPlayerProfileOptions({
		showCollegeCareer,
		showProCareer,
	});

	useTitleBar({
		title: player.name,
		customMenu,
		dropdownView: "player",
		dropdownFields:
			player.tid !== PLAYER.UNDRAFTED || showCollegeCareer || showProCareer
				? {
						playerProfile: "overview",
					}
				: undefined,
		dropdownCustomOptions: playerProfileOptions
			? {
					playerProfile: playerProfileOptions,
				}
			: undefined,
		dropdownCustomURL: (fields) => {
			let gameLogSeason;
			if (player.stats.length > 0) {
				gameLogSeason = player.stats.at(-1)!.season;
			} else if (player.ratings.length > 0) {
				gameLogSeason = player.ratings.at(-1)!.season;
			} else {
				gameLogSeason = currentSeason;
			}

			return getPlayerProfileUrl({
				playerProfile: String(fields.playerProfile),
				pid: player.pid,
				gameLogSeason,
				feederCareer: player.feederCareer,
				collegiateMode,
			});
		},
	});

	return (
		<PlayerProfile
			{...props}
			currentSeason={currentSeason}
			showRatings={showRatings}
		/>
	);
};

export default Player2;
