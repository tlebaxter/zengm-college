import type { View } from "../../../common/types.ts";
import { BowlLogo } from "../../components/BowlLogo.tsx";
import HideableSection from "../../components/HideableSection.tsx";
import { helpers } from "../../util/helpers.ts";

const tileClassName =
	"d-flex flex-column align-items-center flex-shrink-0 text-center text-reset text-decoration-none border rounded px-2 py-2";

const TrophyMark = () => (
	<svg width={56} height={56} viewBox="0 0 64 64" aria-hidden="true">
		<rect width="64" height="64" rx="12" fill="#8A6A2F" />
		<path d="M24 14h16v16a8 8 0 0 1-16 0V14z" fill="#F3D48A" />
		<path
			d="M24 18c-6 1-8 6-6 10 2 2 5 2 6 0M40 18c6 1 8 6 6 10-2 2-5 2-6 0"
			fill="none"
			stroke="#F3D48A"
			strokeWidth="2.5"
		/>
		<path
			d="M32 38v6M24 48h16"
			stroke="#F3D48A"
			strokeWidth="3"
			strokeLinecap="round"
		/>
	</svg>
);

// Dark wordmark plus a gold football, on a transparent field. The light plate
// keeps both visible on the dark history page and in the light theme.
const CfpMark = () => (
	<img
		src="/img/bowl-logos/cfp.svg"
		width={56}
		height={56}
		alt=""
		style={{
			flex: "0 0 auto",
			objectFit: "contain",
			background: "#fff",
			borderRadius: 12,
			padding: 4,
			boxSizing: "border-box",
		}}
	/>
);

const ConferenceMark = ({ imgURL }: { imgURL?: string }) => {
	if (imgURL) {
		return (
			<img
				src={imgURL}
				width={56}
				height={56}
				alt=""
				style={{ flex: "0 0 auto", objectFit: "contain" }}
			/>
		);
	}
	return <TrophyMark />;
};

export const Trophies = ({
	cfpBerths,
	cfpBowlWins,
	conferenceChampionships,
	history,
	playerTrophies,
}: Pick<
	View<"teamHistory">,
	| "cfpBerths"
	| "cfpBowlWins"
	| "conferenceChampionships"
	| "history"
	| "playerTrophies"
>) => {
	const seasons = new Set(history.map((row) => row.season));
	const berths = cfpBerths.filter((berth) => seasons.has(berth.season));
	const cfpBowls = cfpBowlWins.filter((win) => seasons.has(win.season));
	const conferenceTitles = conferenceChampionships.filter((title) =>
		seasons.has(title.season),
	);
	const bowlWins = history.filter(
		(
			row,
		): row is View<"teamHistory">["history"][number] & {
			bowlName: string;
			bowlWon: true;
		} =>
			row.bowlWon === true && row.bowlName !== undefined && row.bowlName !== "",
	);
	const awards = playerTrophies.filter((trophy) => seasons.has(trophy.season));

	return (
		<HideableSection title="Trophies" className="mb-3">
			<div className="mb-3">
				<div className="fw-semibold mb-2">CFP berths</div>
				{berths.length === 0 ? (
					<p className="mb-0">None</p>
				) : (
					<div className="d-flex align-items-start gap-2 overflow-auto pb-1">
						{berths.map((berth) => (
							<a
								key={berth.season}
								href={helpers.leagueUrl(["playoffs", berth.season])}
								className={tileClassName}
								style={{ width: 128 }}
								title={`${berth.season} CFP No. ${berth.seed} seed`}
							>
								<CfpMark />
								<div className="fw-semibold mt-1">{berth.season}</div>
								<div className="small text-body-secondary">
									No. {berth.seed} seed
								</div>
							</a>
						))}
					</div>
				)}
			</div>
			<div className="mb-3">
				<div className="fw-semibold mb-2">CFP bowls</div>
				{cfpBowls.length === 0 ? (
					<p className="mb-0">None</p>
				) : (
					<div className="d-flex align-items-start gap-2 overflow-auto pb-1">
						{cfpBowls.map((win) => (
							<a
								key={`${win.season}-${win.bowlId}`}
								href={helpers.leagueUrl(["playoffs", win.season])}
								className={tileClassName}
								style={{ width: 128 }}
								title={`${win.season} ${win.bowlName}`}
							>
								<BowlLogo bowlId={win.bowlId} name={win.bowlName} size={56} />
								<div className="fw-semibold mt-1">{win.season}</div>
								<div className="small text-body-secondary">{win.bowlName}</div>
							</a>
						))}
					</div>
				)}
			</div>
			<div className="mb-3">
				<div className="fw-semibold mb-2">Conference championships</div>
				{conferenceTitles.length === 0 ? (
					<p className="mb-0">None</p>
				) : (
					<div className="d-flex align-items-start gap-2 overflow-auto pb-1">
						{conferenceTitles.map((title) => (
							<a
								key={`${title.season}-${title.conference}`}
								href={helpers.leagueUrl(["standings", title.season])}
								className={tileClassName}
								style={{ width: 128 }}
								title={`${title.season} ${title.conference} champions`}
							>
								<ConferenceMark imgURL={title.imgURL} />
								<div className="fw-semibold mt-1">{title.season}</div>
								<div className="small text-body-secondary">
									{title.conference}
								</div>
							</a>
						))}
					</div>
				)}
			</div>
			<div className="mb-3">
				<div className="fw-semibold mb-2">Bowl wins</div>
				{bowlWins.length === 0 ? (
					<p className="mb-0">None</p>
				) : (
					<div className="d-flex align-items-start gap-2 overflow-auto pb-1">
						{bowlWins.map((row) => (
							<a
								key={row.season}
								href={helpers.leagueUrl(["playoffs", row.season])}
								className={tileClassName}
								style={{ width: 128 }}
								title={`${row.season} ${row.bowlName}`}
							>
								<BowlLogo name={row.bowlName} size={56} />
								<div className="fw-semibold mt-1">{row.season}</div>
								<div className="small text-body-secondary">{row.bowlName}</div>
							</a>
						))}
					</div>
				)}
			</div>
			<div>
				<div className="fw-semibold mb-2">Player awards</div>
				{awards.length === 0 ? (
					<p className="mb-0">None</p>
				) : (
					<div className="d-flex align-items-start gap-2 overflow-auto pb-1">
						{awards.map((trophy) => (
							<a
								key={`${trophy.pid}-${trophy.season}-${trophy.award}`}
								href={helpers.leagueUrl(["player", trophy.pid])}
								className={tileClassName}
								style={{ width: 140 }}
								title={`${trophy.award}, ${trophy.name}, ${trophy.season}`}
							>
								<TrophyMark />
								<div className="fw-semibold mt-1 small">{trophy.award}</div>
								<div className="small">{trophy.name}</div>
								<div className="small text-body-secondary">{trophy.season}</div>
							</a>
						))}
					</div>
				)}
			</div>
		</HideableSection>
	);
};
