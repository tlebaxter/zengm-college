import { BowlLogo } from "./BowlLogo.tsx";

export type BowlBidTeam = {
	region: string;
	imgURL?: string;
	color: string;
	won: number;
	lost: number;
	tied: number;
	conference: string;
	conferenceLogo?: string;
	userTeam?: boolean;
};

export type BowlBidSlot = {
	bowlId?: string;
	name: string;
	city?: string;
	dateLabel?: string;
	done?: boolean;
	homeScore?: number;
	awayScore?: number;
	home?: BowlBidTeam;
	away?: BowlBidTeam;
};

const ink = (color: string) => {
	const hex = color.replace("#", "");
	const value = Number.parseInt(hex.length === 3 ? hex.repeat(2) : hex, 16);
	if (Number.isNaN(value)) {
		return "#fff";
	}
	const red = (value >> 16) & 255;
	const green = (value >> 8) & 255;
	const blue = value & 255;
	return red * 299 + green * 587 + blue * 114 > 170000 ? "#111" : "#fff";
};

const recordOf = (team: { won: number; lost: number; tied: number }) =>
	`${team.won}-${team.lost}${team.tied > 0 ? `-${team.tied}` : ""}`;

const conferenceMark = (conference: string) =>
	conference.startsWith("FBS Independent") ? "IND" : conference.slice(0, 3);

const Chip = ({
	team,
	winner,
	loser,
}: {
	team: BowlBidTeam;
	winner: boolean;
	loser: boolean;
}) => (
	<div
		className={`bowl-bid-chip${team.userTeam ? " bowl-bid-chip-user" : ""}${winner ? " bowl-bid-chip-winner" : ""}${loser ? " bowl-bid-chip-out" : ""}`}
		style={{ background: team.color, color: ink(team.color) }}
	>
		{team.conferenceLogo ? (
			<img src={team.conferenceLogo} alt="" width={16} height={16} />
		) : (
			<span className="bowl-bid-conf">{conferenceMark(team.conference)}</span>
		)}
		{team.imgURL ? (
			<img className="bowl-bid-logo" src={team.imgURL} alt="" />
		) : null}
		<span className="bowl-bid-school">{team.region}</span>
		<span className="bowl-bid-record">{recordOf(team)}</span>
		{winner ? <span className="champ-badge">CHAMP</span> : null}
	</div>
);

const SlotRow = ({
	team,
	score,
	winner,
	loser,
}: {
	team?: BowlBidTeam;
	score?: number;
	winner: boolean;
	loser: boolean;
}) => (
	<div className="bowl-bid-row">
		{team ? (
			<Chip team={team} winner={winner} loser={loser} />
		) : (
			<div className="bowl-bid-tbd">TBD</div>
		)}
		{team && score !== undefined ? (
			<span className="bowl-bid-score">{score}</span>
		) : null}
	</div>
);

const BowlBidCards = ({
	slots,
	onDarkBoard = false,
}: {
	slots: readonly BowlBidSlot[];
	onDarkBoard?: boolean;
}) => {
	if (slots.length === 0) {
		return null;
	}
	return (
		<div className={onDarkBoard ? "bowl-bid-board" : "bowl-bid-page"}>
			<style>{`
				.bowl-bid-board, .bowl-bid-page { margin-top: 14px; }
				.bowl-bid-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 8px; }
				.bowl-bid-card { display: flex; flex-direction: column; gap: 8px; min-width: 0; border-radius: 10px; padding: 8px; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.14); color: #f4f7fb; }
				.bowl-bid-page .bowl-bid-card { background: color-mix(in srgb, currentColor 6%, transparent); border-color: color-mix(in srgb, currentColor 18%, transparent); color: inherit; }
				.bowl-bid-head { display: flex; gap: 8px; align-items: flex-start; min-width: 0; }
				.bowl-bid-head > div { min-width: 0; }
				.bowl-bid-name { font-weight: 700; line-height: 1.25; }
				.bowl-bid-meta { font-size: 12px; opacity: .75; }
				.bowl-bid-slots { display: flex; flex-direction: column; gap: 6px; }
				.bowl-bid-row { display: flex; align-items: center; gap: 8px; min-width: 0; }
				.bowl-bid-chip, .bowl-bid-tbd { flex: 1; min-width: 0; }
				.bowl-bid-chip { box-sizing: border-box; display: flex; align-items: center; gap: 6px; min-height: 32px; border-radius: 6px; padding: 3px 8px; font-size: 13px; font-weight: 700; overflow: hidden; }
				.bowl-bid-chip-user { box-shadow: inset 0 0 0 2px #f5c518; }
				.bowl-bid-chip-out { opacity: .45; }
				.bowl-bid-conf { white-space: nowrap; }
				.bowl-bid-logo { width: 22px; height: 22px; object-fit: contain; flex-shrink: 0; }
				.bowl-bid-school { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; flex: 1; }
				.bowl-bid-record { font-variant-numeric: tabular-nums; opacity: .9; flex-shrink: 0; }
				.bowl-bid-score { font-variant-numeric: tabular-nums; font-weight: 800; min-width: 1.5rem; text-align: right; flex-shrink: 0; }
				.bowl-bid-tbd { box-sizing: border-box; display: flex; align-items: center; min-height: 32px; border-radius: 6px; padding: 3px 8px; color: rgba(255,255,255,.45); border: 1px dashed rgba(255,255,255,.28); font-weight: 600; background: rgba(255,255,255,.03); }
				.bowl-bid-page .bowl-bid-tbd { color: inherit; opacity: .6; border-color: currentColor; background: color-mix(in srgb, currentColor 4%, transparent); }
				.champ-badge { background: linear-gradient(135deg, #ffd700, #ffa500); color: #000 !important; font-weight: 800; font-size: 0.65rem; padding: 0.15rem 0.45rem; border-radius: 4px; text-transform: uppercase; letter-spacing: 0.05em; display: inline-flex; align-items: center; flex-shrink: 0; box-shadow: 0 0 10px rgba(255, 215, 0, 0.4); }
			`}</style>
			<div className="bowl-bid-grid">
				{slots.map((slot, index) => {
					const homeWon =
						slot.done === true && (slot.homeScore ?? 0) > (slot.awayScore ?? 0);
					const awayWon =
						slot.done === true && (slot.awayScore ?? 0) > (slot.homeScore ?? 0);
					return (
						<div
							className="bowl-bid-card"
							key={`${slot.bowlId ?? slot.name}-${index}`}
						>
							<div className="bowl-bid-head">
								<BowlLogo bowlId={slot.bowlId} name={slot.name} size={42} />
								<div>
									<div className="bowl-bid-name">{slot.name}</div>
									<div className="bowl-bid-meta">
										{[slot.city, slot.dateLabel].filter(Boolean).join(" · ")}
									</div>
								</div>
							</div>
							<div className="bowl-bid-slots">
								<SlotRow
									team={slot.away}
									score={slot.done ? slot.awayScore : undefined}
									winner={awayWon}
									loser={homeWon}
								/>
								<SlotRow
									team={slot.home}
									score={slot.done ? slot.homeScore : undefined}
									winner={homeWon}
									loser={awayWon}
								/>
							</div>
						</div>
					);
				})}
			</div>
		</div>
	);
};

export default BowlBidCards;
