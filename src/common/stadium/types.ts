export const STADIUM_COST_BASE_SEASON = 2024;
export const PRESS_PREMIUM_CUTOFF = 30000;
export const ATMOSPHERE_OVR_LIMIT = 3;
export const FOOTBALL_HOME_COURT_OVR = 9.15;
export const DEBT_SERVICE_CAP = 0.38;
export const AI_DEBT_RISK = 0.25;
export const COHORT_MATURITY_SEASONS = 20;

export type StadiumSide = "west" | "east" | "north" | "south";
export type StadiumCorner = "nw" | "ne" | "sw" | "se";
export type StadiumPlace = StadiumSide | StadiumCorner | "none";
export type StadiumLayer = "lower" | "upper" | "tower" | "site";
export type SeatProduct = "bench" | "chair" | "club" | "box" | "onFieldSuite";
export type SeatDesignation = "general" | "student" | "visitor" | "band";
export type TailgatePolicy = "paid" | "included" | "comped";
export type UpkeepPlan = "full" | "deferred";
export type ConcessionTier = "low" | "standard" | "high";

export type ZoneKind =
	| "field"
	| "track"
	| "apron"
	| "stand"
	| "tower"
	| "corner"
	| "berm"
	| "partyDeck"
	| "endComplex"
	| "videoBoard"
	| "lot"
	| "garage"
	| "tailgate";

export type StadiumZone = {
	id: string;
	kind: ZoneKind;
	side: StadiumPlace;
	layer: StadiumLayer;
	overhang: boolean;
	seats: number;
	product: SeatProduct | "none";
	designation: SeatDesignation | "none";
	condition: number;
	builtSeason: number;
	closed: boolean;
	price: number;
	pressSeats: number;
	parkingSpaces: number;
	tailgatePolicy: TailgatePolicy | "none";
	acres: number;
};

export type StadiumParcel = {
	id: string;
	name: string;
	acres: number;
	landPrice: number;
	demolition: number;
	walkMinutes: number;
	estimated: boolean;
};

export type StadiumSite = {
	parcelId: string;
	orientation: number;
	campusLat: number;
	campusLon: number;
	parcels: StadiumParcel[];
};

export type StadiumDebt = {
	principal: number;
	annualPayment: number;
	seasonsRemaining: number;
	rate: number;
};

export type ProjectMode =
	| "fitOut"
	| "phased"
	| "teardownOnParcel"
	| "teardownRent"
	| "relocate";

export type StadiumProject = {
	seasonsRemaining: number;
	totalSeasons: number;
	startedSeason: number;
	mode: ProjectMode;
	closedZoneIds: string[];
	nextZones: StadiumZone[];
	nextSite: StadiumSite | null;
	nextTrack: boolean;
	rentPerSeason: number;
	temporarySeats: number;
};

export type DonorDrive = {
	goal: number;
	pledged: number;
	seasonsLeft: number;
	seasonsTotal: number;
	startedSeason: number;
	draftZones: StadiumZone[];
	draftTrack: boolean;
	draftSite: StadiumSite;
	mode: ProjectMode;
};

export type StadiumDraft = {
	zones: StadiumZone[];
	track: boolean;
	site: StadiumSite;
};

export type StadiumCohort = {
	season: number;
	engaged: number;
};

export type Stadium = {
	track: boolean;
	builtSeason: number;
	zones: StadiumZone[];
	site: StadiumSite;
	debt: StadiumDebt | null;
	project: StadiumProject | null;
	drive: DonorDrive | null;
	draft: StadiumDraft | null;
	cohorts: StadiumCohort[];
	distressSeasons: number;
	concessionTier: ConcessionTier;
	concessionInHouse: boolean;
	parkingPrice: number;
	upkeep: UpkeepPlan;
	fatigueUntilSeason: number;
	studentAttendanceTotal: number;
	studentGames: number;
	undo?: StadiumDraft[];
};
