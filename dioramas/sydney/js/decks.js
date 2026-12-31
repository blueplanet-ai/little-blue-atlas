import * as THREE from 'three';
import { WATER_LEVEL, WORLD_WIDTH, WORLD_DEPTH, getRoadWidth, laneLayout, taperAt } from './config.js';
import { worldToBridgeLocalXZ } from './landmarks/harbour_bridge.js';
import { createSheet, createAsphaltMaterial, outranks, ROAD_LEVEL } from './streets.js';

/**
 * Raised roads: every mapped bridge except the Harbour Bridge, its approaches and Pyrmont Bridge.
 * planDecks() gives each of them a height that runs smoothly into the streets it joins, and
 * buildDecks() draws them as continuous ribbons with parapets, columns and lane lines.
 */

const STEP = 9;
const KERB = ROAD_LEVEL + 0.02;
const ROAD_GRADE = 0.065;
const STAIR_GRADE = 0.5;
const CLEARANCE = 5.8;
const LIFT = { 1: 7.5, 2: 12.5, 3: 17 }; // deck height above the ground by mapped layer
const PARAPET = 0.32;

const keyOf = ([x, z]) => `${x.toFixed(1)},${z.toFixed(1)}`;
const nameOf = (r) => (r.n || '').toLowerCase();
const lengthOf = (pts) => pts.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);

/** The Bradfield Highway and Cahill lanes that bridges.js draws as one viaduct with the railway. */
export function isHarbourApproach(r) {
  return Boolean(r.b) && r.t === 1 && /bradfield|cahill/.test(nameOf(r)) && r.p.some(([x, z]) => {
    const l = worldToBridgeLocalXZ(x, z);
    return Math.abs(l.lx) < 300 && l.lz > -820 && l.lz < 860;
  });
}

export const isPyrmontBridge = (r) => nameOf(r).includes('pyrmont bridge');

/** Footways that the hand-built bridge, wharves and Luna Park already include. */
function isBuiltElsewhere(r) {
  if (isHarbourApproach(r) || isPyrmontBridge(r)) return true;
  if (r.t < 4) return false;
  return /cahill walk|harbour bridge cycleway|patyegarang/.test(nameOf(r)) || r.p.some(([x, z]) => {
    const l = worldToBridgeLocalXZ(x, z);
    return (Math.abs(l.lx) < 32 && Math.abs(l.lz) < 340)
      || (x > -256 && x < -24 && z > 115 && z < 200)
      || (x > -310 && x < -180 && z > -1410 && z < -1125);
  });
}

function resample(p) {
  const out = [p[0]];
  for (let i = 1; i < p.length; i++) {
    const [a, b] = [p[i - 1], p[i]];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / STEP));
    for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}

function crossingOf(a, b, c, d) {
  const den = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]);
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / den;
  const u = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / den;
  if (t < 0.01 || t > 0.99 || u < 0.01 || u > 0.99) return null;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

// The Cahill Expressway above Circular Quay station (the station roof sets its height)
const QUAY_WEST = -290;
const QUAY_EAST = 6.5;
export const quayDeckY = (getLand) => Math.max(2.6, getLand(-200.25, 231.4)) + 15.6;
const isQuayDeck = (r) => Boolean(r.b) && r.t === 1 && nameOf(r).includes('cahill')
  && r.p.some(([x, z]) => x > -600 && x < 80 && z > 120 && z < 290);

/** Its eastbound lanes leave the Bradfield Highway over Cumberland Street, so the bridge starts there. */
export function splitCahillRamp(roads) {
  const ramp = roads.find((r) => !r.b && keyOf(r.p[r.p.length - 1]) === '-571.0,151.3');
  const at = ramp ? ramp.p.findIndex((p) => keyOf(p) === '-580.2,124.3') : -1;
  if (at < 1) return;
  roads.push({ ...ramp, p: ramp.p.slice(at), b: 1, l: 1 });
  ramp.p = ramp.p.slice(0, at + 1);
}

/** Sets road.deck = [[x, y, z], …] on every raised road; clears road.b where nothing passes below. */
export function planDecks(roadsData, getLand, isWater) {
  const roads = roadsData.roads || [];
  const inside = ([x, z]) => Math.abs(x) < WORLD_WIDTH / 2 - 25 && Math.abs(z) < WORLD_DEPTH / 2 - 25;
  const raised = roads.filter((r) => r.b && r.p?.length > 1 && !isBuiltElsewhere(r));
  const others = roads.filter((r) => !r.b && r.t <= 3 && r.p?.length > 1);
  const rails = (roadsData.rail || []).filter((r) => !r.b && r.p?.length > 1);
  const streetY = (x, z) => Math.max(2.45, getLand(x, z)) + KERB;

  const surface = new Set();
  for (const r of roads) if (!r.b && r.p) for (const p of r.p) surface.add(keyOf(p));

  // Bridges that share an end belong together
  const byNode = new Map();
  for (const r of raised) for (const p of r.p) {
    const k = keyOf(p);
    if (!byNode.has(k)) byNode.set(k, []);
    byNode.get(k).push(r);
  }
  const groupOf = new Map();
  const groups = [];
  for (const start of raised) {
    if (groupOf.has(start)) continue;
    const group = [];
    const queue = [start];
    groupOf.set(start, group);
    while (queue.length) {
      const r = queue.pop();
      group.push(r);
      for (const p of r.p) for (const next of byNode.get(keyOf(p))) {
        if (groupOf.has(next)) continue;
        groupOf.set(next, group);
        queue.push(next);
      }
    }
    groups.push(group);
  }

  const crossingsOf = (r) => {
    const hits = [];
    for (const list of [others, rails]) for (const o of list) {
      for (let i = 1; i < r.p.length; i++) for (let k = 1; k < o.p.length; k++) {
        const at = crossingOf(r.p[i - 1], r.p[i], o.p[k - 1], o.p[k]);
        if (at) hits.push(at);
      }
    }
    return hits;
  };

  for (const group of groups) {
    const isRoad = group.some((r) => r.t <= 3);
    const isViaduct = isRoad && group.reduce((sum, r) => sum + lengthOf(r.p), 0) > 150;
    const hits = isViaduct ? [] : group.flatMap(crossingsOf);

    if (group.some(isQuayDeck)) {
      planQuayDeck(group, streetY, getLand);
      continue;
    }
    if (isRoad && !isViaduct && !hits.length) {
      for (const r of group) { r.b = 0; r.level = true; }
      continue;
    }

    // One graph of points for the whole group
    const nodes = new Map();
    const lines = group.map((r) => {
      const line = resample(r.p);
      return line.map((p, i) => {
        const k = keyOf(p);
        if (!nodes.has(k)) nodes.set(k, { x: p[0], z: p[1], next: [], base: 0, y: 0, fixed: false });
        const node = nodes.get(k);
        node.want = Math.min(node.want ?? Infinity, LIFT[r.l || 1] || LIFT[1]);
        if (i) {
          const before = nodes.get(keyOf(line[i - 1]));
          const d = Math.hypot(node.x - before.x, node.z - before.z);
          node.next.push([before, d]);
          before.next.push([node, d]);
        }
        return node;
      });
    });
    for (const [k, n] of nodes) {
      n.base = isRoad ? streetY(n.x, n.z) : (isWater(n.x, n.z) ? WATER_LEVEL + 2.45 : Math.max(WATER_LEVEL + 2.45, getLand(n.x, n.z) + 0.45));
      n.fixed = surface.has(k) || (n.next.length < 2 && inside([n.x, n.z]));
      n.y = isViaduct ? (n.fixed ? n.base : Math.max(9.2, getLand(n.x, n.z) + n.want)) : n.base;
    }
    if (isViaduct) {
      // No steeper than a motorway ramp, down to every street it joins
      for (let pass = 0; pass < 400; pass++) {
        let moved = false;
        for (const n of nodes.values()) for (const [m, d] of n.next) {
          const most = m.y + d * ROAD_GRADE;
          if (!n.fixed && n.y > most + 1e-3) { n.y = Math.max(n.base, most); moved = n.y === most || moved; }
        }
        if (!moved) break;
      }
      for (let pass = 0; pass < 4; pass++) {
        const eased = [...nodes.values()].map((n) => (n.fixed || !n.next.length ? n.y
          : Math.max(n.base, n.y * 0.5 + (0.5 * n.next.reduce((sum, [m]) => sum + m.y, 0)) / n.next.length)));
        [...nodes.values()].forEach((n, i) => { n.y = eased[i]; });
      }
    } else {
      const grade = isRoad ? ROAD_GRADE * 1.4 : STAIR_GRADE;
      for (const n of nodes.values()) {
        if (isRoad && n.fixed) continue;
        for (const [x, z] of hits) {
          n.y = Math.max(n.y, streetY(x, z) + CLEARANCE - Math.max(0, Math.hypot(n.x - x, n.z - z) - 5) * grade);
        }
      }
    }
    group.forEach((r, i) => { r.deck = lines[i].map((n) => [n.x, n.y, n.z]); });
  }
}

function planQuayDeck(group, streetY, getLand) {
  const top = quayDeckY(getLand);
  for (const r of group) {
    const line = resample(r.p);
    const [first, last] = [line[0], line[line.length - 1]];
    const eastbound = last[0] > first[0];
    // Eastbound comes off the highway; westbound runs into its tunnel lower down
    const west = eastbound ? [-580.2, 124.3] : [-530, 201.8];
    const westY = streetY(...west);
    const outer = first[0] > last[0] ? first : last;
    const eastY = streetY(69, 266);
    const settle = outer[0] > 60 ? streetY(...outer) - THREE.MathUtils.lerp(top, eastY, (outer[0] - QUAY_EAST) / (69 - QUAY_EAST)) : 0;
    const y = (x) => {
      if (x < QUAY_WEST) return THREE.MathUtils.lerp(top, westY, Math.min(1, (QUAY_WEST - x) / (QUAY_WEST - west[0])));
      if (x > QUAY_EAST) return THREE.MathUtils.lerp(top, eastY, (x - QUAY_EAST) / (69 - QUAY_EAST)) + settle * THREE.MathUtils.smoothstep(x, 36, outer[0]);
      return top;
    };
    r.deck = line.map(([x, z]) => [x, y(x), z]);
    // Cahill Walk runs along the harbour side of the eastbound lanes
    if (eastbound) r.walk = 3.2;
  }
}

/** Height of a raised road at a spot on it. */
export function deckHeightAt(road, x, z) {
  let best = Infinity;
  let y = road.deck[0][1];
  for (let i = 1; i < road.deck.length; i++) {
    const [a, b] = [road.deck[i - 1], road.deck[i]];
    const [dx, dz] = [b[0] - a[0], b[2] - a[2]];
    const f = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1)));
    const d = Math.hypot(a[0] + dx * f - x, a[2] + dz * f - z);
    if (d < best) { best = d; y = a[1] + (b[1] - a[1]) * f; }
  }
  return y;
}

/** Lowers mapped buildings whose roof would come up through a raised road, and leaves out those with no room below it. */
export function fitBuildingsUnderDecks(buildingsData, roadsData, getLand, approachHeight) {
  const list = (buildingsData.buildings || []).filter((b) => b.p?.length > 2 && (Number(b.h) || 10) < 30).map((b) => {
    const [xs, zs] = [b.p.map((p) => p[0]), b.p.map((p) => p[1])];
    return { b, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), room: Infinity };
  });
  const contains = (ring, x, z) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [[ax, az], [bx, bz]] = [ring[i], ring[j]];
      if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
    }
    return inside;
  };
  for (const r of roadsData.roads || []) {
    if (r.t > 3 || !(r.deck || isHarbourApproach(r))) continue;
    const line = r.deck || resample(r.p).map(([x, z]) => [x, approachHeight(x, z, getLand), z]);
    const half = getRoadWidth(r) / 2;
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      const len = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
      for (const f of [0, 0.5, 1]) for (const off of [-half, 0, half]) {
        const x = a[0] + (b[0] - a[0]) * f - ((b[2] - a[2]) / len) * off;
        const z = a[2] + (b[2] - a[2]) * f + ((b[0] - a[0]) / len) * off;
        for (const e of list) {
          if (x < e.x0 || x > e.x1 || z < e.z0 || z > e.z1 || !contains(e.b.p, x, z)) continue;
          e.base ??= Math.min(...e.b.p.map((p) => getLand(p[0], p[1])));
          e.room = Math.min(e.room, a[1] + (b[1] - a[1]) * f - 3 - e.base);
        }
      }
    }
  }
  for (const { b, room } of list) {
    if (room >= (Number(b.h) || 10)) continue;
    if (room < 3.2) b.p = [];
    else b.h = room;
  }
}

export function buildDecks(roadsData, getLand, isWater) {
  const group = new THREE.Group();
  group.name = 'SydneyRaisedRoads';
  const roads = roadsData.roads || [];
  const decks = roads.filter((r) => r.deck?.length > 1);
  const streets = roads.filter((r) => !r.b && r.t <= 3 && r.p?.length > 1);
  const asphalt = createSheet();
  const marking = createSheet();
  const walk = createSheet();
  const concrete = [];
  const columns = [];

  // Where every raised road and every street runs
  const CELL = 30;
  const grid = new Map();
  const register = (road, a, b, y0, y1, half) => {
    const seg = { road, a, b, y0, y1, half, lane: laneLayout(road).half };
    const pad = half + 3;
    for (let gx = Math.floor((Math.min(a[0], b[0]) - pad) / CELL); gx <= Math.floor((Math.max(a[0], b[0]) + pad) / CELL); gx++) {
      for (let gz = Math.floor((Math.min(a[1], b[1]) - pad) / CELL); gz <= Math.floor((Math.max(a[1], b[1]) + pad) / CELL); gz++) {
        const k = `${gx},${gz}`;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(seg);
      }
    }
  };
  for (const r of decks) {
    const half = getRoadWidth(r) / 2;
    for (let i = 1; i < r.deck.length; i++) {
      const [a, b] = [r.deck[i - 1], r.deck[i]];
      register(r, [a[0], a[2]], [b[0], b[2]], a[1], b[1], half);
    }
  }
  for (const r of streets) {
    const half = getRoadWidth(r) / 2;
    for (let i = 1; i < r.p.length; i++) register(r, r.p[i - 1], r.p[i], null, null, half);
  }
  /** Is this spot on the roadway of another road at about the same height? */
  const covered = (road, x, y, z, test) => {
    for (const s of grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) || []) {
      if (s.road === road) continue;
      const [dx, dz] = [s.b[0] - s.a[0], s.b[1] - s.a[1]];
      const len = Math.hypot(dx, dz) || 1;
      const along = ((x - s.a[0]) * dx + (z - s.a[1]) * dz) / len;
      if (along < 0.05 || along > len - 0.05) continue;
      const across = Math.abs((x - s.a[0]) * dz - (z - s.a[1]) * dx) / len;
      if (across > s.half) continue;
      const sy = s.y0 === null ? Math.max(2.45, getLand(x, z)) + KERB : s.y0 + ((s.y1 - s.y0) * along) / len;
      if (Math.abs(sy - y) < 1.4 && test(s, across)) return true;
    }
    return false;
  };

  // The road that carries straight on from an end, so two decks share one mitred edge
  const ends = new Map();
  for (const r of decks) {
    const n = r.deck.length;
    for (const [p, q] of [[r.deck[0], r.deck[1]], [r.deck[n - 1], r.deck[n - 2]]]) {
      const k = keyOf([p[0], p[2]]);
      if (!ends.has(k)) ends.set(k, []);
      const len = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1;
      ends.get(k).push({ road: r, dir: [(q[0] - p[0]) / len, (q[2] - p[2]) / len] });
    }
  }
  const onward = (road, p, dir) => {
    let best = null;
    let most = 0.8;
    for (const e of ends.get(keyOf([p[0], p[2]])) || []) {
      const cos = e.dir[0] * dir[0] + e.dir[1] * dir[1];
      if (e.road !== road && cos > most) { most = cos; best = e.dir; }
    }
    return best;
  };

  const box = (a, b, side0, side1, up, down0, down1) => {
    // A bar between two cross-sections: side offsets across the road, heights around the deck
    const at = (s, edge, h) => atSide(s, edge - Math.sign(edge) * s.taper, h);
    const atSide = (s, off, h) => [s.p[0] + s.n[0] * off, s.p[1] + h, s.p[2] + s.n[1] * off];
    const [p, q, r, s] = [at(a, side0, up), at(a, side1, up), at(b, side1, up), at(b, side0, up)];
    const [P, Q, R, S] = [at(a, side0, down0), at(a, side1, down0), at(b, side1, down1), at(b, side0, down1)];
    for (const [i, j, k, l] of [[p, q, r, s], [S, R, Q, P], [P, p, s, S], [q, Q, R, r], [P, Q, q, p], [s, r, R, S]]) {
      concrete.push(...i, ...j, ...k, ...i, ...k, ...l);
    }
  };

  for (const r of decks) {
    const n = r.deck.length;
    const half = getRoadWidth(r) / 2;
    const isPath = r.t > 3;
    const dirs = [];
    for (let i = 1; i < n; i++) {
      const [a, b] = [r.deck[i - 1], r.deck[i]];
      const len = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
      dirs.push([(b[0] - a[0]) / len, (b[2] - a[2]) / len]);
    }
    const before = onward(r, r.deck[0], dirs[0].map((v) => -v));
    const after = onward(r, r.deck[n - 1], dirs[n - 2]);
    const incoming = [before ? before.map((v) => -v) : dirs[0], ...dirs];
    const outgoing = [...dirs, after || dirs[n - 2]];
    const spots = r.deck.map((p, i) => {
      const d = [incoming[i][0] + outgoing[i][0], incoming[i][1] + outgoing[i][1]];
      const len = Math.hypot(...d) || 1;
      const cos = Math.max(0.6, (d[0] * outgoing[i][0] + d[1] * outgoing[i][1]) / len);
      return { p, n: [-d[1] / len / cos, d[0] / len / cos], dir: outgoing[i] }; // n points right
    });
    const [left, right] = [-half - (r.walk || 0), half];
    const total = lengthOf(r.deck.map((p) => [p[0], p[2]]));
    let along = 0;
    spots.forEach((s, i) => {
      if (i) along += Math.hypot(s.p[0] - spots[i - 1].p[0], s.p[2] - spots[i - 1].p[2]);
      s.taper = taperAt(r, along, total);
    });
    const at = (s, edge, h = 0) => {
      const off = edge - Math.sign(edge) * s.taper;
      return [s.p[0] + s.n[0] * off, s.p[1] + h, s.p[2] + s.n[1] * off];
    };
    const ground = (s) => Math.min(getLand(...at(s, left).filter((_, i) => i !== 1)), getLand(...at(s, right).filter((_, i) => i !== 1)));

    const isOutside = (s) => [left, right].some((off) => Math.abs(at(s, off)[0]) > WORLD_WIDTH / 2 || Math.abs(at(s, off)[2]) > WORLD_DEPTH / 2);

    let sinceColumn = 14;
    for (let i = 1; i < n; i++) {
      const [a, b] = [spots[i - 1], spots[i]];
      if (isOutside(a) || isOutside(b)) continue;
      const len = Math.hypot(b.p[0] - a.p[0], b.p[2] - a.p[2]);
      if (isPath) {
        walk.quad(at(a, left), at(a, right), at(b, right), at(b, left));
      } else {
        asphalt.quad(at(a, -half), at(a, half), at(b, half), at(b, -half));
        if (r.walk) box(a, b, left, -half, 0.22, -0.3, -0.3);
      }
      // Near the ground the deck becomes a solid ramp
      const wet = isWater(a.p[0], a.p[2]);
      const drop = (s) => {
        const gap = s.p[1] - ground(s);
        return gap < (isPath ? 1.2 : 4) && !wet ? Math.min(-0.5, -gap - 0.6) : (isPath ? -0.45 : -1.2);
      };
      box(a, b, left - PARAPET, right + PARAPET, -0.05, drop(a), drop(b));

      const mid = [(a.p[0] + b.p[0]) / 2, (a.p[1] + b.p[1]) / 2, (a.p[2] + b.p[2]) / 2];
      const nm = [(a.n[0] + b.n[0]) / 2, (a.n[1] + b.n[1]) / 2];
      for (const side of [-1, 1]) {
        const edge = side < 0 ? left : right;
        // Parapets leave the way free where another road joins
        const probe = [0.15, 0.5, 0.85].some((f) => {
          const [x, y, z] = [0, 1, 2].map((c) => a.p[c] + (b.p[c] - a.p[c]) * f);
          return covered(r, x + nm[0] * (edge + side * 0.2), y, z + nm[1] * (edge + side * 0.2), (s, across) => across < s.half - 0.1);
        });
        if (probe) continue;
        const height = isPath ? 0.95 : 0.85;
        box(a, b, side < 0 ? edge - PARAPET : edge, side < 0 ? edge : edge + PARAPET, height, isPath ? 0.5 : -0.1, isPath ? 0.5 : -0.1);
      }

      sinceColumn += len;
      const gap = mid[1] - Math.max(-1, getLand(mid[0], mid[2]));
      if (sinceColumn > (isPath ? 22 : 27) && gap > 4 && !isWater(mid[0], mid[2])
        && !onStreet(mid[0], mid[2], mid[1])) {
        columns.push({ x: mid[0], z: mid[2], top: mid[1] - 0.6, gap: gap + 0.6, wide: isPath ? 0.9 : Math.min(3.6, half * 0.7), turn: Math.atan2(dirs[i - 1][0], dirs[i - 1][1]) });
        sinceColumn = 0;
      }
    }

    if (isPath) continue;
    const layout = laneLayout(r);
    const line = (off, from, to, wide) => {
      // Follows the deck between two distances along the road
      let gone = 0;
      for (let i = 1; i < n; i++) {
        const [a, b] = [spots[i - 1], spots[i]];
        const len = Math.hypot(b.p[0] - a.p[0], b.p[2] - a.p[2]);
        const [f0, f1] = [Math.max(0, (from - gone) / len), Math.min(1, (to - gone) / len)];
        gone += len;
        if (f1 <= f0 || isOutside(a) || isOutside(b)) continue;
        const spot = (f, e) => [0, 1, 2].map((c) => {
          const p = a.p[c] + (b.p[c] - a.p[c]) * f;
          if (c === 1) return p + 0.07;
          const k = c / 2;
          return p + (a.n[k] + (b.n[k] - a.n[k]) * f) * (off - (wide.solid ? Math.sign(off) * (a.taper + (b.taper - a.taper) * f) : 0) + e);
        });
        if (!wide.solid && Math.abs(off) > half - Math.max(a.taper, b.taper) - 1.6) continue;
        const m = spot((f0 + f1) / 2, 0);
        if (covered(r, ...m, (s, across) => (outranks(s.road, r) ? across < s.lane + 0.45 : wide.solid && across < s.lane - 0.45))) continue;
        marking.quad(spot(f0, -wide.w), spot(f0, wide.w), spot(f1, wide.w), spot(f1, -wide.w));
      }
    };
    for (const off of layout.dashes) for (let d = 1.5; d + 3 < total; d += 9) line(off, d, d + 3, { w: 0.12 });
    for (const off of layout.solids) for (let d = 0; d < total; d += 3) line(off, d, Math.min(total, d + 3), { w: 0.1, solid: true });
  }

  function onStreet(x, z, y) {
    for (const s of grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) || []) {
      const [dx, dz] = [s.b[0] - s.a[0], s.b[1] - s.a[1]];
      const f = Math.min(1, Math.max(0, ((x - s.a[0]) * dx + (z - s.a[1]) * dz) / (dx * dx + dz * dz || 1)));
      const sy = s.y0 === null ? -99 : s.y0 + (s.y1 - s.y0) * f;
      if (sy < y - 2 && Math.hypot(s.a[0] + dx * f - x, s.a[1] + dz * f - z) < s.half + 1.6) return true;
    }
    return false;
  }

  const roadway = asphalt.mesh('SydneyRaisedAsphalt', createAsphaltMaterial(), 9);
  const paving = walk.mesh('SydneyFootbridges', new THREE.MeshStandardMaterial({ color: 0xb9b3a8, roughness: 0.88 }), 6);
  const lines = marking.mesh('SydneyRoadMarkingsRaised', new THREE.MeshStandardMaterial({
    color: 0xe9ebec, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
  }), 1);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(concrete, 3));
  geo.computeVertexNormals();
  const stone = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xbcb7ad, roughness: 0.86, side: THREE.DoubleSide }));
  stone.name = 'SydneyRaisedRoadConcrete';
  stone.castShadow = stone.receiveShadow = true;
  group.add(roadway, paving, lines, stone);

  const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x9f9b92, roughness: 0.88 }), columns.length);
  const dummy = new THREE.Object3D();
  columns.forEach((c, i) => {
    dummy.position.set(c.x, c.top - c.gap / 2, c.z);
    dummy.rotation.set(0, c.turn, 0);
    dummy.scale.set(c.wide, c.gap, 1.3);
    dummy.updateMatrix();
    posts.setMatrixAt(i, dummy.matrix);
  });
  posts.name = 'SydneyRaisedRoadColumns';
  posts.castShadow = posts.receiveShadow = true;
  group.add(posts);
  return { group };
}
