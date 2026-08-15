const fs = require("fs");
const path = require("path");
const https = require("https");

const {
	COLLEGE_SCHOOL_NAME_ALIASES,
	parseCollegeTeams,
} = require("./college-name-aliases.cjs");

const ROOT = path.resolve(__dirname, "..");
const COLLEGE_DEFAULT_DATA = path.join(
	ROOT,
	"src/common/collegeDefaultData.ts",
);
const TEAM_COLORS_JSON = path.join(ROOT, "data/team_colors.json");
const OUTPUT = path.join(ROOT, "src/common/collegeTeamColors.ts");

const ESPN_CSV_URL =
	"https://raw.githubusercontent.com/natemanzo/cfb_data/master/_team_id.csv";
const GLIDEJ_JSON_URL =
	"https://raw.githubusercontent.com/glidej/ncaa-team-colors/master/ncaa-team-colors.json";

const fetchText = (url) =>
	new Promise((resolve, reject) => {
		https
			.get(url, (res) => {
				if (
					res.statusCode >= 300 &&
					res.statusCode < 400 &&
					res.headers.location
				) {
					fetchText(res.headers.location).then(resolve).catch(reject);
					return;
				}
				let data = "";
				res.on("data", (chunk) => {
					data += chunk;
				});
				res.on("end", () => resolve(data));
			})
			.on("error", reject);
	});

const normalize = (s) =>
	s
		.toLowerCase()
		.trim()
		.replace(/[^a-z0-9]/g, "");

const normalizeHex = (hex) => {
	if (!hex) {
		return undefined;
	}
	let value = hex.trim().toUpperCase();
	if (!value.startsWith("#")) {
		value = `#${value}`;
	}
	if (!/^#[0-9A-F]{6}$/.test(value)) {
		return undefined;
	}
	return value;
};

const isWhite = (hex) => {
	const value = normalizeHex(hex);
	return value === "#FFFFFF";
};

const PLACEHOLDER_GRAY = "#1E1E1E";

const sanitizeReferenceColor = (hex) => {
	const value = normalizeHex(hex);
	if (value === PLACEHOLDER_GRAY) {
		return "#000000";
	}
	return value;
};

const deriveTriple = (rawColors, respectOrder = false) => {
	const colors = rawColors.map(sanitizeReferenceColor).filter(Boolean);
	if (colors.length === 0) {
		return undefined;
	}

	if (respectOrder && colors.length >= 2) {
		let bg = colors[0];
		let text = colors[1];
		let border = colors[2];

		if (isWhite(bg) && !isWhite(text)) {
			[bg, text] = [text, bg];
		}

		if (!border) {
			border = colors.find(isWhite) ?? bg;
		}

		if (isWhite(text) && isWhite(border)) {
			border = bg;
		}

		return [bg, text, border];
	}

	const unique = [...new Set(colors)];
	const nonWhite = unique.filter((color) => !isWhite(color));
	const white = unique.find(isWhite);

	let bg;
	let text;
	let border;

	if (nonWhite.length >= 2) {
		bg = nonWhite[0];
		text = nonWhite[1];
		border = white ?? nonWhite[0];
	} else if (nonWhite.length === 1) {
		bg = nonWhite[0];
		text = white ?? "#FFFFFF";
		border = white ?? bg;
	} else {
		bg = "#FFFFFF";
		text = unique[1] ?? "#000000";
		border = unique[2] ?? text;
	}

	if (isWhite(text) && isWhite(border)) {
		border = bg;
	}

	return [bg, text, border];
};

const regionLookupKeys = {
	"Ole Miss": ["Ole Miss", "Mississippi"],
	Miami: ["Miami", "Miami (FL)"],
	"NC State": ["NC State", "North Carolina State"],
	BYU: ["BYU", "Brigham Young"],
	UCF: ["UCF", "Central Florida"],
	USC: ["USC", "Southern California"],
	UAB: ["UAB", "Alabama-Birmingham"],
	FIU: ["FIU", "Florida International", "Florida Intl"],
	Louisiana: ["Louisiana", "Louisiana-Lafayette", "Louisiana Lafayette"],
	"Louisiana-Monroe": ["Louisiana-Monroe", "UL Monroe", "Louisiana Monroe"],
	"Appalachian State": ["Appalachian State", "App State"],
	"Boise State": ["Boise State", "Boise St."],
	"Florida State": ["Florida State", "Florida St."],
	"Ohio State": ["Ohio State", "Ohio St."],
	"Michigan State": ["Michigan State", "Michigan St."],
	"Kansas State": ["Kansas State", "Kansas St."],
	"Oklahoma State": ["Oklahoma State", "Oklahoma St."],
	"Iowa State": ["Iowa State", "Iowa St."],
	"Colorado State": ["Colorado State", "Colorado St."],
	"San Diego State": ["San Diego State", "San Diego St."],
	"Fresno State": ["Fresno State", "Fresno St."],
	"San Jose State": ["San Jose State", "San Jose St."],
	"New Mexico State": ["New Mexico State", "New Mexico St."],
	"Middle Tennessee": ["Middle Tennessee", "Middle Tennessee State"],
	"Western Kentucky": ["Western Kentucky", "WKU"],
	"Jacksonville State": ["Jacksonville State", "Jacksonville St."],
	"Georgia State": ["Georgia State", "Georgia St."],
	"Georgia Southern": ["Georgia Southern", "Ga Southern"],
	"Arkansas State": ["Arkansas State", "Arkansas St."],
	"Ball State": ["Ball State", "Ball St."],
	"Bowling Green": ["Bowling Green", "Bowling Green State"],
	"Central Michigan": ["Central Michigan", "Central Mich"],
	"Western Michigan": ["Western Michigan", "Western Mich"],
	"Eastern Michigan": ["Eastern Michigan", "Eastern Mich"],
	"Northern Illinois": ["Northern Illinois", "Northern Ill"],
	"Kent State": ["Kent State", "Kent St."],
	"James Madison": ["James Madison", "James Madison University"],
	"Coastal Carolina": ["Coastal Carolina", "Coastal Caro."],
	"Old Dominion": ["Old Dominion", "ODU"],
	"Southern Miss": ["Southern Miss", "Southern Mississippi"],
	"South Florida": ["South Florida", "USF"],
	"Florida Atlantic": ["Florida Atlantic", "FAU"],
	"North Texas": ["North Texas", "North Texas State"],
	"East Carolina": ["East Carolina", "East Carolina University"],
	"Washington State": ["Washington State", "Washington St."],
	"Oregon State": ["Oregon State", "Oregon St."],
	"Arizona State": ["Arizona State", "Arizona St."],
	"Utah State": ["Utah State", "Utah St."],
	"Air Force": ["Air Force"],
	Army: ["Army"],
	Navy: ["Navy"],
	"Notre Dame": ["Notre Dame"],
	UConn: ["UConn", "Connecticut"],
	UMass: ["UMass", "Massachusetts"],
	"Texas A&M": ["Texas A&M", "Texas A and M"],
	"Mississippi State": ["Mississippi State", "Mississippi St."],
	"South Carolina": ["South Carolina"],
	"Virginia Tech": ["Virginia Tech", "Virginia Polytechnic"],
	"Georgia Tech": ["Georgia Tech", "Georgia Institute of Technology"],
	"Wake Forest": ["Wake Forest"],
	"Boston College": ["Boston College", "Boston Coll."],
	"West Virginia": ["West Virginia", "West Virginia University"],
	"Cal Poly": ["Cal Poly", "Cal Poly San Luis Obispo"],
	"SC State": ["SC State", "South Carolina State"],
	SEMO: ["SEMO", "SE Missouri State", "Southeast Missouri State"],
	MVSU: ["MVSU", "Mississippi Valley State"],
	ETSU: ["ETSU", "East Tennessee State"],
	UAPB: ["UAPB", "Arkansas-Pine Bluff", "Arkansas Pine Bluff"],
	"TAMU-Commerce": ["TAMU-Commerce", "East Texas A&M", "Texas A&M-Commerce"],
	"Houston Christian": ["Houston Christian", "Houston Baptist"],
	"Incarnate Word": ["Incarnate Word", "UIW"],
	"SE Louisiana": ["SE Louisiana", "Southeastern Louisiana"],
	"North Carolina A&T": ["North Carolina A&T", "NC A&T"],
	"Central Connecticut": ["Central Connecticut", "Central Connecticut State"],
	"Charleston Southern": ["Charleston Southern", "Charleston So"],
	"Gardner-Webb": ["Gardner-Webb", "Gardner Webb"],
	"Southern Utah": ["Southern Utah", "SUU"],
	"Utah Tech": ["Utah Tech", "Dixie State"],
	"West Georgia": ["West Georgia", "West Ga."],
	"North Alabama": ["North Alabama", "UNA"],
	"NC Central": ["NC Central", "North Carolina Central"],
	"Delaware State": ["Delaware State"],
	"Norfolk State": ["Norfolk State"],
	"Sam Houston": ["Sam Houston", "Sam Houston State"],
	"Kennesaw State": ["Kennesaw State", "Kennesaw St."],
	"South Dakota State": ["South Dakota State", "South Dakota St."],
	"North Dakota State": ["North Dakota State", "North Dakota St."],
	"Youngstown State": ["Youngstown State", "Youngstown St."],
	"Illinois State": ["Illinois State", "Illinois St."],
	"Northern Iowa": ["Northern Iowa", "UNI"],
	"Murray State": ["Murray State", "Murray St."],
	"Missouri State": ["Missouri State", "Missouri St."],
	"Montana State": ["Montana State", "Montana St."],
	"Sacramento State": ["Sacramento State", "Sacramento St."],
	"Eastern Washington": ["Eastern Washington", "Eastern Wash."],
	"Portland State": ["Portland State", "Portland St."],
	"Northern Arizona": ["Northern Arizona", "Northern Ariz."],
	"Northern Colorado": ["Northern Colorado", "Northern Colo."],
	"Idaho State": ["Idaho State", "Idaho St."],
	"William & Mary": ["William & Mary", "William and Mary"],
	"Rhode Island": ["Rhode Island", "URI"],
	"New Hampshire": ["New Hampshire", "UNH"],
	"Stony Brook": ["Stony Brook"],
	"North Carolina A&T": ["North Carolina A&T", "NC A&T"],
	"The Citadel": ["The Citadel", "Citadel"],
	"Grambling State": ["Grambling State", "Grambling"],
	"Texas Southern": ["Texas Southern", "Texas Southern University"],
	"Prairie View": ["Prairie View", "Prairie View A&M"],
	"Bethune-Cookman": ["Bethune-Cookman", "Bethune Cookman"],
	"Alabama A&M": ["Alabama A&M", "Alabama A and M"],
	"Alabama State": ["Alabama State", "Alabama St."],
	"Alcorn State": ["Alcorn State", "Alcorn St."],
	"Jackson State": ["Jackson State", "Jackson St."],
	"Florida A&M": ["Florida A&M", "Florida A and M"],
	"Tarleton State": ["Tarleton State", "Tarleton St."],
	"Abilene Christian": ["Abilene Christian", "ACU"],
	"Austin Peay": ["Austin Peay"],
	"Eastern Kentucky": ["Eastern Kentucky", "Eastern Ky."],
	"Eastern Illinois": ["Eastern Illinois", "Eastern Ill."],
	"Tennessee State": ["Tennessee State", "Tennessee St."],
	"Tennessee Tech": ["Tennessee Tech", "Tennessee Technological"],
	"Central Arkansas": ["Central Arkansas", "UCA"],
	"Western Illinois": ["Western Illinois", "Western Ill."],
	"UT Martin": ["UT Martin", "Tennessee-Martin", "Tennessee Martin"],
	"Jacksonville State": ["Jacksonville State", "Jacksonville St."],
	"Stephen F. Austin": ["Stephen F. Austin", "SFA"],
	"Northwestern State": ["Northwestern State", "Northwestern St."],
	McNeese: ["McNeese", "McNeese State"],
	"Morehead State": ["Morehead State", "Morehead St."],
	"St. Thomas": ["St. Thomas", "St Thomas"],
	Duquesne: ["Duquesne"],
	"Robert Morris": ["Robert Morris"],
	Mercyhurst: ["Mercyhurst"],
	Stonehill: ["Stonehill"],
	Lindenwood: ["Lindenwood"],
	Presbyterian: ["Presbyterian"],
	Stetson: ["Stetson"],
	Dayton: ["Dayton"],
	Drake: ["Drake"],
	Davidson: ["Davidson"],
	"San Diego": ["San Diego", "San Diego University"],
	Butler: ["Butler"],
	Valparaiso: ["Valparaiso"],
	Marist: ["Marist"],
	Fordham: ["Fordham"],
	Colgate: ["Colgate"],
	Lehigh: ["Lehigh"],
	Bucknell: ["Bucknell"],
	Georgetown: ["Georgetown"],
	Lafayette: ["Lafayette"],
	"Holy Cross": ["Holy Cross"],
	Harvard: ["Harvard"],
	Yale: ["Yale"],
	Princeton: ["Princeton"],
	Dartmouth: ["Dartmouth"],
	Penn: ["Penn", "Pennsylvania"],
	Cornell: ["Cornell"],
	Columbia: ["Columbia"],
	Brown: ["Brown"],
	Furman: ["Furman"],
	Mercer: ["Mercer"],
	Chattanooga: ["Chattanooga", "UTC"],
	"Western Carolina": ["Western Carolina", "Western Caro."],
	Samford: ["Samford"],
	Wofford: ["Wofford"],
	VMI: ["VMI", "Virginia Military Institute"],
	Nicholls: ["Nicholls", "Nicholls State"],
	Lamar: ["Lamar"],
	Villanova: ["Villanova"],
	Albany: ["Albany", "UAlbany"],
	Richmond: ["Richmond"],
	Delaware: ["Delaware"],
	Monmouth: ["Monmouth"],
	Elon: ["Elon"],
	Maine: ["Maine"],
	Campbell: ["Campbell"],
	Towson: ["Towson"],
	Hampton: ["Hampton"],
	Bryant: ["Bryant"],
	Wagner: ["Wagner"],
	LIU: ["LIU", "Long Island University"],
	"South Dakota": ["South Dakota", "USD"],
	"North Dakota": ["North Dakota", "UND"],
	"Southern Illinois": ["Southern Illinois", "SIU"],
	Montana: ["Montana"],
	Idaho: ["Idaho"],
	"UC Davis": ["UC Davis"],
	"Weber State": ["Weber State", "Weber St."],
	"Cal Poly": ["Cal Poly"],
};

// Overrides bad or missing reference data; checked before ESPN/glidej.
const manualOverride = {
	"Northern Illinois": ["#CC0000", "#000000", "#FFFFFF"],
};

// Official brand colors for schools not covered by reference datasets.
const manualColors = {
	"Jacksonville State": ["#CC0000", "#000000", "#FFFFFF"],
	"Sam Houston": ["#F56400", "#FFFFFF", "#004990"],
	"Kennesaw State": ["#000000", "#FFC629", "#FFFFFF"],
	"South Dakota State": ["#0033A0", "#FFD100", "#FFFFFF"],
	"North Dakota State": ["#006633", "#FFC72C", "#FFFFFF"],
	"South Dakota": ["#CD1041", "#FFFFFF", "#CD1041"],
	"North Dakota": ["#009A44", "#FFFFFF", "#009A44"],
	"Southern Illinois": ["#720000", "#FFFFFF", "#720000"],
	"Youngstown State": ["#E51937", "#FFFFFF", "#E51937"],
	"Illinois State": ["#CE1126", "#FFFFFF", "#FFFFFF"],
	"Northern Iowa": ["#4B116F", "#FFCC00", "#FFFFFF"],
	"Murray State": ["#002855", "#F1B82D", "#FFFFFF"],
	"Missouri State": ["#5E0009", "#FFFFFF", "#5E0009"],
	Montana: ["#751D4A", "#FFFFFF", "#751D4A"],
	"Montana State": ["#003875", "#FFD100", "#FFFFFF"],
	Idaho: ["#B5985A", "#000000", "#FFFFFF"],
	"Sacramento State": ["#00573C", "#FFFFFF", "#00573C"],
	"UC Davis": ["#002855", "#FFBF00", "#FFFFFF"],
	"Weber State": ["#492365", "#FFFFFF", "#492365"],
	"Eastern Washington": ["#A10022", "#FFFFFF", "#A10022"],
	"Portland State": ["#154734", "#FFFFFF", "#154734"],
	"Northern Arizona": ["#003466", "#FFD200", "#FFFFFF"],
	"Cal Poly": ["#003831", "#FFE395", "#FFFFFF"],
	"Northern Colorado": ["#013C65", "#F6B000", "#FFFFFF"],
	"Idaho State": ["#F47920", "#000000", "#FFFFFF"],
	Villanova: ["#00205B", "#FFFFFF", "#00205B"],
	Albany: ["#461660", "#EEB211", "#FFFFFF"],
	Richmond: ["#990000", "#FFFFFF", "#990000"],
	Delaware: ["#00539F", "#FFD200", "#FFFFFF"],
	"William & Mary": ["#115740", "#F0B323", "#FFFFFF"],
	"Rhode Island": ["#002147", "#75B2DD", "#FFFFFF"],
	"New Hampshire": ["#003DA5", "#FFFFFF", "#003DA5"],
	Monmouth: ["#041E42", "#FFFFFF", "#041E42"],
	Elon: ["#73000A", "#FFFFFF", "#73000A"],
	Maine: ["#003263", "#B0D7FF", "#FFFFFF"],
	Campbell: ["#FF8200", "#000000", "#FFFFFF"],
	Towson: ["#FFC229", "#000000", "#FFFFFF"],
	Hampton: ["#0060AA", "#FFFFFF", "#0060AA"],
	"Stony Brook": ["#990000", "#FFFFFF", "#990000"],
	Bryant: ["#000000", "#B4975A", "#FFFFFF"],
	"North Carolina A&T": ["#00205B", "#F1B82D", "#FFFFFF"],
	Harvard: ["#A51C30", "#FFFFFF", "#A51C30"],
	Yale: ["#00356B", "#FFFFFF", "#00356B"],
	Princeton: ["#E77500", "#000000", "#FFFFFF"],
	Dartmouth: ["#00693E", "#FFFFFF", "#00693E"],
	Penn: ["#011F5B", "#990000", "#FFFFFF"],
	Cornell: ["#B31B1B", "#FFFFFF", "#B31B1B"],
	Columbia: ["#9BCBEB", "#002B7F", "#FFFFFF"],
	Brown: ["#4E3629", "#FFFFFF", "#4E3629"],
	Furman: ["#582C83", "#FFFFFF", "#582C83"],
	Mercer: ["#000000", "#F76800", "#FFFFFF"],
	Chattanooga: ["#00386B", "#EEB211", "#FFFFFF"],
	"Western Carolina": ["#592C88", "#FFFFFF", "#592C88"],
	Samford: ["#002649", "#C8102E", "#FFFFFF"],
	Wofford: ["#000000", "#FFCC00", "#FFFFFF"],
	ETSU: ["#041E42", "#FFC72C", "#FFFFFF"],
	VMI: ["#AE122A", "#FFD619", "#FFFFFF"],
	"The Citadel": ["#002B5C", "#FFFFFF", "#002B5C"],
	Nicholls: ["#C41230", "#FFFFFF", "#C41230"],
	"Incarnate Word": ["#CB333B", "#FFFFFF", "#CB333B"],
	Lamar: ["#CC0033", "#FFFFFF", "#CC0033"],
	"SE Louisiana": ["#006633", "#FFC72C", "#FFFFFF"],
	McNeese: ["#00529B", "#FFD204", "#FFFFFF"],
	"Houston Christian": ["#00539B", "#FFFFFF", "#00539B"],
	"Northwestern State": ["#492F91", "#FF8200", "#FFFFFF"],
	"TAMU-Commerce": ["#00843D", "#FFFFFF", "#00843D"],
	"Stephen F. Austin": ["#393A96", "#FFFFFF", "#393A96"],
	"Florida A&M": ["#F89728", "#008344", "#FFFFFF"],
	"Jackson State": ["#123297", "#FFFFFF", "#123297"],
	"Alabama State": ["#FFC72C", "#000000", "#FFFFFF"],
	"Alabama A&M": ["#790016", "#FFFFFF", "#790016"],
	"Alcorn State": ["#46166A", "#FFFFFF", "#46166A"],
	Southern: ["#004B97", "#FFD100", "#FFFFFF"],
	"Grambling State": ["#000000", "#FFC629", "#FFFFFF"],
	"Texas Southern": ["#6A0032", "#FFFFFF", "#6A0032"],
	"Prairie View": ["#4F2170", "#FFC629", "#FFFFFF"],
	UAPB: ["#000000", "#FFC629", "#FFFFFF"],
	"Bethune-Cookman": ["#860038", "#FFC629", "#FFFFFF"],
	MVSU: ["#006633", "#FFFFFF", "#006633"],
	Lafayette: ["#790029", "#FFFFFF", "#790029"],
	"Holy Cross": ["#602D89", "#FFFFFF", "#602D89"],
	Fordham: ["#830032", "#FFFFFF", "#830032"],
	Colgate: ["#821019", "#FFFFFF", "#821019"],
	Lehigh: ["#653667", "#FFFFFF", "#653667"],
	Bucknell: ["#003865", "#E87722", "#FFFFFF"],
	Georgetown: ["#041E42", "#8D817B", "#FFFFFF"],
	Drake: ["#005596", "#FFFFFF", "#005596"],
	Davidson: ["#AC1A2F", "#000000", "#FFFFFF"],
	"San Diego": ["#002B5C", "#FFFFFF", "#002B5C"],
	Butler: ["#13294B", "#FFFFFF", "#13294B"],
	Valparaiso: ["#794500", "#FFD204", "#FFFFFF"],
	Marist: ["#C8102E", "#FFFFFF", "#C8102E"],
	Presbyterian: ["#0060A9", "#FFFFFF", "#0060A9"],
	"Morehead State": ["#005EB8", "#FFD204", "#FFFFFF"],
	Stetson: ["#006747", "#FFFFFF", "#006747"],
	Dayton: ["#CE1141", "#004B8D", "#FFFFFF"],
	"St. Thomas": ["#512698", "#FFFFFF", "#512698"],
	Duquesne: ["#002D62", "#BA0C2F", "#FFFFFF"],
	"Robert Morris": ["#002D62", "#A6192E", "#FFFFFF"],
	"Central Connecticut": ["#003DA5", "#FFFFFF", "#003DA5"],
	Wagner: ["#00483D", "#FFFFFF", "#00483D"],
	LIU: ["#68A8D0", "#002F6C", "#FFFFFF"],
	Mercyhurst: ["#07594D", "#FFFFFF", "#07594D"],
	Stonehill: ["#582C83", "#FFFFFF", "#582C83"],
	SEMO: ["#C8102E", "#000000", "#FFFFFF"],
	"UT Martin": ["#FF8200", "#00205B", "#FFFFFF"],
	"Eastern Illinois": ["#004B83", "#FFFFFF", "#004B83"],
	"Tennessee State": ["#00539F", "#FFFFFF", "#00539F"],
	"Tennessee Tech": ["#4F2170", "#FFDD00", "#FFFFFF"],
	"Gardner-Webb": ["#BF2F38", "#FFFFFF", "#BF2F38"],
	"Charleston Southern": ["#004B8D", "#A89968", "#FFFFFF"],
	Lindenwood: ["#000000", "#B5985A", "#FFFFFF"],
	"Western Illinois": ["#663399", "#FFD100", "#FFFFFF"],
	"Central Arkansas": ["#4F2170", "#FFFFFF", "#4F2170"],
	"Tarleton State": ["#4F2683", "#FFFFFF", "#4F2683"],
	"Southern Utah": ["#C8102E", "#FFFFFF", "#C8102E"],
	"Eastern Kentucky": ["#6B003E", "#FFFFFF", "#6B003E"],
	"Austin Peay": ["#8E0B0B", "#FFFFFF", "#8E0B0B"],
	"Abilene Christian": ["#461D7C", "#FFFFFF", "#461D7C"],
	"Utah Tech": ["#003057", "#BA0C2F", "#FFFFFF"],
	"West Georgia": ["#003057", "#D4AF37", "#FFFFFF"],
	"North Alabama": ["#592C88", "#FFFFFF", "#592C88"],
	"NC Central": ["#862633", "#FFFFFF", "#862633"],
	Howard: ["#003A63", "#E51937", "#FFFFFF"],
	"SC State": ["#862633", "#003DA5", "#FFFFFF"],
	"Morgan State": ["#002D62", "#FF671F", "#FFFFFF"],
	"Delaware State": ["#EE3124", "#009CDE", "#FFFFFF"],
	"Norfolk State": ["#007A53", "#F2A900", "#FFFFFF"],
	UMass: ["#881C1C", "#000000", "#FFFFFF"],
	UConn: ["#000E2F", "#E4002B", "#FFFFFF"],
};

const parseEspnCsv = (csvText) => {
	const map = new Map();
	for (const line of csvText.trim().split("\n").slice(1)) {
		const parts = line.split(",");
		const teamName = parts[0];
		const prim = normalizeHex(parts[9]);
		const sec = normalizeHex(parts[10]);
		if (!prim || !sec) {
			continue;
		}
		const key = normalize(teamName);
		if (!map.has(key)) {
			map.set(key, { prim, sec });
		}
	}
	return map;
};

const parseGlidejJson = (jsonText) => {
	const entries = JSON.parse(jsonText);
	const map = new Map();
	for (const entry of entries) {
		const colors = entry.colors.map(normalizeHex).filter(Boolean);
		if (colors.length === 0) {
			continue;
		}
		map.set(normalize(entry.name), colors);
		map.set(normalize(entry.slug.replace(/_/g, " ")), colors);
		const withoutMascot = entry.name.replace(
			/ (Falcons|Zips|Tide|Bulldogs|Wildcats|Sooners|Tigers|Rebels|Volunteers|Aggies|Gators|Gamecocks|Razorbacks|Commodores|Buckeyes|Wolverines|Nittany Lions|Ducks|Trojans|Huskies|Bruins|Badgers|Hawkeyes|Cornhuskers|Spartans|Golden Gophers|Terrapins|Scarlet Knights|Hoosiers|Boilermakers|Fighting Illini|Wildcats|Cardinals|Seminoles|Hurricanes|Tar Heels|Wolfpack|Hokies|Panthers|Blue Devils|Yellow Jackets|Demon Deacons|Orange|Eagles|Cavaliers|Mustangs|Golden Bears|Cardinal|Utes|Cowboys|Jayhawks|Mountaineers|Cyclones|Red Raiders|Horned Frogs|Knights|Cougars|Bears|Bearcats|Sun Devils|Buffaloes|Broncos|Rebels|Aztecs|Rams|Cowboys|Falcons|Aggies|Spartans|Rainbow Warriors|Lobos|Beavers|Cougars|Green Wave|Roadrunners|Tigers|Bulls|Owls|Blazers|49ers|Pirates|Midshipmen|Black Knights|Owls|Mean Green|Golden Hurricane|Owls|Flames|Hilltoppers|Gamecocks|Aggies|Bearkats|Blue Raiders|Bulldogs|Panthers|Miners|Owls|Rockets|Bobcats|RedHawks|Bulls|Falcons|Huskies|Eagles|Broncos|Chippewas|Cardinals|Zips|Golden Flashes|Dukes|Trojans|Mountaineers|Chanticleers|Bobcats|Jaguars|Panthers|Eagles|Thundering Herd|Ragin' Cajuns|Monarchs|Red Wolves|Golden Eagles|Warhawks|Jackrabbits|Bison|Coyotes|Salukis|Penguins|Redbirds|Panthers|Bears|Grizzlies|Bobcats|Vandals|Hornets|Aggies|Wildcats|Eagles|Vikings|Bengals|Lions|Wildcats|Panthers|Spiders|Blue Hens|Tribe|Rams|Wildcats|Hawks|Black Bears|Fighting Camels|Tigers|Pirates|Seawolves|Bulldogs|Aggies|Crimson|Bulldogs|Tigers|Quakers|Big Red|Bears|Bears|Paladins|Bears|Mocs|Catamounts|Bulldogs|Terriers|Buccaneers|Keydets|Bulldogs|Colonels|Cardinals|Cardinals|Lions|Cowboys|Demons|Lions|Lions|Rattlers|Tigers|Hornets|Bulldogs|Braves|Tigers|Panthers|Jaguars|Leopards|Crusaders|Raiders|Mountain Hawks|Bison|Hoyas|Bulldogs|Wildcats|Toreros|Bulldogs|Crusaders|Red Foxes|Blue Hose|Colonels|Eagles|Flyers|Tommies|Dukes|Colonials|Blue Devils|Chanticleers|Seahawks|Red Flash|Lakers|Skyhawks|Skyhawks|Colonels|Governors|Wildcats|Trailblazers|Wolves|Lions|Eagles|Bison|Bulldogs|Bears|Hornets|Spartans)$/,
			"",
		);
		map.set(normalize(withoutMascot), colors);
	}
	return map;
};

const lookupKeysForTeam = (team) => {
	const keys = new Set();
	const add = (value) => {
		if (value) {
			keys.add(normalize(value));
		}
	};

	add(team.region);
	add(`${team.region} ${team.name}`);
	if (regionLookupKeys[team.region]) {
		for (const alias of regionLookupKeys[team.region]) {
			add(alias);
			add(`${alias} ${team.name}`);
		}
	}
	for (const [alias, region] of Object.entries(COLLEGE_SCHOOL_NAME_ALIASES)) {
		if (region === team.region) {
			add(alias);
			add(`${alias} ${team.name}`);
		}
	}

	return [...keys];
};

const parseTeamColorsJson = (json) => {
	const map = new Map();
	for (const [name, colors] of Object.entries(json)) {
		const prim = normalizeHex(colors.primary);
		const sec = normalizeHex(colors.secondary);
		if (!prim || !sec) {
			continue;
		}
		const region = COLLEGE_SCHOOL_NAME_ALIASES[name] ?? name;
		map.set(normalize(name), { prim, sec });
		map.set(normalize(region), { prim, sec });
	}
	return map;
};

const parseExistingColorMap = (fileContent) => {
	const map = new Map();
	const re =
		/"([^"]+)": \["(#[A-Fa-f0-9]{6})", "(#[A-Fa-f0-9]{6})", "(#[A-Fa-f0-9]{6})"\]/g;
	let match;
	while ((match = re.exec(fileContent)) !== null) {
		map.set(match[1], [
			match[2].toUpperCase(),
			match[3].toUpperCase(),
			match[4].toUpperCase(),
		]);
	}
	return map;
};

const lookupColors = (team, teamColorsMap, existingMap, espnMap, glidejMap) => {
	const keys = lookupKeysForTeam(team);
	for (const key of keys) {
		const local = teamColorsMap.get(key);
		if (local) {
			return {
				source: "team_colors",
				colors: deriveTriple([local.prim, local.sec], true),
			};
		}
	}

	if (manualOverride[team.region]) {
		return { source: "manual", colors: manualOverride[team.region] };
	}

	const existing = existingMap.get(team.region);
	if (existing) {
		return { source: "existing", colors: existing };
	}
	for (const key of keys) {
		const espn = espnMap.get(key);
		if (espn) {
			return {
				source: "espn",
				colors: deriveTriple([espn.prim, espn.sec], true),
			};
		}
	}

	for (const key of keys) {
		const glidej = glidejMap.get(key);
		if (glidej) {
			return {
				source: "glidej",
				colors: deriveTriple(glidej),
			};
		}
	}

	if (manualColors[team.region]) {
		return { source: "manual", colors: manualColors[team.region] };
	}

	return undefined;
};

const writeOutput = (colorMap) => {
	let fileData = `// This file is auto-generated by tools/build_college_colors.cjs
// Do not edit directly unless modifying the generator.

export const COLLEGIATE_COLOR_MAP: Record<string, [string, string, string]> = {\n`;

	for (const [region, colors] of Object.entries(colorMap)) {
		fileData += `\t"${region}": ["${colors[0]}", "${colors[1]}", "${colors[2]}"],\n`;
	}

	fileData += "};\n";
	fs.writeFileSync(OUTPUT, fileData, "utf8");
};

const main = async () => {
	const fileContent = fs.readFileSync(COLLEGE_DEFAULT_DATA, "utf8");
	const teams = parseCollegeTeams(fileContent);
	console.log(`Found ${teams.length} ZenGM teams.`);

	const teamColorsMap = parseTeamColorsJson(
		JSON.parse(fs.readFileSync(TEAM_COLORS_JSON, "utf8")),
	);
	const existingMap = fs.existsSync(OUTPUT)
		? parseExistingColorMap(fs.readFileSync(OUTPUT, "utf8"))
		: new Map();

	let espnMap = new Map();
	let glidejMap = new Map();
	try {
		const [espnCsv, glidejJson] = await Promise.all([
			fetchText(ESPN_CSV_URL),
			fetchText(GLIDEJ_JSON_URL),
		]);
		espnMap = parseEspnCsv(espnCsv);
		glidejMap = parseGlidejJson(glidejJson);
	} catch (error) {
		console.warn("Remote color sources unavailable, using local fallbacks.");
		console.warn(error);
	}

	const colorMap = {};
	const unmatched = [];
	const sourceCounts = {
		team_colors: 0,
		manual: 0,
		existing: 0,
		espn: 0,
		glidej: 0,
	};

	for (const team of teams) {
		const result = lookupColors(
			team,
			teamColorsMap,
			existingMap,
			espnMap,
			glidejMap,
		);
		if (!result?.colors) {
			unmatched.push(team.region);
			continue;
		}
		colorMap[team.region] = result.colors;
		sourceCounts[result.source] += 1;
	}

	console.log("Sources:", sourceCounts);
	console.log(
		`Matched ${Object.keys(colorMap).length} / ${teams.length} teams.`,
	);

	if (unmatched.length > 0) {
		console.error("Unmatched teams:", unmatched);
		process.exit(1);
	}

	writeOutput(colorMap);
	console.log(`Successfully wrote ${OUTPUT}`);
};

main().catch((error) => {
	console.error(error);
	process.exit(1);
});
