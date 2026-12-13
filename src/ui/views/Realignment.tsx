import { useState } from "react";
import type { View } from "../../common/types.ts";
import type { CollegiateRealignmentPace } from "../../common/collegiateRealignment.ts";
import type {
	MediaRevenueSplit,
	PostseasonDistribution,
} from "../../common/collegiateFinance.ts";
import useTitleBar from "../hooks/useTitleBar.tsx";
import { toWorker } from "../util/toWorker.ts";
import { showNotification } from "../util/showNotification.ts";
import { useAction } from "../util/useAction.ts";

const fmtMillions = (thousands: number) => `$${(thousands / 1000).toFixed(1)}M`;

type Page = Extract<View<"realignment">, { enabled: true }>;

const RealignmentContent = (props: Page) => {
	const { run, busy: running } = useAction();
	const [tab, setTab] = useState<
		"overview" | "tv" | "governance" | "maneuvers" | "charter" | "history"
	>("overview");
	const [applyCid, setApplyCid] = useState<number>(
		props.confs.find((c) => c.cid !== props.userConf?.cid)?.cid ?? 0,
	);
	const [smuWaiverYears, setSmuWaiverYears] = useState<number>(0);
	const [recruitTids, setRecruitTids] = useState<number[]>([]);
	const [recruitRampYears, setRecruitRampYears] = useState<number>(3);
	const [fcsDropCid, setFcsDropCid] = useState<number>(
		props.confs.find((c) => c.tier === "FCS")?.cid ?? 0,
	);
	const [tvSplit, setTvSplit] = useState<MediaRevenueSplit>(
		(props.userConf?.policy.revenueSplit as MediaRevenueSplit) ?? "equal",
	);
	const [policyGames, setPolicyGames] = useState<number | "roundRobin">(
		props.userConf?.policy.conferenceGames ?? 8,
	);
	const [policyCcg, setPolicyCcg] = useState<boolean>(
		props.userConf?.policy.playChampionshipGame ?? false,
	);
	const [policyMinPower, setPolicyMinPower] = useState<number>(
		props.userConf?.policy.minimumPowerGames ?? 0,
	);
	const [policyDivisions, setPolicyDivisions] = useState<boolean>(
		props.userConf?.policy.useDivisions ?? false,
	);
	const [policySplit, setPolicySplit] = useState<MediaRevenueSplit>(
		props.userConf?.policy.revenueSplit ?? "equal",
	);
	const [charterName, setCharterName] = useState<string>("");
	const [charterAbbrev, setCharterAbbrev] = useState<string>("");
	const [charterTids, setCharterTids] = useState<number[]>([]);
	const [charterDistribution, setCharterDistribution] =
		useState<PostseasonDistribution>("equal");
	const [independentDistribution, setIndependentDistribution] =
		useState<PostseasonDistribution>(
			props.userSchool?.region === "Notre Dame" ? "performance" : "equal",
		);
	const [confAbbrevEdit, setConfAbbrevEdit] = useState<string>(
		props.userConf?.abbrev ?? "",
	);

	const notify = (res: { ok: boolean; message?: string }) => {
		if (res.message) {
			showNotification({
				type: res.ok ? "success" : "error",
				text: res.message,
			});
		}
	};

	const toggleTid = (list: number[], tid: number) =>
		list.includes(tid) ? list.filter((id) => id !== tid) : [...list, tid];

	return (
		<div>
			<div className="d-flex flex-wrap justify-content-between align-items-center mb-3 gap-2">
				<div>
					<h1 className="mb-1">Conference Realignment & Media Rights</h1>
					<p className="text-muted mb-0">
						Season {props.season}
						{props.cfpEndSeason
							? ` · CFP Deal runs through ${props.cfpEndSeason}`
							: ""}
					</p>
				</div>
				<div className="d-flex align-items-center gap-2">
					<label className="small text-muted mb-0" htmlFor="realignment-pace">
						Pace
					</label>
					<select
						id="realignment-pace"
						className="form-select form-select-sm"
						style={{ width: "auto" }}
						value={props.pace}
						disabled={running}
						onChange={(e) => {
							const pace = e.target.value as CollegiateRealignmentPace;
							void run(async () => {
								await toWorker("main", "realignmentSetPace", { pace });
								showNotification({
									type: "success",
									text: `Realignment pace set to ${pace}.`,
								});
							});
						}}
					>
						<option value="off">Off</option>
						<option value="realistic">Realistic</option>
						<option value="active">Active</option>
					</select>
					{props.phaseState?.active && (
						<button
							type="button"
							className="btn btn-primary btn-sm"
							disabled={running}
							onClick={() => {
								void run(async () => {
									await toWorker("main", "realignmentFinishPhase", undefined);
								});
							}}
						>
							Finish Conference Phase
						</button>
					)}
				</div>
			</div>

			{props.phaseState?.active && (
				<div className="alert alert-info">
					<strong>Conference Phase Active</strong>
					{props.phaseState.triggers.length > 0 && (
						<ul className="mb-0 mt-1">
							{props.phaseState.triggers.map((trigger) => (
								<li key={trigger}>{trigger}</li>
							))}
						</ul>
					)}
				</div>
			)}

			{props.phaseState?.pendingOffers &&
				props.phaseState.pendingOffers.length > 0 && (
					<div className="card mb-3 border-primary">
						<div className="card-header fw-bold">
							Incoming Realignment Offers
						</div>
						<div className="card-body">
							{props.phaseState.pendingOffers.map((offer) => (
								<div
									key={offer.id}
									className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2"
								>
									<div>{offer.summary}</div>
									<div className="d-flex gap-2">
										<button
											type="button"
											className="btn btn-success btn-sm"
											disabled={running}
											onClick={() => {
												void run(async () => {
													notify(
														await toWorker("main", "realignmentRespondOffer", {
															offerId: offer.id,
															accept: true,
														}),
													);
												});
											}}
										>
											Accept
										</button>
										<button
											type="button"
											className="btn btn-outline-secondary btn-sm"
											disabled={running}
											onClick={() => {
												void run(async () => {
													notify(
														await toWorker("main", "realignmentRespondOffer", {
															offerId: offer.id,
															accept: false,
														}),
													);
												});
											}}
										>
											Decline
										</button>
									</div>
								</div>
							))}
						</div>
					</div>
				)}

			<ul className="nav nav-tabs mb-3">
				{(
					[
						["overview", "Conferences & TV"],
						["tv", "TV Negotiation"],
						["governance", "Conference Policies"],
						["maneuvers", "Recruit / Leave / Subdivision"],
						["charter", "Start New Conference"],
						["history", `Pending (${props.pending.length}) & History`],
					] as const
				).map(([id, label]) => (
					<li className="nav-item" key={id}>
						<button
							type="button"
							className={`nav-link${tab === id ? " active" : ""}`}
							onClick={() => setTab(id)}
						>
							{label}
						</button>
					</li>
				))}
			</ul>

			{tab === "overview" && (
				<div className="table-responsive">
					<table className="table table-striped table-sm align-middle">
						<thead>
							<tr>
								<th>Conference</th>
								<th>Abbrev</th>
								<th>Tier</th>
								<th>Teams</th>
								<th>Contract / School</th>
								<th>Market Value</th>
								<th>CFP / School</th>
								<th>Expires</th>
								<th>GoR / Split</th>
								<th>Time Zones</th>
							</tr>
						</thead>
						<tbody>
							{props.confs.map((c) => (
								<tr
									key={c.cid}
									className={
										c.cid === props.userConf?.cid ? "table-primary" : undefined
									}
								>
									<td className="fw-semibold">{c.name}</td>
									<td>{c.abbrev}</td>
									<td>{c.tier}</td>
									<td>{c.memberCount}</td>
									<td>{fmtMillions(c.contractPerSchool)}</td>
									<td>{fmtMillions(c.marketValuation.perSchoolPayout)}</td>
									<td>{fmtMillions(c.cfpPerSchool)}</td>
									<td>{c.endSeason}</td>
									<td>
										{c.gorStrength} / {c.revenueSplit}
									</td>
									<td>{c.marketValuation.timeZones.join(", ") || "—"}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}

			{tab === "tv" && props.userConf && (
				<div className="card">
					<div className="card-header fw-bold">
						{props.userConf.name} Media Rights Renegotiation
					</div>
					<div className="card-body">
						<p>
							Current contract: {fmtMillions(props.userConf.contractPerSchool)}
							/school through {props.userConf.endSeason}. Estimated market
							value:{" "}
							{fmtMillions(props.userConf.marketValuation.perSchoolPayout)}
							/school (parity x
							{props.userConf.marketValuation.parityMultiplier.toFixed(2)}, TV
							slots x
							{props.userConf.marketValuation.tvWindowMultiplier.toFixed(2)},
							footprint x
							{props.userConf.marketValuation.footprintMultiplier.toFixed(2)}).
						</p>
						<div className="mb-3" style={{ maxWidth: "18rem" }}>
							<label className="form-label" htmlFor="tv-split-select">
								Revenue Split
							</label>
							<select
								id="tv-split-select"
								className="form-select form-select-sm"
								value={tvSplit}
								onChange={(e) =>
									setTvSplit(e.target.value as MediaRevenueSplit)
								}
							>
								<option value="equal">Equal Sharing</option>
								<option value="performance">Performance-Weighted</option>
								<option value="brand">Brand / Prestige-Weighted</option>
							</select>
						</div>
						<div className="row g-3">
							{props.tvOffers.map((offer) => (
								<div className="col-md-4" key={offer.id}>
									<div className="card h-100">
										<div className="card-body d-flex flex-column">
											<h5 className="card-title">{offer.label}</h5>
											<p className="fw-bold mb-1">
												{fmtMillions(offer.perSchoolPayout)} / school / yr
											</p>
											<p className="small text-muted mb-2">
												Grant of Rights: {offer.gorStrength}
											</p>
											<p className="small flex-grow-1">{offer.description}</p>
											<button
												type="button"
												className="btn btn-primary btn-sm"
												disabled={running}
												onClick={() => {
													void run(async () => {
														notify(
															await toWorker("main", "realignmentNegotiateTv", {
																offerId: offer.id,
																revenueSplit: tvSplit,
															}),
														);
													});
												}}
											>
												Sign {offer.label}
											</button>
										</div>
									</div>
								</div>
							))}
						</div>
					</div>
				</div>
			)}

			{tab === "governance" && props.userConf && (
				<div className="row g-3">
					<div className="col-md-7">
						<div className="card">
							<div className="card-header fw-bold">
								{props.userConf.name} Policy Proposal & Member Vote
							</div>
							<div className="card-body">
								<div className="mb-2">
									<label className="form-label" htmlFor="pol-games">
										Conference Games
									</label>
									<select
										id="pol-games"
										className="form-select form-select-sm"
										value={String(policyGames)}
										onChange={(e) =>
											setPolicyGames(
												e.target.value === "roundRobin"
													? "roundRobin"
													: Number(e.target.value),
											)
										}
									>
										<option value="8">8 Conference Games</option>
										<option value="9">9 Conference Games</option>
										<option value="roundRobin">Round Robin</option>
									</select>
								</div>
								<div className="mb-2">
									<label className="form-label" htmlFor="pol-power">
										Minimum Power Opponents
									</label>
									<input
										id="pol-power"
										type="number"
										min={0}
										max={11}
										className="form-control form-control-sm"
										value={policyMinPower}
										onChange={(e) => setPolicyMinPower(Number(e.target.value))}
									/>
								</div>
								<div className="mb-2">
									<label className="form-label" htmlFor="pol-split">
										Conference Revenue Split
									</label>
									<select
										id="pol-split"
										className="form-select form-select-sm"
										value={policySplit}
										onChange={(e) =>
											setPolicySplit(e.target.value as MediaRevenueSplit)
										}
									>
										<option value="equal">Equal Sharing</option>
										<option value="performance">Performance-Weighted</option>
										<option value="brand">Brand / Prestige-Weighted</option>
									</select>
								</div>
								<div className="form-check mb-2">
									<input
										id="pol-ccg"
										type="checkbox"
										className="form-check-input"
										checked={policyCcg}
										onChange={(e) => setPolicyCcg(e.target.checked)}
									/>
									<label className="form-check-label" htmlFor="pol-ccg">
										Play Conference Championship Game
									</label>
								</div>
								<div className="form-check mb-3">
									<input
										id="pol-div"
										type="checkbox"
										className="form-check-input"
										checked={policyDivisions}
										onChange={(e) => setPolicyDivisions(e.target.checked)}
									/>
									<label className="form-check-label" htmlFor="pol-div">
										Use Divisions / Scheduling Pods
									</label>
								</div>
								<button
									type="button"
									className="btn btn-primary btn-sm"
									disabled={running}
									onClick={() => {
										void run(async () => {
											notify(
												await toWorker("main", "realignmentProposePolicy", {
													cid: props.userConf!.cid,
													conferenceGames: policyGames,
													playChampionshipGame: policyCcg,
													minimumPowerGames: policyMinPower,
													revenueSplit: policySplit,
													useDivisions: policyDivisions,
												}),
											);
										});
									}}
								>
									Call Conference Vote
								</button>
							</div>
						</div>
					</div>
					<div className="col-md-5">
						<div className="card">
							<div className="card-header fw-bold">Conference Abbreviation</div>
							<div className="card-body">
								<label className="form-label" htmlFor="edit-conf-abbrev">
									Editable Abbreviation ({props.userConf.name})
								</label>
								<div className="d-flex gap-2">
									<input
										id="edit-conf-abbrev"
										className="form-control form-control-sm"
										maxLength={12}
										value={confAbbrevEdit}
										onChange={(e) =>
											setConfAbbrevEdit(e.target.value.toUpperCase())
										}
									/>
									<button
										type="button"
										className="btn btn-outline-primary btn-sm"
										disabled={running || !confAbbrevEdit.trim()}
										onClick={() => {
											void run(async () => {
												await toWorker(
													"main",
													"realignmentUpdateConfBranding",
													{
														cid: props.userConf!.cid,
														abbrev: confAbbrevEdit,
													},
												);
												showNotification({
													type: "success",
													text: "Conference abbreviation updated.",
												});
											});
										}}
									>
										Save
									</button>
								</div>
							</div>
						</div>
					</div>
				</div>
			)}

			{tab === "maneuvers" && props.userSchool && (
				<div className="row g-3">
					<div className="col-md-6">
						<div className="card mb-3">
							<div className="card-header fw-bold">
								Apply to Another Conference (Optional SMU Waiver)
							</div>
							<div className="card-body">
								<p className="small text-muted">
									Estimated exit buyout from {props.userConf?.name}:{" "}
									<strong>{fmtMillions(props.userBuyout)}</strong> (paid by your
									school; split by remaining members).
								</p>
								<div className="mb-2">
									<label className="form-label" htmlFor="apply-conf">
										Target Conference
									</label>
									<select
										id="apply-conf"
										className="form-select form-select-sm"
										value={applyCid}
										onChange={(e) => setApplyCid(Number(e.target.value))}
									>
										{props.confs
											.filter(
												(c) =>
													c.cid !== props.userConf?.cid &&
													c.name !== "FBS Independents",
											)
											.map((c) => (
												<option key={c.cid} value={c.cid}>
													{c.name} ({c.tier} ·{" "}
													{fmtMillions(c.contractPerSchool)}/yr)
												</option>
											))}
									</select>
								</div>
								<div className="mb-3">
									<label className="form-label" htmlFor="smu-waiver">
										SMU Revenue Waiver: {smuWaiverYears} year(s) at $0 TV share
									</label>
									<input
										id="smu-waiver"
										type="range"
										min={0}
										max={7}
										className="form-range"
										value={smuWaiverYears}
										onChange={(e) => setSmuWaiverYears(Number(e.target.value))}
									/>
								</div>
								<button
									type="button"
									className="btn btn-primary btn-sm"
									disabled={running}
									onClick={() => {
										void run(async () => {
											notify(
												await toWorker("main", "realignmentApplyConference", {
													targetCid: applyCid,
													smuWaiverYears,
												}),
											);
										});
									}}
								>
									Submit Application
								</button>
							</div>
						</div>

						<div className="card">
							<div className="card-header fw-bold">
								Go Independent or Change Subdivision
							</div>
							<div className="card-body">
								<p className="small">
									Going independent unlocks all 12 dates in the
									Out-of-Conference Scheduler with a solo school TV deal.
								</p>
								{props.userSchool.tier === "P4" && (
									<div className="mb-3">
										<label className="form-label" htmlFor="indep-distribution">
											CFP distribution
										</label>
										<select
											id="indep-distribution"
											className="form-select form-select-sm"
											value={independentDistribution}
											onChange={(event) =>
												setIndependentDistribution(
													event.target.value as PostseasonDistribution,
												)
											}
										>
											<option value="equal">Base share only (Big Ten)</option>
											<option value="hybrid">
												Participation stack, capped at $6M (SEC)
											</option>
											<option value="performance">
												$6M for making the field (Notre Dame)
											</option>
										</select>
									</div>
								)}
								<button
									type="button"
									className="btn btn-outline-warning btn-sm mb-3"
									disabled={
										running || props.userConf?.name === "FBS Independents"
									}
									onClick={() => {
										void run(async () => {
											notify(
												await toWorker("main", "realignmentGoIndependent", {
													...(props.userSchool?.tier === "P4"
														? {
																postseasonDistribution: independentDistribution,
															}
														: {}),
												}),
											);
										});
									}}
								>
									Go FBS Independent (Buyout {fmtMillions(props.userBuyout)})
								</button>

								{props.userSchool.tier !== "FCS" &&
									props.confs.some((c) => c.tier === "FCS") && (
										<div className="border-top pt-3">
											<label className="form-label" htmlFor="fcs-drop-conf">
												Voluntary Step-Down to FCS (&ldquo;Pull an Idaho&rdquo;)
											</label>
											<div className="d-flex gap-2">
												<select
													id="fcs-drop-conf"
													className="form-select form-select-sm"
													value={fcsDropCid}
													onChange={(e) =>
														setFcsDropCid(Number(e.target.value))
													}
												>
													{props.confs
														.filter((c) => c.tier === "FCS")
														.map((c) => (
															<option key={c.cid} value={c.cid}>
																{c.name}
															</option>
														))}
												</select>
												<button
													type="button"
													className="btn btn-outline-danger btn-sm"
													disabled={running}
													onClick={() => {
														void run(async () => {
															notify(
																await toWorker(
																	"main",
																	"realignmentStepDownFcs",
																	{ targetFcsCid: fcsDropCid },
																),
															);
														});
													}}
												>
													Drop to FCS
												</button>
											</div>
										</div>
									)}
							</div>
						</div>
					</div>

					<div className="col-md-6">
						<div className="card">
							<div className="card-header fw-bold">
								Recruit Schools Into {props.userConf?.name}
							</div>
							<div className="card-body">
								<p className="small text-muted">
									Pick 1–2 schools (pairs with travel partners earn an even-size
									vote bonus). Selected: {recruitTids.length}.
								</p>
								<div className="mb-2">
									<label className="form-label" htmlFor="recruit-ramp">
										Partial-Share Ramp-In (years)
									</label>
									<input
										id="recruit-ramp"
										type="number"
										min={0}
										max={6}
										className="form-control form-control-sm"
										style={{ maxWidth: "8rem" }}
										value={recruitRampYears}
										onChange={(e) =>
											setRecruitRampYears(Number(e.target.value))
										}
									/>
								</div>
								<div
									className="border rounded p-2 mb-3"
									style={{ maxHeight: "18rem", overflowY: "auto" }}
								>
									{props.schools
										.filter((s) => s.cid !== props.userConf?.cid)
										.slice(0, 60)
										.map((s) => (
											<div className="form-check" key={s.tid}>
												<input
													id={`rec-${s.tid}`}
													type="checkbox"
													className="form-check-input"
													checked={recruitTids.includes(s.tid)}
													onChange={() =>
														setRecruitTids(toggleTid(recruitTids, s.tid))
													}
												/>
												<label
													className="form-check-label small"
													htmlFor={`rec-${s.tid}`}
												>
													{s.region} ({s.confName} · {s.tier} · Prestige{" "}
													{s.prestige})
												</label>
											</div>
										))}
								</div>
								<button
									type="button"
									className="btn btn-primary btn-sm"
									disabled={running || recruitTids.length === 0}
									onClick={() => {
										void run(async () => {
											notify(
												await toWorker("main", "realignmentRecruitSchools", {
													targetTids: recruitTids,
													rampInYears: recruitRampYears,
												}),
											);
											setRecruitTids([]);
										});
									}}
								>
									Pitch Expansion to Conference
								</button>
							</div>
						</div>
					</div>
				</div>
			)}

			{tab === "charter" && props.userSchool && (
				<div className="card">
					<div className="card-header fw-bold">
						Charter a Brand-New Conference
					</div>
					<div className="card-body">
						<div className="row g-2 mb-3">
							<div className="col-md-6">
								<label className="form-label" htmlFor="charter-name">
									Conference Name
								</label>
								<input
									id="charter-name"
									className="form-control form-control-sm"
									placeholder="e.g. Metro Super Conference"
									value={charterName}
									onChange={(e) => setCharterName(e.target.value)}
								/>
							</div>
							<div className="col-md-3">
								<label className="form-label" htmlFor="charter-abbrev">
									Abbreviation
								</label>
								<input
									id="charter-abbrev"
									className="form-control form-control-sm"
									maxLength={10}
									placeholder="MSC"
									value={charterAbbrev}
									onChange={(e) =>
										setCharterAbbrev(e.target.value.toUpperCase())
									}
								/>
							</div>
						</div>
						<div className="mb-3">
							<label className="form-label" htmlFor="charter-distribution">
								CFP and bowl distribution
							</label>
							<select
								id="charter-distribution"
								className="form-select form-select-sm"
								value={charterDistribution}
								onChange={(event) =>
									setCharterDistribution(
										event.target.value as PostseasonDistribution,
									)
								}
							>
								<option value="equal">Equal split (Big Ten)</option>
								<option value="hybrid">Hybrid participation (SEC)</option>
								<option value="performance">Performance units (ACC)</option>
							</select>
							<p className="small text-muted mb-0">
								FCS charters are not in the CFP, so this choice is ignored if
								the league lands in FCS.
							</p>
						</div>
						<p className="small text-muted">
							Select at least 5 founding partner schools (6+ total including{" "}
							{props.userSchool.region}). Selected: {charterTids.length}.
						</p>
						<div
							className="border rounded p-2 mb-3"
							style={{ maxHeight: "18rem", overflowY: "auto" }}
						>
							{props.schools
								.filter((s) => s.tid !== props.userTid)
								.slice(0, 80)
								.map((s) => (
									<div className="form-check" key={s.tid}>
										<input
											id={`ch-${s.tid}`}
											type="checkbox"
											className="form-check-input"
											checked={charterTids.includes(s.tid)}
											onChange={() =>
												setCharterTids(toggleTid(charterTids, s.tid))
											}
										/>
										<label
											className="form-check-label small"
											htmlFor={`ch-${s.tid}`}
										>
											{s.region} ({s.confName} · {s.tier} · Prestige{" "}
											{s.prestige})
										</label>
									</div>
								))}
						</div>
						<button
							type="button"
							className="btn btn-primary btn-sm"
							disabled={
								running ||
								!charterName.trim() ||
								!charterAbbrev.trim() ||
								charterTids.length < 5
							}
							onClick={() => {
								void run(async () => {
									notify(
										await toWorker("main", "realignmentCharterConference", {
											name: charterName,
											abbrev: charterAbbrev,
											inviteTids: charterTids,
											revenueSplit: tvSplit,
											postseasonDistribution: charterDistribution,
										}),
									);
								});
							}}
						>
							Charter New Conference
						</button>
					</div>
				</div>
			)}

			{tab === "history" && (
				<div>
					<h5>Pending Moves ({props.pending.length})</h5>
					{props.pending.length === 0 ? (
						<p className="text-muted small">No pending realignment moves.</p>
					) : (
						<ul className="list-group mb-3">
							{props.pending.map((m) => (
								<li className="list-group-item small" key={m.id}>
									<strong>{m.effectiveSeason}</strong>:{" "}
									{props.schools.find((s) => s.tid === m.tid)?.region ??
										`Team #${m.tid}`}{" "}
									→{" "}
									{m.newConferenceName ??
										props.confs.find((c) => c.cid === m.toCid)?.name ??
										`Conf #${m.toCid}`}{" "}
									— {m.reason}
									{m.buyout > 0 ? ` (Buyout ${fmtMillions(m.buyout)})` : ""}
								</li>
							))}
						</ul>
					)}

					<h5>Realignment History ({props.history.length})</h5>
					{props.history.length === 0 ? (
						<p className="text-muted small">No realignment history yet.</p>
					) : (
						<ul className="list-group">
							{props.history.map((h) => (
								<li className="list-group-item small" key={h.id}>
									<strong>{h.season}</strong>: {h.summary}
								</li>
							))}
						</ul>
					)}
				</div>
			)}
		</div>
	);
};

const Realignment = (props: View<"realignment">) => {
	useTitleBar({ title: "Conference Realignment & Media Rights" });

	if (!props.enabled) {
		return (
			<div>
				<h1>Conference Realignment</h1>
				<p>
					Conference realignment is available in collegiate football leagues.
				</p>
			</div>
		);
	}

	return <RealignmentContent {...props} />;
};

export default Realignment;
