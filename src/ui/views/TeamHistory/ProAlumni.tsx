import { helpers } from "../../util/helpers.ts";
import {
	proAlumniDraftText,
	proPlayerUrl,
	type ProAlumniRow,
} from "../../../common/proAlumni.ts";

const ProAlumni = ({ proAlumni }: { proAlumni: ProAlumniRow[] }) => {
	if (proAlumni.length === 0) {
		return <p>No players from this school have entered the pro league yet.</p>;
	}

	return (
		<div className="table-responsive">
			<table className="table table-sm table-striped">
				<thead>
					<tr>
						<th>Player</th>
						<th>Draft</th>
						<th>College</th>
						<th>Pro</th>
					</tr>
				</thead>
				<tbody>
					{proAlumni.map((row) => (
						<tr key={row.pid}>
							<td>
								<a href={helpers.leagueUrl(["player", row.pid])}>{row.name}</a>
							</td>
							<td>{proAlumniDraftText(row.round, row.pick)}</td>
							<td>
								{row.collegeStatLine || "—"}
								<div>
									<a href={helpers.leagueUrl(["player", row.pid])}>
										College profile
									</a>
								</div>
							</td>
							<td>
								{row.proPid === undefined ? (
									row.proTeam
								) : (
									<a href={proPlayerUrl(row.proLid, row.proPid)}>
										{row.proTeam}
									</a>
								)}
								{row.proOvr === undefined ? null : ` · ${row.proOvr} ovr`}
								<div>{row.proStatLine || "—"}</div>
								{row.proPid === undefined ? null : (
									<div>
										<a href={proPlayerUrl(row.proLid, row.proPid)}>
											Pro profile
										</a>
									</div>
								)}
							</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
};

export default ProAlumni;
