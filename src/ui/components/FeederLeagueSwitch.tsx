import clsx from "clsx";
import { useLocal } from "../util/local.ts";

const FeederLeagueSwitch = () => {
	const { feederLink } = useLocal(["feederLink"]);

	if (feederLink === undefined) {
		return null;
	}

	const collegeActive = feederLink.activeRole === "college";
	const proActive = feederLink.activeRole === "pro";

	return (
		<div
			className="feeder-league-switch btn-group btn-group-sm flex-shrink-1 mx-1 mx-md-2"
			role="group"
			aria-label="Linked simulation"
		>
			<a
				className={clsx(
					"btn",
					collegeActive ? "btn-primary" : "btn-outline-primary",
				)}
				href={feederLink.collegeDashboardUrl}
				title={feederLink.collegeLeagueName}
			>
				<span className="d-none d-md-inline">College</span>
				<span className="d-md-none">Coll</span>
				<span className="d-none d-lg-inline">
					{" "}
					— {feederLink.collegeTeamLabel}
				</span>
			</a>
			<a
				className={clsx(
					"btn",
					proActive ? "btn-primary" : "btn-outline-primary",
				)}
				href={feederLink.proDashboardUrl}
				title={feederLink.proLeagueName}
			>
				<span className="d-none d-md-inline">Pro</span>
				<span className="d-md-none">Pro</span>
				<span className="d-none d-lg-inline">
					{" "}
					— {feederLink.proLeagueName}
				</span>{" "}
				<span className="badge text-bg-secondary">Spectator</span>
			</a>
		</div>
	);
};

export default FeederLeagueSwitch;
