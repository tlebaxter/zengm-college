import { assert, describe, test } from "vitest";
import { PHASE } from "./constants.ts";
import {
	canServiceAcademyPlayerEnterPortal,
	getServiceAcademyIncomingSignBlockReason,
	getServiceAcademyOutgoingPortalBlockReason,
	isServiceAcademy,
} from "./collegiateServiceAcademy.ts";

const season = 2024;

const makePlayer = (
	stats: { gp: number; playoffs?: boolean; season: number; tid?: number }[],
	highSchoolClassYear: number,
) => ({
	draft: {
		year: highSchoolClassYear,
	},
	highSchoolClassYear,
	stats,
});

const sophomore = () =>
	makePlayer(
		[
			{ gp: 1, season: season - 1, tid: 1 },
			{ gp: 1, season, tid: 1 },
		],
		season - 1,
	);

const junior = () =>
	makePlayer(
		[
			{ gp: 1, season: season - 2, tid: 1 },
			{ gp: 1, season: season - 1, tid: 1 },
			{ gp: 1, season, tid: 1 },
		],
		season - 2,
	);

const hsRecruit = () => makePlayer([], season);

describe("isServiceAcademy", () => {
	test("recognizes Army, Navy, and Air Force", () => {
		assert.strictEqual(isServiceAcademy("Navy"), true);
		assert.strictEqual(isServiceAcademy("Army"), true);
		assert.strictEqual(isServiceAcademy("Air Force"), true);
		assert.strictEqual(isServiceAcademy("Texas"), false);
		assert.strictEqual(isServiceAcademy(undefined), false);
	});
});

describe("canServiceAcademyPlayerEnterPortal", () => {
	test("allows a sophomore after two seasons used", () => {
		assert.strictEqual(
			canServiceAcademyPlayerEnterPortal(
				sophomore(),
				season,
				PHASE.RESIGN_PLAYERS,
			),
			true,
		);
	});

	test("blocks a junior after three seasons used", () => {
		assert.strictEqual(
			canServiceAcademyPlayerEnterPortal(
				junior(),
				season,
				PHASE.RESIGN_PLAYERS,
			),
			false,
		);
	});
});

describe("getServiceAcademyOutgoingPortalBlockReason", () => {
	test("lets a Navy sophomore leave", () => {
		assert.strictEqual(
			getServiceAcademyOutgoingPortalBlockReason(
				sophomore(),
				"Navy",
				season,
				PHASE.DRAFT_LOTTERY,
			),
			undefined,
		);
	});

	test("keeps a Navy junior from entering the portal", () => {
		assert.strictEqual(
			getServiceAcademyOutgoingPortalBlockReason(
				junior(),
				"Navy",
				season,
				PHASE.DRAFT_LOTTERY,
			),
			"Service academy juniors, seniors, and graduates cannot enter the transfer portal.",
		);
	});

	test("does not lock juniors at non-academy schools", () => {
		assert.strictEqual(
			getServiceAcademyOutgoingPortalBlockReason(
				junior(),
				"Texas",
				season,
				PHASE.DRAFT_LOTTERY,
			),
			undefined,
		);
	});
});

describe("getServiceAcademyIncomingSignBlockReason", () => {
	test("allows an HS recruit at Navy", () => {
		assert.strictEqual(
			getServiceAcademyIncomingSignBlockReason(hsRecruit(), "Navy", season),
			undefined,
		);
	});

	test("blocks a portal player at Navy", () => {
		assert.strictEqual(
			getServiceAcademyIncomingSignBlockReason(sophomore(), "Navy", season),
			"Service academies cannot sign transfer portal players.",
		);
	});

	test("allows a portal player at a non-academy school", () => {
		assert.strictEqual(
			getServiceAcademyIncomingSignBlockReason(sophomore(), "Texas", season),
			undefined,
		);
	});

	test("allows a generated walk-on with no prior college team", () => {
		assert.strictEqual(
			getServiceAcademyIncomingSignBlockReason(
				makePlayer([], season - 3),
				"Navy",
				season,
			),
			undefined,
		);
	});
});
