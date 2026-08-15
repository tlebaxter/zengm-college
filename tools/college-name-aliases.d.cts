export const COLLEGE_SCHOOL_NAME_ALIASES: Record<string, string>;
export const COLLEGE_SKIP_SCHOOLS: Set<string>;
export const COLLEGIATE_CONFERENCE_LOGO_FILES: Record<string, string>;
export function resolveCollegeRegion(name: string): string;
export function slugifyCollegeName(name: string): string;
export function slugifyConferenceLogoFilename(filename: string): string;
export function parseCollegeTeams(fileContent: string): {
	tid: number;
	cid: number;
	region: string;
	name: string;
	abbrev: string;
	collegiateTier: string;
}[];
