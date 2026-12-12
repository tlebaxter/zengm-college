import { g } from "../../util/index.ts";
import { randInt } from "../../../common/random.ts";
import { deriveFrameWeight } from "./footballFrame.ts";
import { heightToInches } from "./heightToInches.ts";

const genWeight = (hgt: number, stre?: number, pos?: string) => {
	const female = g.get("gender") === "female";

	let weight;
	if (__SPORT === "football") {
		weight = deriveFrameWeight(pos ?? "WR", heightToInches(hgt));
	} else {
		const MIN_WEIGHT = 155;
		const MAX_WEIGHT = 305;
		const strength = stre ?? hgt;
		weight =
			randInt(-20, 20) +
			((hgt + 0.5 * strength) * (MAX_WEIGHT - MIN_WEIGHT)) / 150 +
			MIN_WEIGHT;
	}

	weight *= g.get("weightFactor");

	if (female) {
		// Ratio comes from average USA stats, adjusted a bit down because they still seem too high
		return Math.round(0.75 * weight);
	}

	return Math.round(weight);
};

export default genWeight;
