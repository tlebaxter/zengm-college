import { HelpPopover } from "./HelpPopover.tsx";
import { helpers } from "../util/helpers.ts";
import { useLocal } from "../util/local.ts";

export const RosterSalarySummary = ({
	capSpace,
	numRosterSpots,
	payroll,
}: {
	capSpace: number;
	numRosterSpots: number;
	payroll: number;
}) => {
	const {
		luxuryPayroll,
		maxContract,
		minContract,
		salaryCapType,
		collegiateMode,
	} = useLocal([
		"luxuryPayroll",
		"maxContract",
		"minContract",
		"salaryCapType",
		"collegiateMode",
	]);

	const actualCapSpace = capSpace > 0 ? capSpace : 0;

	if (collegiateMode) {
		return (
			<div className="mb-3">
				You currently have <b>{numRosterSpots}</b> open roster spots and{" "}
				<b className={actualCapSpace > 0 ? "text-success" : undefined}>
					{helpers.formatCurrency(actualCapSpace, "M")}
				</b>{" "}
				in Available NIL Space
				{capSpace < 0 ? (
					<>
						{" "}
						(
						<b className="text-danger">
							{helpers.formatCurrency(Math.abs(capSpace), "M")}
						</b>{" "}
						over the NIL pool limit)
					</>
				) : null}
				.{" "}
				<HelpPopover title="Available NIL Space">
					<p>
						"Available NIL Space" is the difference between your school's
						booster-funded NIL pool limit and your current roster NIL payroll.
					</p>
					<p>
						Each school's pool is set before the season from its Sideline
						baseline, program prestige, decade-long alumni donor base, and
						prior-season booster momentum. You cannot exceed your available NIL
						space except to sign walk-ons ($0 contracts).
					</p>
				</HelpPopover>
				<br />
				Min NIL Offer: {helpers.formatCurrency(minContract / 1000, "M")}
				<br />
				Max NIL Offer: {helpers.formatCurrency(maxContract / 1000, "M")}
				<br />
			</div>
		);
	}

	return (
		<div className="mb-3">
			You currently have <b>{numRosterSpots}</b> open roster spots
			{salaryCapType === "none" ? (
				<>
					{" "}
					and a <b>{helpers.formatCurrency(payroll, "M")}</b> payroll (luxury
					tax limit: {helpers.formatCurrency(luxuryPayroll / 1000, "M")}).
				</>
			) : (
				<>
					{" "}
					and{" "}
					<b className={actualCapSpace > 0 ? "text-success" : undefined}>
						{helpers.formatCurrency(actualCapSpace, "M")}
					</b>{" "}
					in cap space
					{capSpace < 0 ? (
						<>
							{" "}
							(
							<b className="text-danger">
								{helpers.formatCurrency(Math.abs(capSpace), "M")}
							</b>{" "}
							over the cap)
						</>
					) : null}
					.{" "}
					<HelpPopover title="Cap Space">
						<p>
							"Cap space" is the difference between your current payroll and the
							salary cap.
						</p>
						<p>
							{salaryCapType === "hard"
								? "You "
								: "After the season you can go over the salary cap to re-sign your own players. Besides that, you "}
							can only exceed the salary cap to sign players to minimum
							contracts ({helpers.formatCurrency(minContract / 1000, "M")}
							/year).
						</p>
					</HelpPopover>
				</>
			)}
			<br />
			Min contract: {helpers.formatCurrency(minContract / 1000, "M")}
			<br />
			Max contract: {helpers.formatCurrency(maxContract / 1000, "M")}
			<br />
		</div>
	);
};
