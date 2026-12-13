import { useEffect, useRef, type CSSProperties, type RefObject } from "react";
import {
	FIRST_ROUND_PAIRS,
	QUARTERFINAL_PAIRS,
	QUARTERFINAL_SLOT_SEED,
	SECOND_ROUND_HOME_SEEDS,
	SEMIFINAL_PAIRS,
} from "../../common/collegiateCfp.ts";
import type { View } from "../../common/types.ts";
import { BowlLogo } from "./BowlLogo.tsx";

type Show =
	| NonNullable<View<"playoffs">["selectionShow"]>
	| NonNullable<View<"playoffs">["fcsSelectionShow"]>;
type Team = Show["steps"][number] extends infer Step
	? Step extends { kind: "seed"; team: infer SeedTeam }
		? SeedTeam
		: never
	: never;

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

type Step = Show["steps"][number];
type PathStep = Extract<Step, { kind: "path" }>;
type Site = {
	bowlId: string;
	name: string;
	city: string;
	dateLabel: string;
};

const SiteHead = ({
	site,
	fallback,
	logoSize,
	className,
}: {
	site?: Site;
	fallback: string;
	logoSize: number;
	className?: string;
}) => (
	<div className={`cfp-card-head${className ? ` ${className}` : ""}`}>
		{site ? (
			<BowlLogo bowlId={site.bowlId} name={site.name} size={logoSize} />
		) : null}
		<strong>{site?.name ?? fallback}</strong>
		{site ? (
			<span className="small">
				{[site.city, site.dateLabel].filter(Boolean).join(" · ")}
			</span>
		) : null}
	</div>
);

const Join = ({
	kind,
	flip = false,
	style,
}: {
	kind: "playin" | "out" | "sf" | "champ";
	flip?: boolean;
	style?: CSSProperties;
}) => (
	<div
		className={`cfp-join cfp-join-${kind}${flip ? " cfp-join-flip" : ""}`}
		style={style}
		aria-hidden="true"
	/>
);

const Region = ({
	region,
	side,
	bySeed,
	liveSeed,
	liveRef,
	eliminated,
	championSeed,
	firstRoundWinner,
	style,
}: {
	region: number;
	side: "left" | "right";
	bySeed: Map<number, Team>;
	liveSeed: number | undefined;
	liveRef: RefObject<HTMLDivElement | null>;
	eliminated: ReadonlySet<number>;
	championSeed?: number;
	firstRoundWinner?: number;
	style?: CSSProperties;
}) => {
	const pair = FIRST_ROUND_PAIRS[region];
	const bye = SECOND_ROUND_HOME_SEEDS[region];
	if (!pair || bye === undefined) {
		return null;
	}
	const [homeSeed, awaySeed] = pair;
	const flip = side === "right";
	const firstRound = (
		<div className="cfp-fr">
			<TeamPill
				seed={homeSeed}
				team={bySeed.get(homeSeed)}
				live={liveSeed === homeSeed}
				liveRef={liveRef}
				eliminated={eliminated.has(homeSeed)}
				champion={championSeed === homeSeed}
			/>
			<TeamPill
				seed={awaySeed}
				team={bySeed.get(awaySeed)}
				live={liveSeed === awaySeed}
				liveRef={liveRef}
				eliminated={eliminated.has(awaySeed)}
				champion={championSeed === awaySeed}
			/>
		</div>
	);
	const byePill = (
		<TeamPill
			seed={bye}
			team={bySeed.get(bye)}
			live={liveSeed === bye}
			liveRef={liveRef}
			eliminated={eliminated.has(bye)}
			champion={championSeed === bye}
		/>
	);
	const winnerSlot = (
		<AdvanceChip
			seed={firstRoundWinner}
			bySeed={bySeed}
			liveSeed={liveSeed}
			liveRef={liveRef}
			eliminated={eliminated}
			championSeed={championSeed}
		/>
	);
	const playIn = (
		<div className={`cfp-playin cfp-playin-${side}`}>
			{flip ? <Join kind="playin" flip /> : null}
			{firstRound}
			{flip ? null : <Join kind="playin" />}
		</div>
	);
	const stack = (
		<div className="cfp-stack">
			<div className="cfp-tbd-slot">
				{playIn}
				{winnerSlot}
			</div>
			<div className="cfp-bye-slot">{byePill}</div>
		</div>
	);
	const outgoing = <Join kind="out" flip={flip} />;
	return (
		<div className={`cfp-region cfp-region-${side}`} style={style}>
			{flip ? (
				<>
					{outgoing}
					{stack}
				</>
			) : (
				<>
					{stack}
					{outgoing}
				</>
			)}
		</div>
	);
};

const BracketSide = ({
	side,
	slots,
	semifinal,
	bySeed,
	paths,
	liveSeed,
	liveRef,
	eliminated,
	championSeed,
	winnerSeed,
}: {
	side: "left" | "right";
	slots: readonly number[];
	semifinal?: Site;
	bySeed: Map<number, Team>;
	paths: PathStep[];
	liveSeed: number | undefined;
	liveRef: RefObject<HTMLDivElement | null>;
	eliminated: ReadonlySet<number>;
	championSeed?: number;
	winnerSeed: (round: number, index: number) => number | undefined;
}) => {
	const flip = side === "right";
	const cols = flip
		? { champJoin: 1, sf: 2, sfJoin: 3, qf: 4, region: 5 }
		: { region: 1, qf: 2, sfJoin: 3, sf: 4, champJoin: 5 };
	const chip = (seed: number | undefined) => (
		<AdvanceChip
			seed={seed}
			bySeed={bySeed}
			liveSeed={liveSeed}
			liveRef={liveRef}
			eliminated={eliminated}
			championSeed={championSeed}
		/>
	);
	const rounds = slots.flatMap((slot, pairIndex) => {
		const path = paths.find(
			(entry) => entry.seed === QUARTERFINAL_SLOT_SEED[slot],
		);
		const regions = QUARTERFINAL_PAIRS[slot] ?? [];
		const startRow = pairIndex * 3 + 1;
		const quarterfinalHead = (
			<SiteHead
				site={path}
				fallback="Quarterfinal"
				logoSize={36}
				className={pairIndex === 0 ? "cfp-float-head" : undefined}
			/>
		);
		return [
			<div
				className="cfp-panel cfp-qf-panel"
				key={`qf-panel-${slot}`}
				style={{ gridColumn: cols.qf, gridRow: `${startRow} / span 2` }}
			>
				{pairIndex === 0 ? quarterfinalHead : null}
			</div>,
			pairIndex === 0 ? null : (
				<div
					className="cfp-head-row"
					key={`qf-head-${slot}`}
					style={{ gridColumn: cols.qf, gridRow: startRow - 1 }}
				>
					{quarterfinalHead}
				</div>
			),
			<Join
				kind="sf"
				flip={flip}
				key={`sf-join-${slot}`}
				style={{ gridColumn: cols.sfJoin, gridRow: `${startRow} / span 2` }}
			/>,
			<div
				className="cfp-slot cfp-sf-slot"
				key={`sf-slot-${slot}`}
				style={{ gridColumn: cols.sf, gridRow: `${startRow} / span 2` }}
			>
				{chip(winnerSeed(2, slot))}
			</div>,
			...regions.map((region, regionIndex) => {
				const row = startRow + regionIndex;
				return [
					<Region
						key={`region-${region}`}
						region={region}
						side={side}
						bySeed={bySeed}
						liveSeed={liveSeed}
						liveRef={liveRef}
						eliminated={eliminated}
						championSeed={championSeed}
						firstRoundWinner={winnerSeed(0, region)}
						style={{ gridColumn: cols.region, gridRow: row }}
					/>,
					<div
						className="cfp-slot"
						key={`qf-slot-${region}`}
						style={{ gridColumn: cols.qf, gridRow: row }}
					>
						{chip(winnerSeed(1, region))}
					</div>,
				];
			}),
		];
	});
	return (
		<div className={`cfp-side cfp-side-${side}`}>
			<div
				className="cfp-panel cfp-sf-panel"
				style={{ gridColumn: cols.sf, gridRow: "1 / -1" }}
			>
				<SiteHead
					className="cfp-float-head"
					site={semifinal}
					fallback="Semifinal"
					logoSize={42}
				/>
			</div>
			<Join
				kind="champ"
				flip={flip}
				style={{ gridColumn: cols.champJoin, gridRow: "1 / -1" }}
			/>
			{rounds}
		</div>
	);
};

const TeamPill = ({
	team,
	seed,
	live,
	liveRef,
	eliminated,
	champion,
}: {
	team?: Team;
	seed: number;
	live: boolean;
	liveRef?: RefObject<HTMLDivElement | null>;
	eliminated?: boolean;
	champion?: boolean;
}) => {
	if (!team) {
		return <div className="cfp-pill cfp-pill-empty">No. {seed}</div>;
	}
	return (
		<div
			className={`cfp-pill${live ? " cfp-pill-live" : ""}${team.userTeam ? " cfp-pill-user" : ""}${eliminated ? " cfp-pill-out" : ""}${champion ? " cfp-pill-champion" : ""}`}
			ref={live ? liveRef : undefined}
			style={{ background: team.color, color: ink(team.color) }}
		>
			{team.conferenceLogo ? (
				<img src={team.conferenceLogo} alt="" width={16} height={16} />
			) : (
				<span className="cfp-conf">
					{team.conference.startsWith("FBS Independent")
						? "IND"
						: team.conference.slice(0, 3)}
				</span>
			)}
			{team.imgURL ? (
				<img className="cfp-logo" src={team.imgURL} alt="" />
			) : (
				<span className="cfp-logo" />
			)}
			<span className="cfp-seed">{team.seed}</span>
			<span className="cfp-school">{team.region}</span>
			<span className="cfp-record">{recordOf(team)}</span>
		</div>
	);
};

const AdvanceChip = ({
	seed,
	bySeed,
	liveSeed,
	liveRef,
	eliminated,
	championSeed,
}: {
	seed: number | undefined;
	bySeed: Map<number, Team>;
	liveSeed: number | undefined;
	liveRef: RefObject<HTMLDivElement | null>;
	eliminated: ReadonlySet<number>;
	championSeed?: number;
}) => {
	if (seed === undefined) {
		return <div className="cfp-pill cfp-pill-empty">TBD</div>;
	}
	return (
		<TeamPill
			seed={seed}
			team={bySeed.get(seed)}
			live={liveSeed === seed}
			liveRef={liveRef}
			eliminated={eliminated.has(seed)}
			champion={championSeed === seed}
		/>
	);
};

const CfpRevealBoard = ({ show }: { show: Show }) => {
	const liveRef = useRef<HTMLDivElement>(null);
	const rankRef = useRef<HTMLDivElement>(null);
	const bySeed = new Map<number, Team>();
	for (const step of show.steps) {
		if (step.kind === "seed") {
			bySeed.set(step.team.seed, step.team);
		}
	}
	const paths = show.steps.flatMap((step) =>
		step.kind === "path" ? [step] : [],
	);
	const bowls = show.steps.flatMap((step) =>
		step.kind === "bowl" ? [step] : [],
	);
	const leftOut = show.steps.find((step) => step.kind === "leftOut");
	const latest = show.steps.at(-1);
	const liveSeed = latest?.kind === "seed" ? latest.team.seed : undefined;
	const seedOnePath = paths.find((path) => path.seed === 1);
	const eliminated = new Set(show.eliminatedSeeds);
	const winnerSeed = (round: number, index: number) =>
		show.roundWinners.find(
			(entry) => entry.round === round && entry.index === index,
		)?.seed;
	const nationalChampionship = show.subdivision !== "fcs";

	useEffect(() => {
		liveRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
		rankRef.current?.scrollIntoView({ block: "nearest" });
	}, [show.steps.length]);

	return (
		<div className="cfp-board mb-3">
			<style>{`
				.cfp-board { --cfp-chip: 32px; --cfp-gap: 4px; --cfp-col: 196px; --cfp-join-w: 40px; --cfp-row-gap: 12px; --cfp-region-h: calc(var(--cfp-chip) * 2 + var(--cfp-gap)); --cfp-line: rgba(255,255,255,.75); --cfp-stub: 6px; --cfp-champ-gap: 28px; --cfp-champ-pad: 10px; --cfp-champ-stub: calc(var(--cfp-champ-gap) + var(--cfp-champ-pad) + var(--cfp-stub)); --cfp-head-space: 128px; background: linear-gradient(180deg, #10243f 0%, #0b1728 100%); color: #f4f7fb; border-radius: 16px; padding: 16px; overflow: hidden; }
				.cfp-kicker { letter-spacing: .14em; font-size: 12px; font-weight: 700; opacity: .7; }
				.cfp-title { font-weight: 800; letter-spacing: -.02em; margin: 0; }
				.cfp-stage { display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 16px; }
				.cfp-rankings { list-style: none; margin: 0; padding: 2px; max-height: 560px; overflow: auto; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
				.cfp-rankings .cfp-pill, .cfp-rankings .cfp-pill-empty { width: 100%; }
				.cfp-bracket { overflow-x: auto; min-width: 0; padding: 2px 2px 8px; }
				.cfp-bracket-inner { display: grid; grid-template-columns: auto 220px auto; column-gap: var(--cfp-champ-gap); align-items: stretch; width: max-content; position: relative; padding: var(--cfp-head-space) calc(var(--cfp-col) + var(--cfp-join-w)) 8px; }
				.cfp-side { display: grid; row-gap: var(--cfp-row-gap); column-gap: 0; align-items: stretch; position: relative; z-index: 1; min-width: 0; grid-template-rows: var(--cfp-region-h) var(--cfp-region-h) auto var(--cfp-region-h) var(--cfp-region-h); }
				.cfp-side-left { grid-template-columns: calc(var(--cfp-col) + var(--cfp-join-w)) var(--cfp-col) var(--cfp-join-w) var(--cfp-col) var(--cfp-join-w); }
				.cfp-side-right { grid-template-columns: var(--cfp-join-w) var(--cfp-col) var(--cfp-join-w) var(--cfp-col) calc(var(--cfp-col) + var(--cfp-join-w)); }
				.cfp-region { display: grid; align-items: stretch; min-width: 0; height: 100%; }
				.cfp-region-left { grid-template-columns: var(--cfp-col) var(--cfp-join-w); }
				.cfp-region-right { grid-template-columns: var(--cfp-join-w) var(--cfp-col); }
				.cfp-stack { display: flex; flex-direction: column; gap: var(--cfp-gap); height: var(--cfp-region-h); min-width: 0; position: relative; }
				.cfp-tbd-slot, .cfp-bye-slot { position: relative; min-width: 0; }
				.cfp-playin { position: absolute; top: 50%; width: calc(var(--cfp-col) + var(--cfp-join-w)); transform: translateY(-50%); display: grid; align-items: stretch; z-index: 1; }
				.cfp-playin-left { right: 100%; grid-template-columns: var(--cfp-col) var(--cfp-join-w); }
				.cfp-playin-right { left: 100%; grid-template-columns: var(--cfp-join-w) var(--cfp-col); }
				.cfp-panel { position: relative; border: 1px solid rgba(255,255,255,.14); border-radius: 14px; background: rgba(255,255,255,.04); z-index: 0; min-width: 0; overflow: visible; }
				.cfp-slot { display: flex; align-items: center; min-width: 0; position: relative; z-index: 1; }
				.cfp-head-row { display: flex; align-items: flex-end; justify-content: center; min-width: 0; z-index: 3; }
				.cfp-float-head { position: absolute; bottom: calc(100% + 8px); left: 0; right: 0; z-index: 3; }
				.cfp-card-head { display: flex; flex-direction: column; align-items: center; gap: 4px; min-width: 0; max-width: 100%; text-align: center; }
				.cfp-card-head img, .cfp-card-head svg { max-width: 100%; height: auto; }
				.cfp-fr { display: flex; flex-direction: column; gap: var(--cfp-gap); min-width: 0; max-width: 100%; }
				.cfp-join { position: relative; width: var(--cfp-join-w); align-self: stretch; z-index: 2; pointer-events: none; }
				.cfp-join::before { content: ""; position: absolute; top: calc(var(--cfp-chip) / 2); bottom: calc(var(--cfp-chip) / 2); left: 0; right: 0; border: 2px solid var(--cfp-line); border-left: 0; border-radius: 0 8px 8px 0; }
				.cfp-join::after { content: ""; position: absolute; top: 50%; right: calc(var(--cfp-stub) * -1); width: var(--cfp-stub); border-top: 2px solid var(--cfp-line); transform: translateY(-1px); }
				.cfp-join-flip::before { border-right: 0; border-left: 2px solid var(--cfp-line); border-radius: 8px 0 0 8px; }
				.cfp-join-flip::after { right: auto; left: calc(var(--cfp-stub) * -1); }
				.cfp-join-sf::before { top: calc(var(--cfp-region-h) / 2); bottom: calc(var(--cfp-region-h) / 2); }
				.cfp-join-champ::before { top: calc((var(--cfp-region-h) * 2 + var(--cfp-row-gap)) / 2); bottom: calc((var(--cfp-region-h) * 2 + var(--cfp-row-gap)) / 2); }
				.cfp-join-champ::after { width: var(--cfp-champ-stub); right: calc(var(--cfp-champ-stub) * -1); top: calc(50% - (var(--cfp-chip) + var(--cfp-gap)) / 2); }
				.cfp-side-right .cfp-join-champ::after { top: calc(50% + (var(--cfp-chip) + var(--cfp-gap)) / 2); }
				.cfp-join-flip.cfp-join-champ::after { right: auto; left: calc(var(--cfp-champ-stub) * -1); }
				.cfp-champ { border-color: rgba(245,197,24,.45); background: rgba(245,197,24,.08); }
				.cfp-round-card.cfp-champ { position: relative; z-index: 0; overflow: visible; display: block; height: auto; align-self: stretch; padding: var(--cfp-champ-pad); }
				.cfp-finalists { position: absolute; top: 50%; left: var(--cfp-champ-pad); right: var(--cfp-champ-pad); transform: translateY(-50%); display: flex; flex-direction: column; gap: var(--cfp-gap); }
				.cfp-pill { box-sizing: border-box; display: grid; grid-template-columns: auto 22px auto minmax(0, 1fr) auto; gap: 6px; align-items: center; min-height: 32px; max-width: 100%; border-radius: 6px; padding: 3px 8px; font-size: 13px; font-weight: 700; min-width: 0; overflow: hidden; }
				.cfp-conf { white-space: nowrap; }
				.cfp-stack .cfp-pill, .cfp-stack .cfp-pill-empty, .cfp-fr .cfp-pill, .cfp-fr .cfp-pill-empty, .cfp-slot .cfp-pill, .cfp-slot .cfp-pill-empty, .cfp-finalists .cfp-pill, .cfp-finalists .cfp-pill-empty { width: 100%; height: var(--cfp-chip); }
				.cfp-pill-empty { box-sizing: border-box; display: flex; align-items: center; min-height: 32px; max-width: 100%; border-radius: 6px; padding: 3px 8px; color: rgba(255,255,255,.45); border: 1px dashed rgba(255,255,255,.28); font-weight: 600; background: rgba(255,255,255,.03); }
				.cfp-pill-live { box-shadow: inset 0 0 0 2px #fff; }
				.cfp-pill-user { box-shadow: inset 0 0 0 2px #f5c518; }
				.cfp-pill-out { opacity: .45; }
				.cfp-pill-champion { box-shadow: inset 0 0 0 2px #f5c518; }
				.cfp-pill-live.cfp-pill-champion, .cfp-pill-user.cfp-pill-champion { box-shadow: inset 0 0 0 2px #f5c518; }
				.cfp-logo { width: 22px; height: 22px; object-fit: contain; }
				.cfp-school { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
				.cfp-record, .cfp-seed { font-variant-numeric: tabular-nums; opacity: .9; }
				.cfp-round-card { box-sizing: border-box; width: 100%; min-width: 0; max-width: 100%; overflow: hidden; border: 1px solid rgba(255,255,255,.14); border-radius: 14px; min-height: 72px; height: 100%; display: flex; flex-direction: column; align-items: stretch; justify-content: center; text-align: center; padding: 12px; gap: 8px; background: rgba(255,255,255,.04); }
				.cfp-round-card strong, .cfp-card-head .small { max-width: 100%; overflow-wrap: break-word; }
				.cfp-round-card strong { font-size: 12px; line-height: 1.25; font-weight: 700; }
				.cfp-bowls { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 8px; margin-top: 14px; }
				.cfp-bowl { display: flex; gap: 8px; align-items: flex-start; background: rgba(255,255,255,.06); border-radius: 10px; padding: 8px; min-width: 0; }
				.cfp-bowl > div { min-width: 0; flex: 1; }
				.cfp-bowl .fw-bold { line-height: 1.25; }
				.cfp-bowl-teams { display: flex; gap: 6px; align-items: center; font-size: 13px; font-weight: 700; min-width: 0; }
				.cfp-bowl-teams span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
				.cfp-spotlight { display: flex; gap: 12px; align-items: center; margin: 12px 0; min-height: 72px; }
				.cfp-spotlight img.cfp-spot-logo { width: 64px; height: 64px; object-fit: contain; }
				@media (max-width: 900px) { .cfp-stage { grid-template-columns: 1fr; } }
			`}</style>
			<div className="d-flex justify-content-between align-items-end">
				<div>
					<div className="cfp-kicker">{show.kicker}</div>
					<h2 className="cfp-title h3">24-team field</h2>
				</div>
				<div className="text-end small">
					<div>
						{nationalChampionship
							? "National championship"
							: "FCS championship"}
					</div>
					<div>
						{[show.championship.city, show.championship.dateLabel]
							.filter(Boolean)
							.join(" · ")}
					</div>
				</div>
			</div>
			<div className="cfp-spotlight">
				{latest?.kind === "seed" ? (
					<>
						{latest.team.imgURL ? (
							<img className="cfp-spot-logo" src={latest.team.imgURL} alt="" />
						) : null}
						<div>
							<div className="cfp-kicker">NO. {latest.team.seed} SEED</div>
							<div className="h4 mb-0">
								{latest.team.region} {latest.team.name}
							</div>
							<div>
								{recordOf(latest.team)}
								{latest.team.conference ? ` · ${latest.team.conference}` : ""}
							</div>
						</div>
					</>
				) : latest?.kind === "bowl" ? (
					<>
						<BowlLogo bowlId={latest.bowlId} name={latest.name} size={64} />
						<div>
							<div className="cfp-kicker">BOWL BID</div>
							<div className="h4 mb-0">{latest.name}</div>
							<div>
								{latest.home.region} vs {latest.away.region}
								{latest.city ? ` · ${latest.city}` : ""}
								{latest.dateLabel ? ` · ${latest.dateLabel}` : ""}
							</div>
						</div>
					</>
				) : latest?.kind === "path" ? (
					<>
						<BowlLogo bowlId={latest.bowlId} name={latest.name} size={64} />
						<div>
							<div className="cfp-kicker">NO. {latest.seed} BOWL PATH</div>
							<div className="h4 mb-0">{latest.name}</div>
							<div>
								{latest.city} · {latest.dateLabel}
							</div>
						</div>
					</>
				) : (
					<div className="opacity-75">
						The bracket fills from No. 24 to No. 1.
					</div>
				)}
			</div>
			{show.revealed.at(-1)?.body ? (
				<div
					className="small mb-3 opacity-75"
					dangerouslySetInnerHTML={{ __html: show.revealed.at(-1)!.body }}
				/>
			) : null}
			<div className="cfp-stage">
				<ol className="cfp-rankings" aria-label={`${show.kicker} seeds`}>
					{Array.from({ length: 24 }, (_, index) => {
						const seed = index + 1;
						const team = bySeed.get(seed);
						return (
							<li key={seed}>
								<TeamPill
									seed={seed}
									team={team}
									live={liveSeed === seed}
									liveRef={rankRef}
									eliminated={eliminated.has(seed)}
									champion={show.championSeed === seed}
								/>
							</li>
						);
					})}
				</ol>
				<div className="cfp-bracket">
					<div className="cfp-bracket-inner">
						<BracketSide
							side="left"
							slots={SEMIFINAL_PAIRS[0] ?? []}
							semifinal={seedOnePath?.semifinal}
							bySeed={bySeed}
							paths={paths}
							liveSeed={liveSeed}
							liveRef={liveRef}
							eliminated={eliminated}
							championSeed={show.championSeed}
							winnerSeed={winnerSeed}
						/>
						<div className="cfp-round-card cfp-champ">
							<div className="cfp-card-head cfp-float-head">
								{nationalChampionship ? (
									<BowlLogo
										bowlId="national-championship"
										name="National Championship"
										size={56}
									/>
								) : null}
								<strong>
									{nationalChampionship
										? "National Championship"
										: "FCS championship"}
								</strong>
								<span className="small">
									{[show.championship.city, show.championship.dateLabel]
										.filter(Boolean)
										.join(" · ")}
								</span>
							</div>
							<div className="cfp-finalists">
								<AdvanceChip
									seed={winnerSeed(3, 0)}
									bySeed={bySeed}
									liveSeed={liveSeed}
									liveRef={liveRef}
									eliminated={eliminated}
									championSeed={show.championSeed}
								/>
								<AdvanceChip
									seed={winnerSeed(3, 1)}
									bySeed={bySeed}
									liveSeed={liveSeed}
									liveRef={liveRef}
									eliminated={eliminated}
									championSeed={show.championSeed}
								/>
							</div>
						</div>
						<BracketSide
							side="right"
							slots={SEMIFINAL_PAIRS[1] ?? []}
							semifinal={seedOnePath?.otherSemifinal}
							bySeed={bySeed}
							paths={paths}
							liveSeed={liveSeed}
							liveRef={liveRef}
							eliminated={eliminated}
							championSeed={show.championSeed}
							winnerSeed={winnerSeed}
						/>
					</div>
				</div>
			</div>
			{bowls.length > 0 ? (
				<div className="cfp-bowls">
					{bowls.map((bowl) => (
						<div className="cfp-bowl" key={`${bowl.name}-${bowl.home.tid}`}>
							<BowlLogo bowlId={bowl.bowlId} name={bowl.name} size={42} />
							<div>
								<div className="fw-bold">{bowl.name}</div>
								<div className="cfp-bowl-teams">
									{bowl.away.imgURL ? (
										<img src={bowl.away.imgURL} alt="" width={20} height={20} />
									) : null}
									<span>{bowl.away.region}</span>
								</div>
								<div className="cfp-bowl-teams">
									<span className="opacity-50">vs</span>
									{bowl.home.imgURL ? (
										<img src={bowl.home.imgURL} alt="" width={20} height={20} />
									) : null}
									<span>{bowl.home.region}</span>
								</div>
								<div className="small opacity-75">
									{[bowl.city, bowl.dateLabel].filter(Boolean).join(" · ")}
								</div>
							</div>
						</div>
					))}
				</div>
			) : null}
			{leftOut?.kind === "leftOut" && leftOut.teams.length > 0 ? (
				<div className="small mt-3 opacity-75">
					No bowl bid: {leftOut.teams.map((team) => team.region).join(", ")}
				</div>
			) : null}
		</div>
	);
};

export default CfpRevealBoard;
