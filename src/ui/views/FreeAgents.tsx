import { useState } from "react";
import { dropdownOptions } from "../hooks/useDropdownOptions.tsx";
import {
	PHASE,
	getFreeAgentsLabel,
	getPhaseText,
} from "../../common/constants.ts";
import { DataTable } from "../components/DataTable/index.tsx";
import { MoreLinks } from "../components/MoreLinks.tsx";
import useTitleBar from "../hooks/useTitleBar.tsx";
import { helpers } from "../util/helpers.ts";
import { getCols } from "../../common/getCols.ts";
import { useLocal } from "../util/local.ts";
import type { Phase, View } from "../../common/types.ts";
import { wrappedMood } from "../components/Mood.tsx";
import {
	wrappedContractAmount,
	wrappedContractExp,
} from "../components/contract.tsx";
import { wrappedPlayerNameLabels } from "../components/PlayerNameLabels.tsx";
import { range } from "../../common/utils.ts";
import type { DropdownOption } from "../hooks/useDropdownOptions.tsx";
import type { FreeAgentTransaction } from "../../worker/views/freeAgents.ts";
import {
	type DataTableHandle,
	type DataTableRow,
} from "../components/DataTable/index.tsx";
import { NegotiateButtons } from "../components/NegotiateButtons.tsx";
import { RosterComposition } from "../components/RosterComposition.tsx";
import { RosterSalarySummary } from "../components/RosterSalarySummary.tsx";
import {
	NegotiationModal,
	useNegotiationModal,
} from "../components/NegotiationModal.tsx";
import { wrappedTeamAbbrevLink } from "../components/TeamAbbrevLink.tsx";
import {
	canSignFreeAgentsInPhase,
	getCollegiatePlayoffSignBlockReason,
} from "../../common/transactionPhases.ts";

const useSeasonsFreeAgents = () => {
	const { phase, season, startingSeason } = useLocal([
		"phase",
		"season",
		"startingSeason",
	]);

	// Decrease season by 1, since "free agent season" starts in the previous calendar year
	const minFreeAgencySeason = startingSeason - 1;

	// These are 1 lower than you'd expect, because there's also a "current" entry added below
	const maxFreeAgencySeason = phase >= PHASE.PLAYOFFS ? season - 1 : season - 2;

	const options: DropdownOption[] = range(
		minFreeAgencySeason,
		maxFreeAgencySeason + 1,
	).map((freeAgencySeason) => {
		let label;
		if (freeAgencySeason >= -10 && freeAgencySeason < 10) {
			label = `${freeAgencySeason}-${freeAgencySeason + 1}`;
		} else {
			label = `${freeAgencySeason}-${String((freeAgencySeason + 1) % 100).padStart(2, "0")}`;
		}

		return {
			key: freeAgencySeason,
			label,
		};
	});

	options.push({
		key: "current",
		label: "Current",
	});

	options.reverse();

	return options;
};

const signedFreeAgentWrapped = (
	freeAgentTransaction: FreeAgentTransaction & {
		abbrev: string;
	},
	freeAgencySeason: number,
	season: number | "current",
	phase: Phase,
	collegiateMode: boolean,
) => {
	let rosterSeason;

	if (season === "current" && phase >= PHASE.PLAYOFFS) {
		// Link to current season roster, because there is no next season roster
		rosterSeason = freeAgencySeason;
	} else {
		// Link to next season roster, because freeAgencySeason starts after the regular season ends
		rosterSeason = freeAgencySeason + 1;
	}

	const phaseText = getPhaseText(freeAgentTransaction.phase, collegiateMode);
	const text = `${freeAgentTransaction.abbrev}, ${phaseText}`;

	return {
		value: (
			<>
				<a
					href={helpers.leagueUrl([
						"roster",
						`${freeAgentTransaction.abbrev}_${freeAgentTransaction.tid}`,
						rosterSeason,
					])}
				>
					{freeAgentTransaction.abbrev}
				</a>
				, {phaseText}
			</>
		),
		searchValue: text,
		sortValue: text,
	};
};

const FreeAgents = ({
	capSpace,
	challengeNoFreeAgents,
	freeAgencySeason,
	numRosterSpots,
	payroll,
	players,
	season,
	stats,
	type,
	userPlayers,
}: View<"freeAgents">) => {
	const seasonsFreeAgents = useSeasonsFreeAgents();

	const {
		challengeNoRatings,
		collegiateMode,
		gameSimInProgress,
		minContract,
		phase,
		salaryCapType,
		season: currentSeason,
		spectator,
	} = useLocal([
		"challengeNoRatings",
		"collegiateMode",
		"gameSimInProgress",
		"minContract",
		"phase",
		"salaryCapType",
		"season",
		"spectator",
	]);

	useTitleBar({
		title: getFreeAgentsLabel(collegiateMode),
		dropdown: {
			fields: [
				{
					key: "type",
					label: "Free agent status",
					options: dropdownOptions.typeFreeAgents,
					value: type,
				},
				{
					key: "season",
					label: "Season",
					options: seasonsFreeAgents,
					value: season,
					buttons: "reverse",
				},
			],
			view: "freeAgents",
		},
	});

	const [dataTableHandle, setDataTableHandle] =
		useState<DataTableHandle | null>(null);

	const negotiationModal = useNegotiationModal();

	if (
		!collegiateMode &&
		!canSignFreeAgentsInPhase(phase) &&
		season === "current"
	) {
		return (
			<div>
				<MoreLinks type="freeAgents" page="free_agents" />
				<p>You're not allowed to sign free agents now.</p>
				<p>
					Free agents can only be signed before the playoffs or after players
					are re-signed.
				</p>
			</div>
		);
	}

	const askingForText = "Asking For";
	const colKeys = [
		"Name",
		"Pos",
		collegiateMode ? "Class" : "Age",
		"Ovr",
		"Pot",
		"Prev Team",
		...stats.map((stat) => `stat:${stat}`),
		"Mood",
		askingForText,
		"Exp",
		"Actions",
	];
	const cols = getCols(colKeys, {
		Actions: {
			width: "1px",
		},
	});

	const showShowPlayersAffordButton = salaryCapType !== "none";

	// These are used in showAffordablePlayersFilterApplied calculation every render, and then also in toggleShowAffordablePlayers when that is called
	let askingForIndex = -1;
	let askingForFilter = "";

	let showAffordablePlayersFilterApplied = false;
	if (showShowPlayersAffordButton && dataTableHandle) {
		askingForIndex = colKeys.lastIndexOf(askingForText);
		if (capSpace * 1000 > minContract && !challengeNoFreeAgents) {
			askingForFilter = `<${capSpace}`;
		} else {
			askingForFilter = `<${minContract / 1000}`;
		}

		const enableFilters = dataTableHandle.getEnableFilters();
		if (enableFilters) {
			const filters = dataTableHandle.getFilters();
			showAffordablePlayersFilterApplied =
				filters[askingForIndex] === askingForFilter;
		}
	}

	const toggleShowAffordablePlayers = () => {
		if (dataTableHandle) {
			const enableFilters = dataTableHandle.getEnableFilters();

			// Start from either the current filters (if they are shown/enabled) or no filters at all
			const filters: string[] = enableFilters
				? [...dataTableHandle.getFilters()]
				: new Array(cols.length).fill("");

			// If we currently have this exact filter set, delete it. Otherwise, add it
			let newEnableFilters = true;
			if (filters[askingForIndex] === askingForFilter) {
				filters[askingForIndex] = "";

				// If no other filters are applied, hide filter bar
				if (filters.every((filter) => filter === "")) {
					newEnableFilters = false;
				}
			} else {
				filters[askingForIndex] = askingForFilter;
			}

			dataTableHandle.setFilters(filters, newEnableFilters);
		}
	};

	const playerInfoSeason =
		freeAgencySeason +
		(season === "current" && phase < PHASE.FREE_AGENCY ? 1 : 0);
	const classDisplaySeason =
		season === "current" ? currentSeason : freeAgencySeason;

	const playoffSignBlocked =
		collegiateMode && season === "current"
			? getCollegiatePlayoffSignBlockReason(phase)
			: undefined;

	const rows: DataTableRow<"player">[] = players.map((p) => {
		const collegiateSignBlocked =
			p.freeAgentType === "available" ? p.collegiateSignBlocked : undefined;
		const signBlocked = playoffSignBlocked ?? collegiateSignBlocked;

		return {
			key: p.pid,
			metadata: {
				type: "player",
				pid: p.pid,
				season: playerInfoSeason,
				playoffs: "regularSeason",
			},
			data: [
				wrappedPlayerNameLabels({
					pid: p.pid,
					injury: p.injury,
					jerseyNumber: p.jerseyNumber,
					skills: p.ratings.skills,
					defaultWatch: p.watch,
					firstName: p.firstName,
					firstNameShort: p.firstNameShort,
					lastName: p.lastName,
					season: playerInfoSeason,
				}),
				p.ratings.pos,
				collegiateMode
					? helpers.getCollegiateClass(p, classDisplaySeason)
					: p.age,
				!challengeNoRatings ? p.ratings.ovr : null,
				!challengeNoRatings ? p.ratings.pot : null,
				p.prevTeam
					? wrappedTeamAbbrevLink({
							tid: p.prevTeam.tid,
							abbrev: p.prevTeam.abbrev,
							season: p.prevTeam.season,
						})
					: "None",
				...stats.map((stat) => helpers.roundStat(p.stats[stat], stat)),
				p.freeAgentType === "available"
					? wrappedMood({
							defaultType: "user",
							maxWidth: true,
							p,
						})
					: undefined,
				wrappedContractAmount(p, p.contract.amount),
				wrappedContractExp(p),
				p.freeAgentType === "available"
					? spectator
						? null
						: {
								value: signBlocked ? (
									<span className="text-danger">{signBlocked}</span>
								) : (
									<NegotiateButtons
										canGoOverCap={salaryCapType === "none" && !collegiateMode}
										capSpace={capSpace}
										disabled={gameSimInProgress}
										minContract={minContract}
										onNegotiate={async () => {
											await negotiationModal.negotiate(p.pid);
										}}
										spectator={spectator}
										p={p}
										willingToNegotiate={p.mood.user.willing}
									/>
								),
								classNames: "d-flex align-items-center gap-2",
								searchValue: signBlocked
									? signBlocked
									: p.mood.user.willing
										? "Negotiate Sign"
										: "Refuses!",
								sortValue: signBlocked
									? signBlocked
									: p.mood.user.willing
										? "Negotiate Sign"
										: "Refuses!",
							}
					: signedFreeAgentWrapped(
							p.freeAgentTransaction,
							freeAgencySeason,
							season,
							phase,
							collegiateMode,
						),
			],
		};
	});

	return (
		<>
			<MoreLinks type="freeAgents" page="free_agents" />
			{season === "current" ? (
				<div className="d-flex gap-5">
					<div>
						<RosterSalarySummary
							capSpace={capSpace}
							numRosterSpots={numRosterSpots}
							payroll={payroll}
						/>

						{showShowPlayersAffordButton ? (
							<button
								className="btn btn-secondary mb-3"
								onClick={toggleShowAffordablePlayers}
							>
								{showAffordablePlayersFilterApplied
									? "Show players with any asking price"
									: "Show players you can afford now"}
							</button>
						) : null}
					</div>
					<RosterComposition players={userPlayers} />
				</div>
			) : null}

			{gameSimInProgress && !spectator ? (
				<p className="text-danger">Stop game simulation to sign free agents.</p>
			) : null}

			{spectator ? (
				<div>
					<div className="alert alert-danger d-inline-block">
						The AI will handle signing free agents in spectator mode.
					</div>
				</div>
			) : challengeNoFreeAgents ? (
				<div>
					<div className="alert alert-danger d-inline-block">
						<b>Challenge Mode:</b> You are not allowed to sign free agents,
						except to minimum contracts.
					</div>
				</div>
			) : null}

			<DataTable
				cols={cols}
				defaultSort={[cols.length - 3, "desc"]}
				defaultStickyCols={window.mobile ? 0 : 1}
				name="FreeAgents"
				pagination
				ref={setDataTableHandle}
				rows={rows}
			/>

			<NegotiationModal {...negotiationModal.props} />
		</>
	);
};

export default FreeAgents;
