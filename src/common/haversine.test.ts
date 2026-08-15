import { assert, test } from "vitest";
import { haversineMiles } from "./haversine.ts";
import { COLLEGIATE_GEO_MAP } from "./collegeTeamGeo.ts";

test("Houston is close to Texas A&M and far from Washington", () => {
	const houston = { lat: 29.785743, lon: -95.388806 };
	const texasAm = COLLEGIATE_GEO_MAP["Texas A&M"]!;
	const washington = COLLEGIATE_GEO_MAP.Washington!;

	const toTexasAm = haversineMiles(houston, texasAm);
	const toWashington = haversineMiles(houston, washington);

	assert.ok(toTexasAm < 120, `Houston to Texas A&M was ${toTexasAm}`);
	assert.ok(toWashington > 1500, `Houston to Washington was ${toWashington}`);
	assert.ok(toWashington > toTexasAm * 10);
});
