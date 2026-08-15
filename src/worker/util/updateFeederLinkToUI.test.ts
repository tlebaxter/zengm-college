import { assert, test } from "vitest";
import type { League } from "../../common/types.ts";
import {
	buildFeederLinkLocal,
	resolveFeederLeagueIds,
} from "./updateFeederLinkToUI.ts";

const collegeMeta: League = {
	lid: 1,
	name: "My Dynasty",
	phaseText: "",
	teamName: "Crimson Tide",
	teamRegion: "Alabama",
	tid: 0,
};

const proMeta: League = {
	lid: 2,
	name: "My Dynasty Pro",
	phaseText: "",
	teamName: "Falcons",
	teamRegion: "Atlanta",
	tid: 0,
	feederRole: "pro",
	linkedCollegeLid: 1,
};

test("resolveFeederLeagueIds reads college meta feederRole", () => {
	assert.deepEqual(
		resolveFeederLeagueIds({
			currentLid: 1,
			currentMeta: {
				...collegeMeta,
				feederRole: "college",
				linkedProLid: 2,
			},
			feederEnabled: true,
			feederProLid: 2,
		}),
		{ collegeLid: 1, proLid: 2 },
	);
});

test("resolveFeederLeagueIds reads pro meta feederRole", () => {
	assert.deepEqual(
		resolveFeederLeagueIds({
			currentLid: 2,
			currentMeta: proMeta,
			feederEnabled: false,
			feederProLid: undefined,
		}),
		{ collegeLid: 1, proLid: 2 },
	);
});

test("resolveFeederLeagueIds falls back to game attributes on college league", () => {
	assert.deepEqual(
		resolveFeederLeagueIds({
			currentLid: 1,
			currentMeta: collegeMeta,
			feederEnabled: true,
			feederProLid: 2,
		}),
		{ collegeLid: 1, proLid: 2 },
	);
});

test("resolveFeederLeagueIds returns undefined when not linked", () => {
	assert.equal(
		resolveFeederLeagueIds({
			currentLid: 1,
			currentMeta: collegeMeta,
			feederEnabled: false,
			feederProLid: undefined,
		}),
		undefined,
	);
});

test("buildFeederLinkLocal builds URLs and activeRole for college league", () => {
	const feederLink = buildFeederLinkLocal({
		collegeLid: 1,
		collegeMeta,
		currentLid: 1,
		proLid: 2,
		proMeta,
	});

	assert.equal(feederLink.activeRole, "college");
	assert.equal(feederLink.awaitingCollegeResign, false);
	assert.equal(feederLink.collegeTeamLabel, "Alabama Crimson Tide");
	assert.equal(feederLink.collegeDashboardUrl, "/l/1");
	assert.equal(feederLink.collegeRosterUrl, "/l/1/roster");
	assert.equal(feederLink.collegeAlumniUrl, "/l/1/feeder_alumni");
	assert.equal(feederLink.proDashboardUrl, "/l/2");
	assert.equal(feederLink.proDraftUrl, "/l/2/draft");
});

test("buildFeederLinkLocal can mark awaiting college resign", () => {
	const feederLink = buildFeederLinkLocal({
		awaitingCollegeResign: true,
		collegeLid: 1,
		collegeMeta,
		currentLid: 2,
		proLid: 2,
		proMeta,
	});

	assert.equal(feederLink.awaitingCollegeResign, true);
	assert.equal(feederLink.proDraftUrl, "/l/2/draft");
});

test("buildFeederLinkLocal sets activeRole to pro when viewing pro league", () => {
	const feederLink = buildFeederLinkLocal({
		collegeLid: 1,
		collegeMeta,
		currentLid: 2,
		proLid: 2,
		proMeta,
	});

	assert.equal(feederLink.activeRole, "pro");
});
