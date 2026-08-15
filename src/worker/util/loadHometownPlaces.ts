import { getFootballStateFactor } from "../../common/footballStateFactors.ts";
import { choice } from "../../common/random.ts";

export type HometownPlace = {
	name: string;
	state: string;
	lat: number;
	lon: number;
	pop: number;
};

let cache: HometownPlace[] | undefined;

export const loadHometownPlaces = async (): Promise<HometownPlace[]> => {
	if (cache) {
		return cache;
	}

	const response = await fetch("/gen/hometown-places.json");
	if (!response.ok) {
		throw new Error(`HTTP error ${response.status}`);
	}
	const parsed: unknown = await response.json();
	cache = parseHometownPlaces(parsed);
	return cache;
};

const parseHometownPlaces = (parsed: unknown): HometownPlace[] => {
	if (
		typeof parsed !== "object" ||
		parsed === null ||
		!("places" in parsed) ||
		!Array.isArray(parsed.places)
	) {
		throw new Error("Invalid hometown-places.json");
	}

	return parsed.places.filter(isHometownPlace);
};

const isHometownPlace = (value: unknown): value is HometownPlace => {
	if (typeof value !== "object" || value === null) {
		return false;
	}
	const place = value as Record<string, unknown>;
	return (
		typeof place.name === "string" &&
		typeof place.state === "string" &&
		typeof place.lat === "number" &&
		typeof place.lon === "number" &&
		typeof place.pop === "number"
	);
};

export const pickHometownPlace = async () => {
	const places = await loadHometownPlaces();
	return choice(
		places,
		places.map((place) => place.pop * getFootballStateFactor(place.state)),
	);
};
