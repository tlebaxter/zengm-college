import { isSport } from "../sportFunctions.ts";

export const isCollegeFootballStadiumLeague = (collegiateMode: boolean) => {
	return isSport("football") && collegiateMode;
};
