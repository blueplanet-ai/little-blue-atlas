// What the best-known towers look like, read from photographs on Wikimedia Commons.
// Only the colour, the kind of window grid and the glass are recorded; js/buildings.js draws them.

export const PATTERN = {
  PAINTED: 0,   // the painted facade sheet
  PIERS: 1,     // stone piers with darker panels between the windows
  RIBBONS: 2,   // unbroken bands of windows
  GLASS: 3,     // curtain wall
  LOUVRES: 4,   // plant room
  PUNCHED: 5,   // square windows in a solid wall
  PINSTRIPE: 6, // thin ribs from the lobby to the roof
  BRACED: 7,    // diagonal steel over the whole wall
};

export const GLASS = { NIGHT: 0, TEAL: 1, PALE: 2, BRONZE: 3, SEA: 4, BLUE: 5 };

const { PIERS, RIBBONS, GLASS: CURTAIN, PUNCHED, PINSTRIPE, BRACED } = PATTERN;
const { NIGHT, TEAL, PALE, BRONZE, SEA, BLUE } = GLASS;

// [part of the name in the map data, pattern, wall colour, glass, stepped top]. The first match wins
const TOWERS = [
  ['california center', PUNCHED, 0xa19e9a, NIGHT],
  ['millennium tower', CURTAIN, 0xa9bcc6, PALE],
  ['park tower', CURTAIN, 0x8aa6bd, BLUE],
  ['chevron tower', PUNCHED, 0xd9cdb0, NIGHT],
  ['embarcadero center west', PIERS, 0x8d8a80, TEAL],
  ['embarcadero center', PINSTRIPE, 0xd2c6b2, NIGHT],
  ['44 montgomery', PINSTRIPE, 0xd4d6d4, NIGHT],
  ['one sansome', PUNCHED, 0xc4ccc8, TEAL],
  ['one front', RIBBONS, 0xd8dad6, NIGHT],
  ['first market', PINSTRIPE, 0xd6d0c0, BRONZE],
  ['mckesson', PINSTRIPE, 0x6b6254, BRONZE],
  ['425 market', PUNCHED, 0x8a949a, NIGHT],
  ['one montgomery', PUNCHED, 0xcab09f, NIGHT],
  ['333 bush', PIERS, 0xcfbda4, NIGHT, true],
  ['pacific gas', PIERS, 0x8c8c88, NIGHT],
  ['650 california', PUNCHED, 0xe2e2dc, NIGHT],
  ['50 california', PINSTRIPE, 0xa39a8e, BRONZE],
  ['555 mission', CURTAIN, 0x8ba4a8, TEAL],
  ['100 pine', RIBBONS, 0x8f8d86, NIGHT],
  ['45 fremont', RIBBONS, 0xb0a596, BRONZE],
  ['333 market', PINSTRIPE, 0xb7a283, BRONZE],
  ['one california', PINSTRIPE, 0xcfd4d4, BLUE],
  ['marriott marquis', RIBBONS, 0xb9b2a8, NIGHT],
  ['340 fremont', CURTAIN, 0x9ab6c2, BLUE],
  ['50 fremont', PUNCHED, 0xc9d0d2, BLUE],
  ['russ building', PIERS, 0xcbbda2, NIGHT, true],
  ['500 folsom', CURTAIN, 0x8aa39f, TEAL],
  ['jasper', CURTAIN, 0x9aa0a0, NIGHT],
  ['mira', PUNCHED, 0xe0e2e0, PALE],
  ['jpmorgan', RIBBONS, 0x8a8f88, TEAL],
  ['the infinity', CURTAIN, 0x7d9a9c, SEA],
  ['paramount', PUNCHED, 0xcab49a, NIGHT],
  ['providian', PIERS, 0xd6d4cc, NIGHT],
  ['350 mission', CURTAIN, 0x84a0b8, BLUE],
  ['101 montgomery', PUNCHED, 0xd8d2bc, NIGHT],
  ['one maritime', BRACED, 0xa39684, BRONZE],
  ['399 fremont', CURTAIN, 0x7fa6aa, SEA],
  ['shell building', PIERS, 0xb3a48f, BRONZE, true],
  ['388 market', RIBBONS, 0x8f6a5c, NIGHT],
  ['199 fremont', PUNCHED, 0x8f918f, NIGHT],
  ['100 montgomery', PIERS, 0xcdbd9a, TEAL],
  ['fox plaza', PUNCHED, 0xd0ccc0, NIGHT],
  ['four fifty sutter', PIERS, 0xcdbfa0, NIGHT],
  ['parc 55', RIBBONS, 0xd2ccc4, NIGHT],
  ['intercontinental san francisco', CURTAIN, 0x86b5b0, SEA],
  ['spera', PUNCHED, 0x9a978c, TEAL],
  ['linkedin', CURTAIN, 0x5f8084, TEAL],
  ['140 new montgomery', PIERS, 0xc4c2ba, NIGHT, true],
];

// Everything else gets a believable mix: white, sand, grey, buff and bronze
const STONES = [0xdbd8d0, 0xc5b9a4, 0xb6b8b8, 0xcdc4b2, 0x7c6d62, 0xd3d5d2];

/** { pattern, stone, glass, stepped } for a tower. `stone` is null where the painted sheet is kept. */
export function towerStyle(name, style, seed) {
  const n = (name || '').toLowerCase();
  const known = n && TOWERS.find((t) => n.includes(t[0]));
  if (known) return { pattern: known[1], stone: known[2], glass: known[3], stepped: Boolean(known[4]) };

  const roll = (k) => (seed * k) % 1;
  let pattern = PATTERN.PAINTED;
  if (style === 9) pattern = seed < 0.45 ? PIERS : PATTERN.PAINTED;
  else if (style === 6) pattern = seed < 0.3 ? PIERS : seed < 0.45 ? PUNCHED : PATTERN.PAINTED;
  else if (style === 7) pattern = seed < 0.25 ? PIERS : seed < 0.5 ? RIBBONS : seed < 0.75 ? PUNCHED : PATTERN.PAINTED;
  else if (style === 8) pattern = seed < 0.3 ? PINSTRIPE : seed < 0.75 ? CURTAIN : PIERS;
  else pattern = seed < 0.4 ? CURTAIN : seed < 0.65 ? RIBBONS : PATTERN.PAINTED;
  return {
    pattern,
    stone: pattern ? STONES[Math.floor(roll(7.31) * STONES.length)] : null,
    glass: [NIGHT, TEAL, PALE, BRONZE, NIGHT, BLUE][Math.floor(roll(13.7) * 6)],
    stepped: style === 9 && roll(5.1) < 0.72,
  };
}
