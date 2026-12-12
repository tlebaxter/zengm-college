import { assert, test } from "vitest";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import { PLAYER } from "../../../common/constants.ts";
import { resetG } from "../../../test/helpers.ts";
import { g } from "../../util/index.ts";
import type { Player, PlayerStats } from "../../../common/types.ts";
import { player } from "../index.ts";
import { applyFeederFrameFromExport } from "../draft/importDraftClassPlayers.ts";
import { playerToFeederDraftExport } from "./exportCollegiateDraftClass.ts";

test("football feeder export writes pro-scale ratings and keeps proCeiling", () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);

	const p = player.generate(5, 21, g.get("season"), true, DEFAULT_LEVEL);
	p.pid = 42;
	p.collegiateClass = "Sr";
	p.collegiateSeasonsUsed = 4;
	p.proCeiling = 74;
	p.frameWeight = 318;
	p.physicalOutlier = true;
	p.awards = [{ season: g.get("season"), type: "All-Conference" }];
	p.stats = [
		{
			season: g.get("season"),
			tid: 5,
			gp: 12,
			pssTD: 28,
			pssYds: 3200,
		},
	] as unknown as PlayerStats[];
	const ratings = p.ratings[0]!;
	ratings.ovr = 90;
	ratings.pot = 92;
	ratings.pos = "QB";
	const campusOvr = ratings.ovr;

	const exportPlayer = playerToFeederDraftExport(
		p as Player,
		g.get("season"),
		"P4",
	);

	const collegeTeam = g.get("teamInfoCache")[5]!;
	assert.equal(
		exportPlayer.college,
		`${collegeTeam.region} ${collegeTeam.name}`,
	);
	assert.equal(exportPlayer.collegePid, 42);
	assert.equal(exportPlayer.proCeiling, 74);
	assert.equal(exportPlayer.frameWeight, 318);
	assert.equal(exportPlayer.physicalOutlier, true);
	const imported: {
		frameWeight?: number;
		physicalOutlier?: boolean;
	} = {};
	applyFeederFrameFromExport(imported, exportPlayer);
	assert.equal(imported.frameWeight, 318);
	assert.equal(imported.physicalOutlier, true);
	assert.ok(exportPlayer.draft.ovr < campusOvr);
	assert.ok(exportPlayer.ratings[0]!.ovr < campusOvr);
	assert.equal(
		(exportPlayer as { collegiateClass?: string }).collegiateClass,
		undefined,
	);
	assert.equal(p.ratings[0]!.ovr, campusOvr);
});

test("football feeder export uses last college team even when tid is undrafted", () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);

	const p = player.generate(5, 21, g.get("season"), true, DEFAULT_LEVEL);
	p.pid = 42;
	p.tid = PLAYER.UNDRAFTED;
	p.college = "";
	p.stats = [
		{
			season: g.get("season"),
			tid: 5,
			gp: 12,
		},
	] as unknown as PlayerStats[];

	const exportPlayer = playerToFeederDraftExport(p as Player, g.get("season"));
	const collegeTeam = g.get("teamInfoCache")[5]!;

	assert.equal(
		exportPlayer.college,
		`${collegeTeam.region} ${collegeTeam.name}`,
	);
});
