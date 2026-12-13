import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import useTitleBar from "../hooks/useTitleBar.tsx";
import type { View } from "../../common/types.ts";
import { toWorker } from "../util/toWorker.ts";
import { TeamLogoInline } from "../components/TeamLogoInline.tsx";
import { COLLEGIATE_CONFERENCE_LOGOS } from "../../common/collegeNameAliases.ts";
import {
	buildOfferLegs,
	evaluateOffer,
	hasSignableOffer,
	moveSeriesSeason,
	seedSeriesDraft,
	type OfferKind,
	type OocSchool,
	type SeasonAvailability,
	type SeriesDraft,
} from "../../common/oocScheduling.ts";

const DEALS: {
	kind: OfferKind;
	label: string;
	years: number;
	sides: {
		label: string;
		userHomeFirst?: boolean;
		neutralHome?: "user" | "opponent";
	}[];
}[] = [
	{
		kind: "buy",
		label: "Buy game",
		years: 1,
		sides: [
			{ label: "Home", userHomeFirst: true },
			{ label: "Away", userHomeFirst: false },
		],
	},
	{
		kind: "homeAndHome",
		label: "Home-and-home",
		years: 2,
		sides: [
			{ label: "Home", userHomeFirst: true },
			{ label: "Away", userHomeFirst: false },
		],
	},
	{
		kind: "twoForOne",
		label: "Two-for-one",
		years: 3,
		sides: [{ label: "Series" }],
	},
	{
		kind: "neutral",
		label: "Neutral",
		years: 1,
		sides: [
			{ label: "Your date", neutralHome: "user" },
			{ label: "Their date", neutralHome: "opponent" },
		],
	},
];

const homeSides = (): Record<OfferKind, number> => ({
	buy: 0,
	homeAndHome: 0,
	twoForOne: 0,
	neutral: 0,
});

const dollars = (thousands: number) =>
	`$${(thousands * 1000).toLocaleString("en-US")}`;

type Page = Extract<View<"oocScheduling">, { enabled: true }>;
type School = Page["schools"][number];

const asSchool = (school: School): OocSchool => ({
	tid: school.tid,
	abbrev: school.abbrev,
	region: school.region,
	conference: school.conference,
	tier: school.tier,
	prestige: school.prestige,
	stadiumCapacity: school.stadiumCapacity,
	conferenceGames: school.conferenceGames,
	neutralConference: school.neutralConference,
	availableCash: school.availableCash,
});

const seasonAvailability = (
	deals: Page["deals"],
	schoolsByTid: Map<number, School>,
	tid: number,
	offerSeason: number,
): SeasonAvailability => {
	const games = deals.filter(
		(deal) =>
			deal.season === offerSeason &&
			deal.week !== 0 &&
			(deal.homeTid === tid || deal.awayTid === tid),
	);
	return {
		season: offerSeason,
		signedOoc: games.length,
		fcsOpponents: games.filter((deal) => {
			const other = deal.homeTid === tid ? deal.awayTid : deal.homeTid;
			return schoolsByTid.get(other)?.tier === "FCS";
		}).length,
		roadOoc: games.filter(
			(deal) => deal.awayTid === tid && deal.site === "campus",
		).length,
		neutralOoc: games.filter((deal) => deal.site === "neutral").length,
		playsAtHawaii: deals.some(
			(deal) =>
				deal.season === offerSeason &&
				deal.awayTid === tid &&
				schoolsByTid.get(deal.homeTid)?.abbrev === "HAW",
		),
	};
};

const hiddenAvailableNote = (count: number, futureSeason: boolean) => {
	if (futureSeason) {
		return count === 1
			? "1 school has no series you can sign."
			: `${count} schools have no series you can sign.`;
	}
	return count === 1
		? "1 school is booked that Saturday or has no series you can sign."
		: `${count} schools are booked that Saturday or have no series you can sign.`;
};

const luminance = (hex: string) => {
	const raw = hex.replace("#", "");
	if (raw.length !== 6) {
		return 0;
	}
	const red = Number.parseInt(raw.slice(0, 2), 16);
	const green = Number.parseInt(raw.slice(2, 4), 16);
	const blue = Number.parseInt(raw.slice(4, 6), 16);
	return (red * 299 + green * 587 + blue * 114) / 1000;
};

const ink = (hex: string) => (luminance(hex) > 160 ? "#1a1a1a" : "#ffffff");

const YearMenu = ({
	label,
	season,
	seasons,
	onChange,
}: {
	label: string;
	season: number;
	seasons: readonly number[];
	onChange: (season: number) => void;
}) => (
	<select
		aria-label={label}
		className="form-select form-select-sm ooc-leg-year"
		onChange={(event) => {
			const next = Number(event.target.value);
			if (Number.isInteger(next)) {
				onChange(next);
			}
		}}
		value={season}
	>
		{seasons.map((year) => (
			<option key={year} value={year}>
				{year}
			</option>
		))}
	</select>
);

const SeriesDraftPicker = ({
	initial,
	children,
}: {
	initial: SeriesDraft;
	children: (
		draft: SeriesDraft,
		update: (recipe: (current: SeriesDraft) => SeriesDraft) => void,
	) => ReactNode;
}) => {
	const [draft, setDraft] = useState(initial);
	return children(draft, (recipe) => {
		setDraft(recipe);
	});
};

const bannerColor = (colors: [string, string, string]) =>
	colors.find((color) => luminance(color) < 150) ?? "#1b2838";

const Mark = ({
	school,
	size = 44,
}: {
	school:
		| Pick<School, "abbrev" | "colors" | "imgURL" | "imgURLSmall">
		| undefined;
	size?: number;
}) => {
	if (!school) {
		return null;
	}
	const swatch = school.colors?.[0] ?? "#1b2838";
	if (school.imgURL || school.imgURLSmall) {
		return (
			<div className="ooc-mark" style={{ width: size, height: size }}>
				<TeamLogoInline
					alt=""
					imgURL={school.imgURL}
					imgURLSmall={school.imgURLSmall}
					size={size - 8}
				/>
			</div>
		);
	}
	return (
		<div
			className="ooc-mark ooc-mark-fallback"
			style={{
				width: size,
				height: size,
				background: swatch,
				color: ink(swatch),
			}}
		>
			{school.abbrev.slice(0, 3)}
		</div>
	);
};

const Side = ({
	school,
	align,
}: {
	school: School | undefined;
	align?: "end";
}) => (
	<div className={`ooc-side${align === "end" ? " ooc-side-end" : ""}`}>
		<Mark school={school} />
		<div>
			<div className="fw-semibold">{school?.abbrev ?? "TBD"}</div>
			<div className="small text-body-secondary">{school?.region}</div>
		</div>
	</div>
);

const OocScheduling = (props: View<"oocScheduling">) => {
	useTitleBar({ title: "Out-of-conference scheduling" });
	const [year, setYear] = useState(0);
	const [week, setWeek] = useState<number | undefined>(undefined);
	const [opponentTid, setOpponentTid] = useState<number | undefined>(undefined);
	const [dealSide, setDealSide] = useState(homeSides);
	const [query, setQuery] = useState("");
	const [tier, setTier] = useState<"all" | "P4" | "G6" | "FCS">("all");
	const [availableOnly, setAvailableOnly] = useState(true);
	const [error, setError] = useState<string | undefined>(undefined);
	const [warning, setWarning] = useState<string | undefined>(undefined);
	const [pending, setPending] = useState(false);

	const byTid = useMemo(() => {
		if (!props.enabled) {
			return new Map<number, School>();
		}
		return new Map(props.schools.map((school) => [school.tid, school]));
	}, [props]);

	const signableTids = useMemo(() => {
		if (!props.enabled) {
			return new Set<number>();
		}
		const selected = props.years[year] ?? props.years[0];
		const userSchool = props.schools.find(
			(school) => school.tid === props.userTid,
		);
		if (!selected || !userSchool) {
			return new Set<number>();
		}
		const userOoc = asSchool(userSchool);
		const ids = new Set<number>();
		for (const school of props.schools) {
			if (school.tid === props.userTid) {
				continue;
			}
			if (
				hasSignableOffer({
					user: userOoc,
					opponent: asSchool(school),
					firstSeason: selected.season,
					currentSeason: props.season,
					availability: (tid, offerSeason) =>
						seasonAvailability(props.deals, byTid, tid, offerSeason),
				})
			) {
				ids.add(school.tid);
			}
		}
		return ids;
	}, [byTid, props, year]);

	if (!props.enabled) {
		return (
			<p>Out-of-conference scheduling is part of a college football league.</p>
		);
	}

	const selectedYear = props.years[year] ?? props.years[0];
	const user = byTid.get(props.userTid);
	const opponent =
		opponentTid === undefined ? undefined : byTid.get(opponentTid);
	const accent = user
		? bannerColor(user.colors ?? ["#1b2838", "#ffffff", "#111111"])
		: "#1b2838";
	const accentInk = ink(accent);
	const conferenceLogo = user
		? COLLEGIATE_CONFERENCE_LOGOS[user.conference]
		: undefined;

	const availability = (tid: number, offerSeason: number) =>
		seasonAvailability(props.deals, byTid, tid, offerSeason);

	const sign = async (
		kind: OfferKind,
		userHomeFirst: boolean | undefined,
		designatedHomeTid: number | undefined,
		series?: {
			seasons: number[];
			twoForOneReturnIndex?: 0 | 1 | 2;
		},
	) => {
		if (!opponent || !selectedYear) {
			return;
		}
		setPending(true);
		setError(undefined);
		setWarning(undefined);
		try {
			const result = await toWorker("main", "signOocContract", {
				opponentTid: opponent.tid,
				kind,
				firstSeason: selectedYear.season,
				userHomeFirst,
				designatedHomeTid,
				week:
					selectedYear.season === props.season &&
					week !== undefined &&
					week >= 1 &&
					week <= 13
						? week
						: undefined,
				...(series
					? {
							seasons: series.seasons,
							...(series.twoForOneReturnIndex !== undefined
								? { twoForOneReturnIndex: series.twoForOneReturnIndex }
								: {}),
						}
					: {}),
			});
			setWarning(result.warning);
			setOpponentTid(undefined);
			setWeek(undefined);
			setAvailableOnly(true);
		} catch (error_) {
			setError(error_ instanceof Error ? error_.message : "The school said no");
		} finally {
			setPending(false);
		}
	};

	const respondToInvite = async (seriesId: string, accept: boolean) => {
		setPending(true);
		setError(undefined);
		try {
			await toWorker("main", "respondToWeekZeroInvite", {
				seriesId,
				accept,
			});
		} catch (error_) {
			setError(
				error_ instanceof Error
					? error_.message
					: "The invite could not be updated",
			);
		} finally {
			setPending(false);
		}
	};

	const buyOut = async (
		contractId: number | undefined,
		seriesId: string,
		keepTid?: number,
	) => {
		setPending(true);
		setError(undefined);
		try {
			await toWorker("main", "cancelOocContract", {
				contractId,
				seriesId: contractId === undefined ? seriesId : undefined,
				keepTid,
			});
		} catch (error_) {
			setError(
				error_ instanceof Error
					? error_.message
					: "The buyout did not go through",
			);
		} finally {
			setPending(false);
		}
	};

	const candidates = props.schools
		.filter((school) => {
			if (!user || school.tid === props.userTid) {
				return false;
			}
			if (school.cid === user.cid && school.conference !== "FBS Independents") {
				return false;
			}
			if (tier !== "all" && school.tier !== tier) {
				return false;
			}
			const haystack =
				`${school.abbrev} ${school.region} ${school.name} ${school.conference}`.toLowerCase();
			return haystack.includes(query.trim().toLowerCase());
		})
		.sort((left, right) => left.region.localeCompare(right.region));
	const takenThatWeek = (school: School) =>
		week !== undefined && week > 0 && school.busyWeeks.includes(week);
	const availableCut = availableOnly && week !== undefined;
	const listed = availableCut
		? candidates.filter(
				(school) => !takenThatWeek(school) && signableTids.has(school.tid),
			)
		: candidates;
	const hiddenByAvailable = availableCut
		? candidates.length - listed.length
		: 0;

	return (
		<div
			className="ooc-board"
			style={{ "--ooc-accent": accent } as CSSProperties}
		>
			<style>{`
				.ooc-hero {
					border-radius: 16px;
					padding: 20px 22px;
					display: flex;
					flex-wrap: wrap;
					gap: 18px;
					align-items: center;
					position: relative;
					overflow: hidden;
				}
				.ooc-hero-copy { flex: 1 1 220px; }
				.ooc-kicker { letter-spacing: 0.14em; font-size: 0.72rem; opacity: 0.8; text-transform: uppercase; }
				.ooc-stats { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
				.ooc-stat {
					background: color-mix(in srgb, var(--bs-body-bg) 88%, transparent);
					border-radius: 10px;
					padding: 8px 12px;
					min-width: 120px;
				}
				.ooc-stat b { display: block; font-size: 1.05rem; }
				.ooc-stat span { font-size: 0.75rem; color: var(--bs-secondary-color); }
				.ooc-years { display: flex; gap: 8px; overflow-x: auto; padding: 14px 0; }
				.ooc-year {
					border: 1px solid var(--bs-border-color);
					background: var(--bs-body-bg);
					color: var(--bs-body-color);
					border-radius: 999px;
					padding: 6px 14px;
					font-weight: 600;
				}
				.ooc-year.is-active { background: var(--ooc-accent); color: ${accentInk}; border-color: transparent; }
				.ooc-week {
					display: grid;
					grid-template-columns: 52px minmax(0, 1fr) auto;
					gap: 12px;
					align-items: center;
					border: 1px solid var(--bs-border-color);
					border-radius: 14px;
					padding: 10px 12px;
					background: var(--bs-body-bg);
					margin-bottom: 8px;
				}
				.ooc-week.is-open {
					border-style: dashed;
					background: repeating-linear-gradient(-45deg, transparent, transparent 7px, var(--bs-tertiary-bg) 7px, var(--bs-tertiary-bg) 8px);
				}
				.ooc-week.is-selected { outline: 2px solid var(--ooc-accent); outline-offset: 2px; }
				.ooc-week.is-bye { opacity: 0.62; }
				.ooc-num {
					width: 52px; height: 52px; border-radius: 12px;
					display: flex; flex-direction: column; align-items: center; justify-content: center;
					background: var(--bs-tertiary-bg); font-weight: 700; line-height: 1;
				}
				.ooc-num small { font-weight: 600; font-size: 0.62rem; letter-spacing: 0.08em; }
				.ooc-match { display: flex; align-items: center; gap: 14px; min-width: 0; flex-wrap: wrap; }
				.ooc-side { display: flex; align-items: center; gap: 10px; min-width: 0; }
				.ooc-side-end { flex-direction: row-reverse; text-align: right; }
				.ooc-at { font-size: 0.75rem; letter-spacing: 0.12em; text-transform: uppercase; color: var(--bs-secondary-color); }
				.ooc-mark {
					border-radius: 50%;
					display: flex; align-items: center; justify-content: center;
					background: var(--bs-tertiary-bg); flex: none; overflow: hidden;
				}
				.ooc-mark-fallback { font-size: 0.68rem; font-weight: 800; }
				.ooc-bar { display: flex; height: 4px; border-radius: 99px; overflow: hidden; width: 72px; }
				.ooc-columns {
					display: grid;
					grid-template-columns: minmax(0, 1.15fr) minmax(300px, 0.85fr);
					gap: 16px;
					align-items: start;
				}
				.ooc-picker-column {
					position: sticky;
					top: 12px;
					max-height: calc(100vh - 24px);
					overflow: auto;
				}
				.ooc-picker { border: 1px solid var(--bs-border-color); border-radius: 16px; padding: 16px; }
				.ooc-filters { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 8px 0; }
				.ooc-filters .form-control { flex: 1 1 140px; max-width: 220px; min-width: 0; }
				.ooc-schools { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 8px; }
				.ooc-school {
					display: flex; gap: 10px; align-items: center; text-align: left;
					border: 1px solid var(--bs-border-color); background: var(--bs-body-bg);
					color: var(--bs-body-color); border-radius: 12px; padding: 8px;
				}
				.ooc-school.is-selected { outline: 2px solid var(--ooc-accent); }
				.ooc-offers { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px; }
				.ooc-offer { border: 1px solid var(--bs-border-color); border-radius: 12px; padding: 12px; background: var(--bs-body-bg); }
				.ooc-leg-year { width: 5.7rem; margin-inline: auto; padding-left: 0.35rem; padding-right: 1.1rem; }
				.ooc-future { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 8px; }
				.ooc-conf {
					border: 1px dashed var(--bs-border-color); border-radius: 12px; min-height: 72px;
					display: flex; align-items: center; gap: 8px; padding: 8px 10px;
					background: repeating-linear-gradient(-45deg, transparent, transparent 7px, var(--bs-tertiary-bg) 7px, var(--bs-tertiary-bg) 8px);
				}
				@media (max-width: 960px) {
					.ooc-columns { grid-template-columns: 1fr; }
					.ooc-picker-column { position: static; max-height: none; overflow: visible; }
					.ooc-schools { max-height: 70vh; overflow: auto; }
				}
				@media (max-width: 640px) {
					.ooc-week { grid-template-columns: 44px minmax(0, 1fr); }
					.ooc-week-action { grid-column: 2; }
				}
			`}</style>
			{user ? (
				<header
					className="ooc-hero"
					style={{
						background: accent,
						boxShadow: `inset 0 -8px 0 ${user.colors?.[1] ?? "#ffffff"}`,
						color: accentInk,
					}}
				>
					<Mark school={user} size={84} />
					<div className="ooc-hero-copy">
						<div className="ooc-kicker">Saturday board</div>
						<h2 className="mb-0">
							{user.region} {user.name}
						</h2>
						<div className="d-flex align-items-center gap-2 mt-1">
							{conferenceLogo ? (
								<img
									alt=""
									src={conferenceLogo}
									style={{ height: 22, width: "auto" }}
								/>
							) : null}
							<span>{user.conference}</span>
						</div>
					</div>
				</header>
			) : null}
			{props.summary ? (
				<div className="ooc-stats">
					<div className="ooc-stat">
						<b>
							{props.summary.campusHomes} / {props.summary.campusTarget}
						</b>
						<span>Campus homes</span>
					</div>
					<div className="ooc-stat">
						<b>{props.summary.conferenceHomes}</b>
						<span>Conference homes</span>
					</div>
					<div className="ooc-stat">
						<b>{dollars(props.summary.cash)}</b>
						<span>Cash available</span>
					</div>
					<div className="ooc-stat">
						<b>{dollars(props.summary.guaranteesPromised)}</b>
						<span>Guarantees promised</span>
					</div>
				</div>
			) : null}
			{props.hawaii ? (
				<div className="alert alert-info mt-3 mb-0 d-flex align-items-center gap-3">
					<Mark school={byTid.get(props.hawaii.homeTid)} size={36} />
					<div>
						<div>
							Week 0 at Hawaii: {props.hawaii.awayAbbrev} at{" "}
							{props.hawaii.homeAbbrev}. The extra home game belongs to the team
							that travels to Hawaii.
						</div>
						{props.hawaii.offered && props.canEdit ? (
							<div className="d-flex gap-2 mt-2">
								<button
									className="btn btn-sm btn-primary"
									disabled={pending}
									onClick={() => respondToInvite(props.hawaii!.seriesId, true)}
									type="button"
								>
									Accept
								</button>
								<button
									className="btn btn-sm btn-outline-danger"
									disabled={pending}
									onClick={() => respondToInvite(props.hawaii!.seriesId, false)}
									type="button"
								>
									Decline
								</button>
							</div>
						) : null}
					</div>
				</div>
			) : null}
			{props.international.length > 0 ? (
				<div className="alert alert-info mt-3 mb-0">
					{props.international.map((game) => (
						<div className="mb-2" key={game.seriesId}>
							<div className="fw-semibold">{game.eventName}</div>
							<div>
								{game.awayAbbrev} vs {game.homeAbbrev}
								{game.place ? ` · ${game.place}` : ` in ${game.site}`}
								{game.appearanceFee > 0
									? `. Each school receives ${dollars(game.appearanceFee)}.`
									: ""}
							</div>
							{game.offered && game.userInGame && props.canEdit ? (
								<div className="d-flex gap-2 mt-2">
									<button
										className="btn btn-sm btn-primary"
										disabled={pending}
										onClick={() => respondToInvite(game.seriesId, true)}
										type="button"
									>
										Accept
									</button>
									<button
										className="btn btn-sm btn-outline-danger"
										disabled={pending}
										onClick={() => respondToInvite(game.seriesId, false)}
										type="button"
									>
										Decline
									</button>
								</div>
							) : null}
						</div>
					))}
				</div>
			) : null}
			{!props.canEdit ? (
				<p className="mt-3 mb-0">
					The schedule is locked. Buyouts and new series wait until next
					preseason.
				</p>
			) : null}
			{error ? <p className="alert alert-danger mt-3 mb-0">{error}</p> : null}
			{warning ? (
				<p className="alert alert-warning mt-3 mb-0">{warning}</p>
			) : null}
			<div className="ooc-years">
				{props.years.map((entry, index) => (
					<button
						className={`ooc-year${index === year ? " is-active" : ""}`}
						key={entry.season}
						onClick={() => {
							setYear(index);
							setWeek(undefined);
							setAvailableOnly(true);
							setOpponentTid(undefined);
						}}
						type="button"
					>
						{entry.season}
					</button>
				))}
			</div>
			<div className={props.canEdit ? "ooc-columns" : undefined}>
				<div className="ooc-schedule">
					{selectedYear && year === 0 && props.canEdit
						? props.weeks.map((row) => {
								const game =
									row.kind === "bye" || row.kind === "open" ? undefined : row;
								const home = game ? byTid.get(game.homeTid) : undefined;
								const away = game ? byTid.get(game.awayTid) : undefined;
								const label =
									row.kind === "conference"
										? "Conference"
										: row.kind === "academy"
											? "Locked"
											: row.kind === "rivalry"
												? "Rivalry"
												: row.kind === "signed"
													? "Signed"
													: undefined;
								return (
									<div
										className={`ooc-week${row.kind === "open" ? " is-open" : ""}${row.kind === "bye" ? " is-bye" : ""}${week === row.week ? " is-selected" : ""}`}
										key={row.week}
									>
										<div className="ooc-num">
											<small>WK</small>
											{row.week}
										</div>
										<div className="ooc-match">
											{row.kind === "bye" ? (
												<div>
													<div className="fw-semibold">Bye</div>
													<div className="small text-body-secondary">
														No game this Saturday
													</div>
												</div>
											) : row.kind === "open" ? (
												<>
													<Mark school={user} size={40} />
													<div>
														<div className="fw-semibold">Open Saturday</div>
														<div className="small text-body-secondary">
															Host a visitor or go on the road
														</div>
													</div>
												</>
											) : (
												<>
													<Side school={away} />
													<div className="ooc-at">
														{game?.neutral ? "vs" : "at"}
													</div>
													<Side align="end" school={home} />
													{home && away ? (
														<div className="ooc-bar" aria-hidden>
															<div
																style={{ flex: 1, background: away.colors[0] }}
															/>
															<div
																style={{ flex: 1, background: home.colors[0] }}
															/>
														</div>
													) : null}
												</>
											)}
											{label ? (
												<span className="badge text-bg-secondary">{label}</span>
											) : null}
											{game?.guarantee ? (
												<span className="badge text-bg-warning">
													{dollars(game.guarantee)}
												</span>
											) : null}
										</div>
										<div className="ooc-week-action">
											{row.kind === "open" ? (
												<button
													className="btn btn-sm btn-primary"
													onClick={() => {
														setWeek(week === row.week ? undefined : row.week);
														setAvailableOnly(true);
														setOpponentTid(undefined);
													}}
													type="button"
												>
													Fill date
												</button>
											) : null}
											{game?.contractId !== undefined && game.seriesId ? (
												<button
													className="btn btn-sm btn-outline-danger"
													disabled={pending}
													onClick={() =>
														buyOut(game.contractId, game.seriesId!)
													}
													type="button"
												>
													Buy out
												</button>
											) : null}
										</div>
									</div>
								);
							})
						: null}
					{selectedYear && (year > 0 || !props.canEdit) ? (
						<div>
							<p>
								Conference homes forecast{" "}
								{selectedYear.summary?.conferenceHomes}. Open non-conference
								dates {selectedYear.summary?.openDates}. Opponents for the
								hatched dates are drawn when that season opens.
							</p>
							<div className="ooc-future">
								{Array.from(
									{ length: user?.conferenceGames ?? 0 },
									(_, index) => (
										<div className="ooc-conf" key={index}>
											{conferenceLogo ? (
												<img
													alt=""
													src={conferenceLogo}
													style={{ height: 28 }}
												/>
											) : null}
											<div>
												<div className="fw-semibold">Conference</div>
												<div className="small text-body-secondary">
													Date locked later
												</div>
											</div>
										</div>
									),
								)}
								{selectedYear.games.map((game) => (
									<div
										className="ooc-week"
										key={`${game.seriesId}-${game.homeTid}`}
										style={{ gridTemplateColumns: "1fr" }}
									>
										<div className="ooc-match">
											<Side school={byTid.get(game.awayTid)} />
											<div className="ooc-at">
												{game.site === "neutral" ? "vs" : "at"}
											</div>
											<Side align="end" school={byTid.get(game.homeTid)} />
											{game.rivalry ? (
												<span className="badge text-bg-danger">Rivalry</span>
											) : null}
											{game.eventName ? (
												<span className="badge text-bg-info">
													{game.eventName}
												</span>
											) : game.internationalSite ? (
												<span className="badge text-bg-info">
													Week 0 · {game.internationalSite}
												</span>
											) : null}
											{game.appearanceFee ? (
												<span className="badge text-bg-warning">
													{dollars(game.appearanceFee)} each
												</span>
											) : null}
											{game.guarantee ? (
												<span className="badge text-bg-warning">
													{dollars(game.guarantee)}
												</span>
											) : null}
										</div>
										{props.canEdit && !game.internationalSite ? (
											<button
												className="btn btn-sm btn-outline-danger"
												disabled={pending}
												onClick={() => buyOut(game.id, game.seriesId)}
												type="button"
											>
												Buy out {dollars(game.buyout)}
											</button>
										) : null}
									</div>
								))}
							</div>
							{props.canEdit ? (
								<button
									className="btn btn-primary mt-3"
									onClick={() => {
										setWeek(0);
										setAvailableOnly(true);
									}}
									type="button"
								>
									Add a future game
								</button>
							) : null}
						</div>
					) : null}
				</div>
				{props.canEdit ? (
					<div className="ooc-picker-column">
						{week !== undefined && user && selectedYear ? (
							<div className="ooc-picker">
								<div className="d-flex justify-content-between align-items-baseline gap-3">
									<h3 className="mb-1">
										{week === 0
											? `Open dates in ${selectedYear.season}`
											: `Week ${week}`}
									</h3>
									<button
										className="btn btn-sm btn-link"
										onClick={() => {
											setWeek(undefined);
											setAvailableOnly(true);
											setOpponentTid(undefined);
										}}
										type="button"
									>
										Close
									</button>
								</div>
								<div className="ooc-filters">
									<input
										className="form-control"
										onChange={(event) => setQuery(event.target.value)}
										placeholder="Search schools"
										value={query}
									/>
									{(["all", "P4", "G6", "FCS"] as const).map((choice) => (
										<button
											className={`btn btn-sm ${tier === choice ? "btn-primary" : "btn-outline-secondary"}`}
											key={choice}
											onClick={() => setTier(choice)}
											type="button"
										>
											{choice === "all" ? "All" : choice}
										</button>
									))}
									<button
										className={`btn btn-sm ${availableOnly ? "btn-primary" : "btn-outline-secondary"}`}
										onClick={() => setAvailableOnly((on) => !on)}
										type="button"
									>
										Available
									</button>
								</div>
								<div className="ooc-schools">
									{listed.slice(0, 48).map((school) => {
										const taken = takenThatWeek(school);
										return (
											<button
												className={`ooc-school${opponentTid === school.tid ? " is-selected" : ""}`}
												disabled={taken}
												key={school.tid}
												onClick={() => {
													setOpponentTid(school.tid);
													setDealSide(homeSides());
												}}
												type="button"
											>
												<Mark school={school} size={36} />
												<span>
													<span className="fw-semibold d-block">
														{school.region}
													</span>
													<span className="small text-body-secondary">
														{taken
															? "Already playing that Saturday"
															: `${school.abbrev} · ${school.conference} · ${school.tier}`}
													</span>
												</span>
											</button>
										);
									})}
								</div>
								{hiddenByAvailable > 0 ? (
									<p className="small text-body-secondary mt-2 mb-0">
										{hiddenAvailableNote(hiddenByAvailable, week === 0)}
									</p>
								) : null}
								{listed.length > 48 ? (
									<p className="small text-body-secondary mt-2 mb-0">
										Showing 48 of {listed.length}. Search to narrow the list.
									</p>
								) : null}
								{opponent && !availableCut && takenThatWeek(opponent) ? (
									<p className="mt-3 mb-0">
										{opponent.abbrev} already has a game that Saturday.
									</p>
								) : null}
								{opponent &&
								!takenThatWeek(opponent) &&
								(!availableCut || signableTids.has(opponent.tid)) ? (
									<div className="mt-3">
										<div className="ooc-match mb-3">
											<Side school={user} />
											<div className="ooc-at">vs</div>
											<Side align="end" school={opponent} />
										</div>
										<SeriesDraftPicker
											initial={seedSeriesDraft({
												user: asSchool(user),
												opponent: asSchool(opponent),
												anchor: selectedYear.season,
												currentSeason: props.season,
												availability,
											})}
											key={`${opponent.tid}-${selectedYear.season}`}
										>
											{(draft, update) => (
												<div className="ooc-offers">
													{DEALS.map((deal) => {
														if (
															deal.kind === "homeAndHome" ||
															deal.kind === "twoForOne"
														) {
															const seasons =
																deal.kind === "homeAndHome"
																	? [
																			draft.homeAndHome.userSeason,
																			draft.homeAndHome.opponentSeason,
																		]
																	: [
																			draft.twoForOne.paid[0],
																			draft.twoForOne.returnSeason,
																			draft.twoForOne.paid[1],
																		];
															const seriesOptions =
																deal.kind === "twoForOne"
																	? {
																			seasons,
																			twoForOneReturnIndex: 1 as const,
																			userHomeFirst: true,
																		}
																	: { seasons, userHomeFirst: true };
															const built = buildOfferLegs(
																asSchool(user),
																asSchool(opponent),
																deal.kind,
																selectedYear.season,
																seriesOptions,
															);
															const quoted = evaluateOffer({
																user: asSchool(user),
																opponent: asSchool(opponent),
																kind: deal.kind,
																firstSeason: selectedYear.season,
																currentSeason: props.season,
																cpu: false,
																availability,
																...seriesOptions,
															});
															const price = quoted.ok
																? quoted.legs.reduce(
																		(sum, leg) => sum + leg.guarantee,
																		0,
																	)
																: 0;
															const saturday =
																week !== undefined &&
																week >= 1 &&
																week <= 13 &&
																selectedYear.season === props.season
																	? week
																	: undefined;
															const setSeason = (
																index: number,
																next: number,
															) => {
																update((current) => {
																	if (deal.kind === "homeAndHome") {
																		const moved = moveSeriesSeason(
																			[
																				current.homeAndHome.userSeason,
																				current.homeAndHome.opponentSeason,
																			],
																			index,
																			next,
																		);
																		const userSeason = moved[0];
																		const opponentSeason = moved[1];
																		if (
																			userSeason === undefined ||
																			opponentSeason === undefined
																		) {
																			return current;
																		}
																		return {
																			...current,
																			homeAndHome: {
																				userSeason,
																				opponentSeason,
																			},
																		};
																	}
																	const moved = moveSeriesSeason(
																		[
																			current.twoForOne.paid[0],
																			current.twoForOne.returnSeason,
																			current.twoForOne.paid[1],
																		],
																		index,
																		next,
																	);
																	const first = moved[0];
																	const returnSeason = moved[1];
																	const second = moved[2];
																	if (
																		first === undefined ||
																		returnSeason === undefined ||
																		second === undefined
																	) {
																		return current;
																	}
																	return {
																		...current,
																		twoForOne: {
																			paid: [first, second],
																			returnSeason,
																		},
																	};
																});
															};
															return (
																<div className="ooc-offer" key={deal.kind}>
																	<div className="d-flex justify-content-between gap-2">
																		<div className="fw-semibold">
																			{deal.label}
																		</div>
																		<div className="small text-body-secondary">
																			{deal.years} years
																		</div>
																	</div>
																	<div className="d-flex flex-wrap gap-2 my-2">
																		{built
																			.map((leg, index) => ({ leg, index }))
																			.sort(
																				(left, right) =>
																					left.leg.season - right.leg.season ||
																					left.index - right.index,
																			)
																			.map(({ leg, index }) => (
																				<div
																					className="text-center"
																					key={`${deal.kind}-${index}`}
																				>
																					<Mark
																						school={byTid.get(leg.home.tid)}
																						size={28}
																					/>
																					<div className="small fw-semibold">
																						{leg.home.abbrev}
																					</div>
																					<YearMenu
																						label={`${leg.home.abbrev} hosts`}
																						onChange={(next) =>
																							setSeason(index, next)
																						}
																						season={leg.season}
																						seasons={props.years.map(
																							(entry) => entry.season,
																						)}
																					/>
																					<div className="small">
																						{dollars(leg.guarantee)}
																					</div>
																					{deal.kind === "twoForOne" &&
																					leg.guarantee === 0 ? (
																						<div className="small text-body-secondary">
																							Return
																						</div>
																					) : null}
																				</div>
																			))}
																	</div>
																	{saturday !== undefined &&
																	seasons.includes(props.season) ? (
																		<p className="small text-body-secondary mb-2">
																			Week {saturday} is the {props.season}{" "}
																			game.
																		</p>
																	) : null}
																	{saturday !== undefined &&
																	!seasons.includes(props.season) ? (
																		<p className="small text-body-secondary mb-2">
																			Week {saturday} stays open.
																		</p>
																	) : null}
																	{quoted.ok ? (
																		<button
																			className="btn btn-sm btn-success"
																			disabled={pending}
																			onClick={() =>
																				sign(deal.kind, true, undefined, {
																					seasons,
																					...(deal.kind === "twoForOne"
																						? {
																								twoForOneReturnIndex:
																									1 as const,
																							}
																						: {}),
																				})
																			}
																			type="button"
																		>
																			Sign · {dollars(price)}
																		</button>
																	) : (
																		<p className="small text-body-secondary mb-0">
																			{quoted.reason}
																		</p>
																	)}
																</div>
															);
														}
														const quotes = deal.sides.map((side) => {
															const designated =
																side.neutralHome === "opponent"
																	? opponent.tid
																	: user.tid;
															return {
																side,
																designated,
																result: evaluateOffer({
																	user: asSchool(user),
																	opponent: asSchool(opponent),
																	kind: deal.kind,
																	firstSeason: selectedYear.season,
																	currentSeason: props.season,
																	userHomeFirst: side.userHomeFirst,
																	designatedHomeTid: designated,
																	cpu: false,
																	availability,
																}),
															};
														});
														const picked =
															quotes[dealSide[deal.kind]] ?? quotes[0];
														if (!picked) {
															return null;
														}
														const price = picked.result.ok
															? picked.result.legs.reduce(
																	(sum, leg) => sum + leg.guarantee,
																	0,
																)
															: 0;
														return (
															<div className="ooc-offer" key={deal.kind}>
																<div className="d-flex justify-content-between gap-2">
																	<div className="fw-semibold">
																		{deal.label}
																	</div>
																	<div className="small text-body-secondary">
																		{deal.years}{" "}
																		{deal.years === 1 ? "year" : "years"}
																	</div>
																</div>
																{quotes.length > 1 ? (
																	<div className="d-flex flex-wrap gap-2 my-2">
																		{quotes.map((quote, index) => (
																			<button
																				className={`btn btn-sm ${dealSide[deal.kind] === index ? "btn-primary" : "btn-outline-secondary"}`}
																				key={quote.side.label}
																				onClick={() =>
																					setDealSide((current) => ({
																						...current,
																						[deal.kind]: index,
																					}))
																				}
																				type="button"
																			>
																				{quote.side.label}
																				{" · "}
																				{quote.result.ok
																					? dollars(
																							quote.result.legs.reduce(
																								(sum, leg) =>
																									sum + leg.guarantee,
																								0,
																							),
																						)
																					: "Unavailable"}
																			</button>
																		))}
																	</div>
																) : null}
																{picked.result.ok ? (
																	<>
																		<div className="d-flex gap-2 mb-2">
																			{picked.result.legs.map((leg) => (
																				<div
																					className="text-center"
																					key={`${leg.season}-${leg.home.tid}`}
																				>
																					<Mark
																						school={byTid.get(leg.home.tid)}
																						size={28}
																					/>
																					<div className="small">
																						{leg.season}
																					</div>
																					<div className="small">
																						{dollars(leg.guarantee)}
																					</div>
																				</div>
																			))}
																		</div>
																		<button
																			className="btn btn-sm btn-success"
																			disabled={pending}
																			onClick={() =>
																				sign(
																					deal.kind,
																					picked.side.userHomeFirst,
																					deal.kind === "neutral"
																						? picked.designated
																						: undefined,
																				)
																			}
																			type="button"
																		>
																			Sign · {dollars(price)}
																		</button>
																	</>
																) : (
																	<p className="small text-body-secondary mb-0 mt-2">
																		{picked.result.reason}
																	</p>
																)}
															</div>
														);
													})}
												</div>
											)}
										</SeriesDraftPicker>
										{props.deals
											.filter(
												(deal) =>
													deal.season >= props.season &&
													(deal.homeTid === opponent.tid ||
														deal.awayTid === opponent.tid) &&
													deal.homeTid !== props.userTid &&
													deal.awayTid !== props.userTid,
											)
											.slice(0, 6)
											.map((deal) => (
												<p key={`${deal.seriesId}-${deal.season}`}>
													<Mark school={byTid.get(deal.awayTid)} size={24} />{" "}
													{deal.awayAbbrev} at{" "}
													<Mark school={byTid.get(deal.homeTid)} size={24} />{" "}
													{deal.homeAbbrev} in {deal.season} is already signed.
													<button
														className="btn btn-sm btn-outline-danger ms-2"
														disabled={pending}
														onClick={() =>
															buyOut(undefined, deal.seriesId, opponent.tid)
														}
														type="button"
													>
														Buy out the series for {dollars(deal.buyout)}
													</button>
												</p>
											))}
									</div>
								) : null}
							</div>
						) : (
							<div className="ooc-picker">
								<p className="mb-0">Choose an open Saturday.</p>
							</div>
						)}
					</div>
				) : null}
			</div>
		</div>
	);
};

export default OocScheduling;
