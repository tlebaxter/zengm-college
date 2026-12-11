import { useEffect, useState } from "react";
import type { View } from "../../common/types.ts";
import { toWorker } from "../util/toWorker.ts";
import { BowlLogo } from "./BowlLogo.tsx";
import CfpRevealBoard from "./CfpRevealBoard.tsx";

type Show =
	| NonNullable<View<"playoffs">["selectionShow"]>
	| NonNullable<View<"playoffs">["fcsSelectionShow"]>;

const BowlSelectionShow = ({ show }: { show: Show }) => {
	const [playing, setPlaying] = useState(false);
	const [quarterfinalId, setQuarterfinalId] = useState(
		show.quarterfinalOptions[0]?.id ?? "",
	);
	const [semifinalId, setSemifinalId] = useState(
		show.semifinalOptions[0]?.id ?? "",
	);

	useEffect(() => {
		setQuarterfinalId(show.quarterfinalOptions[0]?.id ?? "");
		setSemifinalId(show.semifinalOptions[0]?.id ?? "");
	}, [show.quarterfinalOptions, show.semifinalOptions]);

	useEffect(() => {
		if (!playing || show.awaitingPick || show.done) {
			return;
		}
		const timer = window.setTimeout(() => {
			void toWorker("actions", "advanceBowlSelection", {
				subdivision: show.subdivision,
			});
		}, 700);
		return () => {
			window.clearTimeout(timer);
		};
	}, [
		playing,
		show.awaitingPick,
		show.done,
		show.revealed.length,
		show.subdivision,
	]);

	const pick = () => {
		if (!quarterfinalId) {
			return;
		}
		void toWorker("actions", "pickCfpBowl", {
			quarterfinalId,
			semifinalId: show.awaitingSeed === 1 ? semifinalId : undefined,
		});
		setPlaying(false);
	};

	return (
		<div className="mb-4">
			<h2 className="mb-2">{show.kicker}</h2>
			<p>
				{show.subdivision === "fcs"
					? "Teams appear on the bracket from No. 24 to No. 1."
					: "Teams appear on the bracket from No. 24 to No. 1. The top four seeds then take their bowl paths, and the other bowls follow."}
			</p>
			<div className="d-flex gap-2 mb-3">
				<button
					className="btn btn-primary"
					type="button"
					disabled={show.awaitingPick}
					onClick={() => {
						setPlaying(false);
						void toWorker("actions", "advanceBowlSelection", {
							subdivision: show.subdivision,
						});
					}}
				>
					Next
				</button>
				<button
					className="btn btn-secondary"
					type="button"
					disabled={show.awaitingPick}
					onClick={() => {
						setPlaying(true);
					}}
				>
					Play
				</button>
				<button
					className="btn btn-outline-secondary"
					type="button"
					onClick={() => {
						setPlaying(false);
						void toWorker("actions", "skipBowlSelection", {
							subdivision: show.subdivision,
						});
					}}
				>
					Skip
				</button>
			</div>
			{show.awaitingPick ? (
				<div className="card mb-3">
					<div className="card-body">
						<h3 className="h5">
							Your team is the No. {show.awaitingSeed} seed. Pick a bowl.
						</h3>
						<div className="mb-2">
							{show.quarterfinalOptions.map((option) => (
								<label className="d-flex align-items-center" key={option.id}>
									<input
										type="radio"
										name="quarterfinal"
										className="me-2"
										checked={quarterfinalId === option.id}
										onChange={() => {
											setQuarterfinalId(option.id);
										}}
									/>
									<BowlLogo bowlId={option.id} size={28} />
									<span className="ms-2">
										{option.name}, {option.city}, {option.dateLabel}
									</span>
								</label>
							))}
						</div>
						{show.semifinalOptions.length > 0 ? (
							<div className="mb-2">
								<div className="fw-bold mb-1">Semifinal</div>
								{show.semifinalOptions.map((option) => (
									<label className="d-flex align-items-center" key={option.id}>
										<input
											type="radio"
											name="semifinal"
											className="me-2"
											checked={semifinalId === option.id}
											onChange={() => {
												setSemifinalId(option.id);
											}}
										/>
										<BowlLogo bowlId={option.id} size={28} />
										<span className="ms-2">
											{option.name}, {option.city}, {option.dateLabel}
										</span>
									</label>
								))}
							</div>
						) : null}
						<button className="btn btn-primary" type="button" onClick={pick}>
							Select bowl
						</button>
					</div>
				</div>
			) : null}
			<CfpRevealBoard show={show} />
		</div>
	);
};

export default BowlSelectionShow;
