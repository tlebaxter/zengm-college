import { useEffect, useRef, type RefObject } from "react";
import {
	FIRST_ROUND_PAIRS,
	QUARTERFINAL_PAIRS,
	QUARTERFINAL_SLOT_SEED,
	SECOND_ROUND_HOME_SEEDS,
	SEMIFINAL_PAIRS,
} from "../../common/collegiateCfp.ts";
import type { View } from "../../common/types.ts";
import { BowlLogo } from "./BowlLogo.tsx";

type Show = NonNullable<View<"playoffs">["selectionShow"]>;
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

const TeamPill = ({
	team,
	seed,
	live,
	liveRef,
}: {
	team?: Team;
	seed: number;
	live: boolean;
	liveRef?: RefObject<HTMLDivElement | null>;
}) => {
	if (!team) {
		return <div className="cfp-pill cfp-pill-empty">No. {seed}</div>;
	}
	return (
		<div
			className={`cfp-pill${live ? " cfp-pill-live" : ""}${team.userTeam ? " cfp-pill-user" : ""}`}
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

	useEffect(() => {
		liveRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
		rankRef.current?.scrollIntoView({ block: "nearest" });
	}, [show.steps.length]);

	return (
		<div className="cfp-board mb-3">
			<style>{`
				.cfp-board { background: linear-gradient(180deg, #10243f 0%, #0b1728 100%); color: #f4f7fb; border-radius: 16px; padding: 16px; overflow: hidden; }
				.cfp-kicker { letter-spacing: .14em; font-size: 12px; font-weight: 700; opacity: .7; }
				.cfp-title { font-weight: 800; letter-spacing: -.02em; margin: 0; }
				.cfp-stage { display: grid; grid-template-columns: minmax(220px, 280px) minmax(0, 1fr); gap: 16px; }
				.cfp-rankings { list-style: none; margin: 0; padding: 0; max-height: 640px; overflow: auto; display: flex; flex-direction: column; gap: 4px; }
				.cfp-bracket { display: flex; flex-direction: column; gap: 14px; overflow-x: auto; padding-bottom: 8px; }
				.cfp-half { display: grid; grid-template-columns: minmax(520px, 1fr) 168px; gap: 10px; align-items: stretch; }
				.cfp-qf-pair { display: grid; grid-template-columns: 1fr 150px; gap: 8px; }
				.cfp-region { display: grid; grid-template-columns: 210px 18px 210px; gap: 6px; align-items: center; margin-bottom: 8px; }
				.cfp-fr { display: flex; flex-direction: column; gap: 4px; }
				.cfp-join { height: 70%; border: 2px solid rgba(255,255,255,.35); border-left: 0; border-radius: 0 8px 8px 0; }
				.cfp-pill { display: grid; grid-template-columns: 16px 26px auto 1fr auto; gap: 6px; align-items: center; min-height: 32px; border-radius: 6px; padding: 2px 8px; font-size: 13px; font-weight: 700; }
				.cfp-pill-empty { display: flex; align-items: center; min-height: 32px; border-radius: 6px; padding: 2px 8px; color: rgba(255,255,255,.45); border: 1px dashed rgba(255,255,255,.25); font-weight: 600; }
				.cfp-pill-live { outline: 2px solid #fff; box-shadow: 0 0 0 3px rgba(255,255,255,.25); }
				.cfp-pill-user { box-shadow: inset 0 0 0 2px #f5c518; }
				.cfp-logo { width: 24px; height: 24px; object-fit: contain; }
				.cfp-school { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
				.cfp-record, .cfp-seed { font-variant-numeric: tabular-nums; opacity: .9; }
				.cfp-round-card { border: 1px solid rgba(255,255,255,.16); border-radius: 10px; min-height: 72px; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 8px; gap: 4px; background: rgba(255,255,255,.04); }
				.cfp-round-card strong { font-size: 12px; line-height: 1.2; }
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
					<div className="cfp-kicker">COLLEGE FOOTBALL PLAYOFF</div>
					<h2 className="cfp-title h3">24-team field</h2>
				</div>
				<div className="text-end small">
					<div>National championship</div>
					<div>
						{show.championship.city} · {show.championship.dateLabel}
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
				<ol className="cfp-rankings" aria-label="CFP seeds">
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
								/>
							</li>
						);
					})}
				</ol>
				<div className="cfp-bracket">
					{SEMIFINAL_PAIRS.map((quarterSlots, semifinalIndex) => {
						const semifinal =
							semifinalIndex === 0
								? seedOnePath?.semifinal
								: seedOnePath?.otherSemifinal;
						return (
							<div className="cfp-half" key={semifinalIndex}>
								<div>
									{quarterSlots.map((slot) => {
										const path = paths.find(
											(entry) => entry.seed === QUARTERFINAL_SLOT_SEED[slot],
										);
										const regions = QUARTERFINAL_PAIRS[slot] ?? [];
										return (
											<div className="cfp-qf-pair" key={slot}>
												<div>
													{regions.map((region) => {
														const pair = FIRST_ROUND_PAIRS[region];
														const bye = SECOND_ROUND_HOME_SEEDS[region];
														if (!pair || bye === undefined) {
															return null;
														}
														const [homeSeed, awaySeed] = pair;
														return (
															<div className="cfp-region" key={region}>
																<div className="cfp-fr">
																	<TeamPill
																		seed={homeSeed}
																		team={bySeed.get(homeSeed)}
																		live={liveSeed === homeSeed}
																		liveRef={liveRef}
																	/>
																	<TeamPill
																		seed={awaySeed}
																		team={bySeed.get(awaySeed)}
																		live={liveSeed === awaySeed}
																		liveRef={liveRef}
																	/>
																</div>
																<div className="cfp-join" />
																<TeamPill
																	seed={bye}
																	team={bySeed.get(bye)}
																	live={liveSeed === bye}
																	liveRef={liveRef}
																/>
															</div>
														);
													})}
												</div>
												<div className="cfp-round-card">
													{path ? (
														<BowlLogo
															bowlId={path.bowlId}
															name={path.name}
															size={36}
														/>
													) : null}
													<strong>{path?.name ?? "Quarterfinal"}</strong>
													{path ? (
														<span className="small">
															{path.city} · {path.dateLabel}
														</span>
													) : null}
												</div>
											</div>
										);
									})}
								</div>
								<div className="cfp-round-card">
									{semifinal ? (
										<BowlLogo
											bowlId={semifinal.bowlId}
											name={semifinal.name}
											size={42}
										/>
									) : null}
									<strong>{semifinal?.name ?? "Semifinal"}</strong>
									{semifinal ? (
										<span className="small">
											{semifinal.city} · {semifinal.dateLabel}
										</span>
									) : null}
								</div>
							</div>
						);
					})}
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
