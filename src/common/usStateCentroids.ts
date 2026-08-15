export const US_STATE_CENTROIDS: Record<string, { lat: number; lon: number }> =
	{
		AL: { lat: 32.8067, lon: -86.7911 },
		AK: { lat: 61.3707, lon: -152.4044 },
		AZ: { lat: 33.7298, lon: -111.4312 },
		AR: { lat: 34.9697, lon: -92.3731 },
		CA: { lat: 36.1162, lon: -119.6816 },
		CO: { lat: 39.0598, lon: -105.3111 },
		CT: { lat: 41.5978, lon: -72.7554 },
		DE: { lat: 39.3185, lon: -75.5071 },
		DC: { lat: 38.8974, lon: -77.0365 },
		FL: { lat: 27.7663, lon: -81.6868 },
		GA: { lat: 33.0406, lon: -83.6431 },
		HI: { lat: 21.0943, lon: -157.4983 },
		ID: { lat: 44.2405, lon: -114.4788 },
		IL: { lat: 40.3495, lon: -88.9861 },
		IN: { lat: 39.8494, lon: -86.2583 },
		IA: { lat: 42.0115, lon: -93.2105 },
		KS: { lat: 38.5266, lon: -96.7265 },
		KY: { lat: 37.6681, lon: -84.6701 },
		LA: { lat: 31.1695, lon: -91.8678 },
		ME: { lat: 44.6939, lon: -69.3819 },
		MD: { lat: 39.0639, lon: -76.8021 },
		MA: { lat: 42.2302, lon: -71.5301 },
		MI: { lat: 43.3266, lon: -84.5361 },
		MN: { lat: 45.6945, lon: -93.9002 },
		MS: { lat: 32.7416, lon: -89.6787 },
		MO: { lat: 38.4561, lon: -92.2884 },
		MT: { lat: 46.9219, lon: -110.4544 },
		NE: { lat: 41.1254, lon: -98.2681 },
		NV: { lat: 38.3135, lon: -117.0554 },
		NH: { lat: 43.4525, lon: -71.5639 },
		NJ: { lat: 40.2989, lon: -74.521 },
		NM: { lat: 34.8405, lon: -106.2485 },
		NY: { lat: 42.1657, lon: -74.9481 },
		NC: { lat: 35.6301, lon: -79.8064 },
		ND: { lat: 47.5289, lon: -99.784 },
		OH: { lat: 40.3888, lon: -82.7649 },
		OK: { lat: 35.5653, lon: -96.9289 },
		OR: { lat: 44.572, lon: -122.0709 },
		PA: { lat: 40.5908, lon: -77.2098 },
		RI: { lat: 41.6809, lon: -71.5118 },
		SC: { lat: 33.8569, lon: -80.945 },
		SD: { lat: 44.2998, lon: -99.4388 },
		TN: { lat: 35.7478, lon: -86.6923 },
		TX: { lat: 31.0545, lon: -97.5635 },
		UT: { lat: 40.15, lon: -111.8624 },
		VT: { lat: 44.0459, lon: -72.7107 },
		VA: { lat: 37.7693, lon: -78.17 },
		WA: { lat: 47.4009, lon: -121.4905 },
		WV: { lat: 38.4912, lon: -80.9545 },
		WI: { lat: 44.2685, lon: -89.6165 },
		WY: { lat: 42.75597, lon: -107.3025 },
	};

const STATE_NAME_TO_ABBR: Record<string, string> = {
	Alabama: "AL",
	Alaska: "AK",
	Arizona: "AZ",
	Arkansas: "AR",
	California: "CA",
	Colorado: "CO",
	Connecticut: "CT",
	Delaware: "DE",
	"District of Columbia": "DC",
	Florida: "FL",
	Georgia: "GA",
	Hawaii: "HI",
	Idaho: "ID",
	Illinois: "IL",
	Indiana: "IN",
	Iowa: "IA",
	Kansas: "KS",
	Kentucky: "KY",
	Louisiana: "LA",
	Maine: "ME",
	Maryland: "MD",
	Massachusetts: "MA",
	Michigan: "MI",
	Minnesota: "MN",
	Mississippi: "MS",
	Missouri: "MO",
	Montana: "MT",
	Nebraska: "NE",
	Nevada: "NV",
	"New Hampshire": "NH",
	"New Jersey": "NJ",
	"New Mexico": "NM",
	"New York": "NY",
	"North Carolina": "NC",
	"North Dakota": "ND",
	Ohio: "OH",
	Oklahoma: "OK",
	Oregon: "OR",
	Pennsylvania: "PA",
	"Rhode Island": "RI",
	"South Carolina": "SC",
	"South Dakota": "SD",
	Tennessee: "TN",
	Texas: "TX",
	Utah: "UT",
	Vermont: "VT",
	Virginia: "VA",
	Washington: "WA",
	"West Virginia": "WV",
	Wisconsin: "WI",
	Wyoming: "WY",
};

export const getStateAbbrFromLoc = (loc: string) => {
	const parts = loc.split(", ").map((part) => part.trim());
	for (let i = parts.length - 1; i >= 0; i--) {
		const part = parts[i]!;
		if (part === "USA") {
			continue;
		}
		if (US_STATE_CENTROIDS[part]) {
			return part;
		}
		const abbr = STATE_NAME_TO_ABBR[part];
		if (abbr) {
			return abbr;
		}
	}
	return undefined;
};

export const getStateCentroid = (loc: string) => {
	const abbr = getStateAbbrFromLoc(loc);
	return abbr ? US_STATE_CENTROIDS[abbr] : undefined;
};
