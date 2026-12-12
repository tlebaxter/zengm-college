import { assert, beforeEach, describe, test } from "vitest";
import { PHASE } from "../../../common/constants.ts";
import type { Game, Team } from "../../../common/types.ts";
import { resetCache, resetG } from "../../../test/helpers.ts";
import { player } from "../index.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { g } from "../../util/index.ts";
import { idb } from "../../db/index.ts";
import { isCollegeJerseyNumberAllowed } from "./genJerseyNumber.ts";
import {
	reconcileCollegeJerseyNumbers,
	resolvePreseasonJerseyNumbers,
} from "./collegeJerseyNumbers.ts";

const makePlayer = (
	tid: number,
	pos: string,
	jerseyNumber?: string,
	classYear = 2016,
) => {
	const p = player.generate(tid, 20, classYear, true, DEFAULT_LEVEL);
	p.ratings.at(-1)!.pos = pos;
	p.highSchoolClassYear = classYear;
	if (jerseyNumber !== undefined) {
		p.jerseyNumber = jerseyNumber;
	}
	return p;
};

beforeEach(async () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("phase", PHASE.REGULAR_SEASON);
	await resetCache({
		players: [],
	});
});

describe("resolvePreseasonJerseyNumbers", () => {
	test("leaves college conflicts and illegal numbers alone until the first game", async () => {
		const senior = makePlayer(0, "WR", "12", 2012);
		const freshman = makePlayer(0, "WR", "12", 2016);
		freshman.ratings.at(-1)!.ovr = 99;
		const lineman = makePlayer(0, "OL", "119", 2013);

		await resolvePreseasonJerseyNumbers([senior, freshman, lineman], () => []);

		assert.strictEqual(senior.jerseyNumber, "12");
		assert.strictEqual(freshman.jerseyNumber, "12");
		assert.strictEqual(lineman.jerseyNumber, "119");
	});

	test("still gives a player with no number a legal one", async () => {
		const receiver = makePlayer(0, "WR");
		await resetCache({ players: [receiver] });

		await resolvePreseasonJerseyNumbers([receiver], () => []);

		assert.ok(receiver.jerseyNumber);
		assert.isTrue(isCollegeJerseyNumberAllowed("WR", receiver.jerseyNumber));
	});

	test("pro leagues still give a number conflict to the higher peak overall", async () => {
		g.setWithoutSavingToDB("collegiateMode", false);
		const star = makePlayer(0, "WR", "12", 2012);
		star.ratings.at(-1)!.ovr = 90;
		const reserve = makePlayer(0, "WR", "12", 2016);
		reserve.ratings.at(-1)!.ovr = 40;
		await resetCache({ players: [star, reserve] });

		await resolvePreseasonJerseyNumbers([star, reserve], () => []);

		assert.strictEqual(star.jerseyNumber, "12");
		assert.notStrictEqual(reserve.jerseyNumber, "12");
	});
});

describe("reconcileCollegeJerseyNumbers", () => {
	test("gives a shared number to the more senior player, even with a lower overall", async () => {
		const senior = makePlayer(0, "WR", "12", 2012);
		senior.ratings.at(-1)!.ovr = 50;
		const freshman = makePlayer(0, "WR", "12", 2016);
		freshman.ratings.at(-1)!.ovr = 99;
		await resetCache({ players: [freshman, senior] });

		await reconcileCollegeJerseyNumbers();

		assert.strictEqual(senior.jerseyNumber, "12");
		assert.notStrictEqual(freshman.jerseyNumber, "12");
		assert.isTrue(
			isCollegeJerseyNumberAllowed("WR", freshman.jerseyNumber ?? ""),
		);
	});

	test("breaks a same-class tie by seasons already spent on the team", async () => {
		const veteran = makePlayer(0, "RB", "22", 2014);
		veteran.ratings.at(-1)!.ovr = 40;
		veteran.stats = [
			{ season: 2014, tid: 0, playoffs: false, gp: 1 },
			{ season: 2015, tid: 0, playoffs: false, gp: 1 },
		] as typeof veteran.stats;
		const transfer = makePlayer(0, "RB", "22", 2014);
		transfer.ratings.at(-1)!.ovr = 99;
		await resetCache({ players: [transfer, veteran] });

		await reconcileCollegeJerseyNumbers();

		assert.strictEqual(veteran.jerseyNumber, "22");
		assert.notStrictEqual(transfer.jerseyNumber, "22");
	});

	test("replaces 119 and position-illegal numbers, and lets offense and defense share a number", async () => {
		const quarterback = makePlayer(0, "QB", "119", 2013);
		const lineman = makePlayer(0, "OL", "7", 2013);
		const receiver = makePlayer(0, "WR", "55", 2014);
		const corner = makePlayer(0, "CB", "1", 2014);
		const otherReceiver = makePlayer(0, "WR", "1", 2015);
		await resetCache({
			players: [quarterback, lineman, receiver, corner, otherReceiver],
		});

		await reconcileCollegeJerseyNumbers();

		assert.isTrue(
			isCollegeJerseyNumberAllowed("QB", quarterback.jerseyNumber ?? ""),
		);
		assert.notStrictEqual(quarterback.jerseyNumber, "119");
		const linemanNumber = Number(lineman.jerseyNumber);
		assert.isAtLeast(linemanNumber, 50);
		assert.isAtMost(linemanNumber, 79);
		assert.isTrue(
			isCollegeJerseyNumberAllowed("WR", receiver.jerseyNumber ?? ""),
		);
		assert.notStrictEqual(receiver.jerseyNumber, "55");
		assert.strictEqual(corner.jerseyNumber, "1");
		assert.strictEqual(otherReceiver.jerseyNumber, "1");
	});

	test("does not take a legal number away from a younger player to dress a senior", async () => {
		const senior = makePlayer(0, "QB", "119", 2012);
		const freshman = makePlayer(0, "WR", "7", 2016);
		await resetCache({ players: [senior, freshman] });

		await reconcileCollegeJerseyNumbers();

		assert.strictEqual(freshman.jerseyNumber, "7");
		assert.notStrictEqual(senior.jerseyNumber, "7");
		assert.notStrictEqual(senior.jerseyNumber, "119");
	});

	test("a retired number moves, including for the senior, unless it was retired for him", async () => {
		const senior = makePlayer(0, "WR", "12", 2012);
		await resetCache({ players: [senior] });
		await idb.cache.teams.add({
			tid: 0,
			retiredJerseyNumbers: [
				{
					number: "12",
					seasonRetired: 2010,
					seasonTeamInfo: 2010,
					text: "Retired",
				},
			],
		} as Team);

		await reconcileCollegeJerseyNumbers();

		assert.notStrictEqual(senior.jerseyNumber, "12");

		senior.jerseyNumber = "12";
		const team = await idb.cache.teams.get(0);
		team!.retiredJerseyNumbers = [
			{
				number: "12",
				pid: senior.pid,
				seasonRetired: 2010,
				seasonTeamInfo: 2010,
				text: "Retired",
			},
		];
		await idb.cache.teams.put(team!);

		await reconcileCollegeJerseyNumbers();

		assert.strictEqual(senior.jerseyNumber, "12");
	});

	test("does not reassign after a game has been played, or outside college football", async () => {
		const played = makePlayer(0, "WR", "119", 2012);
		await resetCache({ players: [played] });
		await idb.cache.games.add({
			gid: 1,
			season: g.get("season"),
			playoffs: false,
		} as Game);

		await reconcileCollegeJerseyNumbers();
		assert.strictEqual(played.jerseyNumber, "119");

		await idb.cache.games.delete(1);
		g.setWithoutSavingToDB("collegiateMode", false);
		await reconcileCollegeJerseyNumbers();
		assert.strictEqual(played.jerseyNumber, "119");

		g.setWithoutSavingToDB("collegiateMode", true);
		g.setWithoutSavingToDB("phase", PHASE.PRESEASON);
		await reconcileCollegeJerseyNumbers();
		assert.strictEqual(played.jerseyNumber, "119");
	});
});
