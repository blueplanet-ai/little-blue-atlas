import { latLonToXZ } from './config.js';
import { isLite } from './device.js';

/**
 * The hill of Chaillot: terrace, stairs and garden levels of the Trocadéro.
 *
 * One list, `PIECES`, says where every paved level and stair is. `trocadero.js` draws it, and the ground height
 * (`getElevation`) reads it, so people, walk mode and everything placed on the ground stand on what is drawn.
 *
 * Positions are in the palace's own frame, in metres: +x north-east, +z towards the Seine. Outlines, stairs and
 * step counts come from OpenStreetMap; levels are step counts times 16 cm, fitted to the elevation data.
 */
const ORIGIN = latLonToXZ(48.86222, 2.28836);
const S = Math.SQRT1_2;
export const TROCADERO_ROTATION = Math.PI / 4;
export const toTrocadero = (x, z) => [(x - ORIGIN.x - (z - ORIGIN.z)) * S, (x - ORIGIN.x + (z - ORIGIN.z)) * S];
export const fromTrocadero = (lx, lz) => [ORIGIN.x + (lx + lz) * S, ORIGIN.z + (lz - lx) * S];

const STEP = 0.16;
export const LEVELS = {
  terrace: 37,
  side: 37 - 10 * STEP, // beside the pavilions
  landing: 37 - 38 * STEP, // between the two flights
  alley: 37 - 50 * STEP, // tree-lined walks
  foot: 37 - 91 * STEP, // foot of the terrace wall
  court: 37 - 99 * STEP,
  fountain: 16.4, // upper basins
  pool: 8.3, // ground beside the long pool
};
const L = LEVELS;

/** x0, x1, z0, z1, then a level `y`, or a stair: `along` the axis it climbs, `from` its low end (-1: at x0 or z0) */
const flat = (x0, x1, z0, z1, y, base = y - 1.5) => ({ x0, x1, z0, z1, y, base });
const stair = (x0, x1, z0, z1, along, low, y0, y1, steps, base = y0 - 1.5) => ({
  x0, x1, z0, z1, along, low, y0, y1, base,
  steps: isLite ? Math.max(2, Math.round(steps / 4)) : steps,
});
export const PIECES = [
  // Parvis des Droits de l'Homme, open from the square to the view
  flat(-29.6, 26, -60, -3.3, L.terrace),
  flat(-60, 60, -3.3, 30, L.terrace, L.alley - 2),
  flat(-44, 41.4, 30, 45, L.terrace, L.foot - 2),
  // Lower strips at both ends, ten steps down
  flat(-76, -64, 10, 28, L.side, L.alley - 2),
  flat(64, 75, 10, 28, L.side, L.alley - 2),
  stair(-64, -60, 16.5, 25.5, 'x', -1, L.side, L.terrace, 10),
  stair(60, 64, 16.5, 25.5, 'x', 1, L.side, L.terrace, 10),
  // Down to the landings, then along the wall to the court and outwards to the tree-lined walks
  stair(-52.5, -46.5, 30, 45, 'z', 1, L.landing, L.terrace, 38, L.alley - 2),
  stair(44, 50, 30, 45, 'z', 1, L.landing, L.terrace, 38, L.alley - 2),
  flat(-54, -44, 45, 56, L.landing, L.foot - 2),
  flat(41.4, 52, 45, 56, L.landing, L.foot - 2),
  stair(-44, -22, 49, 54, 'x', 1, L.foot, L.landing, 53),
  stair(21, 41.4, 49, 54, 'x', -1, L.foot, L.landing, 53),
  stair(-60, -54, 48, 55, 'x', -1, L.alley, L.landing, 12),
  stair(52, 58, 48, 55, 'x', 1, L.alley, L.landing, 12),
  stair(-75.5, -71, 28, 47, 'z', 1, L.alley, L.side, 40),
  stair(69.5, 74, 28, 47, 'z', 1, L.alley, L.side, 40),
  // Foot of the wall, court and fountain level
  flat(-44, 41.4, 45, 58, L.foot),
  stair(-38, 36, 58, 61, 'z', 1, L.court, L.foot, 8, L.fountain - 1),
  flat(-38, 36, 61, 84, L.court, L.fountain - 1),
  stair(-14, 12, 84, 93, 'z', 1, L.fountain, L.court, 30),
  flat(-32, 31, 93, 126, L.fountain, L.pool - 2),
];

const BOX = { x0: -76, x1: 75, z0: -60, z1: 126 };

/** Height of the paving at a point of the palace's frame, or null where the ground is bare. The highest piece counts. */
export function pavedLevel(lx, lz) {
  if (lx < BOX.x0 || lx > BOX.x1 || lz < BOX.z0 || lz > BOX.z1) return null;
  let best = null;
  for (const p of PIECES) {
    if (lx < p.x0 || lx > p.x1 || lz < p.z0 || lz > p.z1) continue;
    let y = p.y;
    if (p.along) {
      const t = p.along === 'x' ? (lx - p.x0) / (p.x1 - p.x0) : (lz - p.z0) / (p.z1 - p.z0);
      const up = p.low < 0 ? t : 1 - t;
      y = p.y0 + ((p.y1 - p.y0) * Math.min(p.steps, Math.floor(up * p.steps) + 1)) / p.steps;
    }
    if (best === null || y > best) best = y;
  }
  return best;
}

/**
 * Forecourt: the paving goes on from the terrace, round the fronts of the pavilions, to the square. It lies on the
 * ground instead of on a level. The street side runs in under the pavement, which is higher.
 */
export const FORECOURT = [
  [-29.6, -46], [-29.6, -60], [26, -60], [26, -46], [70, -46],
  [70, -71.5], [66, -73.2], [61, -75.2], [56, -77.3], [51, -80], [47, -81.5], [41, -83.5], [33, -80.9], [-8, -81.2], [-20, -81.8],
  [-48, -82.2], [-49, -80.8], [-50.5, -78.6], [-53.5, -75.4], [-57, -72.6], [-61, -70.2], [-66, -68.2], [-70, -66.9], [-70, -46],
];
export const FORECOURT_LIFT = 0.14;
export function isTrocaderoForecourt(x, z) {
  if (Math.abs(x - ORIGIN.x) > 120 || Math.abs(z - ORIGIN.z) > 120) return false;
  return ringDistance(...toTrocadero(x, z), FORECOURT) === 0;
}

/** Everything the paving covers, as boxes. The forecourt only where a lawn can reach it. */
const COVERED = [...PIECES, { x0: -70, x1: 70, z0: -62, z1: -46 }];

/** The parts of a triangle (world points [x, y, z]) that the paving leaves uncovered, as triangles */
export function outsidePaving(a, b, c) {
  const local = [a, b, c].map(([x, y, z]) => { const [lx, lz] = toTrocadero(x, z); return [lx, y, lz]; });
  const reach = (axis, end) => Math[end](...local.map((p) => p[axis]));
  const near = (r) => reach(0, 'max') > r.x0 && reach(0, 'min') < r.x1 && reach(2, 'max') > r.z0 && reach(2, 'min') < r.z1;
  if (!near(BOX) || !COVERED.some(near)) return [[a, b, c]];
  /** Splits a convex outline at a line across one axis: [the part below it, the part above it] */
  const split = (poly, axis, at) => {
    const low = [], high = [];
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length];
      const [dp, dq] = [p[axis] - at, q[axis] - at];
      if (dp <= 0) low.push(p);
      if (dp >= 0) high.push(p);
      if (dp * dq < 0) {
        const m = p.map((v, k) => v + ((q[k] - v) * dp) / (dp - dq));
        low.push(m);
        high.push(m);
      }
    });
    return [low, high];
  };
  let left = [local];
  for (const r of COVERED) {
    left = left.flatMap((poly) => {
      const out = [];
      let rest = poly;
      for (const [axis, at, side] of [[0, r.x0, 0], [0, r.x1, 1], [2, r.z0, 0], [2, r.z1, 1]]) {
        if (rest.length < 3) break;
        const parts = split(rest, axis, at);
        if (parts[side].length > 2) out.push(parts[side]);
        rest = parts[1 - side];
      }
      // Untouched by this box: keep the outline whole
      return rest.length < 3 ? [poly] : out;
    });
  }
  const world = ([lx, y, lz]) => { const [x, z] = fromTrocadero(lx, lz); return [x, y, z]; };
  return left.flatMap((poly) => poly.slice(2).map((p, i) => [poly[0], poly[i + 1], p].map(world)));
}

export function trocaderoSurface(x, z) {
  // Quick way out for the rest of the city
  if (Math.abs(x - ORIGIN.x - 24) > 170 || Math.abs(z - ORIGIN.z - 24) > 170) return null;
  return pavedLevel(...toTrocadero(x, z));
}

/** True where a step from one point to the next would go over a wall or edge here. Always false in the rest of the city. */
export function isTrocaderoDrop(getElevation, x1, z1, x2, z2, limit = 0.9) {
  const [lx, lz] = toTrocadero(x2, z2);
  if (lx < BOX.x0 - 3 || lx > BOX.x1 + 3 || lz < BOX.z0 - 3 || lz > BOX.z1 + 3) return false;
  return Math.abs(getElevation(x2, z2) - getElevation(x1, z1)) > limit;
}

/** Terrace, stairs and court, where the mapped walking lines are not paths of their own */
export function isTrocaderoPaving(line) {
  return line.every(([x, z]) => {
    const [lx, lz] = toTrocadero(x, z);
    return lx > -78 && lx < 77 && lz > -60 && lz < 98;
  });
}

/** The terrace and the walks beside the pools: these have no raised path, only painted ground */
export function isTrocaderoAxis(x, z) {
  const [lx, lz] = toTrocadero(x, z);
  return lx > -78 && lx < 77 && lz > -60 && lz < (Math.abs(lx) < 60 ? 236 : 98);
}

/** The parts of a mapped path that lie outside `isTrocaderoAxis` */
export function outsideTrocadero(line) {
  if (!line.some(([x, z]) => Math.abs(x - ORIGIN.x) < 500 && Math.abs(z - ORIGIN.z) < 500)) return [line];
  const runs = [];
  let run = null;
  const put = (p) => {
    if (isTrocaderoAxis(...p)) run = null;
    else if (run) run.push(p);
    else runs.push(run = [p]);
  };
  line.forEach((b, i) => {
    const a = line[i - 1];
    const n = a ? Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4) : 1;
    const crosses = a && Array.from({ length: n + 1 }, (_, k) => isTrocaderoAxis(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n)).some(Boolean);
    for (let k = crosses ? 1 : n; k <= n; k++) put(a ? [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n] : b);
  });
  return runs.filter((r) => r.length > 1);
}

/** Middles of the eight gilded figures along the terrace */
export const FIGURES = [[-24.5, -41], [-24.5, -30], [-24.5, -19], [-24.5, -8.5], [21, -42], [21, -31], [21, -20], [21, -9.5]];
/** Round spots people keep out of, as [x, z, radius] in world metres: statues, plinths, and the two square basins */
export const TROCADERO_OBSTACLES = [
  ...FIGURES.map((p) => [...p, 1.4]),
  [-38.0, -64.5, 2.4], // West forecourt stall
  [34.0, -64.5, 2.4],  // East forecourt stall
  [47.5, 10, 2.5],     // Apollon musagète
  [-50.6, 11, 2.6],    // Hercule et le taureau de Crète
  [-35.0, 33.5, 3.2],  // West terrace lawn strip
  [-27.0, 33.5, 3.2],  // West terrace lawn strip
  [24.0, 33.5, 3.2],   // East terrace lawn strip
  [32.0, 33.5, 3.2],   // East terrace lawn strip
  [-34.5, 40.5, 1.5],  // Souvenir cloth
  [-23.5, 40.8, 1.5],  // Souvenir cloth
  [22.5, 40.6, 1.5],   // Souvenir cloth
  [33.0, 40.4, 1.5],   // Souvenir cloth
  [-22.7, 57.0, 2.0],  // Flore
  [20.6, 57.0, 2.0],   // Pomone
  [-15.8, 91.5, 2.0],  // L'Homme
  [13.8, 91.5, 2.0],   // La Femme
  [-18.2, 103.9, 8.6], // West square basin
  [16.9, 103.5, 8.6],  // East square basin
  [-24.5, 214.0, 3.6], // La Joie de vivre
  [26.2, 214.5, 4.0],  // La Jeunesse
].map(([x, z, r]) => [...fromTrocadero(x, z), r]);

/** The palace on its mapped outlines */
export const PALACE_RINGS = {
  pavilions: [
    [[25.9, -48.1], [32.6, -48.1], [32.6, -54.1], [36.4, -55.6], [56.9, -55.9], [61, -54.5], [60.8, -48.6], [68.1, -48.7], [70.7, -44.8], [70.3, -41.9], [68.1, -39.7], [68.1, -4], [61.3, -3.9], [61.3, 1.8], [57.5, 4.1], [55.3, 4], [52, 1.3], [48.8, 0.2], [43.5, 0.9], [39.5, 4.3], [37.1, 4.3], [33.3, 2.3], [33.3, -3.6], [26, -3.3]],
    [[-29.4, -3.2], [-36.3, -3.2], [-36.2, 2.6], [-39.8, 4.8], [-42.2, 4.8], [-45.5, 1.9], [-50.7, 0.9], [-54.9, 2.1], [-58.1, 5], [-60.3, 5.1], [-64.2, 3], [-64.2, -2.9], [-71.7, -3], [-72, -38.6], [-74.2, -40.7], [-74.5, -43.6], [-72.2, -47.2], [-65.1, -47.2], [-65.1, -53.2], [-60.8, -54.7], [-41, -55.1], [-37, -53.7], [-36.9, -47.8], [-29.5, -48.1]],
  ],
  wings: [
    [[68, -19.8], [104.6, -17.2], [116.8, -15.2], [140.6, -7.8], [165.9, 3.8], [177.4, 13.6], [184.9, 23.3], [191.7, 39.3], [192.6, 50.1], [177, 51], [175.7, 43], [171.5, 32.4], [166.1, 25], [158.1, 17.8], [142, 8.8], [114.2, 0.1], [96.1, -3], [77, -4.6], [68, -4.8]],
    [[-71.8, -3.6], [-83.5, -2.8], [-115.6, 2.1], [-131.6, 7], [-141.4, 11.2], [-153.5, 17.5], [-163.4, 24.4], [-172.9, 35.2], [-176, 41.9], [-178.2, 50.6], [-178.4, 55.4], [-192.6, 55.1], [-191.5, 42.7], [-189.3, 35.2], [-181.7, 22.1], [-172.2, 12.1], [-159, 3.5], [-149.8, -1.1], [-129.9, -8.9], [-118.4, -12], [-92.8, -16.1], [-71.8, -17.3]],
  ],
  rear: [
    [[68, -33.2], [81.9, -32.6], [119.4, -27.8], [136.5, -23.4], [155.7, -15.9], [170.7, -7.8], [186.1, 4.6], [195.2, 16.2], [202.7, 33], [205.4, 49.5], [192.6, 50.1], [191.7, 39.3], [184.9, 23.3], [177.4, 13.6], [165.9, 3.8], [140.6, -7.8], [116.8, -15.2], [104.6, -17.2], [68, -19.8]],
    [[-71.8, -17.3], [-92.8, -16.1], [-118.4, -12], [-129.9, -8.9], [-149.8, -1.1], [-159, 3.5], [-172.2, 12.1], [-181.7, 22.1], [-189.3, 35.2], [-191.5, 42.7], [-192.6, 55.1], [-209.1, 55.4], [-206.2, 44.3], [-201.9, 30.2], [-196.5, 19.7], [-186.9, 7.4], [-177.1, -1], [-158.4, -11.9], [-134.7, -22], [-99, -29.4], [-71.8, -32.1]],
  ],
  ends: [
    [[177, 50.6], [192.6, 50.1], [205.4, 49.5], [205.4, 46.5], [211.4, 46.3], [212.4, 50.8], [212.5, 67.6], [207.1, 73.4], [190.1, 73.6], [185.5, 72.7], [185.5, 68], [178, 68]],
    [[-178.5, 55], [-179.4, 73], [-186.8, 73.2], [-186.9, 77.9], [-191.4, 78.8], [-208.2, 79.2], [-212.9, 78.3], [-214, 73.7], [-214.1, 56.9], [-211.3, 52.3], [-211.3, 44.4], [-206.2, 44.3], [-209.1, 55.4], [-192.6, 55.1]],
  ],
};

const smooth = (t) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
const mix = (a, b, t) => a + (b - a) * smooth(t);

function ringDistance(x, z, ring) {
  let inside = false;
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j], [bx, bz] = ring[i];
    if ((bz > z) !== (az > z) && x < ((ax - bx) * (z - bz)) / (az - bz) + bx) inside = !inside;
    const ex = bx - ax, ez = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
    best = Math.min(best, Math.hypot(x - ax - ex * t, z - az - ez * t));
  }
  return inside ? 0 : best;
}

/**
 * Shapes the 10 m height grid into the same levels. Changes of level lie under the paving wherever they can, because
 * the grid is too coarse for a wall. `sample` reads the unchanged heights.
 */
export function shapeTrocaderoGround(landHeights, { grid_x, grid_z, width_m, depth_m }) {
  const before = landHeights.slice();
  const cellX = width_m / (grid_x - 1), cellZ = depth_m / (grid_z - 1);
  const sample = (x, z) => {
    const ix = Math.max(0, Math.min(grid_x - 1, Math.round((x + width_m / 2) / cellX)));
    const iz = Math.max(0, Math.min(grid_z - 1, Math.round((z + depth_m / 2) / cellZ)));
    return before[iz * grid_x + ix];
  };
  const allRings = Object.values(PALACE_RINGS).flat();
  for (let iz = 0; iz < grid_z; iz++) {
    for (let ix = 0; ix < grid_x; ix++) {
      const [x, z] = toTrocadero(ix * cellX - width_m / 2, iz * cellZ - depth_m / 2);
      if (x < -260 || x > 260 || z < -100 || z > 262) continue;
      const i = iz * grid_x + ix;
      let h = before[i];
      const ax = Math.abs(x + 1);

      // Under the wings: level, then falling gently towards the garden ends
      const d = Math.min(...allRings.map((ring) => ringDistance(x, z, ring)));
      h = mix(L.terrace - Math.max(0, z - 25) * 0.12, h, (d - 9) / 26);

      // The garden axis: both sides alike, since the elevation data tilts by 4 m across it
      if (z > 0 && ax < 100) {
        const even = (sample(...fromTrocadero(x, z)) + sample(...fromTrocadero(-2 - x, z))) / 2;
        h = mix(even, h, (ax - 72) / 28);
      }
      // Under the terrace
      if (z < 20 && ax < 100) {
        const deck = (z < -40 ? L.terrace - 0.1 : L.terrace - 1) - (ax > 58 && z > 6 ? 1.4 : 0);
        h = mix(mix(deck, h, (ax - 76) / 22), h, (-62 - z) / 16);
      } else if (z >= 20 && z < 108) {
        const walk = mix(L.alley - 0.05, h, (z - 58) / 34);
        const middle = z < 48 ? L.foot - 1 : z < 68 ? L.court - 0.3 : L.fountain - 1;
        h = mix(mix(middle, walk, (ax - 47) / 11), h, (ax - 78) / 20);
      } else if (z >= 108) {
        const beside = mix(L.pool, h, (z - 205) / 30);
        h = mix(beside, h, (ax - 23) / 24);
      }
      landHeights[i] = h;
    }
  }
}
