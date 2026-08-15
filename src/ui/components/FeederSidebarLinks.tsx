import clsx from "clsx";
import type { FeederLinkLocal } from "../../common/types.ts";

const FeederSidebarLinks = ({
	feederLink,
	onMenuItemClick,
	pathname,
}: {
	feederLink: FeederLinkLocal;
	onMenuItemClick: () => void;
	pathname?: string;
}) => {
	const isActive = (href: string) => pathname === href;

	const links =
		feederLink.activeRole === "pro"
			? [
					...(feederLink.awaitingCollegeResign
						? [
								{
									href: feederLink.proDraftUrl,
									text: "Pro Draft",
								},
							]
						: []),
					{
						href: feederLink.collegeRosterUrl,
						text: "Your Program Roster",
					},
					{
						href: feederLink.collegeAlumniUrl,
						text: "Alumni Board",
					},
				]
			: [
					...(feederLink.awaitingCollegeResign
						? [
								{
									href: feederLink.proDraftUrl,
									text: "Pro Draft",
								},
							]
						: []),
					{
						href: feederLink.proDashboardUrl,
						text: "Pro League",
					},
					{
						href: feederLink.collegeAlumniUrl,
						text: "Alumni Board",
					},
				];

	return (
		<>
			<button className="btn sidebar-heading" type="button" disabled>
				Linked Simulation
			</button>
			<ul className="nav flex-column flex-nowrap overflow-hidden">
				<li className="nav-item">
					<a
						className={clsx("nav-link", {
							active: isActive(feederLink.collegeDashboardUrl),
						})}
						href={feederLink.collegeDashboardUrl}
						onClick={onMenuItemClick}
					>
						College — {feederLink.collegeTeamLabel}
					</a>
				</li>
				<li className="nav-item">
					<a
						className={clsx("nav-link", {
							active: isActive(feederLink.proDashboardUrl),
						})}
						href={feederLink.proDashboardUrl}
						onClick={onMenuItemClick}
					>
						Pro — {feederLink.proLeagueName}
					</a>
				</li>
				{links.map((link) => (
					<li className="nav-item" key={link.href}>
						<a
							className={clsx("nav-link", {
								active: isActive(link.href),
							})}
							href={link.href}
							onClick={onMenuItemClick}
						>
							{link.text}
						</a>
					</li>
				))}
			</ul>
		</>
	);
};

export default FeederSidebarLinks;
