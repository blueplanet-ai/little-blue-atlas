// Architectural styles for Sydney CBD, Barangaroo, Darling Harbour and North Sydney towers.
// Colors and window patterns reflect real-world materials (precast concrete, bronze, sandstone,
// dark glass, white fins, diagonal steel bracing); js/buildings.js renders them procedurally in GLSL.

export const PATTERN = {
  PAINTED: 0,   // painted facade sheet
  PIERS: 1,     // stone/granite piers with spandrel panels
  RIBBONS: 2,   // unbroken horizontal window bands
  GLASS: 3,     // curtain wall
  LOUVRES: 4,   // plant room louvres
  PUNCHED: 5,   // square/rectangular windows in a solid wall
  PINSTRIPE: 6, // thin vertical ribs/fins from lobby to roof
  BRACED: 7,    // diagonal steel bracing over glass
};

export const GLASS = { NIGHT: 0, TEAL: 1, PALE: 2, BRONZE: 3, SEA: 4, BLUE: 5 };

const { PIERS, RIBBONS, GLASS: CURTAIN, PUNCHED, PINSTRIPE, BRACED } = PATTERN;
const { NIGHT, TEAL, PALE, BRONZE, SEA, BLUE } = GLASS;

// [substring of OSM building name, pattern, wall/fin hex, glass kind, stepped top]
// First match wins, so more specific names precede generic prefixes.
const TOWERS = [
  ['salesforce tower', CURTAIN, 0xd4dee8, BLUE],
  ['tower 1', RIBBONS, 0xc9dbe6, BLUE],          // International Towers Barangaroo T1
  ['tower 2', RIBBONS, 0xc4d8e0, TEAL],          // International Towers Barangaroo T2
  ['tower 3', RIBBONS, 0xd2e0e4, PALE],          // International Towers Barangaroo T3
  ['citigroup centre', PIERS, 0xc8b9a3, NIGHT, true],
  ['deutsche bank plaza', PIERS, 0xcfc4b2, BLUE],
  ['55 pitt', CURTAIN, 0x8f9ba4, NIGHT],
  ['25 martin place', PINSTRIPE, 0xe8e5de, NIGHT], // MLC Centre fluted white concrete
  ['governor phillip tower', PIERS, 0xc9bfb4, PALE, true],
  ['governor macquarie tower', PIERS, 0xc0b3a4, BRONZE],
  ['ibm building', RIBBONS, 0xd2d4d0, TEAL],
  ['grosvenor place', RIBBONS, 0xc8beb0, BRONZE],
  ['1elizabeth', PINSTRIPE, 0xd8dee2, PALE],
  ['australia square', PINSTRIPE, 0xeae7e0, NIGHT], // Harry Seidler white circular concrete
  ['westpac place', CURTAIN, 0xc2d2de, BLUE],
  ['anz bank centre', RIBBONS, 0xdce0e2, NIGHT],
  ['201 elizabeth street', PINSTRIPE, 0x7b736b, BRONZE],
  ['gateway at 1 macquarie place', PIERS, 0xd6d1c6, BLUE],
  ['parkline place', PIERS, 0xbca892, BRONZE],
  ['ey centre', PINSTRIPE, 0xd8c39b, BRONZE],       // 200 George St warm gold/timber glass
  ['shangri-la hotel', PUNCHED, 0xdcd4c6, NIGHT],
  ['8 chifley', BRACED, 0x9c453c, NIGHT],           // exposed red-oxide steel diagrid
  ['quay west apartments', PUNCHED, 0xd6c4ac, NIGHT],
  ['st martins tower', RIBBONS, 0x9c9489, BRONZE],
  ['aon tower', CURTAIN, 0xb4c2cc, BLUE],
  ['brookfield place', PIERS, 0xcabca6, BLUE],
  ['mulpha house', CURTAIN, 0x8498a6, TEAL],
  ['met centre', PUNCHED, 0xcfc8bc, NIGHT],
  ['darling park - tower 1', PIERS, 0xb8bcc0, TEAL],
  ['darling park - tower 2', PIERS, 0xbec2c4, BLUE],
  ['darling park - tower 3', PIERS, 0xc4c6c4, PALE],
  ['national mutual centre', RIBBONS, 0x968c80, BRONZE],
  ['hotel intercontinental', PUNCHED, 0xd0b992, BRONZE, true], // sandstone heritage tone
  ['royal exchange building', PUNCHED, 0xc9c2b6, TEAL],
  ['39 martin place', PIERS, 0xdad6ce, PALE],
  ['skye suites', CURTAIN, 0xc0cdd4, SEA],
  ['the ribbon', CURTAIN, 0x627a8c, BLUE],          // W Sydney / Darling Harbour dark glass
  ['town hall house', PUNCHED, 0xb8b2a6, NIGHT],
  ['one wharf lane', CURTAIN, 0x7c98a4, TEAL],
  ['blues point tower', PUNCHED, 0xb8b6b0, NIGHT],  // brutalist precast concrete
  ['harbourside residences', RIBBONS, 0xe4e8ea, PALE],
  ['amp building', RIBBONS, 0xc8c0b4, BRONZE],
  ['kpmg centre', CURTAIN, 0x7892a2, BLUE],
  ['observatory tower', PUNCHED, 0xdfd8ca, NIGHT],
  ['federal law courts', PINSTRIPE, 0xc4beb4, NIGHT],
  ['defence plaza', PIERS, 0xbdb9b0, NIGHT],
  ['the tower', CURTAIN, 0x8aa2b2, SEA],
];

// Varied architectural palette for unnamed towers: pale concrete, warm sandstone, grey, bronze, dark slate, crisp white
const STONES = [0xe4e0d8, 0xd2c2a8, 0xbabcb8, 0xd6cdb8, 0x807064, 0xd8dad6, 0x626a72, 0xc7a780];

/**
 * Returns { pattern, stone, glass, stepped } for a tower or high-rise building.
 * `stone` is null when keeping the painted facade sheet.
 */
export function towerStyle(name, style, seed, height = 0) {
  const n = (name || '').toLowerCase();
  if (n) {
    const known = TOWERS.find((t) => n.includes(t[0]));
    if (known) return { pattern: known[1], stone: known[2], glass: known[3], stepped: Boolean(known[4]) };
  }

  // Timber wharf sheds (Walsh Bay & Woolloomooloo Finger Wharf) always keep their heritage timber cladding
  if (style === 4) {
    return { pattern: PATTERN.PAINTED, stone: null, glass: NIGHT, stepped: false };
  }

  // Only apply procedural high-rise curtain/pier/rib shaders on tall/mid-rise commercial/tower stock
  if (height < 36 && style >= 2) {
    return { pattern: PATTERN.PAINTED, stone: null, glass: NIGHT, stepped: false };
  }

  const roll = (k) => (seed * k) % 1;
  let pattern = PATTERN.PAINTED;
  if (height >= 58 || style === 0) {
    const r = roll(3.73);
    if (r < 0.24) pattern = PIERS;
    else if (r < 0.44) pattern = CURTAIN;
    else if (r < 0.63) pattern = PINSTRIPE;
    else if (r < 0.79) pattern = RIBBONS;
    else if (r < 0.93) pattern = PUNCHED;
    else pattern = BRACED;
  } else if (style === 1 && height >= 28) {
    const r = roll(5.17);
    if (r < 0.30) pattern = PIERS;
    else if (r < 0.56) pattern = RIBBONS;
    else if (r < 0.78) pattern = PUNCHED;
    else pattern = PINSTRIPE;
  }

  if (pattern === PATTERN.PAINTED) {
    return { pattern, stone: null, glass: NIGHT, stepped: false };
  }

  return {
    pattern,
    stone: STONES[Math.floor(roll(7.31) * STONES.length)],
    glass: [NIGHT, TEAL, PALE, BRONZE, SEA, BLUE][Math.floor(roll(13.7) * 6)],
    stepped: height >= 90 && roll(5.1) < 0.28,
  };
}
