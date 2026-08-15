import useTitleBar from "../hooks/useTitleBar.tsx";
import { helpers } from "../util/helpers.ts";
import type { View } from "../../../common/types.ts";

const FeederAlumni = ({
	alumni,
	exportStatus,
	proLid,
	season,
}: View<"feederAlumni">) => {
	useTitleBar({
		title: "Alumni Pro Draft",
	});

	return (
		<>
			<h2>Alumni Pro Draft ({season})</h2>
			{exportStatus ? (
				<p className="text-body-secondary">
					Export status: <strong>{exportStatus}</strong>
					{proLid !== undefined ? (
						<>
							{" "}
							· <a href={`/l/${proLid}`}>Open linked pro league</a>
						</>
					) : null}
				</p>
			) : null}

			{alumni.length === 0 ? (
				<p>No alumni from your program in the latest pro draft class yet.</p>
			) : (
				<div className="table-responsive">
					<table className="table table-sm table-striped">
						<thead>
							<tr>
								<th>Player</th>
								<th>College NIL (total)</th>
								<th>Pro draft</th>
								<th>Pro profile</th>
							</tr>
						</thead>
						<tbody>
							{alumni.map((row) => (
								<tr key={row.pid}>
									<td>
										<a href={helpers.leagueUrl(["player", row.pid])}>
											{row.name}
										</a>
									</td>
									<td>{helpers.formatCurrency(row.nilTotal, "M")}</td>
									<td>{row.status}</td>
									<td>
										{row.proLid !== undefined && row.proPid !== undefined ? (
											<a href={`/l/${row.proLid}/player/${row.proPid}`}>
												{row.proAbbrev ?? "View pro career"}
											</a>
										) : (
											"—"
										)}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
		</>
	);
};

export default FeederAlumni;
