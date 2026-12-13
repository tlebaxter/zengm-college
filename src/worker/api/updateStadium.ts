import { idb } from "../db/index.ts";
import { g, toUI } from "../util/index.ts";
import { isCollegeFootballStadiumLeague } from "../../common/stadium/gate.ts";
import {
	applyBrush,
	fillSide,
	isPaintTool,
	pushUndo,
	setFieldLayout,
	setTailgate,
	setZonePrice,
	undoDraft,
} from "../../common/stadium/brush.ts";
import type { BrushTool } from "../../common/stadium/brush.ts";
import { revenueMaxPrice, chairDemand } from "../../common/stadium/pricing.ts";
import { confirmDraft, startDonorDrive } from "../core/stadium/confirm.ts";
import type { ProjectMode } from "../../common/stadium/types.ts";
import { league } from "../core/index.ts";

const isRecord = (value: unknown): value is Record<string, unknown> => {
	return typeof value === "object" && value !== null;
};

const brushTools: readonly BrushTool[] = [
	"bench",
	"chair",
	"club",
	"box",
	"onFieldSuite",
	"student",
	"visitor",
	"band",
	"general",
	"addUpper",
	"addStand",
	"addTower",
	"addBerm",
	"addParty",
	"addComplex",
	"addLot",
	"addGarage",
	"erase",
	"removeTrack",
];

const isBrush = (value: unknown): value is BrushTool => {
	return brushTools.some((tool) => tool === value);
};

const cancelDrive = (
	team: NonNullable<Awaited<ReturnType<typeof idb.cache.teams.get>>>,
) => {
	if (!team.stadium?.drive) {
		return;
	}
	team.stadium.drive = null;
	team.stadium.fatigueUntilSeason = g.get("season") + 2;
};

const requireUserStadium = async () => {
	if (!isCollegeFootballStadiumLeague(g.get("collegiateMode"))) {
		throw new Error("Stadium projects are only for college football");
	}
	const team = await idb.cache.teams.get(g.get("userTid"));
	if (!team?.stadium) {
		throw new Error("This school has no stadium");
	}
	const teamSeason = await idb.cache.teamSeasons.indexGet(
		"teamSeasonsByTidSeason",
		[team.tid, g.get("season")],
	);
	if (!teamSeason) {
		throw new Error("This season has no team record yet");
	}
	return { team, teamSeason };
};

const trailingRevenue = async (tid: number, season: number) => {
	const rows = await idb.cache.teamSeasons.indexGetAll(
		"teamSeasonsByTidSeason",
		[
			[tid, season - 2],
			[tid, season],
		],
	);
	return rows.reduce((sum, row) => {
		return (
			sum +
			Object.values(row.revenues).reduce(
				(inner, value) => inner + (typeof value === "number" ? value : 0),
				0,
			)
		);
	}, 0);
};

export const updateStadium = async (raw: unknown) => {
	if (!isRecord(raw) || typeof raw.type !== "string") {
		throw new Error("Stadium update was not understood");
	}
	if (raw.type === "setStadiumAi") {
		if (!g.get("godMode")) {
			throw new Error("Only God Mode can change AI stadium construction");
		}
		await league.setGameAttributes({ stadiumAi: raw.enabled === true });
		await toUI("realtimeUpdate", [["teamFinances"]]);
		return;
	}

	const { team, teamSeason } = await requireUserStadium();
	const stadium = team.stadium;
	if (!stadium) {
		throw new Error("This school has no stadium");
	}

	const refuseWhileBuilding = () => {
		if (stadium.project) {
			throw new Error("A stadium project is already underway");
		}
	};
	const placedSide = () => {
		if (
			raw.side === "west" ||
			raw.side === "east" ||
			raw.side === "north" ||
			raw.side === "south"
		) {
			return raw.side;
		}
		return undefined;
	};

	if (raw.type === "brush") {
		refuseWhileBuilding();
		if (!isBrush(raw.tool)) {
			throw new Error("Unknown stadium brush");
		}
		const zoneId = typeof raw.zoneId === "string" ? raw.zoneId : null;
		const undo = pushUndo(stadium);
		const result = applyBrush(
			stadium,
			raw.tool,
			zoneId,
			g.get("season"),
			placedSide(),
		);
		if (!result.ok) {
			throw new Error(result.error);
		}
		cancelDrive(team);
		stadium.undo = undo;
		stadium.draft = result.draft;
	} else if (raw.type === "fill") {
		refuseWhileBuilding();
		if (typeof raw.tool !== "string" || !isPaintTool(raw.tool)) {
			throw new Error("Fill needs a seating swatch");
		}
		if (typeof raw.zoneId !== "string") {
			throw new Error("Fill a stand");
		}
		const undo = pushUndo(stadium);
		const result = fillSide(stadium, raw.tool, raw.zoneId, g.get("season"));
		if (!result.ok) {
			throw new Error(result.error);
		}
		cancelDrive(team);
		stadium.undo = undo;
		stadium.draft = result.draft;
	} else if (raw.type === "undo") {
		const result = undoDraft(stadium);
		if (!result.ok) {
			throw new Error(result.error);
		}
		cancelDrive(team);
		stadium.undo = result.undo;
		stadium.draft = result.draft;
	} else if (raw.type === "setPrice") {
		refuseWhileBuilding();
		if (typeof raw.zoneId !== "string" || typeof raw.price !== "number") {
			throw new Error("A zone price needs a zone and a number");
		}
		const undo = pushUndo(stadium);
		const result = setZonePrice(stadium, raw.zoneId, raw.price);
		if (!result.ok) {
			throw new Error(result.error);
		}
		stadium.undo = undo;
		stadium.draft = result.draft;
	} else if (raw.type === "revenueMax") {
		refuseWhileBuilding();
		if (typeof raw.zoneId !== "string") {
			throw new Error("Pick a zone to price");
		}
		const zone = (stadium.draft ?? { zones: stadium.zones }).zones.find(
			(item) => item.id === raw.zoneId,
		);
		if (!zone) {
			throw new Error("That zone is not on the draft");
		}
		const base = Math.max(8000, team.pop) * (0.35 + 0.65 * teamSeason.hype);
		const price = revenueMaxPrice(zone.seats, (asked) =>
			chairDemand(base, asked),
		);
		const undo = pushUndo(stadium);
		const result = setZonePrice(stadium, raw.zoneId, price);
		if (!result.ok) {
			throw new Error(result.error);
		}
		stadium.undo = undo;
		stadium.draft = result.draft;
	} else if (raw.type === "tailgate") {
		if (typeof raw.zoneId !== "string") {
			throw new Error("Pick a lot or berm");
		}
		const policy = raw.policy;
		if (
			policy !== "paid" &&
			policy !== "included" &&
			policy !== "comped" &&
			policy !== "none"
		) {
			throw new Error("Unknown tailgate policy");
		}
		const result = setTailgate(stadium, raw.zoneId, policy);
		if (!result.ok) {
			throw new Error(result.error);
		}
		cancelDrive(team);
		stadium.draft = result.draft;
	} else if (raw.type === "setFieldLayout") {
		refuseWhileBuilding();
		const undo = pushUndo(stadium);
		const result = setFieldLayout(stadium, {
			offsetX: typeof raw.offsetX === "number" ? raw.offsetX : undefined,
			offsetY: typeof raw.offsetY === "number" ? raw.offsetY : undefined,
			snapEastTight:
				typeof raw.snapEastTight === "boolean" ? raw.snapEastTight : undefined,
		});
		if (!result.ok) {
			throw new Error(result.error);
		}
		cancelDrive(team);
		stadium.undo = undo;
		stadium.draft = result.draft;
	} else if (raw.type === "parcel") {
		if (typeof raw.parcelId !== "string") {
			throw new Error("Pick a parcel");
		}
		const draft = stadium.draft ?? {
			zones: structuredClone(stadium.zones),
			track: stadium.track,
			site: structuredClone(stadium.site),
		};
		if (!draft.site.parcels.some((parcel) => parcel.id === raw.parcelId)) {
			throw new Error("That parcel is not on the site card");
		}
		draft.site.parcelId = raw.parcelId;
		cancelDrive(team);
		stadium.draft = draft;
	} else if (raw.type === "concession") {
		if (raw.tier !== "low" && raw.tier !== "standard" && raw.tier !== "high") {
			throw new Error("Unknown concession tier");
		}
		stadium.concessionTier = raw.tier;
		stadium.concessionInHouse = raw.inHouse !== false;
	} else if (raw.type === "parking") {
		if (typeof raw.price !== "number" || raw.price < 0 || raw.price > 200) {
			throw new Error("Parking price must be between 0 and 200");
		}
		stadium.parkingPrice = Math.round(raw.price);
	} else if (raw.type === "upkeep") {
		if (raw.plan !== "full" && raw.plan !== "deferred") {
			throw new Error("Upkeep is full or deferred");
		}
		stadium.upkeep = raw.plan;
	} else if (raw.type === "cancelDraft") {
		stadium.draft = null;
		stadium.undo = [];
	} else if (raw.type === "startDrive") {
		refuseWhileBuilding();
		const seasons = raw.seasons;
		if (seasons !== 1 && seasons !== 2 && seasons !== 3) {
			throw new Error("A drive runs one to three seasons");
		}
		await startDonorDrive({
			team,
			teamSeason,
			seasons,
		});
		await toUI("realtimeUpdate", [["teamFinances"]]);
		return;
	} else if (raw.type === "confirm") {
		const modes: readonly ProjectMode[] = [
			"fitOut",
			"phased",
			"teardownOnParcel",
			"teardownRent",
			"relocate",
		];
		const mode = modes.find((item) => item === raw.mode);
		if (!mode) {
			throw new Error("Unknown project mode");
		}
		const bondYears = typeof raw.bondYears === "number" ? raw.bondYears : 0;
		const bondProceeds =
			typeof raw.bondProceeds === "number" ? raw.bondProceeds : 0;
		await confirmDraft({
			team,
			teamSeason,
			mode,
			bondYears: bondProceeds > 0 ? bondYears : 0,
			bondProceeds,
			trailingRevenue: await trailingRevenue(team.tid, g.get("season")),
		});
		await toUI("realtimeUpdate", [["teamFinances"]]);
		return;
	} else {
		throw new Error("Stadium update was not understood");
	}

	await idb.cache.teams.put(team);
	await toUI("realtimeUpdate", [["teamFinances"]]);
};
