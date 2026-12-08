import { dropdownOptions } from "../hooks/useDropdownOptions.tsx";
import useTitleBar from "../hooks/useTitleBar.tsx";
import type { View } from "../../common/types.ts";
import { useLocal } from "../util/local.ts";
import { PlayerProfile } from "./Player/PlayerProfile.tsx";
import {
	getPlayerProfileOptions,
	getPlayerProfilePath,
} from "./Player/playerProfileNav.ts";

const PlayerCollegeCareer = (props: View<"playerCollegeCareer">) => {
	const { collegeLid, gameLogSeason, player, proPid, retired } = props;
	const { challengeNoRatings, season: currentSeason } = useLocal([
		"challengeNoRatings",
		"season",
	]);
	const showRatings = !challengeNoRatings || retired;

	const playerProfileOptions = getPlayerProfileOptions({
		showCollegeCareer: true,
		showProCareer: false,
	});

	useTitleBar({
		title: player.name,
		dropdown: {
			fields: [
				{
					key: "profile",
					label: "Player page",
					options:
						playerProfileOptions?.map((o) => ({
							key: o.key,
							label:
								(o as unknown as { value?: string; label?: string }).value ??
								(o as unknown as { label?: string }).label ??
								String(o.key),
						})) ?? dropdownOptions.playerProfile,
					value: "collegeCareer",
				},
			],
			urlOverride: ({ profile }) => {
				const path = getPlayerProfilePath({
					playerProfile: String(profile),
					pid: proPid,
					gameLogSeason,
					collegiateMode: false,
				});
				return typeof path === "string" ? ["player", proPid] : path;
			},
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
