// Shared geographic projection & Paris landmarks
export const BBOX = {
  south: 48.8490,
  north: 48.8760,
  west: 2.2840,
  east: 2.3535,
};

export const CENTER = {
  lat: (BBOX.south + BBOX.north) / 2, // 48.8625
  lon: (BBOX.west + BBOX.east) / 2,   // 2.31875
};

const M_PER_DEG_LAT = 111320.0;
const M_PER_DEG_LON = 111320.0 * Math.cos((CENTER.lat * Math.PI) / 180);

export const WORLD_WIDTH = (BBOX.east - BBOX.west) * M_PER_DEG_LON; // ~5089.8 m
export const WORLD_DEPTH = (BBOX.north - BBOX.south) * M_PER_DEG_LAT; // ~3005.6 m

// Overview: seen from the southwest, with the Eiffel Tower near the front
// and the Seine sweeping back toward the Louvre and Notre-Dame.
export const OVERVIEW = {
  target: [-80, -15, 60],
  direction: [-0.62, 0.48, 0.62],
};

export const DEFAULT_CAMERA = {
  target: OVERVIEW.target,
  position: [-3820, 2890, 3800],
};

export function getRoadWidth(road) {
  if (road?.w) return road.w;
  const name = (road?.n || '').toLowerCase();
  if (road?.t === 1 && /champs-[ée]lys[ée]es/.test(name) && !name.includes('rond-point')) return 18.0;
  if (name.includes('cours la reine') || name.includes('place de la concorde')) return 14.0;
  if (
    name.includes('boulevard haussmann') ||
    name.includes('boulevard saint-germain') ||
    name.includes('avenue de l\'opéra') ||
    name.includes('rue de rivoli') ||
    name.includes('avenue des nations unies')
  ) return 12.0;
  if (road?.t === 4) return road?.b ? 7.0 : 5.2;
  return road?.t === 1 ? 10.6 : road?.t === 2 ? 7.8 : 5.4;
}

export function latLonToXZ(lat, lon) {
  return {
    x: (lon - CENTER.lon) * M_PER_DEG_LON,
    z: -(lat - CENTER.lat) * M_PER_DEG_LAT,
  };
}

// 11 Paris landmarks in the bottom quick-jump bar (facts verified against official records)
export const LANDMARKS = [
  {
    id: 'eiffel-tower',
    name: 'Eiffel Tower',
    subtitle: 'Champ de Mars · 330 m',
    lat: 48.85837,
    lon: 2.29448,
    labelHeight: 334,
    aimHeight: 145,
    camOffset: [-390, 260, 390],
    desc: 'Built by Gustave Eiffel for the 1889 World’s Fair from 18,038 pieces of puddled iron joined by 2.5 million rivets. Originally 300 m tall, its broadcast antennas bring it to 330 m.',
  },
  {
    id: 'trocadero',
    name: 'Trocadéro (Palais de Chaillot)',
    subtitle: 'Colline de Chaillot · 1937',
    lat: 48.86205,
    lon: 2.28835,
    labelHeight: 42,
    aimHeight: 20,
    camOffset: [230, 145, 220],
    desc: 'Built for the 1937 International Exposition by Jacques Carlu, Louis-Hippolyte Boileau and Léon Azéma, its two curved stone pavilions frame the terrace looking across the Seine to the Eiffel Tower.',
  },
  {
    id: 'arc-de-triomphe',
    name: 'Arc de Triomphe',
    subtitle: 'Place Charles de Gaulle · 50 m',
    lat: 48.87379,
    lon: 2.29503,
    labelHeight: 58,
    aimHeight: 24,
    camOffset: [165, 115, 155],
    desc: 'Commissioned by Napoleon in 1806 to Jean Chalgrin’s design and inaugurated in 1836, standing 50 m high, 45 m wide and 22 m deep at the centre of twelve radiating avenues.',
  },
  {
    id: 'grand-petit-palais',
    name: 'Grand Palais & Petit Palais',
    subtitle: '1900 Exposition Universelle',
    lat: 48.86610,
    lon: 2.31335,
    labelHeight: 50,
    aimHeight: 22,
    camOffset: [-230, 155, 240],
    desc: 'Constructed together for the 1900 Exposition Universelle facing each other across Avenue Winston-Churchill. The Grand Palais nave stretches 200 m beneath a 45 m iron-and-glass barrel vault.',
  },
  {
    id: 'pont-alexandre-iii',
    name: 'Pont Alexandre III',
    subtitle: 'Beaux-Arts Bridge · 1900',
    lat: 48.86364,
    lon: 2.31355,
    labelHeight: 28,
    aimHeight: 12,
    camOffset: [-155, 78, 125],
    desc: 'Opened for the 1900 Exposition Universelle, this single-span steel arch links the Champs-Élysées to Les Invalides, flanked by four stone pylons topped with gilded bronze Pegasi.',
  },
  {
    id: 'les-invalides',
    name: 'Les Invalides',
    subtitle: 'Dôme des Invalides · 107 m',
    lat: 48.85655,
    lon: 2.31255,
    labelHeight: 112,
    aimHeight: 46,
    camOffset: [-260, 175, -240],
    desc: 'Founded by Louis XIV in 1671 as a hospital and retirement home for veteran soldiers, crowned by Jules Hardouin-Mansart’s gilded Baroque dome completed in 1706 at 107 m high.',
  },
  {
    id: 'place-de-la-concorde',
    name: 'Place de la Concorde',
    subtitle: 'Luxor Obelisk · 23 m',
    lat: 48.86547,
    lon: 2.32113,
    labelHeight: 34,
    aimHeight: 14,
    camOffset: [-185, 115, 185],
    desc: 'Paris’s largest square, anchored by the 23 m pink-granite Luxor Obelisk from the temple of Ramesses II, raised here on 25 October 1836 between two monumental fountains.',
  },
  {
    id: 'musee-dorsay',
    name: "Musée d'Orsay",
    subtitle: 'Former Gare d’Orsay · 1900',
    lat: 48.85997,
    lon: 2.32656,
    labelHeight: 40,
    aimHeight: 18,
    camOffset: [-175, 105, -165],
    desc: 'Built by Victor Laloux as an electrified railway terminus for the 1900 World’s Fair, its 138 m glass-and-iron nave reopened as an art museum in December 1986.',
  },
  {
    id: 'palais-garnier',
    name: 'Palais Garnier',
    subtitle: 'Opéra de Paris · 1875',
    lat: 48.87196,
    lon: 2.33160,
    labelHeight: 62,
    aimHeight: 28,
    camOffset: [75, 105, 220],
    desc: 'Charles Garnier’s Second Empire opera house opened in 1875, measuring 154.9 m long and rising 56 m to the apex of its flytower behind a copper-domed auditorium.',
  },
  {
    id: 'the-louvre',
    name: 'The Louvre',
    subtitle: 'Cour Napoléon & Pyramid',
    lat: 48.86102,
    lon: 2.33585,
    labelHeight: 42,
    aimHeight: 18,
    camOffset: [-265, 175, 225],
    desc: 'Former royal palace stretching along the Right Bank around the Cour Carrée and Cour Napoléon, where I. M. Pei’s 21.6 m glass-and-steel pyramid of 673 panes opened in 1989.',
  },
  {
    id: 'notre-dame',
    name: 'Notre-Dame',
    subtitle: 'Île de la Cité · 1163–1345',
    lat: 48.85297,
    lon: 2.34990,
    labelHeight: 102,
    aimHeight: 38,
    camOffset: [-215, 130, 185],
    desc: 'Begun in 1163 on the Île de la Cité, this French Gothic cathedral is 128 m long and 48 m wide, with twin 69 m western towers and a 96 m crossing spire restored after the 2019 fire.',
  },
];

// Zoom-aware secondary 3D labels (populated in Phase 3)
export const DISTRICT_LABELS = [
  { id: 'champ-de-mars', name: 'Champ de Mars', lat: 48.8556, lon: 2.2986, labelHeight: 16, camOffset: [-140, 95, 140], maxDist: 900 },
  { id: 'pont-de-bir-hakeim', name: 'Pont de Bir-Hakeim', lat: 48.8556, lon: 2.2877, labelHeight: 22, camOffset: [-130, 75, 120], maxDist: 900 },
  { id: 'ecole-militaire', name: 'École Militaire', lat: 48.8526, lon: 2.3036, labelHeight: 34, camOffset: [-150, 95, -140], maxDist: 850 },
  { id: 'jardin-des-tuileries', name: 'Jardin des Tuileries', lat: 48.8635, lon: 2.3275, labelHeight: 18, camOffset: [-160, 110, 150], maxDist: 900 },
  { id: 'assemblee-nationale', name: 'Palais Bourbon', lat: 48.8619, lon: 2.3186, labelHeight: 30, camOffset: [-120, 78, -120], maxDist: 800 },
  { id: 'la-madeleine', name: 'La Madeleine', lat: 48.8700, lon: 2.3245, labelHeight: 38, camOffset: [-115, 80, 135], maxDist: 820 },
  { id: 'place-vendome', name: 'Place Vendôme', lat: 48.8675, lon: 2.3294, labelHeight: 50, camOffset: [-110, 82, 120], maxDist: 820 },
  { id: 'palais-royal', name: 'Palais-Royal', lat: 48.8648, lon: 2.3375, labelHeight: 30, camOffset: [-130, 95, 120], maxDist: 820 },
  { id: 'pont-neuf', name: 'Pont Neuf', lat: 48.8571, lon: 2.3414, labelHeight: 18, camOffset: [-130, 75, -110], maxDist: 850 },
  { id: 'sainte-chapelle', name: 'Sainte-Chapelle', lat: 48.8554, lon: 2.3450, labelHeight: 78, camOffset: [-125, 88, 115], maxDist: 820 },
  { id: 'ile-de-la-cite', name: 'Île de la Cité', lat: 48.8548, lon: 2.3472, labelHeight: 28, camOffset: [-180, 120, 160], maxDist: 1050 },
  { id: 'hotel-de-ville', name: 'Hôtel de Ville', lat: 48.8565, lon: 2.3522, labelHeight: 38, camOffset: [-140, 95, 130], maxDist: 820 },
];

// The five themes. note is what visitors read when they pick one.
// `view` is where the camera goes then (`width`: meters that must fit across a phone). Everyday has none and goes back to the overview
export const APPEARANCES = {
  normal: {
    name: 'Everyday',
    defaultHour: 14.5,
    fogDensity: 0.00011,
    parkColor: 0x6ba256,
    treePalette: [0x589444, 0x6ba84d, 0x3e7842, 0x7ab056, 0x8fb864],
    sunIntensityMul: 1.05,
    mistOpacity: 0.0,
    snowIntensity: 0.0,
    leavesIntensity: 0.0,
    fireworks: false,
    sky: {
      zenith: 0x3d80c6,
      horizon: 0xc9dfee,
      nadir: 0xbed3e2,
      cloudLight: 0xfbfdff,
      cloudShadow: 0xcfdce8,
      cumulus: 0xfffdf8,
      cumulusOpacity: 0.72,
      cloudDensity: 0.40,
      hemiSky: 0xf2f8ff,
      sunWarmBias: 0.0,
      twilightFloor: 0.0,
    },
    landmarkLights: {
      eiffelGold: 0xffcf70,
      eiffelSparkle: 0xfff6d8,
      uplightHex: 0xffd28c,
      uplightGain: 1.0,
      patternMode: 0,
    },
  },
  spring: {
    name: 'Spring blossom',
    note: 'April in Paris: cherry trees flower by the Eiffel Tower and Notre-Dame, and tulips fill the Tuileries.',
    defaultHour: 11,
    view: { target: [-1740, 125, 520], position: [-1330, 190, 1180], width: 420 }, // Cherry trees on the Champ de Mars
    fogDensity: 0.00011,
    parkColor: 0x6ba256,
    blossom: [0xf7b6cc, 0xf29dbb, 0xfbd3df, 0xfbe4ea],
    treePalette: [0x8cbf57, 0x9ccb62, 0x74ad55, 0xb0d672, 0x8fb864],
    sunIntensityMul: 1.05,
    mistOpacity: 0.0,
    snowIntensity: 0.0,
    leavesIntensity: 0.9,
    leafPalette: [0xffc4d8, 0xffdde8, 0xf7a3c0, 0xffffff],
    fireworks: false,
    sky: {
      zenith: 0x3d80c6,
      horizon: 0xc9dfee,
      nadir: 0xbed3e2,
      cloudLight: 0xfbfdff,
      cloudShadow: 0xcfdce8,
      cumulus: 0xfffdf8,
      cumulusOpacity: 0.72,
      cloudDensity: 0.40,
      hemiSky: 0xf2f8ff,
      sunWarmBias: 0.0,
      twilightFloor: 0.0,
    },
    landmarkLights: {
      eiffelGold: 0xffcf70,
      eiffelSparkle: 0xfff6d8,
      uplightHex: 0xffd28c,
      uplightGain: 1.0,
      patternMode: 0,
    },
  },
  bastille: {
    name: 'Bastille Day',
    note: "France's national day. It marks the storming of the Bastille in 1789, a turning point in the French Revolution. Parisians celebrate with a parade, a jet flyover and fireworks at the Eiffel Tower.",
    defaultHour: 21.5,
    view: { target: [-1785, 215, 447], position: [-2380, 261, -329], width: 420 }, // Fireworks at the Eiffel Tower
    fogDensity: 0.00012,
    parkColor: 0x548a48,
    treePalette: [0x4c8842, 0x5e9c4c, 0x386c3e, 0x6ba452, 0x78a850],
    sunIntensityMul: 1.0,
    mistOpacity: 0.0,
    snowIntensity: 0.0,
    leavesIntensity: 0.0,
    fireworks: true,
    sky: {
      zenith: 0x3d80c6,
      horizon: 0xc9dfee,
      nadir: 0xbed3e2,
      cloudLight: 0xfbfdff,
      cloudShadow: 0xcfdce8,
      cumulus: 0xfffdf8,
      cumulusOpacity: 0.72,
      cloudDensity: 0.40,
      hemiSky: 0xf2f8ff,
      sunWarmBias: 0.0,
      twilightFloor: 0.0,
    },
    landmarkLights: {
      eiffelGold: 0x3478ff,
      eiffelSparkle: 0xffffff,
      uplightHex: 0xdbe8ff,
      uplightGain: 1.65,
      patternMode: 2,
    },
  },
  autumn: {
    name: 'Golden autumn',
    note: 'October in Paris: chestnut and plane trees turn amber, mist sits on the Seine and the cafés light up early.',
    defaultHour: 17,
    view: { target: [720, 15, -90], position: [250, 85, 95] }, // The Tuileries and the misty Seine
    fogDensity: 0.00016,
    parkColor: 0x9a8844,
    treePalette: [0xc85a2e, 0xe08d34, 0x9e3422, 0xe6b544, 0x7b6e35],
    sunIntensityMul: 1.12,
    mistOpacity: 0.05,
    snowIntensity: 0.0,
    leavesIntensity: 1.0,
    leafPalette: [0xc85a2e, 0xe08d34, 0x9e3422, 0xe6b544],
    fireworks: false,
    sky: {
      zenith: 0x3c6ca8,
      horizon: 0xf2be88,
      nadir: 0xe2ba92,
      cloudLight: 0xfff0d4,
      cloudShadow: 0xd89d72,
      cumulus: 0xffe6c8,
      cumulusOpacity: 0.74,
      cloudDensity: 0.46,
      hemiSky: 0xffeeda,
      sunWarmBias: 0.32,
      twilightFloor: 0.38,
    },
    landmarkLights: {
      eiffelGold: 0xffa83c,
      eiffelSparkle: 0xffe8b0,
      uplightHex: 0xffb35c,
      uplightGain: 1.35,
      patternMode: 3,
    },
  },
  christmas: {
    name: 'Christmas',
    note: 'December in Paris: champagne-gold lights shimmer along the Champs-Élysées, giant Christmas trees glow at Notre-Dame, Place Vendôme and Hôtel de Ville, snowflakes dance on facades, and a market with a big wheel fills the Tuileries.',
    defaultHour: 20.5,
    view: {
      target: [700, 25, -235], position: [900, 90, -20], // The market and its big wheel, with the Champs-Élysées behind
      // On a wide screen, a lower view that also takes in the lit Eiffel Tower
      wide: { target: [648, 25, -109], position: [932, 83, -76] },
    },
    fogDensity: 0.00017,
    parkColor: 0xc3d2c8,
    treePalette: [0x6f8a78, 0x8ea396, 0x5f7a69, 0xa9b9b0, 0x7d9486],
    sunIntensityMul: 0.88,
    mistOpacity: 0.06,
    snowIntensity: 0.9,
    leavesIntensity: 0.0,
    fireworks: false,
    sky: {
      zenith: 0x7f9ab8,
      horizon: 0xdde5ec,
      nadir: 0xd3dce4,
      cloudLight: 0xfbfdff,
      cloudShadow: 0xcfdce8,
      cumulus: 0xfffdf8,
      cumulusOpacity: 0.72,
      cloudDensity: 0.58,
      hemiSky: 0xe9f1fb,
      sunWarmBias: 0.0,
      twilightFloor: 0.0,
    },
    landmarkLights: {
      eiffelGold: 0xffd268,
      eiffelSparkle: 0xffffff,
      uplightHex: 0xffe2a8,
      uplightGain: 1.6,
      patternMode: 4,
    },
  },
};

// Links shared before a theme was retired open the closest one that is left
const RETIRED = { valentine: 'spring', lunar: 'normal' };

export function findAppearance(id) {
  const name = Object.hasOwn(RETIRED, id ?? '') ? RETIRED[id] : id;
  return Object.hasOwn(APPEARANCES, name ?? '') ? name : null;
}
