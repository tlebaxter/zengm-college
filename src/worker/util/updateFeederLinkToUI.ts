import { helpers as commonHelpers } from "../../common/helpers.ts";
import type {
	FeederLinkLocal,
	FeederRole,
	League,
} from "../../common/types.ts";
import { idb } from "../db/index.ts";
import { getFeederDraftExport } from "../db/feederDraftExports.ts";
import { isFeederAwaitingCollegeResign } from "../core/feeder/feederDraftPhase.ts";
import { g, toUI } from "./index.ts";

export const buildFeederLinkLocal = ({
	awaitingCollegeResign = false,
	collegeLid,
	collegeMeta,
	currentLid,
	proLid,
	proMeta,
}: {
	awaitingCollegeResign?: boolean;
	collegeLid: number;
	collegeMeta: League;
	currentLid: number;
	proLid: number;
	proMeta: League;
}): FeederLinkLocal => {
	const activeRole: FeederRole = currentLid === collegeLid ? "college" : "pro";
	const collegeTeamLabel =
		`${collegeMeta.teamRegion} ${collegeMeta.teamName}`.trim();

	return {
		activeRole,
		awaitingCollegeResign,
		collegeAlumniUrl: commonHelpers.leagueUrlBase(collegeLid, [
			"feeder_alumni",
		]),
		collegeDashboardUrl: commonHelpers.leagueUrlBase(collegeLid, []),
		collegeLeagueName: collegeMeta.name,
		collegeLid,
		collegeRosterUrl: commonHelpers.leagueUrlBase(collegeLid, ["roster"]),
		collegeTeamLabel,
		proDashboardUrl: commonHelpers.leagueUrlBase(proLid, []),
		proDraftUrl: commonHelpers.leagueUrlBase(proLid, ["draft"]),
		proLeagueName: proMeta.name,
		proLid,
	};
};

export const resolveFeederLeagueIds = ({
	currentLid,
	currentMeta,
	feederEnabled,
	feederProLid,
}: {
	currentLid: number;
	currentMeta: League | undefined;
	feederEnabled: boolean;
	feederProLid: number | undefined;
}): { collegeLid: number; proLid: number } | undefined => {
	if (
		currentMeta?.feederRole === "college" &&
		currentMeta.linkedProLid !== undefined
	) {
		return {
			collegeLid: currentLid,
			proLid: currentMeta.linkedProLid,
		};
	}

	if (
		currentMeta?.feederRole === "pro" &&
		currentMeta.linkedCollegeLid !== undefined
	) {
		return {
			collegeLid: currentMeta.linkedCollegeLid,
			proLid: currentLid,
		};
	}

	if (feederEnabled && feederProLid !== undefined) {
		return {
			collegeLid: currentLid,
			proLid: feederProLid,
		};
	}

	return undefined;
};

export const resolveAwaitingCollegeResign = async (
	lid: number,
): Promise<boolean> => {
	const currentMeta = await idb.meta.get("leagues", lid);
	const ids = resolveFeederLeagueIds({
		currentLid: lid,
		currentMeta,
		feederEnabled: g.get("feederEnabled"),
		feederProLid: g.get("feederProLid"),
	});
	if (ids === undefined) {
		return false;
	}

	const exportRow =
		(await getFeederDraftExport(ids.collegeLid, g.get("season"))) ??
		(await getFeederDraftExport(ids.collegeLid, g.get("season") - 1));
	return isFeederAwaitingCollegeResign(exportRow?.status);
};

const updateFeederLinkToUI = async (lid: number) => {
	const currentMeta = await idb.meta.get("leagues", lid);
	const ids = resolveFeederLeagueIds({
		currentLid: lid,
		currentMeta,
		feederEnabled: g.get("feederEnabled"),
		feederProLid: g.get("feederProLid"),
	});

	if (ids === undefined) {
		await toUI("updateLocal", [{ feederLink: undefined }]);
		return;
	}

	const collegeMeta = await idb.meta.get("leagues", ids.collegeLid);
	const proMeta = await idb.meta.get("leagues", ids.proLid);

	if (collegeMeta === undefined || proMeta === undefined) {
		await toUI("updateLocal", [{ feederLink: undefined }]);
		return;
	}

	const feederLink = buildFeederLinkLocal({
		awaitingCollegeResign: await resolveAwaitingCollegeResign(lid),
		collegeLid: ids.collegeLid,
		collegeMeta,
		currentLid: lid,
		proLid: ids.proLid,
		proMeta,
	});

	await toUI("updateLocal", [{ feederLink }]);
};

export default updateFeederLinkToUI;
