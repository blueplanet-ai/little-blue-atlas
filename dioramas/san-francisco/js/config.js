// Shared geographic projection & Northeast San Francisco landmarks
// The point where x = 0 and z = 0. Every position in the model is measured from it, so it must never move.
export const CENTER = { lat: 37.7941, lon: -122.40675 };

const M_PER_DEG_LAT = 111320.0;
const M_PER_DEG_LON = 111320.0 * Math.cos((CENTER.lat * Math.PI) / 180);

// Edges of the slab in metres, the same as in data/terrain.json. The slab reaches further north and east
// than south and west, so its middle is not at x = 0, z = 0.
export const MAP = { minX: -1781.35, maxX: 2672.03, minZ: -2990.95, maxZ: 2081.7 };
MAP.width = MAP.maxX - MAP.minX;
MAP.depth = MAP.maxZ - MAP.minZ;
MAP.midX = (MAP.minX + MAP.maxX) / 2;
MAP.midZ = (MAP.minZ + MAP.maxZ) / 2;

/** Is this point on the slab, at least `margin` metres from its edge? */
export const inMap = (x, z, margin = 0) =>
  x >= MAP.minX + margin && x <= MAP.maxX - margin && z >= MAP.minZ + margin && z <= MAP.maxZ - margin;
export const clampX = (x, margin = 0) => Math.min(MAP.maxX - margin, Math.max(MAP.minX + margin, x));
export const clampZ = (z, margin = 0) => Math.min(MAP.maxZ - margin, Math.max(MAP.minZ + margin, z));

// Overview: the whole slab seen from over the Bay, the same angle as the pictures on the home page.
// controls.js sets the distance so the slab fits the window.
export const OVERVIEW = {
  target: [775, -20, -785],
  direction: [0.62, 0.52, -0.62],
};

export const DEFAULT_CAMERA = {
  target: OVERVIEW.target,
  position: [2900, 2410, -2900],
};

export function getRoadWidth(road) {
  const name = (road?.n || '').toLowerCase();
  if (name === 'the embarcadero' || name === 'market street') return 13.5;
  if (name === 'van ness avenue') return 12.2;
  if (name === 'columbus avenue') return 12.0;
  if (
    name === 'dr. carlton b. goodlett place' ||
    name === 'grove street' ||
    name === 'mcallister street' ||
    name === 'larkin street' ||
    name === 'polk street'
  ) return 9.6;
  return road?.t === 1 ? 11.2 : road?.t === 2 ? 8.2 : 5.4;
}

export function latLonToXZ(lat, lon) {
  return {
    x: (lon - CENTER.lon) * M_PER_DEG_LON,
    z: -(lat - CENTER.lat) * M_PER_DEG_LAT,
  };
}

// Pier 39's chamfered timber deck, measured from the pier's own centre and turned to its bearing.
// Shared by the model (landmarks.js / pier39.js) and the people walking on it (pedestrians.js).
export const PIER39_DECK = { bearing: 0.3009, baseY: 2.2, top: 1.05, halfWidth: 28, south: 136, north: -168 };

// Bay Bridge west span: where it leaves the city and where the slab edge cuts it, and the centre height of its two road decks.
// The line runs through the real towers and the centre anchorage
export const BAY_BRIDGE = { west: [37.78648, -122.39037], east: [37.79942, -122.37656], upperDeckY: 58, lowerDeckY: 48.5 };

export const LANDMARKS = [
  {
    id: 'ferry-building',
    name: 'Ferry Building',
    subtitle: 'Embarcadero Waterfront',
    lat: 37.7955,
    lon: -122.3937,
    labelHeight: 77,
    camOffset: [260, 145, 220],
    desc: 'Opened in 1898 at the foot of Market Street, its 75-meter clock tower came through both the 1906 and 1989 earthquakes. It is often compared to Seville’s Giralda.',
  },
  {
    id: 'salesforce-tower',
    name: 'Salesforce Tower',
    subtitle: 'Financial District · 326 m',
    lat: 37.7897,
    lon: -122.3969,
    labelHeight: 330,
    aimHeight: 200,
    camOffset: [430, 330, 390],
    desc: 'San Francisco’s tallest skyscraper at 326 meters (1,070 ft), tapering in a slender obelisk crowned by an illuminated LED media crown.',
  },
  {
    id: 'transamerica-pyramid',
    name: 'Transamerica Pyramid',
    subtitle: 'Financial District · 260 m',
    lat: 37.7952,
    lon: -122.4028,
    labelHeight: 264,
    aimHeight: 130,
    camOffset: [330, 330, -330],
    desc: 'Completed in 1972 by William Pereira, the 48-story pyramid is clad in crushed white quartz. Its east wing holds elevators and its west wing a stairwell and smoke tower. It remains San Francisco’s unmistakable skyline silhouette.',
  },
  {
    id: 'bay-bridge',
    name: 'Bay Bridge (West Span)',
    subtitle: 'Embarcadero & Rincon Hill',
    lat: 37.79317,
    lon: -122.38323,
    labelHeight: 155,
    aimHeight: 70,
    camOffset: [-190, 270, -960],
    desc: 'Twin suspension spans linking Rincon Hill to Yerba Buena Island, carrying double-deck traffic above the Bay with shimmering evening cable lights.',
  },
  {
    id: 'nob-hill',
    name: 'Nob Hill & Grace Cathedral',
    subtitle: '115 m Elevation',
    lat: 37.79188,
    lon: -122.41348,
    labelHeight: 58,
    camOffset: [260, 165, 220],
    desc: 'One of San Francisco’s original Seven Hills, crowned by French Gothic Grace Cathedral, Huntington Park, and the crossing of the Powell and California cable cars.',
  },
  {
    id: 'coit-tower',
    name: 'Coit Tower (Telegraph Hill)',
    subtitle: '84 m Hill + 64 m Tower',
    lat: 37.8024,
    lon: -122.4058,
    labelHeight: 79,
    camOffset: [250, 150, 230],
    desc: 'Art Deco concrete tower completed in 1933 atop Telegraph Hill with a bequest from Lillie Hitchcock Coit, who left the money to add to the beauty of the city she loved.',
  },
  {
    id: 'lombard-street',
    name: 'Lombard Street',
    subtitle: 'Russian Hill · 8 Hairpin Turns',
    lat: 37.8021,
    lon: -122.4187,
    labelHeight: 6,
    camOffset: [210, 135, -180],
    desc: 'Built in 1922 to tame Russian Hill’s 27% grade, this red-brick block winds through eight tight switchbacks framed by hydrangea gardens.',
  },
  {
    id: 'pier-39',
    name: "Pier 39 & Fisherman's Wharf",
    subtitle: 'Northern Waterfront',
    lat: 37.80979,
    lon: -122.41024,
    labelHeight: 22,
    camOffset: [280, 155, -260],
    desc: 'Historic fishing port and wooden piers jutting into San Francisco Bay, home to sea lions, ferries, and views toward Alcatraz and the Golden Gate.',
  },
  {
    id: 'union-square',
    name: 'Union Square',
    subtitle: 'Shopping & Holiday Hub',
    lat: 37.78793,
    lon: -122.40751,
    labelHeight: 34,
    camOffset: [160, 115, 150],
    desc: 'San Francisco’s grand terraced plaza centered on the 1903 Dewey Monument, framed by Macy’s, The Westin St. Francis, Neiman Marcus’s City of Paris rotunda, the former Saks Fifth Avenue, Tiffany & Co., and Apple Union Square.',
  },
  {
    id: 'city-hall',
    name: 'SF City Hall & Civic Center',
    subtitle: 'Beaux-Arts District · 93.8 m Dome',
    lat: 37.77919,
    lon: -122.41924,
    labelHeight: 97,
    camOffset: [255, 160, 215],
    desc: 'Arthur Brown Jr.’s 1915 Beaux-Arts City Hall crowned by a gilded ribbed dome taller than the U.S. Capitol, framed by the War Memorial Opera House, Veterans Building, Davies Symphony Hall, Bill Graham Civic Auditorium, Asian Art Museum, and SF Main Library.',
  },
  {
    id: 'ghirardelli-square',
    name: 'Ghirardelli Square & Aquatic Park',
    subtitle: '1893 Red-Brick Chocolate Factory',
    lat: 37.80587,
    lon: -122.42290,
    labelHeight: 38,
    camOffset: [165, 110, -175],
    desc: 'Historic 19th-century red-brick chocolate factory crowned by its 1916 French Chateau clock tower and 152-foot illuminated GHIRARDELLI marquee overlooking Aquatic Park and Hyde Street Pier.',
  },
  {
    id: 'oracle-park',
    name: 'Oracle Park',
    subtitle: 'Home of the Giants · McCovey Cove',
    lat: 37.77838,
    lon: -122.38938,
    labelHeight: 54,
    aimHeight: 10,
    camOffset: [215, 190, 215],
    desc: 'The Giants’ ballpark opened in 2000 as Pacific Bell Park. Home runs over its brick right-field wall can splash into McCovey Cove, and a giant glove and an 80-foot soda bottle stand behind left field.',
  },
];

// Zoom-aware secondary 3D building labels (clickable, kept out of the 12 bottom-bar pills)
export const DISTRICT_LABELS = [
  {
    id: 'macys-union-square',
    name: "Macy's Union Square",
    lat: 37.78702,
    lon: -122.40719,
    labelHeight: 49,
    camOffset: [110, 70, -110],
    maxDist: 650,
  },
  {
    id: 'westin-st-francis',
    name: 'The Westin St. Francis',
    lat: 37.78775,
    lon: -122.40898,
    labelHeight: 118,
    camOffset: [145, 85, 85],
    maxDist: 650,
  },
  {
    id: 'neiman-marcus',
    name: 'Neiman Marcus · City of Paris',
    lat: 37.78737,
    lon: -122.40592,
    labelHeight: 33,
    camOffset: [-95, 58, -95],
    maxDist: 650,
  },
  {
    id: 'saks-fifth-ave',
    name: 'Former Saks Fifth Avenue',
    lat: 37.78862,
    lon: -122.40811,
    labelHeight: 32,
    camOffset: [80, 52, 95],
    maxDist: 650,
  },
  {
    id: 'tiffany-co',
    name: 'Tiffany & Co.',
    lat: 37.78867,
    lon: -122.40770,
    labelHeight: 47,
    camOffset: [70, 58, 95],
    maxDist: 650,
  },
  {
    id: 'apple-union-square',
    name: 'Apple Union Square',
    lat: 37.78867,
    lon: -122.40716,
    labelHeight: 20,
    camOffset: [-70, 42, 85],
    maxDist: 650,
  },
  {
    id: 'beacon-grand',
    name: 'Beacon Grand (Sir Francis Drake)',
    lat: 37.78898,
    lon: -122.40827,
    labelHeight: 68,
    camOffset: [110, 72, 105],
    maxDist: 650,
  },
  {
    id: 'grand-hyatt-sf',
    name: 'Grand Hyatt San Francisco',
    lat: 37.78912,
    lon: -122.40724,
    labelHeight: 98,
    camOffset: [-110, 88, 120],
    maxDist: 650,
  },
  {
    id: 'fairmont-sf',
    name: 'The Fairmont San Francisco',
    lat: 37.79240,
    lon: -122.41012,
    labelHeight: 88,
    camOffset: [145, 90, 125],
    maxDist: 780,
  },
  {
    id: 'war-memorial-opera',
    name: 'War Memorial Opera House',
    lat: 37.77851,
    lon: -122.42093,
    labelHeight: 50,
    camOffset: [120, 72, 110],
    maxDist: 780,
  },
  {
    id: 'veterans-herbst',
    name: 'Veterans Bldg · Herbst Theatre',
    lat: 37.77948,
    lon: -122.42103,
    labelHeight: 34,
    camOffset: [110, 68, -95],
    maxDist: 780,
  },
  {
    id: 'davies-symphony',
    name: 'Davies Symphony Hall',
    lat: 37.77750,
    lon: -122.42062,
    labelHeight: 46,
    camOffset: [120, 62, -95],
    maxDist: 780,
  },
  {
    id: 'bill-graham',
    name: 'Bill Graham Civic Auditorium',
    lat: 37.77794,
    lon: -122.41733,
    labelHeight: 41,
    camOffset: [95, 78, -130],
    maxDist: 780,
  },
  {
    id: 'asian-art-museum',
    name: 'Asian Art Museum',
    lat: 37.78015,
    lon: -122.41600,
    labelHeight: 30,
    camOffset: [-110, 72, 95],
    maxDist: 780,
  },
  {
    id: 'sf-main-library',
    name: 'SF Main Library',
    lat: 37.77902,
    lon: -122.41577,
    labelHeight: 36,
    camOffset: [-110, 72, 95],
    maxDist: 780,
  },
  {
    id: 'earl-warren',
    name: 'CA Supreme Court (Earl Warren)',
    lat: 37.78059,
    lon: -122.41783,
    labelHeight: 30,
    camOffset: [55, 68, 120],
    maxDist: 780,
  },
  {
    id: '555-california',
    name: '555 California Street',
    lat: 37.79209,
    lon: -122.40378,
    labelHeight: 238,
    camOffset: [210, 180, -210],
    maxDist: 820,
  },
  {
    id: '181-fremont',
    name: '181 Fremont Tower',
    lat: 37.78979,
    lon: -122.39536,
    labelHeight: 256,
    camOffset: [195, 185, 195],
    maxDist: 820,
  },
  {
    id: '101-california',
    name: '101 California',
    lat: 37.79286,
    lon: -122.39787,
    labelHeight: 196,
    camOffset: [-190, 165, -195],
    maxDist: 820,
  },
];

// Powell-Hyde cable car turntables. The streets between them come from the map data
export const CABLE_CAR_TERMINALS = {
  powell: [37.7849, -122.4078], // Powell & Market
  hyde: [37.8067, -122.4206], // Hyde & Beach
};

// Verified open-water Bay Ferry loop (35+ m clear of every pier, building, and shoreline)
export const FERRY_WAYPOINTS = [
  [37.79616, -122.39059],
  [37.80012, -122.38945],
  [37.80461, -122.39081],
  [37.80820, -122.39627],
  [37.80982, -122.40229],
  [37.81000, -122.39923],
  [37.80856, -122.39059],
  [37.80281, -122.38786],
  [37.79652, -122.38820],
];

export const SEASONS = {
  spring: {
    name: 'Spring',
    fogDensity: 0.00014,
    bgDay: 0xdce5e2,
    parkColor: 0x6ba654,
    treePalette: [0x589b44, 0x6db04d, 0x3d7d43, 0x7cb856, 0xeca0ba],
    sunIntensityMul: 1.05,
    karlOpacity: 0.0,
    rainIntensity: 0.0,
  },
  fog: {
    name: 'Karl Fog',
    fogDensity: 0.00046,
    bgDay: 0xd8e0e6,
    parkColor: 0x5c8b58,
    treePalette: [0x4c7c48, 0x5c8b52, 0x356442, 0x6b945c, 0xd8a8b8],
    sunIntensityMul: 0.72,
    karlOpacity: 0.55,
    rainIntensity: 0.0,
  },
  golden: {
    name: 'Golden',
    fogDensity: 0.00017,
    bgDay: 0xebd8c3,
    parkColor: 0x869a4a,
    treePalette: [0x6e9140, 0xd8963a, 0xc76632, 0xe2b646, 0xb84a2d],
    sunIntensityMul: 1.15,
    karlOpacity: 0.08,
    rainIntensity: 0.0,
  },
  winter: {
    name: 'Winter',
    fogDensity: 0.00032,
    bgDay: 0xbac6d1,
    parkColor: 0x4b7752,
    treePalette: [0x3d6d46, 0x4b7b52, 0x2d543c, 0x5d825e, 0x8ea396],
    sunIntensityMul: 0.65,
    karlOpacity: 0.2,
    rainIntensity: 1.0,
  },
};

// `view` is where the camera goes when the season is picked (`width`: meters that must fit across a phone). Everyday has none and goes back to the overview
export const APPEARANCES = {
  normal: {
    name: 'SF Day',
    defaultHour: 14.5,
    fogDensity: 0.00012,
    parkColor: 0x6ba654,
    treePalette: [0x589b44, 0x6db04d, 0x3d7d43, 0x7cb856, 0xeca0ba],
    sunIntensityMul: 1.05,
    karlOpacity: 0.0,
    rainIntensity: 0.0,
    snowIntensity: 0.0,
    fireworks: false,
    sky: {
      zenith: 0x3d82c8,
      horizon: 0xc8dfee,
      nadir: 0xbcd3e2,
      cloudLight: 0xfbfdff,
      cloudShadow: 0xcfdce8,
      cumulus: 0xfffdf8,
      cumulusOpacity: 0.72,
      cloudDensity: 0.42,
      hemiSky: 0xf2f8ff,
      sunWarmBias: 0.0,
      twilightFloor: 0.0,
    },
    landmarkLights: {
      crownA: 0x52adff,
      crownB: 0xff8f52,
      bridgeA: 0xc2e0ff,
      bridgeB: 0xfff8eb,
      uplightHex: 0xffd28c,
      uplightGain: 1.0,
      starColor: 0xfff8e6,
      patternMode: 0,
    },
    cityHallColors: {
      dome: 0xffe4b8,
      drum: 0xfff0d4,
      facade: 0xffdfb0,
    },
    ferryTower: {
      belfry: 0xffe4b0,
      dome: 0x4b9987,
      signBg: 'default',
    },
    pyramidSpire: {
      low: 0xffe4b8,
      mid: 0xfff3d9,
      high: 0xffffff,
      beaconColor: 0xfffaf0,
      beaconScale: 20,
      beamOpacity: 0.0,
      mode: 0,
    },
  },
  lunar: {
    name: 'Lunar NY',
    defaultHour: 18.75,
    view: { target: [84, 40, 223], position: [96, 72, 328] }, // Lanterns over Grant Avenue
    fogDensity: 0.00015,
    parkColor: 0x5c8b4e,
    treePalette: [0x4c8542, 0x5c9649, 0x346438, 0xd8463e, 0xf2b844],
    sunIntensityMul: 1.0,
    karlOpacity: 0.04,
    rainIntensity: 0.0,
    snowIntensity: 0.0,
    fireworks: false,
    sky: {
      zenith: 0x261d3f,
      horizon: 0xc8644e,
      nadir: 0x623438,
      cloudLight: 0xffb88c,
      cloudShadow: 0x683238,
      cumulus: 0xff9e78,
      cumulusOpacity: 0.62,
      cloudDensity: 0.40,
      hemiSky: 0xffd0b0,
      sunWarmBias: 0.35,
      twilightFloor: 0.45,
    },
    landmarkLights: {
      crownA: 0xe62b26,
      crownB: 0xffc83b,
      bridgeA: 0xff3b30,
      bridgeB: 0xffd252,
      uplightHex: 0xff884d,
      uplightGain: 1.75,
      starColor: 0xffe296,
      patternMode: 5,
    },
    cityHallColors: {
      dome: 0xffc436,
      drum: 0xffe28a,
      facade: 0xe02826,
    },
    ferryTower: {
      belfry: 0xe02b26,
      dome: 0xf2b830,
      signBg: 'christmas',
    },
    pyramidSpire: {
      low: 0xbe0c12,
      mid: 0xe01f1b,
      high: 0xf8c208,
      beaconColor: 0xfff5cc,
      beaconScale: 52,
      beamOpacity: 0.30,
      mode: 5,
    },
  },
  pride: {
    name: 'Pride',
    note: "San Francisco's Pride parade fills Market Street on the last Sunday of June. The rainbow flag was first flown at the city's 1978 parade; Gilbert Baker designed it.",
    defaultHour: 11.0,
    view: { target: [-20, 26, 1028], position: [105, 84, 903] }, // The parade on Market Street
    fogDensity: 0.00011,
    parkColor: 0x62a34c,
    treePalette: [0x4f943e, 0x64aa48, 0x38783c, 0x74b550, 0x569c46],
    sunIntensityMul: 1.08,
    karlOpacity: 0.0,
    rainIntensity: 0.0,
    snowIntensity: 0.0,
    fireworks: false,
    sky: {
      zenith: 0x337bc4,
      horizon: 0xc2ddf0,
      nadir: 0xb6d0e2,
      cloudLight: 0xffffff,
      cloudShadow: 0xd0dfec,
      cumulus: 0xfffefb,
      cumulusOpacity: 0.52,
      cloudDensity: 0.28,
      hemiSky: 0xf4f9ff,
      sunWarmBias: 0.0,
      twilightFloor: 0.0,
    },
    landmarkLights: {
      crownA: 0xe40303,
      crownB: 0x750787,
      bridgeA: 0xff3b30,
      bridgeB: 0x3b82f6,
      uplightHex: 0xffdfb0,
      uplightGain: 1.35,
      starColor: 0xfff8f0,
      patternMode: 1,
    },
    cityHallColors: {
      dome: 0x7b2cbf,
      drum: 0xffe042,
      facade: 0xe40303,
    },
    ferryTower: {
      belfry: 0xff9828,
      dome: 0x4b9987,
      signBg: 'default',
    },
    pyramidSpire: {
      low: 0x750787,
      mid: 0x008026,
      high: 0xe40303,
      beaconColor: 0xffffff,
      beaconScale: 44,
      beamOpacity: 0.22,
      mode: 1,
    },
  },
  july4: {
    name: 'July 4',
    defaultHour: 21.25,
    view: { target: [-560, 150, -1880], position: [-140, 161, -980], width: 1050 }, // Fireworks over the bay
    fogDensity: 0.00012,
    parkColor: 0x548b48,
    treePalette: [0x4c8a42, 0x5ea04c, 0x386d3e, 0x6ba852, 0xe8a0b2],
    sunIntensityMul: 1.0,
    karlOpacity: 0.0,
    rainIntensity: 0.0,
    snowIntensity: 0.0,
    fireworks: true,
    sky: {
      zenith: 0x101c38,
      horizon: 0x263e64,
      nadir: 0x16243d,
      cloudLight: 0x526b8f,
      cloudShadow: 0x202d45,
      cumulus: 0x384d70,
      cumulusOpacity: 0.45,
      cloudDensity: 0.32,
      hemiSky: 0x9ab4da,
      sunWarmBias: 0.0,
      twilightFloor: 0.0,
    },
    landmarkLights: {
      crownA: 0xef3340,
      crownB: 0x2870ff,
      bridgeA: 0xef3340,
      bridgeB: 0x3880ff,
      uplightHex: 0xdbe8ff,
      uplightGain: 1.65,
      starColor: 0xcfe8ff,
      patternMode: 2,
    },
    cityHallColors: {
      dome: 0x2f6ff5,
      drum: 0xf4f7ff,
      facade: 0xe6353a,
    },
    ferryTower: {
      belfry: 0x3b7fff,
      dome: 0xd93838,
      signBg: 'default',
    },
    pyramidSpire: {
      low: 0x1b52e0,
      mid: 0xf4f8ff,
      high: 0xe62430,
      beaconColor: 0xffffff,
      beaconScale: 56,
      beamOpacity: 0.36,
      mode: 2,
    },
  },
  fleetweek: {
    name: 'Fleet Week',
    note: "Every October, Navy ships sail into the bay and jets perform above it. Mayor Dianne Feinstein started San Francisco's Fleet Week in 1981.",
    defaultHour: 14.0,
    view: { target: [230, 71, -1720], position: [790, 191, -960] }, // The visiting ship at Pier 27, the ship parade and the jets
    fogDensity: 0.00010,
    parkColor: 0x869a4a,
    treePalette: [0x5d8c42, 0x769a44, 0x45753e, 0x8ea246, 0xc29e44],
    sunIntensityMul: 1.14,
    karlOpacity: 0.0,
    rainIntensity: 0.0,
    snowIntensity: 0.0,
    fireworks: false,
    sky: {
      zenith: 0x2a6ec2,
      horizon: 0xc2ddf0,
      nadir: 0xb6d0e2,
      cloudLight: 0xfffaf0,
      cloudShadow: 0xc8d8e8,
      cumulus: 0xfff9ee,
      cumulusOpacity: 0.42,
      cloudDensity: 0.22,
      hemiSky: 0xf6f6ec,
      sunWarmBias: 0.16,
      twilightFloor: 0.0,
    },
    landmarkLights: {
      crownA: 0x153480,
      crownB: 0xf2c037,
      bridgeA: 0x2458c8,
      bridgeB: 0xffd250,
      uplightHex: 0xffe4a8,
      uplightGain: 1.45,
      starColor: 0xfff5d6,
      patternMode: 3,
    },
    cityHallColors: {
      dome: 0x1a3fa8,
      drum: 0xf4f8ff,
      facade: 0xf2bf38,
    },
    ferryTower: {
      belfry: 0xffd258,
      dome: 0x1d489e,
      signBg: 'default',
    },
    pyramidSpire: {
      low: 0x102e78,
      mid: 0xf5f8ff,
      high: 0xf5be26,
      beaconColor: 0xfff6d8,
      beaconScale: 46,
      beamOpacity: 0.24,
      mode: 3,
    },
  },
  christmas: {
    name: 'Christmas',
    defaultHour: 20.5,
    view: { target: [-307, 21, -1747], position: [-212, 78, -1532] }, // The tree at Pier 39
    fogDensity: 0.00018,
    parkColor: 0x416e48,
    treePalette: [0x2d5e3b, 0x3b6f47, 0x244c32, 0x4b7b52, 0x35643c],
    sunIntensityMul: 0.88,
    karlOpacity: 0.08,
    rainIntensity: 0.45,
    snowIntensity: 0.0,
    fireworks: false,
    sky: {
      zenith: 0x0b152a,
      horizon: 0x1e304f,
      nadir: 0x101c33,
      cloudLight: 0x465c7a,
      cloudShadow: 0x1c283d,
      cumulus: 0x334766,
      cumulusOpacity: 0.56,
      cloudDensity: 0.52,
      hemiSky: 0x9fb8d8,
      sunWarmBias: 0.08,
      twilightFloor: 0.0,
    },
    landmarkLights: {
      crownA: 0x22d3ee,
      crownB: 0x22c55e,
      bridgeA: 0xef2630,
      bridgeB: 0x14e05a,
      uplightHex: 0xffe2a8,
      uplightGain: 1.65,
      starColor: 0xbde4ff,
      patternMode: 4,
    },
    cityHallColors: {
      dome: 0x22a858,
      drum: 0xfff0c8,
      facade: 0xe03238,
    },
    ferryTower: {
      belfry: 0xd9262e,
      dome: 0x1e9e4c,
      signBg: 'christmas',
    },
    pyramidSpire: {
      low: 0x0fa844,
      mid: 0xf5be12,
      high: 0xd91c24,
      beaconColor: 0xfffdf5,
      beaconScale: 58,
      beamOpacity: 0.38,
      mode: 4,
    },
  },
};
