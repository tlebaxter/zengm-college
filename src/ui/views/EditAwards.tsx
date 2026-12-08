import { useMemo } from "react";
import type { View } from "../../common/types.ts";
import { getCollegiateAwardName } from "../../common/awardDisplayNames.ts";
import { useLocal } from "../util/local.ts";
import EditAwardWinners from "./EditAwardWinners.tsx";

// Fork's legacy EditAwards view, aligned to upstream's Zod Awards shape.
// Stored award names stay in pro form; in collegiate mode we map them to
// college names (Heisman / Naismith / Golden Spikes / Hobey Baker, etc.)
// via awardDisplayNames for display in the upstream editor.
const EditAwards = (props: View<"editAwardWinners">) => {
	const { collegiateMode } = useLocal(["collegiateMode"]);

	const awards = useMemo(() => {
		if (!collegiateMode) {
			return props.awards;
		}
		return props.awards.map((award) => ({
			...award,
			name: getCollegiateAwardName(award.name),
		}));
	}, [collegiateMode, props.awards]);

	return <EditAwardWinners {...props} awards={awards} />;
};
export default EditAwards;
