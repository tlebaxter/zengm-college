import {
	CELEBRATION_BOWL,
	CFP_SITES,
	FBS_BOWLS_2026,
	legacyBowlNames,
} from "./collegiateBowls2026.ts";

const LOGO_EXT: Record<string, string> = {
	"68-ventures": "png",
	alamo: "svg",
	arizona: "svg",
	"armed-forces": "svg",
	birmingham: "png",
	"boca-raton": "png",
	cactus: "webp",
	celebration: "png",
	citrus: "png",
	cotton: "svg",
	cure: "svg",
	"dukes-mayo": "svg",
	fenway: "png",
	fiesta: "svg",
	"first-responder": "svg",
	frisco: "png",
	"frisco-classic": "png",
	gasparilla: "png",
	gator: "svg",
	hawaii: "png",
	holiday: "png",
	"idaho-potato": "svg",
	independence: "png",
	"las-vegas": "png",
	liberty: "svg",
	military: "png",
	"music-city": "png",
	"myrtle-beach": "png",
	"new-mexico": "png",
	"new-orleans": "png",
	orange: "svg",
	peach: "svg",
	pinstripe: "png",
	poinsettia: "svg",
	"pop-tarts": "png",
	"puerto-rico": "png",
	reliaquest: "png",
	rose: "svg",
	salute: "webp",
	"san-juan": "png",
	sugar: "svg",
	"national-championship": "svg",
	sun: "png",
	texas: "png",
};

const srcByKey = new Map<string, string>();

const add = (id: string, name: string) => {
	const ext = LOGO_EXT[id];
	if (!ext) {
		return;
	}
	const src = `/img/bowl-logos/${id}.${ext}`;
	srcByKey.set(id.toLowerCase(), src);
	srcByKey.set(name.toLowerCase(), src);
};

for (const bowl of FBS_BOWLS_2026) {
	add(bowl.id, bowl.name);
}
add(CELEBRATION_BOWL.id, CELEBRATION_BOWL.name);
for (const site of Object.values(CFP_SITES)) {
	add(site.id, site.name);
}
for (const [legacyName, currentName] of Object.entries(legacyBowlNames)) {
	const src = srcByKey.get(currentName.toLowerCase());
	if (src) {
		srcByKey.set(legacyName.toLowerCase(), src);
	}
}
add("national-championship", "CFP National Championship");
srcByKey.set(
	"national championship",
	"/img/bowl-logos/national-championship.svg",
);

/** Local logo for a bowl id or the bowl's full name. */
export const bowlLogoSrc = (bowlIdOrName?: string) => {
	if (!bowlIdOrName) {
		return undefined;
	}
	return srcByKey.get(bowlIdOrName.toLowerCase());
};
