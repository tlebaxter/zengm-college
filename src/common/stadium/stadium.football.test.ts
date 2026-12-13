import { assert, describe, test } from "vitest";
import { atmosphereOvrDelta, homeCourtFactorForDelta } from "./atmosphere.ts";
import { openCapacity, towerMeetsPressRule } from "./capacity.ts";
import { constructionPriceIndex } from "./costs.ts";
import { annualBondPayment, bondIsLegal, donorCeilingCash } from "./funding.ts";
import { revenueMaxPrice } from "./pricing.ts";
import {
	capitalLines,
	diffCostCash,
	projectScope,
	scopeTimeline,
} from "./project.ts";
import { ghostBadgePlace, ghostSlots, stagedZoneIds } from "./slots.ts";
import { fitSectorLabel } from "./labels.ts";
import { visitorFill } from "./gameday.ts";
import { synthesizeStadium } from "./synthesize.ts";
import { isCollegeFootballStadiumLeague } from "./gate.ts";
import { GENERAL_SLATE, STUDENT_ORANGE, layoutBlueprint } from "./blueprint.ts";
import {
	fillSide,
	paintTargets,
	pushUndo,
	setZonePrice,
	undoDraft,
} from "./brush.ts";
import type { Stadium } from "./types.ts";

const isLeague = (sport: string, collegiateMode: boolean) =>
	sport === "football" && collegiateMode;

describe("college football gate", () => {
	test("pro and other sports stay outside the stadium system", () => {
		assert.strictEqual(isLeague("football", false), false);
		assert.strictEqual(isLeague("basketball", true), false);
		assert.strictEqual(isLeague("football", true), true);
		assert.strictEqual(isCollegeFootballStadiumLeague(false), false);
	});
});

describe("stadium synthesis", () => {
	test("keeps a legal press tower and the starting capacity band", () => {
		const small = synthesizeStadium({
			region: "William & Mary",
			capacity: 12500,
			season: 2026,
			condition: 70,
		});
		assert.strictEqual(small.track, true);
		assert.ok(towerMeetsPressRule(small.zones, 12500));
		assert.strictEqual(openCapacity(small), 12500);
		assert.strictEqual(small.debt, null);

		const big = synthesizeStadium({
			region: "Michigan",
			capacity: 107601,
			season: 2026,
			condition: 80,
		});
		assert.strictEqual(big.track, false);
		assert.ok(towerMeetsPressRule(big.zones, 107601));
		assert.ok(big.zones.some((zone) => zone.designation === "student"));
	});
});

describe("pricing and funding", () => {
	test("revenue-max price can sit below a sellout", () => {
		const price = revenueMaxPrice(10000, (asked) => 400000 / asked ** 1.4);
		assert.ok(price > 1);
		assert.ok(price < 250);
	});

	test("a bond that would eat the budget is refused", () => {
		const payment = annualBondPayment(500000, 0.05, 30);
		assert.ok(payment > 0);
		assert.strictEqual(bondIsLegal(payment, 0, 40000), false);
		assert.strictEqual(bondIsLegal(10000, 0, 100000), true);
	});

	test("academies are not stuck below a peer donor ceiling", () => {
		const shared = {
			alumniSize: 20000,
			alumniWealth: 30,
			boosterStrength: 0,
			prestige: 55,
			winPct: 0.5,
			maturedEngaged: 0,
			fatigue: false,
			tier: "P4" as const,
		};
		const school = donorCeilingCash({ ...shared, academy: false });
		const academy = donorCeilingCash({ ...shared, academy: true });
		assert.ok(academy >= school);
		assert.ok(academy >= 180000);
	});

	test("historical prices discount faster than a flat modern list", () => {
		const modern = constructionPriceIndex(2024, 3);
		const past = constructionPriceIndex(1965, 3);
		const future = constructionPriceIndex(2034, 3);
		assert.strictEqual(modern, 1);
		assert.ok(past < 0.2);
		assert.ok(future > 1);
	});
});

describe("atmosphere and visitors", () => {
	test("home field stays inside three overall points and is unchanged at zero", () => {
		const stadium = synthesizeStadium({
			region: "Michigan",
			capacity: 100000,
			season: 2026,
		});
		const delta = atmosphereOvrDelta({
			zones: stadium.zones,
			track: false,
			hype: 1,
			studentAttendance: 20000,
			visitorFilled: 0,
			rentAway: false,
		});
		assert.ok(delta <= 3);
		assert.ok(delta >= -3);
		assert.strictEqual(homeCourtFactorForDelta(1, 0), 1);
		const moved = homeCourtFactorForDelta(1, delta);
		assert.ok(Math.abs(moved - 1) < 0.01);
	});

	test("a track cannot make a section close enough to erase the penalty", () => {
		const stadium = synthesizeStadium({
			region: "William & Mary",
			capacity: 12500,
			season: 2026,
		});
		const withTrack = atmosphereOvrDelta({
			zones: stadium.zones,
			track: true,
			hype: 1,
			studentAttendance: 4000,
			visitorFilled: 0,
			rentAway: false,
		});
		const without = atmosphereOvrDelta({
			zones: stadium.zones,
			track: false,
			hype: 1,
			studentAttendance: 4000,
			visitorFilled: 0,
			rentAway: false,
		});
		assert.ok(without > withTrack);
	});

	test("rival visitors buy more of the block and the rest can stay empty", () => {
		const quiet = visitorFill({
			blockSeats: 4000,
			rivalry: false,
			ranked: false,
			gameMatters: false,
			tripShort: false,
			schoolHype: 0.2,
		});
		const rivalry = visitorFill({
			blockSeats: 4000,
			rivalry: true,
			ranked: true,
			gameMatters: true,
			tripShort: true,
			schoolHype: 0.9,
		});
		assert.ok(rivalry.sold > quiet.sold);
		assert.ok(quiet.empty > 0);
		assert.ok(rivalry.sold + rivalry.empty === 4000);
	});
});

describe("project timeline", () => {
	test("a teardown takes three seasons and a move takes four", () => {
		assert.strictEqual(
			scopeTimeline({
				fitOut: false,
				newDeck: false,
				newStand: false,
				newTower: false,
				newGarage: false,
				newComplex: false,
				removeTrack: false,
				fieldShift: false,
				teardown: true,
				relocate: false,
			}).seasons,
			3,
		);
		assert.strictEqual(
			scopeTimeline({
				fitOut: true,
				newDeck: true,
				newStand: false,
				newTower: false,
				newGarage: false,
				newComplex: false,
				removeTrack: false,
				fieldShift: false,
				teardown: false,
				relocate: true,
			}).seasons,
			4,
		);
		assert.strictEqual(
			scopeTimeline({
				fitOut: true,
				newDeck: false,
				newStand: false,
				newTower: false,
				newGarage: false,
				newComplex: false,
				removeTrack: false,
				fieldShift: false,
				teardown: false,
				relocate: false,
			}).mode,
			"fitOut",
		);
	});

	test("changing parcels is a relocation", () => {
		const stadium = synthesizeStadium({
			region: "BYU",
			capacity: 62000,
			season: 2026,
		});
		const scope = projectScope(stadium, stadium.zones, stadium.track, {
			...stadium.site,
			parcelId: "remote",
		});
		assert.strictEqual(scope.relocate, true);
	});
});

describe("season charges", () => {
	test("upkeep and debt are expenses and the construction draw is not", async () => {
		const { advanceStadiumYear } = await import("./year.ts");
		const stadium = synthesizeStadium({
			region: "Texas Tech",
			capacity: 60000,
			season: 2026,
			condition: 80,
		});
		stadium.debt = {
			principal: 200000,
			annualPayment: 12000,
			seasonsRemaining: 25,
			rate: 0.05,
		};
		const { charges } = advanceStadiumYear({
			stadium,
			season: 2026,
			donor: {
				alumniSize: 100000,
				alumniWealth: 70,
				boosterStrength: 10,
				prestige: 80,
				winPct: 0.6,
				maturedEngaged: 0,
				fatigue: false,
				academy: false,
				tier: "P4",
			},
			hype: 0.7,
			winPct: 0.6,
			alumniWealth: 70,
			trailingRevenue: 80000,
			cash: 10000,
		});
		assert.ok(charges.upkeepCash > 0);
		assert.strictEqual(charges.debtCash, 12000);
		assert.strictEqual(charges.rentCash, 0);
		assert.ok(!("construction" in charges));
	});
});

describe("blueprint silhouettes", () => {
	const draw = (region: string, capacity: number) => {
		const stadium = synthesizeStadium({ region, capacity, season: 2026 });
		return layoutBlueprint({
			zones: stadium.zones,
			track: stadium.track,
			region,
			nickname: "Team",
		});
	};

	test("Michigan is a bowl with four sides and a west tower", () => {
		const plan = draw("Michigan", 107601);
		assert.strictEqual(plan.silhouette, "bowl");
		assert.strictEqual(plan.title, "Michigan Stadium (The Big House)");
		for (const side of ["west", "east", "north", "south"]) {
			assert.ok(
				plan.sectors.some(
					(sector) => sector.kind === "stand" && sector.side === side,
				),
			);
		}
		assert.ok(
			plan.sectors.some(
				(sector) => sector.kind === "tower" && sector.side === "west",
			),
		);
		assert.strictEqual(
			plan.legend.some((entry) => entry.id === "track"),
			false,
		);
	});

	test("Colorado State is a horseshoe with an overhanging upper deck and a north party deck", () => {
		const plan = draw("Colorado State", 36500);
		assert.strictEqual(plan.silhouette, "horseshoe");
		assert.ok(
			plan.sectors.some(
				(sector) => sector.overhang && sector.layer === "upper",
			),
		);
		assert.ok(
			plan.sectors.some(
				(sector) => sector.kind === "partyDeck" && sector.side === "north",
			),
		);
	});

	test("track schools use separate grandstands, and NC A&T's complex sits outside the oval", () => {
		const zable = draw("William & Mary", 12500);
		assert.strictEqual(zable.silhouette, "track");
		assert.ok(
			zable.sectors.some(
				(sector) => sector.kind === "berm" && sector.side === "north",
			),
		);
		assert.strictEqual(
			zable.sectors.some(
				(sector) => sector.kind === "stand" && sector.side === "north",
			),
			false,
		);
		const west = zable.sectors.find(
			(sector) => sector.kind === "stand" && sector.side === "west",
		);
		const east = zable.sectors.find(
			(sector) => sector.kind === "stand" && sector.side === "east",
		);
		assert.ok(west);
		assert.ok(east);
		assert.ok(west.bounds.x + west.bounds.w < east.bounds.x);

		const truist = draw("North Carolina A&T", 21500);
		assert.strictEqual(truist.silhouette, "track");
		assert.strictEqual(truist.title, "Truist Stadium (NC A&T)");
		assert.strictEqual(
			truist.sectors.some(
				(sector) => sector.kind === "stand" && sector.side === "north",
			),
			false,
		);
		const track = truist.sectors.find((sector) => sector.kind === "track");
		const complex = truist.sectors.find(
			(sector) => sector.kind === "endComplex",
		);
		assert.ok(track);
		assert.ok(complex);
		const centerX = complex.bounds.x + complex.bounds.w / 2;
		assert.ok(centerX > track.bounds.x + track.bounds.w - 20);
		assert.ok(truist.legend.some((entry) => entry.id === "track"));
		const eastStand = truist.sectors.find(
			(sector) => sector.kind === "stand" && sector.side === "east",
		);
		assert.ok(eastStand);
		const trackLabelOnEast =
			track.lx >= eastStand.bounds.x &&
			track.lx <= eastStand.bounds.x + eastStand.bounds.w &&
			track.ly >= eastStand.bounds.y &&
			track.ly <= eastStand.bounds.y + eastStand.bounds.h;
		assert.strictEqual(trackLabelOnEast, false);
		const field = truist.sectors.find((sector) => sector.kind === "field");
		assert.ok(field);
		for (const apron of truist.sectors.filter(
			(sector) => sector.label === "D-ZONE",
		)) {
			const onField =
				apron.lx >= field.bounds.x &&
				apron.lx <= field.bounds.x + field.bounds.w &&
				apron.ly >= field.bounds.y &&
				apron.ly <= field.bounds.y + field.bounds.h;
			assert.strictEqual(onField, false);
		}
	});

	test("a berm does not sit on top of a stand on the same end", () => {
		const plan = layoutBlueprint({
			region: "Test",
			nickname: "Team",
			track: true,
			zones: [
				{
					id: "north",
					kind: "stand",
					side: "north",
					layer: "lower",
					overhang: false,
					product: "bench",
					designation: "general",
					pressSeats: 0,
					closed: false,
					seats: 1000,
				},
				{
					id: "berm",
					kind: "berm",
					side: "north",
					layer: "site",
					overhang: false,
					product: "none",
					designation: "none",
					pressSeats: 0,
					closed: false,
					seats: 0,
				},
			],
		});
		const stand = plan.sectors.find((sector) => sector.zoneId === "north");
		const berm = plan.sectors.find((sector) => sector.zoneId === "berm");
		assert.ok(stand);
		assert.ok(berm);
		const overlaps =
			stand.bounds.x < berm.bounds.x + berm.bounds.w &&
			stand.bounds.x + stand.bounds.w > berm.bounds.x &&
			stand.bounds.y < berm.bounds.y + berm.bounds.h &&
			stand.bounds.y + stand.bounds.h > berm.bounds.y;
		assert.strictEqual(overlaps, false);
	});

	test("student benches use a darker orange than general benches", () => {
		const stadium = synthesizeStadium({
			region: "Michigan",
			capacity: 107601,
			season: 2026,
		});
		const plan = layoutBlueprint({
			zones: stadium.zones,
			track: stadium.track,
			region: "Michigan",
			nickname: "Team",
			colorMode: "occupant",
		});
		const student = plan.sectors.find(
			(sector) => sector.designation === "student",
		);
		const general = plan.sectors.find(
			(sector) =>
				sector.kind === "stand" &&
				sector.designation === "general" &&
				sector.product === "bench" &&
				sector.layer === "lower",
		);
		assert.ok(student);
		assert.ok(general);
		assert.strictEqual(student.fill, STUDENT_ORANGE);
		assert.strictEqual(general.fill, GENERAL_SLATE);
		assert.notStrictEqual(student.fill, general.fill);
	});

	test("a wide stand carries a compact seat count", () => {
		const plan = draw("Michigan", 107601);
		const counted = plan.sectors.filter(
			(sector) => sector.kind === "stand" && sector.count !== "",
		);
		assert.ok(counted.length > 0);
		assert.match(counted[0]?.count ?? "", /^\d+(\.\d)?k$/);
	});
});

describe("fill and undo", () => {
	test("filling a sideline paints every stand on that side, and undo restores them", () => {
		const stadium = synthesizeStadium({
			region: "Michigan",
			capacity: 107601,
			season: 2026,
		});
		const east = stadium.zones.find(
			(zone) => zone.kind === "stand" && zone.side === "east",
		);
		assert.ok(east);
		stadium.undo = pushUndo(stadium);
		const filled = fillSide(stadium, "student", east.id, 2026);
		assert.strictEqual(filled.ok, true);
		if (!filled.ok) {
			return;
		}
		stadium.draft = filled.draft;
		const eastStands = filled.draft.zones.filter(
			(zone) => zone.kind === "stand" && zone.side === "east",
		);
		assert.ok(eastStands.length > 1);
		assert.ok(eastStands.every((zone) => zone.designation === "student"));
		const restored = undoDraft(stadium);
		assert.strictEqual(restored.ok, true);
		if (!restored.ok) {
			return;
		}
		const again = restored.draft.zones.filter(
			(zone) => zone.kind === "stand" && zone.side === "east",
		);
		assert.ok(again.some((zone) => zone.designation !== "student"));
	});

	test("a side fill previews every stand it would paint", () => {
		const stadium = synthesizeStadium({
			region: "Michigan",
			capacity: 107601,
			season: 2026,
		});
		const east = stadium.zones.filter(
			(zone) => zone.kind === "stand" && zone.side === "east",
		);
		const first = east[0];
		assert.ok(first);
		const before = stadium.zones.map((zone) => zone.designation);
		const preview = paintTargets(stadium, "student", first.id, 2026, true);
		assert.strictEqual(preview.ok, true);
		if (!preview.ok) {
			return;
		}
		assert.deepStrictEqual(
			preview.zoneIds.slice().sort(),
			east.map((zone) => zone.id).sort(),
		);
		assert.deepStrictEqual(
			stadium.zones.map((zone) => zone.designation),
			before,
		);
	});

	test("a premium stand refuses a student designation", () => {
		const stadium = synthesizeStadium({
			region: "Michigan",
			capacity: 107601,
			season: 2026,
		});
		const club = stadium.zones.find((zone) => zone.product === "club");
		assert.ok(club);
		const preview = paintTargets(stadium, "student", club.id, 2026, false);
		assert.strictEqual(preview.ok, false);
		if (preview.ok) {
			return;
		}
		assert.match(preview.error, /Premium/);
	});

	test("a price change restores from the undo snapshot", () => {
		const stadium = synthesizeStadium({
			region: "Michigan",
			capacity: 107601,
			season: 2026,
		});
		const zone = stadium.zones.find((item) => item.kind === "stand");
		assert.ok(zone);
		const before = zone.price;
		stadium.undo = pushUndo(stadium);
		const priced = setZonePrice(stadium, zone.id, before + 10);
		assert.strictEqual(priced.ok, true);
		if (!priced.ok) {
			return;
		}
		stadium.draft = priced.draft;
		const restored = undoDraft(stadium);
		assert.strictEqual(restored.ok, true);
		if (!restored.ok) {
			return;
		}
		const again = restored.draft.zones.find((item) => item.id === zone.id);
		assert.strictEqual(again?.price, before);
	});
});

describe("stadium planner", () => {
	test("capital lines sum to the project cost", () => {
		const stadium = synthesizeStadium({
			region: "Michigan",
			capacity: 107601,
			season: 2026,
		});
		const removed = stadium.zones.find((zone) => zone.kind === "stand");
		const changed = stadium.zones.find(
			(zone) => zone.kind === "stand" && zone.id !== removed?.id,
		);
		assert.ok(removed);
		assert.ok(changed);
		const draft = stadium.zones
			.filter((zone) => zone.id !== removed.id)
			.map((zone) =>
				zone.id === changed.id ? { ...zone, product: "club" as const } : zone,
			);
		draft.push({
			...changed,
			id: "new-deck",
			layer: "upper",
			side: "west",
			seats: 2000,
			overhang: true,
		});
		const lines = capitalLines(stadium, draft, stadium.site, 2026, 2.5);
		assert.ok(lines.some((line) => line.kind === "shell"));
		assert.ok(lines.some((line) => line.kind === "fitOut"));
		assert.ok(lines.some((line) => line.kind === "demolition"));
		assert.strictEqual(
			lines.reduce((sum, line) => sum + line.cash, 0),
			diffCostCash(stadium, draft, stadium.site, 2026, 2.5),
		);
	});

	test("a missing west upper sits outside the west lower stand", () => {
		const stadium = synthesizeStadium({
			region: "Michigan",
			capacity: 107601,
			season: 2026,
		});
		const zones = stadium.zones.filter(
			(zone) => !(zone.side === "west" && zone.layer === "upper"),
		);
		const slots = ghostSlots({
			zones,
			track: stadium.track,
			region: "Michigan",
			nickname: "Wolverines",
			enabled: true,
		});
		const west = slots.filter(
			(slot) => slot.tool === "addUpper" && slot.side === "west",
		);
		assert.strictEqual(west.length, 1);
		const plan = layoutBlueprint({
			zones,
			track: stadium.track,
			region: "Michigan",
			nickname: "Wolverines",
		});
		const lower = plan.sectors.find(
			(sector) =>
				sector.kind === "stand" &&
				sector.side === "west" &&
				sector.layer !== "upper",
		);
		assert.ok(lower);
		const ghost = west[0];
		assert.ok(ghost);
		assert.ok(
			ghost.bounds.x + ghost.bounds.w / 2 < lower.bounds.x + lower.bounds.w / 2,
		);
	});

	test("staged ids are the zones that are not built yet", () => {
		assert.deepStrictEqual(
			stagedZoneIds([{ id: "built" }], [{ id: "built" }, { id: "new-deck" }]),
			["new-deck"],
		);
	});

	test("an active project yields no ghosts", () => {
		const stadium = synthesizeStadium({
			region: "Michigan",
			capacity: 107601,
			season: 2026,
		});
		const zones = stadium.zones.filter(
			(zone) => !(zone.side === "west" && zone.layer === "upper"),
		);
		assert.deepStrictEqual(
			ghostSlots({
				zones,
				track: stadium.track,
				region: "Michigan",
				nickname: "Wolverines",
				enabled: false,
			}),
			[],
		);
	});
});

describe("stadium labels", () => {
	const overlaps = (
		left: { x: number; y: number; w: number; h: number },
		right: { x: number; y: number; w: number; h: number },
	) => {
		return (
			left.x < right.x + right.w &&
			left.x + left.w > right.x &&
			left.y < right.y + right.h &&
			left.y + left.h > right.y
		);
	};

	test("a narrow west label stays on one line inside the strip", () => {
		const tall = fitSectorLabel({
			label: "STADIUM CLUB",
			count: "125",
			rotate: -90,
			kind: "stand",
			bounds: { w: 42, h: 320 },
		});
		assert.strictEqual(tall.lines.length, 1);
		assert.strictEqual(tall.lines[0], "STADIUM CLUB 125");
		assert.ok(tall.plateH <= 42);
		assert.ok(tall.plateW <= 320);

		const tight = fitSectorLabel({
			label: "STADIUM CLUB",
			count: "125",
			rotate: -90,
			kind: "stand",
			bounds: { w: 42, h: 80 },
		});
		assert.deepStrictEqual(tight.lines, ["CLUB 125"]);
		assert.ok(tight.plateH <= 42);
		assert.ok(tight.plateW <= 80);
	});

	test("a wide horizontal bench label keeps the name and the count", () => {
		const fitted = fitSectorLabel({
			label: "BENCH SEATING",
			count: "4.1k",
			rotate: 0,
			kind: "stand",
			bounds: { w: 320, h: 140 },
		});
		assert.deepStrictEqual(fitted.lines, ["BENCH SEATING", "4.1k"]);
	});

	test("a north deck ghost badge clears the north video board", () => {
		const stadium = synthesizeStadium({
			region: "SMU",
			capacity: 32000,
			season: 2026,
		});
		const plan = layoutBlueprint({
			zones: stadium.zones,
			track: stadium.track,
			region: "SMU",
			nickname: "Mustangs",
		});
		assert.strictEqual(plan.silhouette, "horseshoe");
		const slots = ghostSlots({
			zones: stadium.zones,
			track: stadium.track,
			region: "SMU",
			nickname: "Mustangs",
			enabled: true,
		});
		const slot = slots.find(
			(entry) => entry.tool === "addUpper" && entry.side === "north",
		);
		const video = plan.sectors.find((sector) => sector.label === "NORTH VIDEO");
		assert.ok(slot);
		assert.ok(video);
		const place = ghostBadgePlace(slot, plan.sectors);
		assert.strictEqual(
			overlaps(
				{
					x: place.plateX,
					y: place.plateY,
					w: place.plateWidth,
					h: place.plateHeight,
				},
				video.bounds,
			),
			false,
		);
	});
});

describe("cohort", () => {
	test("luxury seats that replaced a student section do not produce alumni", async () => {
		const { recordCohort } = await import("./year.ts");
		const stadium: Stadium = synthesizeStadium({
			region: "SMU",
			capacity: 32000,
			season: 2026,
		});
		for (const zone of stadium.zones) {
			if (zone.designation === "student") {
				zone.designation = "general";
				zone.product = "club";
			}
		}
		stadium.studentAttendanceTotal = 50000;
		stadium.studentGames = 6;
		const cohorts = recordCohort(stadium, 2026);
		assert.strictEqual(cohorts.length, 0);
	});
});

describe("capital underwriting", () => {
	test("a shortfall adds a 2 percent issuance fee and can fail the DSCR covenant", async () => {
		const { underwriteCapitalPlan } = await import("./funding.ts");
		const refused = underwriteCapitalPlan({
			totalCapitalCost: 80000,
			hasConstruction: true,
			cash: 1000,
			donorEscrow: 0,
			creditLineBalance: 0,
			existingDebt: 0,
			existingDebtService: 0,
			tier: "FCS",
			prestige: 40,
			bondTerm: 25,
			projectedNoi: 1000,
			trailingRevenue: 20000,
			pressLegal: true,
			inConstruction: false,
		});
		assert.ok(refused.bondPrincipal > refused.rawShortfall);
		assert.strictEqual(refused.passesDscr, false);
		assert.ok(refused.blockers.some((reason) => reason.includes("DSCR")));

		const covered = underwriteCapitalPlan({
			...refused,
			totalCapitalCost: 500,
			hasConstruction: false,
			cash: 5000,
			projectedNoi: 4000,
			pressLegal: true,
			inConstruction: false,
			tier: "P4",
			prestige: 80,
			bondTerm: 25,
			existingDebt: 0,
			existingDebtService: 0,
			donorEscrow: 0,
			creditLineBalance: 0,
			trailingRevenue: 20000,
		});
		assert.strictEqual(covered.bondPrincipal, 0);
		assert.strictEqual(covered.blockers.length, 0);
	});

	test("a partial cash choice bonds the rest, including the issuance fee", async () => {
		const { underwriteCapitalPlan, annualBondPayment, dscrForProject } =
			await import("./funding.ts");
		const input = {
			totalCapitalCost: 10000,
			hasConstruction: true,
			cash: 20000,
			donorEscrow: 0,
			creditLineBalance: 0,
			existingDebt: 4000,
			existingDebtService: 300,
			tier: "P4" as const,
			prestige: 70,
			bondTerm: 20,
			projectedNoi: 8000,
			trailingRevenue: 40000,
			pressLegal: true,
			inConstruction: false,
		};
		const covered = underwriteCapitalPlan(input);
		assert.strictEqual(covered.cashUsed, 10000);
		assert.strictEqual(covered.bondPrincipal, 0);

		const partial = underwriteCapitalPlan({ ...input, cashToUse: 2500 });
		assert.strictEqual(partial.cashUsed, 2500);
		assert.strictEqual(partial.rawShortfall, 7500);
		assert.strictEqual(partial.issuanceFee, Math.round(7500 * 0.02));
		assert.strictEqual(
			partial.bondPrincipal,
			partial.rawShortfall + partial.issuanceFee,
		);
		assert.ok(partial.bondPrincipal > covered.bondPrincipal);
		assert.strictEqual(
			partial.newAnnualPayment,
			annualBondPayment(partial.bondPrincipal, partial.rate, 20),
		);
		assert.strictEqual(
			partial.projectedDscr,
			dscrForProject(8000, 300 + partial.newAnnualPayment),
		);
		assert.ok(partial.projectedDscr < Number.POSITIVE_INFINITY);
	});

	test("cash above the reserve-adjusted balance is clamped, and confirm rejects it", async () => {
		const {
			underwriteCapitalPlan,
			availableCashForCapital,
			cashSpendRejection,
		} = await import("./funding.ts");
		const available = availableCashForCapital(5000, "P4");
		const clamped = underwriteCapitalPlan({
			totalCapitalCost: 20000,
			hasConstruction: true,
			cash: 5000,
			donorEscrow: 0,
			creditLineBalance: 0,
			existingDebt: 0,
			existingDebtService: 0,
			tier: "P4",
			prestige: 60,
			bondTerm: 25,
			projectedNoi: 6000,
			trailingRevenue: 30000,
			pressLegal: true,
			inConstruction: false,
			cashToUse: 100000,
		});
		assert.strictEqual(available, 3500);
		assert.strictEqual(clamped.cashUsed, available);
		assert.strictEqual(clamped.rawShortfall, 20000 - available);
		assert.strictEqual(
			cashSpendRejection(100000, available),
			"That uses more cash than this school can spend",
		);
		assert.strictEqual(
			cashSpendRejection(Number.NaN, available),
			"Choose a cash amount the school can spend",
		);
	});

	test("an old donor drive is cleared and does not add escrow", async () => {
		const { advanceStadiumYear } = await import("./year.ts");
		const stadium = synthesizeStadium({
			region: "Boise State",
			capacity: 36000,
			season: 2026,
		});
		stadium.donorEscrow = 2500;
		stadium.drive = {
			goal: 10000,
			pledged: 0,
			seasonsLeft: 2,
			seasonsTotal: 2,
			startedSeason: 2025,
			draftZones: stadium.zones,
			draftTrack: stadium.track,
			draftSite: stadium.site,
			mode: "phased",
		};
		const first = advanceStadiumYear({
			stadium,
			season: 2026,
			donor: {
				alumniSize: 80000,
				alumniWealth: 60,
				boosterStrength: 0,
				prestige: 70,
				winPct: 0.5,
				maturedEngaged: 0,
				fatigue: false,
				academy: false,
				tier: "G6",
			},
			hype: 0.6,
			winPct: 0.5,
			alumniWealth: 60,
			trailingRevenue: 40000,
			cash: 2000,
		});
		assert.strictEqual(first.stadium.drive, null);
		assert.strictEqual(first.stadium.donorEscrow, 2500);
		assert.strictEqual(first.charges.escrowInflow, 0);

		const broke = advanceStadiumYear({
			stadium,
			season: 2026,
			donor: {
				alumniSize: 1000,
				alumniWealth: 10,
				boosterStrength: 0,
				prestige: 20,
				winPct: 0.2,
				maturedEngaged: 0,
				fatigue: false,
				academy: false,
				tier: "FCS",
			},
			hype: 0.2,
			winPct: 0.2,
			alumniWealth: 10,
			trailingRevenue: 1000,
			cash: -100,
		});
		assert.ok((broke.stadium.creditLineBalance ?? 0) > 0);
		assert.ok(broke.charges.creditLineDelta > 0);
	});

	test("alumni donations match the finances base at .500 and move with wins, size, and classes", async () => {
		const { annualAlumniDonationCash } = await import("./funding.ts");
		const { donationRevenue } = await import("../collegiateFinance.ts");
		const neutralInput = {
			tier: "G6" as const,
			alumniWealth: 40,
			prestige: 55,
			boosterStrength: 10,
			winPct: 0.5,
			alumniSize: 180000,
			alumniBaseline: 180000,
			maturedEngaged: 0,
			fatigue: false,
			academy: false,
		};
		const base = donationRevenue("G6", 40, 55, 10);
		assert.strictEqual(annualAlumniDonationCash(neutralInput), base);
		assert.ok(annualAlumniDonationCash({ ...neutralInput, winPct: 1 }) > base);
		assert.strictEqual(
			annualAlumniDonationCash({ ...neutralInput, alumniSize: 360000 }),
			base * 2,
		);
		assert.strictEqual(
			annualAlumniDonationCash({ ...neutralInput, maturedEngaged: 1000 }),
			base + 80,
		);
		assert.strictEqual(
			annualAlumniDonationCash({ ...neutralInput, fatigue: true }),
			Math.round(base * 0.45),
		);
		assert.strictEqual(
			annualAlumniDonationCash({
				...neutralInput,
				tier: "FCS",
				academy: true,
			}),
			15000,
		);
	});

	test("removing the track and shifting the field is a priced construction line", async () => {
		const { capitalLines } = await import("./project.ts");
		const stadium = synthesizeStadium({
			region: "William & Mary",
			capacity: 12500,
			season: 2026,
		});
		assert.strictEqual(stadium.track, true);
		const lines = capitalLines(
			stadium,
			stadium.zones,
			stadium.site,
			2026,
			0,
			false,
			{ offsetX: 40, offsetY: 0, snapEastTight: true },
		);
		assert.ok(lines.some((line) => line.label.includes("track")));
		assert.ok(
			lines.some((line) => line.kind === "contingency" && line.cash > 0),
		);
	});
});
