import { assert, test } from "vitest";
import { PLAYER } from "../../../common/constants.ts";
import { DEFAULT_LEVEL } from "../../../common/budgetLevels.ts";
import {
	getServiceAcademyInterestSeed,
	isServiceAcademyMilitaryFamily,
} from "../../../common/collegiateServiceAcademy.ts";
import { resetG } from "../../../test/helpers.ts";
import { g } from "../../util/index.ts";
import { player } from "../index.ts";
import getBest from "./getBest.ts";

const makeRecruit = ({
	loc,
	lat,
	lon,
	value,
}: {
	loc: string;
	lat: number;
	lon: number;
	value: number;
}) => {
	const p = player.generate(
		PLAYER.FREE_AGENT,
		18,
		g.get("season"),
		true,
		DEFAULT_LEVEL,
	);
	p.born = {
		year: p.born.year,
		loc,
		lat,
		lon,
	};
	p.highSchoolClassYear = g.get("season");
	p.contractDemand!.amount = 2000;
	p.value = value;
	p.ratings[0]!.pot = 55;
	p.ratings[0]!.ovr = 50;
	return p;
};

test("prefers an in-range HS recruit over a slightly better distant one", () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);

	const local = makeRecruit({
		loc: "Houston, TX",
		lat: 29.785743,
		lon: -95.388806,
		value: 50,
	});
	const distant = makeRecruit({
		loc: "Seattle, WA",
		lat: 47.6062,
		lon: -122.3321,
		value: 55,
	});

	const picked = getBest(
		[],
		[distant, local],
		undefined,
		undefined,
		"Texas A&M",
	);
	assert.equal(picked, local);
});

test("signs a min-contract player up to the college roster cap when the NIL pool is full", () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("maxRosterSize", 5);
	g.setWithoutSavingToDB("minContract", 15);

	const roster = Array.from({ length: 4 }, () => {
		const p = player.generate(0, 20, g.get("season") - 2, true, DEFAULT_LEVEL);
		p.contractDemand!.amount = 2000;
		return p;
	});
	const walkOn = player.generate(
		PLAYER.FREE_AGENT,
		18,
		g.get("season"),
		true,
		DEFAULT_LEVEL,
	);
	walkOn.contractDemand!.amount = 15;
	walkOn.value = 40;

	const picked = getBest(roster, [walkOn], 10000, 10000, "Texas A&M");
	assert.equal(picked, walkOn);
});

test("a $0 academy pool takes a military-family recruit instead of a better paid one", () => {
	resetG();
	g.setWithoutSavingToDB("collegiateMode", true);
	g.setWithoutSavingToDB("minContract", 15);
	g.setWithoutSavingToDB("maxRosterSize", 85);
	g.setWithoutSavingToDB("salaryCapType", "hard");

	const born = { year: 2006, loc: "Houston, TX" };
	let militaryPid = 1;
	while (
		!isServiceAcademyMilitaryFamily(
			getServiceAcademyInterestSeed({
				pid: militaryPid,
				firstName: "Alex",
				lastName: "Recruit",
				born,
			}),
		)
	) {
		militaryPid += 1;
	}
	let pricedPid = 1;
	while (
		isServiceAcademyMilitaryFamily(
			getServiceAcademyInterestSeed({
				pid: pricedPid,
				firstName: "Alex",
				lastName: "Recruit",
				born,
			}),
		)
	) {
		pricedPid += 1;
	}

	const military = makeRecruit({
		loc: "Houston, TX",
		lat: 29.785743,
		lon: -95.388806,
		value: 40,
	});
	military.pid = militaryPid;
	military.firstName = "Alex";
	military.lastName = "Recruit";
	military.born = { ...military.born, ...born };
	military.contractDemand!.amount = 2000;

	const star = makeRecruit({
		loc: "Houston, TX",
		lat: 29.785743,
		lon: -95.388806,
		value: 80,
	});
	star.pid = pricedPid;
	star.firstName = "Alex";
	star.lastName = "Recruit";
	star.born = { ...star.born, ...born };
	star.contractDemand!.amount = 2000;

	assert.equal(getBest([], [star, military], 0, 0, "Navy"), military);
	assert.equal(getBest([], [star, military], 0, 100000, "Texas"), star);
});
