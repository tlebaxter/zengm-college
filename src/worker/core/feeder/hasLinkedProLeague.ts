import { g } from "../../util/index.ts";
import { idb } from "../../db/index.ts";

export const hasLinkedProAttributes = (): boolean => {
	return (
		g.get("collegiateMode") &&
		g.get("feederEnabled") &&
		g.get("feederProLid") !== undefined
	);
};

const hasLinkedProLeague = async (): Promise<boolean> => {
	if (!hasLinkedProAttributes()) {
		return false;
	}

	const proLid = g.get("feederProLid");
	if (proLid === undefined) {
		return false;
	}

	const proMeta = await idb.meta.get("leagues", proLid);
	return proMeta !== undefined;
};

export default hasLinkedProLeague;
