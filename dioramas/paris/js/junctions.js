import { BRIDGES, bridgeLine } from './bridges.js';
import { planBridgeEnds } from './bridge_ends.js';
import { getRoadWidth } from './config.js';
import { alexandreRoad } from './landmarks/pont_alexandre_iii.js';

/**
 * Closes the gaps that the map leaves in the streets: lanes that dip under a bridge approach,
 * and bridges whose deck stops short of the quay road.
 */

// Short underpasses. The model has no lower level, so these lanes stay on the surface
const UNDERPASSES = [
  { p: [[-1844.5, 348.7], [-1899.7, 407.2]], t: 1, n: 'Quai Jacques Chirac' },
  { p: [[-1980.8, 175.1], [-2070, 283.8]], t: 1, n: 'Avenue de New York' },
  { p: [[-2065.3, 287.6], [-1983.6, 187], [-1976.8, 178.6]], t: 1, n: 'Avenue de New York' },
];

// Where the roads that do run in long tunnels go down: mouth, the way in, and the width between its walls
export const TUNNEL_MOUTHS = [
  { at: [-1313, -187], dir: [0.98, -0.2], w: 19 }, // Alma, west
  { at: [-1174.5, -217.4], dir: [-0.98, 0.17], w: 19 }, // Alma, east
  { at: [-658.6, -249.2], w: 10.6 }, // Cours la Reine, west
  { at: [-340.6, -259.5], w: 10.6 }, // Cours la Reine, east
  { at: [26.4, -224.4], w: 10.6 }, // Concorde
  { at: [936.8, -56.2], w: 7.8 }, // Tuileries, north
  { at: [864.2, 97.5], w: 7.8 }, // Tuileries, south
];

const round = (v) => Math.round(v * 10) / 10;

/** Where a ray meets a street, nearest first. The street has to run across it, not along it. */
function findCrossings(roads, [x, z], [dx, dz], reach) {
  const hits = [];
  for (const road of roads) {
    if (road.t > 3 || road.b) continue;
    for (let i = 0; i < road.p.length - 1; i++) {
      const [a, b] = [road.p[i], road.p[i + 1]];
      const [ex, ez] = [b[0] - a[0], b[1] - a[1]];
      const cross = dx * ez - dz * ex;
      if (Math.abs(cross) < 0.6 * Math.hypot(ex, ez)) continue;
      const s = ((a[0] - x) * ez - (a[1] - z) * ex) / cross;
      const f = ((a[0] - x) * dz - (a[1] - z) * dx) / cross;
      if (s > 1 && s < reach && f >= 0 && f <= 1) hits.push({ road, i, s });
    }
  }
  return hits.sort((p, q) => p.s - q.s);
}

/** Does a mapped street already carry the bridge road on from this end? */
function hasApproach(roads, [x, z], [dx, dz], half) {
  return roads.some((r) => r.t <= 3 && !r.b && r.p.some((a, i) => {
    const b = r.p[i + 1];
    if (!b) return false;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    if (Math.abs((b[0] - a[0]) * dx + (b[1] - a[1]) * dz) < 0.8 * len) return false;
    return [a, b].some(([px, pz]) => {
      const along = (px - x) * dx + (pz - z) * dz;
      return along > -6 && along < 12 && Math.abs((px - x) * dz - (pz - z) * dx) < half + 3;
    });
  }));
}

const isDeadEnd = (roads, road, [x, z]) => !roads.some((r) => r !== road && r.t <= 3 && !r.b && r.p.some((p) => Math.hypot(p[0] - x, p[1] - z) < 0.1));

/** Side streets that touch another street between two of its points: gives that street a point there, so both know that they meet. */
function shareTouchingEnds(roads) {
  const key = ([x, z]) => `${x.toFixed(1)},${z.toFixed(1)}`;
  const streets = roads.filter((r) => r.t <= 3 && r.p.length > 1);
  const uses = new Map();
  for (const r of streets) for (const p of r.p) uses.set(key(p), (uses.get(key(p)) || 0) + 1);
  for (const r of streets) {
    for (const end of [r.p[0], r.p[r.p.length - 1]]) {
      if (uses.get(key(end)) > 1) continue;
      let best = null;
      for (const other of streets) {
        if (other === r) continue;
        for (let i = 0; i < other.p.length - 1; i++) {
          const [a, b] = [other.p[i], other.p[i + 1]];
          const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
          const f = Math.min(1, Math.max(0, ((end[0] - a[0]) * dx + (end[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
          const gap = Math.hypot(a[0] + dx * f - end[0], a[1] + dz * f - end[1]);
          if (gap < (best ? best.gap : 2.6)) best = { other, i, gap };
        }
      }
      if (best) best.other.p.splice(best.i + 1, 0, [...end]);
    }
  }
}

/** Adds the missing pieces to roadsData, before anything is placed beside the streets. */
export function joinStreets(roadsData, isWater, getElevation) {
  const roads = roadsData.roads;
  roads.push(...UNDERPASSES.map((r) => ({ ...r, p: r.p.map((p) => [...p]) })));
  // The avenues at Pont Alexandre III start where its deck ends, not underneath it
  const deck = alexandreRoad(getElevation).points;
  for (const { x, z } of [deck[0], deck[deck.length - 1]]) {
    for (const r of roads) {
      if (r.t > 3 || r.b) continue;
      const i = [0, r.p.length - 1].find((k) => Math.hypot(r.p[k][0] - x, r.p[k][1] - z) < 20 && isDeadEnd(roads, r, r.p[k]));
      if (i !== undefined) r.p[i] = [x, z];
    }
  }
  shareTouchingEnds(roads);

  for (const spec of BRIDGES) {
    if (!spec.walk) continue;
    const { a, b, dir } = bridgeLine(spec, isWater);
    const half = spec.w / 2 - spec.walk;
    for (const [end, out] of [[a, [-dir[0], -dir[1]]], [b, dir]]) {
      const hits = findCrossings(roads, end, out, 60);
      if (!hits.length) continue;
      const first = hits[0];
      const mapped = hasApproach(roads, end, out, half);
      // A mapped approach is enough, unless the bridge all but touches the quay road or is far wider than it
      if (mapped && first.s > (half > 9 ? 35 : getRoadWidth(first.road) / 2 + 8)) continue;
      // Carry on over the other carriageways of the same quay
      const met = hits.filter((h) => h === first || (!mapped && h.s < first.s + 26 && h.road.n && h.road.n === first.road.n));
      const line = [end.map(round)];
      for (const { road, s } of met) {
        const node = [round(end[0] + out[0] * s), round(end[1] + out[1] * s)];
        const last = line[line.length - 1];
        if (Math.hypot(node[0] - last[0], node[1] - last[1]) < 1) continue;
        line.push(node);
        // The quay road gets a point here too, so both know that they meet
        let best = 0;
        let bestGap = Infinity;
        road.p.slice(1).forEach((q, i) => {
          const p = road.p[i];
          const gap = Math.hypot(node[0] - p[0], node[1] - p[1]) + Math.hypot(node[0] - q[0], node[1] - q[1]) - Math.hypot(q[0] - p[0], q[1] - p[1]);
          if (gap < bestGap) { best = i; bestGap = gap; }
        });
        road.p.splice(best + 1, 0, node);
      }
      if (line.length > 1) roads.push({ p: line, t: spec.tier, w: half * 2, link: true });
    }
  }
  planBridgeEnds(roadsData, isWater);
}
