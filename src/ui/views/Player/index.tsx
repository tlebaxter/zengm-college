import { dropdownOptions } from "../../hooks/useDropdownOptions.tsx";
import useTitleBar from "../../hooks/useTitleBar.tsx";
import type { View } from "../../../common/types.ts";
import { PLAYER } from "../../../common/constants.ts";
import { useLocal } from "../../util/local.ts";
import { PlayerProfile } from "./PlayerProfile.tsx";
import {
	getPlayerProfileOptions,
	getPlayerProfilePath,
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
		dropdown:
			player.tid !== PLAYER.UNDRAFTED || showCollegeCareer || showProCareer
				? {
						fields: [
							{
								key: "profile",
								label: "Player page",
								options:
									playerProfileOptions?.map((o) => ({
										key: o.key,
										label:
											(o as unknown as { value?: string; label?: string })
												.value ??
											(o as unknown as { label?: string }).label ??
											String(o.key),
									})) ?? dropdownOptions.playerProfile,
								value: "overview",
							},
						],
						urlOverride: ({ profile }) => {
							let gameLogSeason;
							if (player.stats.length > 0) {
								gameLogSeason = player.stats.at(-1)!.season;
							} else if (player.ratings.length > 0) {
								gameLogSeason = player.ratings.at(-1)!.season;
							} else {
								gameLogSeason = currentSeason;
							}

							const path = getPlayerProfilePath({
								playerProfile: String(profile),
								pid: player.pid,
								gameLogSeason,
								feederCareer: player.feederCareer,
								collegiateMode,
							});
							// Cross-league pro career is an absolute URL; the dropdown
							// only builds in-league URLs, so fall back to this player.
							return typeof path === "string" ? ["player", player.pid] : path;
						},
					}
				: undefined,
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
