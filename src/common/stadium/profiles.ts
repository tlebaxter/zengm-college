import type {
	SeatDesignation,
	SeatProduct,
	StadiumLayer,
	StadiumPlace,
	ZoneKind,
} from "./types.ts";

export type ProfileZone = {
	kind: ZoneKind;
	side: StadiumPlace;
	layer: StadiumLayer;
	overhang: boolean;
	weight: number;
	product: SeatProduct | "none";
	designation: SeatDesignation | "none";
	press: boolean;
};

export type BowlProfile = {
	track: boolean;
	towerSide: StadiumPlace;
	zones: ProfileZone[];
};

const stand = (
	side: StadiumPlace,
	layer: StadiumLayer,
	weight: number,
	product: SeatProduct | "none" = "chair",
	designation: SeatDesignation | "none" = "general",
	overhang = false,
): ProfileZone => ({
	kind: "stand",
	side,
	layer,
	overhang,
	weight,
	product,
	designation,
	press: false,
});

const zable = (): BowlProfile => ({
	track: true,
	towerSide: "west",
	zones: [
		stand("west", "lower", 0.34, "bench"),
		stand("west", "upper", 0.22, "bench"),
		stand("east", "lower", 0.28, "bench"),
		stand("south", "lower", 0.16, "bench", "student"),
		{
			kind: "tower",
			side: "west",
			layer: "tower",
			overhang: false,
			weight: 0,
			product: "none",
			designation: "none",
			press: true,
		},
		{
			kind: "berm",
			side: "north",
			layer: "site",
			overhang: false,
			weight: 0,
			product: "none",
			designation: "none",
			press: false,
		},
	],
});

const michigan = (): BowlProfile => ({
	track: false,
	towerSide: "west",
	zones: [
		stand("west", "lower", 0.14, "bench"),
		stand("west", "upper", 0.12, "bench"),
		stand("east", "lower", 0.12, "bench", "student"),
		stand("east", "upper", 0.1, "bench"),
		stand("north", "lower", 0.1, "bench"),
		stand("north", "upper", 0.08, "bench"),
		stand("south", "lower", 0.12, "bench", "student"),
		stand("south", "upper", 0.1, "bench"),
		stand("west", "lower", 0.04, "club"),
		{
			kind: "tower",
			side: "west",
			layer: "tower",
			overhang: false,
			weight: 0.08,
			product: "box",
			designation: "none",
			press: true,
		},
	],
});

const canvas = (): BowlProfile => ({
	track: false,
	towerSide: "west",
	zones: [
		stand("west", "lower", 0.16, "bench"),
		stand("west", "upper", 0.12, "bench", "general", true),
		stand("east", "lower", 0.16, "bench"),
		stand("east", "upper", 0.14, "bench", "general", true),
		stand("south", "lower", 0.12, "bench"),
		stand("south", "upper", 0.1, "bench", "general", true),
		{
			kind: "partyDeck",
			side: "north",
			layer: "lower",
			overhang: false,
			weight: 0.04,
			product: "club",
			designation: "none",
			press: false,
		},
		{
			kind: "tower",
			side: "west",
			layer: "tower",
			overhang: false,
			weight: 0.16,
			product: "box",
			designation: "none",
			press: true,
		},
	],
});

const tech = (): BowlProfile => ({
	track: false,
	towerSide: "west",
	zones: [
		stand("west", "lower", 0.12, "bench"),
		stand("west", "upper", 0.1, "bench"),
		stand("east", "lower", 0.12, "bench"),
		stand("east", "upper", 0.1, "bench"),
		stand("north", "lower", 0.1, "bench"),
		stand("north", "upper", 0.06, "club"),
		stand("south", "lower", 0.08, "bench"),
		{
			kind: "endComplex",
			side: "south",
			layer: "lower",
			overhang: false,
			weight: 0.08,
			product: "club",
			designation: "none",
			press: false,
		},
		{
			kind: "tower",
			side: "west",
			layer: "tower",
			overhang: false,
			weight: 0.14,
			product: "box",
			designation: "none",
			press: true,
		},
		stand("east", "upper", 0.1, "club"),
	],
});

const smu = (): BowlProfile => ({
	track: false,
	towerSide: "west",
	zones: [
		stand("west", "lower", 0.16, "bench"),
		stand("west", "upper", 0.12, "bench"),
		stand("east", "lower", 0.16, "bench"),
		stand("east", "upper", 0.14, "bench"),
		stand("north", "lower", 0.16, "bench", "student"),
		{
			kind: "endComplex",
			side: "south",
			layer: "lower",
			overhang: false,
			weight: 0.1,
			product: "club",
			designation: "none",
			press: false,
		},
		{
			kind: "tower",
			side: "west",
			layer: "tower",
			overhang: false,
			weight: 0.16,
			product: "box",
			designation: "none",
			press: true,
		},
	],
});

const ncat = (): BowlProfile => ({
	track: true,
	towerSide: "west",
	zones: [
		stand("west", "lower", 0.34, "bench"),
		stand("east", "lower", 0.34, "bench"),
		stand("south", "lower", 0.22, "bench", "student"),
		{
			kind: "tower",
			side: "west",
			layer: "tower",
			overhang: false,
			weight: 0.1,
			product: "box",
			designation: "none",
			press: true,
		},
		{
			kind: "endComplex",
			side: "ne",
			layer: "site",
			overhang: false,
			weight: 0,
			product: "none",
			designation: "none",
			press: false,
		},
	],
});

const byu = (): BowlProfile => ({
	track: false,
	towerSide: "west",
	zones: [
		stand("west", "lower", 0.14, "bench"),
		stand("west", "upper", 0.12, "bench"),
		stand("east", "lower", 0.14, "bench"),
		stand("east", "upper", 0.12, "bench"),
		stand("north", "lower", 0.16, "bench"),
		stand("south", "lower", 0.16, "bench", "student"),
		{
			kind: "tower",
			side: "west",
			layer: "tower",
			overhang: false,
			weight: 0.16,
			product: "box",
			designation: "none",
			press: true,
		},
	],
});

const boise = (): BowlProfile => ({
	track: false,
	towerSide: "west",
	zones: [
		stand("west", "lower", 0.22, "bench"),
		stand("west", "upper", 0.16, "bench"),
		stand("east", "lower", 0.24, "bench"),
		stand("south", "lower", 0.18, "bench", "student"),
		stand("north", "lower", 0.08, "bench"),
		{
			kind: "tower",
			side: "west",
			layer: "tower",
			overhang: false,
			weight: 0.12,
			product: "box",
			designation: "none",
			press: true,
		},
	],
});

export const CURATED_PROFILES: Record<string, BowlProfile> = {
	"William & Mary": zable(),
	Michigan: michigan(),
	"Colorado State": canvas(),
	"Texas Tech": tech(),
	SMU: smu(),
	"NC A&T": ncat(),
	"North Carolina A&T": ncat(),
	BYU: byu(),
	"Boise State": boise(),
};

export const hashString = (value: string) => {
	let hash = 2166136261;
	for (let i = 0; i < value.length; i++) {
		hash ^= value.charCodeAt(i);
		hash = Math.imul(hash, 16777619);
	}
	return hash >>> 0;
};

export const generatedProfile = (
	region: string,
	capacity: number,
): BowlProfile => {
	const hash = hashString(region);
	const track = capacity < 40000 && hash % 3 !== 0;
	const towerSide: StadiumPlace = hash % 2 === 0 ? "west" : "east";
	const sides = ["west", "east", "north", "south"] as const;
	const bowl: ProfileZone[] =
		capacity < 20000
			? [
					stand("west", "lower", 0.42, "bench"),
					stand("east", "lower", 0.38, "bench"),
					stand("south", "lower", 0.2, "bench", "student"),
				]
			: capacity < 45000
				? [
						stand(towerSide, "lower", 0.22, "bench"),
						stand(towerSide, "upper", 0.16, "bench"),
						stand(
							towerSide === "west" ? "east" : "west",
							"lower",
							0.22,
							"bench",
						),
						stand("north", "lower", 0.14, "bench"),
						stand("south", "lower", 0.14, "bench", "student"),
						stand(towerSide, "lower", 0.12, "club"),
					]
				: capacity < 80000
					? [
							...sides.flatMap((side) => [
								stand(
									side,
									"lower",
									0.1,
									"bench",
									side === "south" ? "student" : "general",
								),
								stand(side, "upper", 0.08, "bench"),
							]),
							stand(towerSide, "lower", 0.08, "club"),
						]
					: [
							...sides.flatMap((side) => [
								stand(
									side,
									"lower",
									0.09,
									"bench",
									side === "east" || side === "south" ? "student" : "general",
								),
								stand(side, "upper", 0.08, "bench"),
							]),
							stand("west", "lower", 0.04, "club"),
						];
	const zones: ProfileZone[] = [
		...bowl,
		{
			kind: "tower",
			side: towerSide,
			layer: "tower",
			overhang: false,
			weight: capacity >= 30000 ? 0.08 : 0,
			product: capacity >= 30000 ? "box" : "none",
			designation: "none",
			press: true,
		},
		...(track
			? [
					{
						kind: "berm" as const,
						side: "north" as const,
						layer: "site" as const,
						overhang: false,
						weight: 0,
						product: "none" as const,
						designation: "none" as const,
						press: false,
					},
				]
			: []),
	];
	return { track, towerSide, zones };
};

export const profileForRegion = (region: string, capacity: number) => {
	return CURATED_PROFILES[region] ?? generatedProfile(region, capacity);
};
