import type { Conditions } from "../../../common/types.ts";
import { league } from "../index.ts";
import createStreamFromLeagueObject from "../league/create/createStreamFromLeagueObject.ts";
import { getDefaultSettings } from "../../views/newLeague.ts";
import type { NewLeagueSettings } from "../../views/settings.ts";
import { getNewLeagueLid } from "../../util/getNewLeagueLid.ts";
import updateMeta from "../league/updateMeta.ts";
import { DEFAULT_CONFS, DEFAULT_DIVS } from "../../../common/constants.ts";
import { idb } from "../../db/index.ts";
import { helpers } from "../../util/index.ts";

const linkFeederLeagues = async (collegeLid: number, proLid: number) => {
	const tx = await idb.meta.transaction("leagues", "readwrite");
	const college = await tx.store.get(collegeLid);
	const pro = await tx.store.get(proLid);
	if (college) {
		college.linkedProLid = proLid;
		college.feederRole = "college";
		await tx.store.put(college);
	}
	if (pro) {
		pro.linkedCollegeLid = collegeLid;
		pro.feederRole = "pro";
		await tx.store.put(pro);
	}
	await tx.done;
};

const createLinkedProLeague = async ({
	collegeLid,
	collegeName,
	startingSeason,
	conditions,
	proLid: proLidInput,
}: {
	collegeLid: number;
	collegeName: string;
	startingSeason: number;
	conditions: Conditions;
	proLid?: number;
}) => {
	const proLid = proLidInput ?? (await getNewLeagueLid());

	// Creating a league deletes any existing league at that lid, so a collision here would silently destroy the college league
	if (proLid === collegeLid) {
		throw new Error(
			`Linked pro league lid ${proLid} is the same as the college league lid`,
		);
	}

	const proName = `${collegeName} Pro`;
	const defaultSettings = getDefaultSettings();
	const proTeams = helpers.addPopRank(helpers.getTeamsDefault());
	const stream = createStreamFromLeagueObject({});

	await league.createStream(stream, {
		conditions,
		confs: DEFAULT_CONFS,
		divs: DEFAULT_DIVS,
		fromFile: {
			gameAttributes: undefined,
			hasRookieContracts: false,
			maxGid: undefined,
			startingSeason,
			teams: undefined,
			version: undefined,
		},
		getLeagueOptions: undefined,
		keptKeys: new Set([
			"gameAttributes",
			"teams",
			"players",
			"draftPicks",
			"schedule",
			"teamSeasons",
			"teamStats",
		]),
		lid: proLid,
		name: proName,
		setLeagueCreationStatus: () => {},
		settings: {
			...defaultSettings,
			collegiateMode: false,
			feederLinkedPro: false,
			feederViewOnly: true,
			spectator: true,
		} as NewLeagueSettings & { feederLinkedPro?: boolean },
		shuffleRosters: false,
		startingSeasonFromInput: String(startingSeason),
		teamsFromInput: proTeams,
		tid: 0,
	});

	// Start on the same preseason as the college league so both seasons can be
	// played. The draft waits until college graduates are exported.
	await league.setGameAttributes({
		feederEnabled: false,
		feederViewOnly: true,
		season: startingSeason,
		spectator: true,
		userTids: [],
	});

	await updateMeta(
		{
			feederRole: "pro",
			linkedCollegeLid: collegeLid,
			name: proName,
		},
		proLid,
		true,
	);

	await linkFeederLeagues(collegeLid, proLid);

	return proLid;
};

export default createLinkedProLeague;
