import { useMemo, useState, type CSSProperties } from "react";
import useTitleBar from "../hooks/useTitleBar.tsx";
import type { View } from "../../common/types.ts";
import { toWorker } from "../util/toWorker.ts";
import { TeamLogoInline } from "../components/TeamLogoInline.tsx";
import { COLLEGIATE_CONFERENCE_LOGOS } from "../../common/collegeNameAliases.ts";
import {
	evaluateOffer,
	type OfferKind,
	type OocSchool,
} from "../../common/oocScheduling.ts";

const KINDS: {
	kind: OfferKind;
	userHomeFirst?: boolean;
	neutralHome?: "user" | "opponent";
	label: string;
	blurb: string;
}[] = [
	{
		kind: "homeAndHome",
		userHomeFirst: true,
		label: "Home-and-home",
		blurb: "You host the first year",
	},
	{
		kind: "homeAndHome",
		userHomeFirst: false,
		label: "Home-and-home",
		blurb: "You travel the first year",
	},
	{
		kind: "twoForOne",
		label: "Two-for-one",
		blurb: "The stronger school hosts twice",
	},
	{
		kind: "buy",
		userHomeFirst: true,
		label: "Buy game",
		blurb: "They visit your stadium",
	},
	{
		kind: "buy",
		userHomeFirst: false,
		label: "Reverse buy",
		blurb: "You visit their stadium",
	},
	{
		kind: "neutral",
		neutralHome: "user",
		label: "Neutral site",
		blurb: "You spend the home date",
	},
	{
		kind: "neutral",
		neutralHome: "opponent",
		label: "Neutral site",
		blurb: "They spend the home date",
	},
];

const dollars = (thousands: number) =>
	`$${(thousands * 1000).toLocaleString("en-US")}`;

type Page = Extract<View<"oocScheduling">, { enabled: true }>;
type School = Page["schools"][number];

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
	const [query, setQuery] = useState("");
	const [tier, setTier] = useState<"all" | "P4" | "G6" | "FCS">("all");
	const [error, setError] = useState<string | undefined>(undefined);
	const [warning, setWarning] = useState<string | undefined>(undefined);
	const [pending, setPending] = useState(false);

	const byTid = useMemo(() => {
		if (!props.enabled) {
			return new Map<number, School>();
		}
		return new Map(props.schools.map((school) => [school.tid, school]));
	}, [props]);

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

	const availability = (tid: number, offerSeason: number) => {
		const games = props.deals.filter(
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
				return byTid.get(other)?.tier === "FCS";
			}).length,
			roadOoc: games.filter(
				(deal) => deal.awayTid === tid && deal.site === "campus",
			).length,
			playsAtHawaii: props.deals.some(
				(deal) =>
					deal.season === offerSeason &&
					deal.awayTid === tid &&
					byTid.get(deal.homeTid)?.abbrev === "HAW",
			),
		};
	};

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

	const sign = async (
		kind: OfferKind,
		userHomeFirst: boolean | undefined,
		designatedHomeTid: number | undefined,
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
				week: selectedYear.season === props.season ? week : undefined,
			});
			setWarning(result.warning);
			setOpponentTid(undefined);
			setWeek(undefined);
		} catch (error_) {
			setError(error_ instanceof Error ? error_.message : "The school said no");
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
	const available = candidates.filter((school) => !takenThatWeek(school));
	const busyOnSearch = query.trim()
		? candidates.filter((school) => takenThatWeek(school))
		: [];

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
				.ooc-picker { border: 1px solid var(--bs-border-color); border-radius: 16px; padding: 16px; margin-top: 12px; }
				.ooc-schools { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 8px; max-height: 320px; overflow: auto; }
				.ooc-school {
					display: flex; gap: 10px; align-items: center; text-align: left;
					border: 1px solid var(--bs-border-color); background: var(--bs-body-bg);
					color: var(--bs-body-color); border-radius: 12px; padding: 8px;
				}
				.ooc-school.is-selected { outline: 2px solid var(--ooc-accent); }
				.ooc-offers { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px; }
				.ooc-offer { border: 1px solid var(--bs-border-color); border-radius: 12px; padding: 12px; background: var(--bs-body-bg); }
				.ooc-future { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 8px; }
				.ooc-conf {
					border: 1px dashed var(--bs-border-color); border-radius: 12px; min-height: 72px;
					display: flex; align-items: center; gap: 8px; padding: 8px 10px;
					background: repeating-linear-gradient(-45deg, transparent, transparent 7px, var(--bs-tertiary-bg) 7px, var(--bs-tertiary-bg) 8px);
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
						Week 0 at Hawaii: {props.hawaii.awayAbbrev} at{" "}
						{props.hawaii.homeAbbrev}. The extra home game belongs to the team
						that travels to Hawaii.
					</div>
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
							setOpponentTid(undefined);
						}}
						type="button"
					>
						{entry.season}
					</button>
				))}
			</div>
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
											onClick={() => buyOut(game.contractId, game.seriesId!)}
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
						Conference homes forecast {selectedYear.summary?.conferenceHomes}.
						Open non-conference dates {selectedYear.summary?.openDates}.
						Opponents for the hatched dates are drawn when that season opens.
					</p>
					<div className="ooc-future">
						{Array.from({ length: user?.conferenceGames ?? 0 }, (_, index) => (
							<div className="ooc-conf" key={index}>
								{conferenceLogo ? (
									<img alt="" src={conferenceLogo} style={{ height: 28 }} />
								) : null}
								<div>
									<div className="fw-semibold">Conference</div>
									<div className="small text-body-secondary">
										Date locked later
									</div>
								</div>
							</div>
						))}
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
									{game.guarantee ? (
										<span className="badge text-bg-warning">
											{dollars(game.guarantee)}
										</span>
									) : null}
								</div>
								{props.canEdit ? (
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
							onClick={() => setWeek(0)}
							type="button"
						>
							Add a future game
						</button>
					) : null}
				</div>
			) : null}
			{props.canEdit && week !== undefined && user && selectedYear ? (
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
								setOpponentTid(undefined);
							}}
							type="button"
						>
							Close
						</button>
					</div>
					<div className="d-flex flex-wrap gap-2 my-2">
						<input
							className="form-control"
							onChange={(event) => setQuery(event.target.value)}
							placeholder="Search schools"
							style={{ maxWidth: 280 }}
							value={query}
						/>
						{(["all", "P4", "G6", "FCS"] as const).map((choice) => (
							<button
								className={`btn btn-sm ${tier === choice ? "btn-dark" : "btn-outline-secondary"}`}
								key={choice}
								onClick={() => setTier(choice)}
								type="button"
							>
								{choice === "all" ? "All" : choice}
							</button>
						))}
					</div>
					<div className="ooc-schools">
						{available.slice(0, 48).map((school) => (
							<button
								className={`ooc-school${opponentTid === school.tid ? " is-selected" : ""}`}
								key={school.tid}
								onClick={() => setOpponentTid(school.tid)}
								type="button"
							>
								<Mark school={school} size={36} />
								<span>
									<span className="fw-semibold d-block">{school.region}</span>
									<span className="small text-body-secondary">
										{school.abbrev} · {school.conference} · {school.tier}
									</span>
								</span>
							</button>
						))}
						{busyOnSearch.map((school) => (
							<button
								className="ooc-school"
								disabled
								key={school.tid}
								type="button"
							>
								<Mark school={school} size={36} />
								<span>
									<span className="fw-semibold d-block">{school.region}</span>
									<span className="small text-body-secondary">
										Already playing that Saturday
									</span>
								</span>
							</button>
						))}
					</div>
					{week !== undefined &&
					week > 0 &&
					candidates.length > available.length ? (
						<p className="small text-body-secondary mt-2 mb-0">
							{candidates.length - available.length} schools already play that
							Saturday.
						</p>
					) : null}
					{available.length > 48 ? (
						<p className="small text-body-secondary mt-2 mb-0">
							Showing 48 of {available.length}. Search to narrow the list.
						</p>
					) : null}
					{opponent && takenThatWeek(opponent) ? (
						<p className="mt-3 mb-0">
							{opponent.abbrev} already has a game that Saturday.
						</p>
					) : null}
					{opponent && !takenThatWeek(opponent) ? (
						<div className="mt-3">
							<div className="ooc-match mb-3">
								<Side school={user} />
								<div className="ooc-at">vs</div>
								<Side align="end" school={opponent} />
							</div>
							<div className="ooc-offers">
								{KINDS.map((offer) => {
									const designated =
										offer.neutralHome === "opponent" ? opponent.tid : user.tid;
									const result = evaluateOffer({
										user: asSchool(user),
										opponent: asSchool(opponent),
										kind: offer.kind,
										firstSeason: selectedYear.season,
										currentSeason: props.season,
										userHomeFirst: offer.userHomeFirst,
										designatedHomeTid: designated,
										cpu: false,
										availability,
									});
									if (!result.ok) {
										return null;
									}
									const price = result.legs.reduce(
										(sum, leg) => sum + leg.guarantee,
										0,
									);
									return (
										<div className="ooc-offer" key={offer.label + offer.blurb}>
											<div className="fw-semibold">{offer.label}</div>
											<div className="small text-body-secondary mb-2">
												{offer.blurb}
											</div>
											<div className="d-flex gap-2 mb-2">
												{result.legs.map((leg) => (
													<div
														className="text-center"
														key={`${leg.season}-${leg.home.tid}`}
													>
														<Mark school={byTid.get(leg.home.tid)} size={28} />
														<div className="small">{leg.season}</div>
													</div>
												))}
											</div>
											<button
												className="btn btn-sm btn-success"
												disabled={pending}
												onClick={() =>
													sign(
														offer.kind,
														offer.userHomeFirst,
														offer.kind === "neutral" ? designated : undefined,
													)
												}
												type="button"
											>
												Sign{price > 0 ? ` · ${dollars(price)}` : ""}
											</button>
										</div>
									);
								})}
							</div>
							<details className="mt-3">
								<summary>Why the other deals are refused</summary>
								{KINDS.map((offer) => {
									const designated =
										offer.neutralHome === "opponent" ? opponent.tid : user.tid;
									const result = evaluateOffer({
										user: asSchool(user),
										opponent: asSchool(opponent),
										kind: offer.kind,
										firstSeason: selectedYear.season,
										currentSeason: props.season,
										userHomeFirst: offer.userHomeFirst,
										designatedHomeTid: designated,
										cpu: false,
										availability,
									});
									if (result.ok) {
										return null;
									}
									return (
										<p
											className="small text-body-secondary mb-1"
											key={offer.blurb + offer.label}
										>
											{offer.label}, {offer.blurb}: {result.reason}
										</p>
									);
								})}
							</details>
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
			) : null}
		</div>
	);
};

export default OocScheduling;
