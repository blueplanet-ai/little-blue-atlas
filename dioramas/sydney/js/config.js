// Shared geographic projection, Sydney Harbour landmarks, dual Aboriginal names, and themes
export const BBOX = {
  south: -33.8745,
  north: -33.8440,
  west: 151.1960,
  east: 151.2290,
};

export const CENTER = {
  lat: (BBOX.south + BBOX.north) / 2, // -33.85925
  lon: (BBOX.west + BBOX.east) / 2,   // 151.2125
};

export const TIME_ZONE = 'Australia/Sydney';
export const DEFAULT_HOUR = 14.5;
export const WATER_LEVEL = 0.65;

const M_PER_DEG_LAT = 111320.0;
const M_PER_DEG_LON = 111320.0 * Math.cos((CENTER.lat * Math.PI) / 180);

export const WORLD_WIDTH = (BBOX.east - BBOX.west) * M_PER_DEG_LON; // ~3050.6 m
export const WORLD_DEPTH = (BBOX.north - BBOX.south) * M_PER_DEG_LAT; // ~3395.3 m

// Opening view from the northeast over the harbour: Opera House near the front,
// Harbour Bridge to its right (west-northwest), CBD towers rising behind (south).
export const OVERVIEW = {
  target: [-100, 10, 160],
  direction: [0.58, 0.44, -0.68],
};

export const DEFAULT_CAMERA = {
  target: OVERVIEW.target,
  position: [2280, 1780, -2520],
};

const LANE = 3.3;
/** Motorways and their ramps: no pavements, crossings or street lamps in the roadway. */
export const isMotorway = (road) => road?.t === 1 && !/street|road|crescent|place|avenue/i.test((road.n || '').replace(/street (on|off)ramp/i, ''));

/** How a carriageway is divided: offsets of the broken and the solid lines, right of the way it was mapped. */
export function laneLayout(road) {
  if (!road.lanes) {
    const width = getRoadWidth(road);
    const room = Math.max(1, Math.floor((width - 0.4) / 2.75));
    const count = road.t === 1 ? road.ln || 2 : Math.min(room, road.ln || (road.ow && width < 6 ? 1 : 2));
    const lane = road.t === 1 ? LANE : Math.min(LANE, (width - 0.5) / count);
    const half = (count * lane) / 2;
    const dashes = [];
    const solids = isMotorway(road) ? [-half, half] : [];
    for (let k = 1; k < count; k++) {
      const off = k * lane - half;
      if (!road.ow && count >= 4 && Math.abs(off) < 0.1) solids.push(-0.16, 0.16);
      else dashes.push(off);
    }
    road.lanes = { count, lane, half, dashes, solids };
  }
  return road.lanes;
}

/** How much narrower than usual each side of a road is, `at` metres along its `total` length: it eases into the road it meets. */
export function taperAt(road, at, total) {
  if (!road.taper) return 0;
  const [a, b] = road.taper;
  const ease = (gap, d) => (gap ? gap * Math.max(0, 1 - d / Math.min(total * (a && b ? 0.5 : 0.9), 8 + gap * 9)) : 0);
  return ease(a, at) + ease(b, total - at);
}

export function getRoadWidth(road) {
  if (road?.w) return road.w;
  const name = (road?.n || '').toLowerCase();
  if (name.includes('pyrmont bridge')) return 6.8;
  if (road?.t === 1) return (road.ln || 2) * LANE + (road.b ? 1.1 : 2.4);
  if (
    name.includes('george street') ||
    name.includes('pitt street') ||
    name.includes('castlereagh street') ||
    name.includes('elizabeth street') ||
    name.includes('macquarie street') ||
    name.includes('york street') ||
    name.includes('park street') ||
    name.includes('bridge street')
  ) return road?.t <= 2 ? 11.4 : 9.0;
  if (road?.t === 4) return road?.b ? 4.0 : 4.8;
  return road?.t === 2 ? 7.8 : 5.4;
}

export function latLonToXZ(lat, lon) {
  return {
    x: (lon - CENTER.lon) * M_PER_DEG_LON,
    z: -(lat - CENTER.lat) * M_PER_DEG_LAT,
  };
}

// 11 Sydney Harbour landmarks in the bottom quick-jump bar (facts verified against published sources)
export const LANDMARKS = [
  {
    id: 'opera-house',
    name: 'Sydney Opera House',
    subtitle: 'Bennelong Point / Dubbagullee · 1973',
    lat: -33.85712,
    lon: 151.21516,
    labelHeight: 74,
    aimHeight: 26,
    camOffset: [215, 115, -210],
    desc: 'Designed by Jørn Utzon and opened in 1973 on Bennelong Point / Dubbagullee. Standing 183 m long and 120 m wide on a broad granite podium, every white-and-cream tiled shell is cut from a sphere of radius 75.2 m, rising to 67 m above the harbour.',
  },
  {
    id: 'harbour-bridge',
    name: 'Sydney Harbour Bridge',
    subtitle: '503 m arch · 134 m summit',
    lat: -33.85230,
    lon: 151.21080,
    labelHeight: 142,
    aimHeight: 68,
    camOffset: [420, 210, -290],
    desc: 'Engineered by John Bradfield and opened in 1932. Its 503 m steel through-arch rises 134 m above the water with 49 m clearance below the 49 m-wide deck; four 89 m granite pylons flank the bearings without holding up the arch. The Patyegarang northern cycleway ramp opened in January 2026.',
  },
  {
    id: 'circular-quay',
    name: 'Circular Quay',
    subtitle: 'Sydney Cove / Warrane',
    lat: -33.86150,
    lon: 151.21080,
    labelHeight: 42,
    aimHeight: 16,
    camOffset: [160, 120, -240],
    desc: 'Sydney’s main ferry hub on Sydney Cove / Warrane, where Wharves 2 to 6 meet the elevated Circular Quay railway station stacked beneath the Cahill Expressway and facing the 1845 Customs House.',
  },
  {
    id: 'the-rocks',
    name: 'The Rocks',
    subtitle: 'Campbell’s Stores & OPT',
    lat: -33.85820,
    lon: 151.20900,
    labelHeight: 36,
    aimHeight: 14,
    camOffset: [195, 95, -140],
    desc: 'Historic sandstone precinct along the western edge of Sydney Cove / Warrane, featuring the 1850s gabled Campbell’s Stores, the Overseas Passenger Terminal cruise wharf, and heritage brick and sandstone terraces.',
  },
  {
    id: 'luna-park',
    name: 'Luna Park',
    subtitle: 'Milsons Point · 1935',
    lat: -33.84770,
    lon: 151.20980,
    labelHeight: 46,
    aimHeight: 18,
    camOffset: [-155, 85, 130],
    desc: 'Opened on the northern harbour shore in 1935 beside the Harbour Bridge’s northern pylons, anchored by its waterfront boardwalk, Art Deco entrance towers, fairground pavilions and Ferris wheel.',
  },
  {
    id: 'barangaroo',
    name: 'Barangaroo',
    subtitle: 'Headland Park & Crown Sydney',
    lat: -33.86213,
    lon: 151.20109,
    labelHeight: 278,
    aimHeight: 166,
    camOffset: [-405, 300, -370],
    desc: 'Former container wharf reshaped into the terraced Hawkesbury sandstone headland of Barangaroo Reserve and the 271 m twisting three-petal Crown Sydney tower designed by Wilkinson Eyre (2020).',
  },
  {
    id: 'sydney-tower',
    name: 'Sydney Tower',
    subtitle: 'Market Street · 309 m',
    lat: -33.87049,
    lon: 151.20895,
    labelHeight: 318,
    aimHeight: 188,
    camOffset: [455, 315, -455],
    desc: 'Opened in 1981, Sydney’s tallest structure climbs 309 m to its spire tip. A golden faceted observation turret (250–268 m) is stabilised by 56 criss-crossing hyperboloid steel cables.',
  },
  {
    id: 'qvb',
    name: 'Queen Victoria Building',
    subtitle: 'George Street · 1898',
    lat: -33.87180,
    lon: 151.20670,
    labelHeight: 68,
    aimHeight: 28,
    camOffset: [-45, 92, -170],
    desc: 'Romanesque Revival sandstone arcade designed by George McRae and opened in 1898, spanning 190 × 30 m along George Street under a 19 m-diameter, 60 m-high central copper dome and 20 smaller domes.',
  },
  {
    id: 'st-marys',
    name: 'St Mary’s Cathedral',
    subtitle: 'Hyde Park · 74.6 m spires',
    lat: -33.87120,
    lon: 151.21330,
    labelHeight: 82,
    aimHeight: 34,
    camOffset: [165, 115, 165],
    desc: 'Golden sandstone Gothic Revival cathedral designed by William Wardell and begun in 1868. Oriented north–south, it runs 107 m long with twin 74.6 m spires added to its southern facade in 2000.',
  },
  {
    id: 'botanic-garden',
    name: 'Royal Botanic Garden',
    subtitle: 'Farm Cove / Wahganmuggalee',
    lat: -33.86400,
    lon: 151.21690,
    labelHeight: 36,
    aimHeight: 14,
    camOffset: [240, 145, -230],
    desc: 'Established in 1816 around the curved sandstone sea wall of Farm Cove / Wahganmuggalee, pairing formal lawns, palms and giant figs with the Gothic Revival Government House completed in 1845.',
  },
  {
    id: 'fort-denison',
    name: 'Fort Denison / Muddawahnyuh',
    subtitle: 'Martello Tower · 1857',
    lat: -33.85490,
    lon: 151.22550,
    labelHeight: 34,
    aimHeight: 12,
    camOffset: [145, 78, -135],
    desc: 'Harbour island fortification completed in 1857 around a round sandstone Martello tower with a 1913 navigation beacon on top and a tide gauge operating since 1857. Official dual name Fort Denison / Muddawahnyuh.',
  },
];

// Zoom-aware secondary 3D labels (exact official NSW dual spellings where gazetted)
export const DISTRICT_LABELS = [
  { id: 'mca', name: 'Museum of Contemporary Art', lat: -33.85995, lon: 151.20900, labelHeight: 32, camOffset: [130, 80, -110], maxDist: 950 },
  { id: 'observatory', name: 'Sydney Observatory', lat: -33.85955, lon: 151.20465, labelHeight: 62, camOffset: [-120, 88, -125], maxDist: 1000 },
  { id: 'walsh-bay', name: 'Walsh Bay wharves', lat: -33.85550, lon: 151.20590, labelHeight: 22, camOffset: [-140, 110, -170], maxDist: 1050 },
  { id: 'agnsw', name: 'Art Gallery of New South Wales', lat: -33.86880, lon: 151.21740, labelHeight: 36, camOffset: [150, 95, -135], maxDist: 1050 },
  { id: 'mrs-macquaries', name: 'Mrs Macquaries Point / Yurong', lat: -33.85970, lon: 151.22250, labelHeight: 20, camOffset: [170, 95, -165], maxDist: 1150 },
  { id: 'martin-place', name: 'Martin Place', lat: -33.86780, lon: 151.20930, labelHeight: 42, camOffset: [145, 115, -135], maxDist: 950 },
  { id: 'town-hall', name: 'Sydney Town Hall', lat: -33.87320, lon: 151.20610, labelHeight: 58, camOffset: [150, 105, 130], maxDist: 980 },
  { id: 'darling-harbour', name: 'Darling Harbour / Tumbalong', lat: -33.87050, lon: 151.20080, labelHeight: 24, camOffset: [-190, 135, -190], maxDist: 1200 },
  { id: 'milsons-point', name: 'Milsons Point', lat: -33.84680, lon: 151.21160, labelHeight: 52, camOffset: [170, 110, -155], maxDist: 1150 },
  { id: 'kirribilli', name: 'Kirribilli', lat: -33.84840, lon: 151.21650, labelHeight: 34, camOffset: [190, 115, -165], maxDist: 1200 },
];

// Four evergreen southern-hemisphere themes (December is summer: zero snow, zero bare trees)
export const APPEARANCES = {
  normal: {
    name: 'Everyday',
    defaultHour: 14.5,
    view: null,
    fogDensity: 0.00009,
    parkColor: 0x5d964b,
    treePalette: [0x3d6e3a, 0x5c7c58, 0x4b7f40, 0x678a62, 0x496d49],
    sunIntensityMul: 1.08,
    mistOpacity: 0.0,
    snowIntensity: 0.0,
    leavesIntensity: 0.0,
    fireworks: false,
    sky: {
      zenith: 0x2e76c4,
      horizon: 0xc2dced,
      nadir: 0xb4cfe0,
      cloudLight: 0xfcfdff,
      cloudShadow: 0xc9d9e8,
      cumulus: 0xfffef9,
      cumulusOpacity: 0.68,
      cloudDensity: 0.34,
      hemiSky: 0xf0f7ff,
      sunWarmBias: 0.0,
      twilightFloor: 0.0,
    },
    landmarkLights: {
      uplightHex: 0xffd28c,
      uplightGain: 1.0,
      patternMode: 0,
    },
  },
  vivid: {
    name: 'Winter lights',
    note: 'Late May to mid June: colour patterns and projections illuminate the Opera House shells, the Harbour Bridge, Circular Quay, Customs House and the Museum of Contemporary Art after dark — inspired by Sydney’s annual Vivid Sydney festival.',
    defaultHour: 20.5,
    view: { target: [-60, 40, -430], position: [830, 330, -1010], width: 1100 },
    fogDensity: 0.00011,
    parkColor: 0x4c8040,
    treePalette: [0x356235, 0x506e4d, 0x426f39, 0x597954, 0x3f613f],
    sunIntensityMul: 0.96,
    mistOpacity: 0.0,
    snowIntensity: 0.0,
    leavesIntensity: 0.0,
    fireworks: false,
    sky: {
      zenith: 0x1d4e8c,
      horizon: 0x9ec0de,
      nadir: 0x8ea9c4,
      cloudLight: 0xdfeafa,
      cloudShadow: 0x8ca2bd,
      cumulus: 0xcedff0,
      cumulusOpacity: 0.56,
      cloudDensity: 0.36,
      hemiSky: 0xd0e4ff,
      sunWarmBias: 0.08,
      twilightFloor: 0.0,
    },
    landmarkLights: {
      uplightHex: 0x8ec8ff,
      uplightGain: 1.55,
      patternMode: 1,
    },
  },
  boxingday: {
    name: 'Boxing Day sails',
    note: '26 December, 1 pm: bright midsummer sun for the start of the Sydney to Hobart Yacht Race, with tall white sails and spectator boats filling the harbour.',
    defaultHour: 13.0,
    view: { target: [390, 14, -520], position: [1120, 240, -1040] },
    fogDensity: 0.00007,
    parkColor: 0x629e4c,
    treePalette: [0x3c7138, 0x5c8057, 0x4e8641, 0x678f60, 0x497249],
    sunIntensityMul: 1.16,
    mistOpacity: 0.0,
    snowIntensity: 0.0,
    leavesIntensity: 0.0,
    fireworks: false,
    sky: {
      zenith: 0x2472cc,
      horizon: 0xbde0f2,
      nadir: 0xb0d4e8,
      cloudLight: 0xffffff,
      cloudShadow: 0xc2d8ea,
      cumulus: 0xffffff,
      cumulusOpacity: 0.55,
      cloudDensity: 0.24,
      hemiSky: 0xf4faff,
      sunWarmBias: 0.0,
      twilightFloor: 0.0,
    },
    landmarkLights: {
      uplightHex: 0xffd28c,
      uplightGain: 1.0,
      patternMode: 0,
    },
  },
  nye: {
    name: 'New Year’s Eve',
    note: '31 December, 9 pm: warm summer night over Sydney Harbour as fireworks burst from the Harbour Bridge arch, deck and barges while boats gather below.',
    defaultHour: 21.0,
    view: { target: [-65, 95, -620], position: [920, 320, -1240], width: 950 },
    fogDensity: 0.00010,
    parkColor: 0x578e46,
    treePalette: [0x396a36, 0x547550, 0x46793c, 0x5e8159, 0x436843],
    sunIntensityMul: 1.08,
    mistOpacity: 0.0,
    snowIntensity: 0.0,
    leavesIntensity: 0.0,
    fireworks: true,
    sky: {
      zenith: 0x2867b0,
      horizon: 0xb6d4e8,
      nadir: 0xa6c4d8,
      cloudLight: 0xf5f9fc,
      cloudShadow: 0xadc2d6,
      cumulus: 0xe6eff6,
      cumulusOpacity: 0.45,
      cloudDensity: 0.28,
      hemiSky: 0xe8f2ff,
      sunWarmBias: 0.05,
      twilightFloor: 0.0,
    },
    landmarkLights: {
      uplightHex: 0xffd699,
      uplightGain: 1.45,
      patternMode: 2,
    },
  },
};

const APPEARANCE_ALIASES = {
  everyday: 'normal',
  normal: 'normal',
  vivid: 'vivid',
  winter: 'vivid',
  'winter-lights': 'vivid',
  lights: 'vivid',
  boxingday: 'boxingday',
  'boxing-day': 'boxingday',
  sails: 'boxingday',
  yacht: 'boxingday',
  nye: 'nye',
  newyear: 'nye',
  'new-year': 'nye',
  fireworks: 'nye',
};

export function findAppearance(raw) {
  if (!raw) return null;
  const key = String(raw).trim().toLowerCase();
  if (APPEARANCES[key]) return key;
  return APPEARANCE_ALIASES[key] || null;
}
