export const FEEDER_VIEW_ONLY_MESSAGE =
	"This pro league is view-only. Play your college team. You can look at pro standings, scores, and the draft, but you can't play games or change the pro league.";

const HIDDEN_MENU_LABELS = new Set([
	"Auto Play",
	"Award Settings",
	"Create A Player",
	"Danger Zone",
	"Delete Old Data",
	"Edit Award Winners",
	"Expansion Draft",
	"Fantasy Draft",
	"82-0 Draft",
	"God Mode",
	"Import/Export Players",
	"League Settings",
	"Manage Confs",
	"Manage Teams",
	"Multi Team Mode",
	"Schedule Editor",
	"Scheduled Events",
	"Switch Team",
]);

export const isFeederViewOnlyMenuHidden = (label: string): boolean =>
	HIDDEN_MENU_LABELS.has(label);
