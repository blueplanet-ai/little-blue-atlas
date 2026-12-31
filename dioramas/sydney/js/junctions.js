import { splitCahillRamp } from './decks.js';
import { getRoadWidth } from './config.js';

/**
 * Closes small mapped gaps in Sydney streets before creating the road index and traffic graph,
 * and exports the major interior tunnel mouths (Harbour Tunnel, Cahill Expressway, Domain Tunnel,
 * Eastern Distributor, Cross City Tunnel, Western Distributor ramps).
 */

// Where long road tunnels descend below the model: mouth [x, z], unit direction INTO tunnel, width (m)
export const TUNNEL_MOUTHS = [
  { at: [117.4, 302.8], dir: [0.06, -1.00], w: 18 },   // Sydney Harbour Tunnel NB/SB twin-bore portal
  { at: [98.5, 420.0], dir: [-0.39, 0.92], w: 16 },    // Cahill Expy Botanic Garden North
  { at: [137.5, 752.8], dir: [-0.82, -0.57], w: 16 },  // Cahill Expy Botanic Garden South
  { at: [448.0, 919.0], dir: [0.80, 0.60], w: 18 },    // Domain Tunnel West
  { at: [541.0, 1045.0], dir: [-0.24, -0.97], w: 18 }, // Eastern Distributor Woolloomooloo North
  { at: [508.5, 1058.0], dir: [-0.28, -0.96], w: 14 }, // Sir John Young Cr / Cahill Onramp
  { at: [485.2, 1465.3], dir: [-0.10, 1.00], w: 12 },  // Eastern Distributor William St South (SB)
  { at: [511.2, 1417.1], dir: [-0.17, 0.99], w: 12 },  // Eastern Distributor William St South (NB)
  { at: [465.9, 1656.2], dir: [-0.93, 0.36], w: 10 },  // Eastern Distributor Palmer St onramp
  { at: [528.3, 1649.8], dir: [0.64, -0.77], w: 10 },  // Eastern Distributor Bourke St onramp
  { at: [-917.6, 1648.2], dir: [1.00, 0.05], w: 14 },  // Cross City Tunnel west (EB)
  { at: [-666.9, 119.8], dir: [0.83, 0.56], w: 12 },   // Cahill / Rocks west portal
  { at: [-530.0, 201.8], dir: [-0.99, -0.10], w: 10 }, // Cahill Expy WB tunnel portal
  { at: [-878.7, 1269.7], dir: [0.17, -0.99], w: 12 }, // Harbour St / Western Distributor portal
  { at: [-867.2, 1186.0], dir: [0.02, 1.00], w: 25 },  // Western Distributor, north end of the covered way
  { at: [-858.0, 1382.0], dir: [0.17, 0.99], w: 12 },  // Western Distributor ramp portal
  { at: [-855.0, 1524.2], dir: [0.30, -0.95], w: 12 }, // Bathurst St / WD portal
  { at: [-828.2, 1537.4], dir: [0.72, -0.70], w: 12 }, // Bathurst St offramp portal
];

const round = (v) => Math.round(v * 10) / 10;
const keyOf = ([x, z]) => `${x.toFixed(1)},${z.toFixed(1)}`;

const nearTunnelMouth = (x, z, pad = 18) =>
  TUNNEL_MOUTHS.some((m) => Math.hypot(x - m.at[0], z - m.at[1]) <= pad);

/**
 * Side streets that touch another street between two of its vertices: insert that point into
 * the crossing street so both share the exact node and traffic knows they meet.
 */
function shareTouchingEnds(roads) {
  const streets = roads.filter((r) => r.t <= 3 && r.p?.length > 1);
  const uses = new Map();
  for (const r of streets) {
    for (const p of r.p) uses.set(keyOf(p), (uses.get(keyOf(p)) || 0) + 1);
  }
  for (const r of streets) {
    for (const end of [r.p[0], r.p[r.p.length - 1]]) {
      if (uses.get(keyOf(end)) > 1) continue;
      let best = null;
      for (const other of streets) {
        if (other === r) continue;
        // Do not snap unrelated bridges onto ground streets far beneath them
        if (Boolean(other.b) !== Boolean(r.b) && Math.abs(other.t - r.t) > 1) continue;
        for (let i = 0; i < other.p.length - 1; i++) {
          const [a, b] = [other.p[i], other.p[i + 1]];
          const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
          const f = Math.min(1, Math.max(0, ((end[0] - a[0]) * dx + (end[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
          const gap = Math.hypot(a[0] + dx * f - end[0], a[1] + dz * f - end[1]);
          if (gap < (best ? best.gap : 2.6)) best = { other, i, gap };
        }
      }
      if (best) {
        best.other.p.splice(best.i + 1, 0, [round(end[0]), round(end[1])]);
        uses.set(keyOf(end), (uses.get(keyOf(end)) || 0) + 1);
      }
    }
  }
}

/**
 * Close short non-tunnel gaps (<= 14 m) between aligned same-tier/same-name dead ends,
 * strictly respecting one-way direction (connecting an 'end' to a 'start').
 */
function bridgeShortGaps(roads, isWater = null) {
  const streets = roads.filter((r) => r.t <= 2 && r.p?.length > 1);
  const uses = new Map();
  for (const r of streets) {
    for (const p of r.p) uses.set(keyOf(p), (uses.get(keyOf(p)) || 0) + 1);
  }
  const deadEnds = [];
  for (const r of streets) {
    const p0 = r.p[0];
    const p1 = r.p[1];
    const pn = r.p[r.p.length - 1];
    const pm = r.p[r.p.length - 2];
    const l0 = Math.hypot(p0[0] - p1[0], p0[1] - p1[1]) || 1;
    const ln = Math.hypot(pn[0] - pm[0], pn[1] - pm[1]) || 1;
    if (uses.get(keyOf(p0)) === 1 && !nearTunnelMouth(p0[0], p0[1], 18)) {
      deadEnds.push({ road: r, at: p0, dir: [(p1[0] - p0[0]) / l0, (p1[1] - p0[1]) / l0], role: 'start' });
    }
    if (uses.get(keyOf(pn)) === 1 && !nearTunnelMouth(pn[0], pn[1], 18)) {
      deadEnds.push({ road: r, at: pn, dir: [(pn[0] - pm[0]) / ln, (pn[1] - pm[1]) / ln], role: 'end' });
    }
  }
  const used = new Set();
  for (let i = 0; i < deadEnds.length; i++) {
    const a = deadEnds[i];
    if (used.has(i) || a.role !== 'end') continue;
    let bestJ = -1;
    let bestDist = 14.0;
    for (let j = 0; j < deadEnds.length; j++) {
      if (i === j || used.has(j)) continue;
      const b = deadEnds[j];
      if (b.road === a.road) continue;
      if (a.road.ow && b.road.ow && b.role !== 'start') continue;
      if (Math.abs(a.road.t - b.road.t) > 1) continue;
      const gap = Math.hypot(b.at[0] - a.at[0], b.at[1] - a.at[1]);
      if (gap < 0.5 || gap > bestDist) continue;
      if (isWater) {
        const mx = (a.at[0] + b.at[0]) * 0.5;
        const mz = (a.at[1] + b.at[1]) * 0.5;
        if (isWater(mx, mz)) continue;
      }
      const [gx, gz] = [(b.at[0] - a.at[0]) / gap, (b.at[1] - a.at[1]) / gap];
      const alignA = a.dir[0] * gx + a.dir[1] * gz;
      const alignB = b.dir[0] * gx + b.dir[1] * gz;
      if (alignA > 0.55 && alignB > 0.55) {
        const sameName = Boolean(a.road.n && b.road.n && a.road.n === b.road.n);
        if (sameName || gap <= 10.5) {
          bestDist = gap;
          bestJ = j;
        }
      }
    }
    if (bestJ >= 0) {
      const b = deadEnds[bestJ];
      used.add(i);
      used.add(bestJ);
      roads.push({
        p: [[round(a.at[0]), round(a.at[1])], [round(b.at[0]), round(b.at[1])]],
        t: Math.min(a.road.t, b.road.t),
        ow: a.road.ow && b.road.ow ? 1 : 0,
        b: a.road.b && b.road.b ? 1 : 0,
        link: true,
        n: a.road.n || b.road.n || '',
      });
    }
  }
}

/**
 * Normalize Sydney street junctions before building spatial indices and traffic.
 */
export function joinStreets(roadsData, isWater = null) {
  const roads = roadsData.roads || [];
  splitCahillRamp(roads);
  joinWesternDistributor(roads);
  shareTouchingEnds(roads);
  bridgeShortGaps(roads, isWater);
  planTapers(roads);
}

/** The map stops both carriageways just past the King Street ramp: they run on side by side into the covered way. */
function joinWesternDistributor(roads) {
  const find = (x, z) => roads.find((r) => r.t === 1 && [r.p[0], r.p[r.p.length - 1]].some((p) => p[0] === x && p[1] === z));
  find(-864.3, 1104.3)?.p.push([-861.5, 1134], [-860.4, 1186]);
  find(-869.8, 1135.9)?.p.unshift([-874, 1186], [-873.2, 1155]);
  // A 20 m scrap of the same road, joined to nothing
  const scrap = roads.indexOf(find(-850.3, 1311.8));
  if (scrap >= 0) roads.splice(scrap, 1);
}

/** Where a road simply carries on as a narrower one, the wider eases in over its last metres. */
function planTapers(roads) {
  const nodes = new Map();
  for (const r of roads) {
    if (r.t > 3 || !(r.p?.length > 1)) continue;
    r.p.forEach((p, i) => {
      const k = keyOf(p);
      if (!nodes.has(k)) nodes.set(k, []);
      for (const [q, end] of [[r.p[i - 1], 1], [r.p[i + 1], 0]]) {
        if (!q) continue;
        const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        const isEnd = i === 0 || i === r.p.length - 1;
        nodes.get(k).push({ r, end: isEnd ? end : null, dir: [(q[0] - p[0]) / len, (q[1] - p[1]) / len], half: getRoadWidth(r) / 2 });
      }
    });
  }
  for (const arms of nodes.values()) {
    for (const a of arms) {
      if (a.end === null) continue;
      const onward = arms.filter((b) => b.r !== a.r && b.dir[0] * a.dir[0] + b.dir[1] * a.dir[1] < -0.85);
      const gap = a.half - Math.max(...onward.map((b) => b.half));
      if (!onward.length || gap < 0.3) continue;
      a.r.taper ||= [0, 0];
      a.r.taper[a.end] = gap;
    }
  }
}
