import { useEffect, useState } from "react";
import type { View } from "../../common/types.ts";
import { toWorker } from "../util/toWorker.ts";

type Show = NonNullable<View<"playoffs">["selectionShow"]>;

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
			void toWorker("actions", "advanceBowlSelection", undefined);
		}, 700);
		return () => {
			window.clearTimeout(timer);
		};
	}, [playing, show.awaitingPick, show.done, show.revealed.length]);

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
			<h2 className="mb-2">Selection Day</h2>
			<p>
				Playoff seeds are revealed from No. 24 to No. 1. The top four seeds then
				take their bowl paths, and the other bowls follow from the highest
				payout down.
			</p>
			<div className="d-flex gap-2 mb-3">
				<button
					className="btn btn-primary"
					type="button"
					disabled={show.awaitingPick}
					onClick={() => {
						setPlaying(false);
						void toWorker("actions", "advanceBowlSelection", undefined);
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
						void toWorker("actions", "skipBowlSelection", undefined);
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
								<label className="d-block" key={option.id}>
									<input
										type="radio"
										name="quarterfinal"
										className="me-2"
										checked={quarterfinalId === option.id}
										onChange={() => {
											setQuarterfinalId(option.id);
										}}
									/>
									{option.name}, {option.city}, {option.dateLabel}
								</label>
							))}
						</div>
						{show.semifinalOptions.length > 0 ? (
							<div className="mb-2">
								<div className="fw-bold mb-1">Semifinal</div>
								{show.semifinalOptions.map((option) => (
									<label className="d-block" key={option.id}>
										<input
											type="radio"
											name="semifinal"
											className="me-2"
											checked={semifinalId === option.id}
											onChange={() => {
												setSemifinalId(option.id);
											}}
										/>
										{option.name}, {option.city}, {option.dateLabel}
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
			<div className="d-flex flex-column gap-2">
				{show.revealed.map((card, index) => (
					<div
						className="card"
						key={`${card.title}-${index}`}
						style={
							card.userTeam
								? { borderColor: "var(--bs-primary)", borderWidth: 2 }
								: undefined
						}
					>
						<div className="card-body py-2">
							<div className="fw-bold">{card.title}</div>
							<div dangerouslySetInnerHTML={{ __html: card.body }} />
						</div>
					</div>
				))}
			</div>
		</div>
	);
};

export default BowlSelectionShow;
