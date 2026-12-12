import { idb } from "../../db/index.ts";
import { g } from "../../util/index.ts";
import { isCollegeFootballStadiumLeague } from "../../../common/stadium/gate.ts";
import {
	collegeHomeCourtFactor,
	studentDemand,
	visitorFill,
	milesBetween,
} from "../../../common/stadium/gameday.ts";
import { COLLEGIATE_PROGRAM_CLASS_MAP } from "../../../common/collegeProgramClasses.ts";
import { COLLEGIATE_GEO_MAP } from "../../../common/collegeTeamGeo.ts";

export const collegeGameHomeCourtFactor = async (
	homeTid: number,
	awayTid: number,
) => {
	if (!isCollegeFootballStadiumLeague(g.get("collegiateMode"))) {
		return 1;
	}
	const home = await idb.cache.teams.get(homeTid);
	if (!home?.stadium) {
		return 1;
	}
	const season = g.get("season");
	const homeSeason = await idb.cache.teamSeasons.indexGet(
		"teamSeasonsByTidSeason",
		[homeTid, season],
	);
	const away = await idb.cache.teams.get(awayTid);
	const awaySeason = away
		? await idb.cache.teamSeasons.indexGet("teamSeasonsByTidSeason", [
				awayTid,
				season,
			])
		: undefined;
	const hype = homeSeason?.hype ?? 0.5;
	const parcel =
		home.stadium.site.parcels.find(
			(item) => item.id === home.stadium!.site.parcelId,
		) ?? home.stadium.site.parcels[0];
	const expectedStudents = studentDemand(
		homeSeason?.schoolSize ?? home.schoolSize ?? 0,
		parcel?.walkMinutes ?? 12,
		hype,
	);
	const rivals = COLLEGIATE_PROGRAM_CLASS_MAP[home.region]?.rivals ?? [];
	const rivalry = rivals.some((rival) => rival.region === away?.region);
	const visitorHype = awaySeason?.hype ?? 0.5;
	const homeGeo = COLLEGIATE_GEO_MAP[home.region];
	const awayGeo = away ? COLLEGIATE_GEO_MAP[away.region] : undefined;
	const visitors = visitorFill({
		blockSeats: home.stadium.zones.reduce((sum, zone) => {
			if (zone.designation === "visitor" && !zone.closed) {
				return sum + zone.seats;
			}
			return sum;
		}, 0),
		rivalry,
		ranked: visitorHype >= 0.75,
		gameMatters: rivalry || visitorHype >= 0.75 || g.get("phase") === 3,
		tripShort:
			homeGeo !== undefined &&
			awayGeo !== undefined &&
			milesBetween(homeGeo, awayGeo) < 280,
		schoolHype: visitorHype,
	});
	return collegeHomeCourtFactor({
		stadium: home.stadium,
		settingPercent: g.get("homeCourtAdvantage"),
		hype,
		studentAttendance: expectedStudents,
		visitorFilled: visitors.sold,
	}).factor;
};
