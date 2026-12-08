import { HelpPopover } from "./HelpPopover.tsx";
import {
	COLLEGIATE_FOOTBALL_POSITION_COUNTS,
	POSITION_COUNTS,
} from "../../common/constants.ts";
import { bySport, isSport } from "../../common/sportFunctions.ts";
import { useLocal } from "../util/local.ts";

type Players = {
	ratings: {
		pos: string;
	};
}[];

const PositionFraction = ({
	players,
	pos,
	positionCounts,
}: {
	players: Players;
	pos: string;
	positionCounts: Record<string, number>;
}) => {
	const count = players.filter((p) => p.ratings.pos === pos).length;
	const target = Math.floor(positionCounts[pos]!);
	const ratio = count / target;

	let classes: string | undefined;
	if (count === 0 || ratio < 2 / 3) {
		classes = "text-danger";
	}

	return (
		<span className={classes}>
			{pos}: {count}/{target}
		</span>
	);
};

export const RosterComposition = ({
	className = "",
	players,
}: {
	className?: string;
	players: Players;
}) => {
	const { collegiateMode } = useLocal(["collegiateMode"]);
	const positionCounts =
		collegiateMode && isSport("football")
			? COLLEGIATE_FOOTBALL_POSITION_COUNTS
			: POSITION_COUNTS;

	if (__SPORT === "basketball") {
		return null;
	}

	return (
		<div className={`${className} text-nowrap`}>
			<b>
				Roster Composition{" "}
				<HelpPopover title="Roster Composition">
					<p>
						This shows the number of players you have at each position, compared
						to the recommended number. For example, if you see:
					</p>
					<p>
						{bySport({
							baseball: "SS",
							basketball: "?",
							football: "QB",
							hockey: "G",
						})}
						: 2/3
					</p>
					<p>
						That means you have two{" "}
						{bySport({
							baseball: "shortstops",
							basketball: "?",
							football: "quarterbacks",
							hockey: "goalies",
						})}
						, but it is recommended you have three.
					</p>
					<p>
						You don't have to follow these recommendations. You can make an
						entire team of{" "}
						{bySport({
							baseball: "catchers",
							basketball: "?",
							football: "punters",
							hockey: "goalies",
						})}{" "}
						if you want. But if your roster is too unbalanced, your team may not
						perform very well, particularly when there are injuries and you have
						to go deep into your bench.
					</p>
				</HelpPopover>
			</b>
			{bySport({
				baseball: (
					<div className="mt-2 row">
						<div className="col-4">
							<PositionFraction
								players={players}
								pos="SP"
								positionCounts={positionCounts}
							/>
							<br />
							<PositionFraction
								players={players}
								pos="RP"
								positionCounts={positionCounts}
							/>
							<br />
							<br />
							<PositionFraction
								players={players}
								pos="C"
								positionCounts={positionCounts}
							/>
						</div>
						<div className="col-4">
							<PositionFraction
								players={players}
								pos="1B"
								positionCounts={positionCounts}
							/>
							<br />
							<PositionFraction
								players={players}
								pos="2B"
								positionCounts={positionCounts}
							/>
							<br />
							<PositionFraction
								players={players}
								pos="3B"
								positionCounts={positionCounts}
							/>
							<br />
							<PositionFraction
								players={players}
								pos="SS"
								positionCounts={positionCounts}
							/>
						</div>
						<div className="col-4">
							<PositionFraction
								players={players}
								pos="LF"
								positionCounts={positionCounts}
							/>
							<br />
							<PositionFraction
								players={players}
								pos="CF"
								positionCounts={positionCounts}
							/>
							<br />
							<PositionFraction
								players={players}
								pos="RF"
								positionCounts={positionCounts}
							/>
						</div>
					</div>
				),
				basketball: null,
				football: (
					<div className="mt-2 row">
						<div className="col-4">
							<PositionFraction
								players={players}
								pos="QB"
								positionCounts={positionCounts}
							/>
							<br />
							<PositionFraction
								players={players}
								pos="RB"
								positionCounts={positionCounts}
							/>
							<br />
							<PositionFraction
								players={players}
								pos="WR"
								positionCounts={positionCounts}
							/>
							<br />
							<PositionFraction
								players={players}
								pos="TE"
								positionCounts={positionCounts}
							/>
						</div>
						<div className="col-4">
							<PositionFraction
								players={players}
								pos="OL"
								positionCounts={positionCounts}
							/>
							<br />
							<br />
							<PositionFraction
								players={players}
								pos="K"
								positionCounts={positionCounts}
							/>
							<br />
							<PositionFraction
								players={players}
								pos="P"
								positionCounts={positionCounts}
							/>
						</div>
						<div className="col-4">
							<PositionFraction
								players={players}
								pos="DL"
								positionCounts={positionCounts}
							/>
							<br />
							<PositionFraction
								players={players}
								pos="LB"
								positionCounts={positionCounts}
							/>
							<br />
							<PositionFraction
								players={players}
								pos="CB"
								positionCounts={positionCounts}
							/>
							<br />
							<PositionFraction
								players={players}
								pos="S"
								positionCounts={positionCounts}
							/>
						</div>
					</div>
				),
				hockey: (
					<div className="mt-2 row">
						<div className="col-6">
							<PositionFraction
								players={players}
								pos="C"
								positionCounts={positionCounts}
							/>
							<br />
							<PositionFraction
								players={players}
								pos="D"
								positionCounts={positionCounts}
							/>
						</div>
						<div className="col-6">
							<PositionFraction
								players={players}
								pos="W"
								positionCounts={positionCounts}
							/>
							<br />
							<PositionFraction
								players={players}
								pos="G"
								positionCounts={positionCounts}
							/>
						</div>
					</div>
				),
			})}
		</div>
	);
};
