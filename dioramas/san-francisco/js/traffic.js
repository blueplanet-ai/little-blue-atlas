import * as THREE from 'three';
import { WORLD_WIDTH, WORLD_DEPTH } from './config.js';

/**
 * Traffic lights and the vehicles that obey them.
 *
 * Vehicles drive along lanes. Where lanes cross there is a junction, and cars may turn from one lane into another
 * there. A street that ends always sends its cars into the next one, so cars only come and go at the slab's edge. Junctions with lights give each
 * direction its turn (green, yellow, a moment of red for everyone). The others let one direction through at a time.
 * Vehicles stop at the painted line, keep their distance, and stay out of a junction they could not leave.
 */

const GREEN = 13;
const SIDE_GREEN = 7; // for a side street that has no cars of its own
const YELLOW = 3;
const ALL_RED = 2;
const PULL = 2.4; // m/s², setting off
const BRAKE = 3.4; // m/s², stopping
const STUCK = 80; // seconds a car may stand still before it fades out and starts elsewhere
const GAP = 2.6; // metres between bumpers in a queue
const TURN_SPEED = 6; // m/s
const TURN_IN = 8; // metres before and after the crossing point where a turn begins and ends
const EDGE = 30; // a lane that ends this close to the slab's edge leaves the model

// Share of the cars that are out, by hour: rush hours around 8:00 and 17:30, quiet around 3:00
const DEMAND = [
  [0, 0.3], [3, 0.14], [5, 0.26], [7, 0.8], [8, 1], [9.5, 0.8], [12, 0.72], [15, 0.78],
  [16.5, 0.95], [17.5, 1], [18.5, 0.92], [20, 0.68], [22, 0.46], [24, 0.3],
];
export function trafficDemand(hour) {
  const h = ((hour % 24) + 24) % 24;
  for (let i = 1; i < DEMAND.length; i++) {
    const [h1, d1] = DEMAND[i];
    if (h > h1) continue;
    const [h0, d0] = DEMAND[i - 1];
    return d0 + ((d1 - d0) * (h - h0)) / (h1 - h0);
  }
  return DEMAND[0][1];
}

const LENS = {
  red: [new THREE.Color(1.0, 0.13, 0.09), new THREE.Color(0.035, 0.006, 0.005)],
  yellow: [new THREE.Color(1.0, 0.66, 0.08), new THREE.Color(0.03, 0.02, 0.004)],
  green: [new THREE.Color(0.1, 0.95, 0.38), new THREE.Color(0.004, 0.028, 0.012)],
};
const LAMPS = ['red', 'yellow', 'green'];

/** A smooth bend from one lane to another. `p` and `q` are places with a heading. Works like a street's own curve. */
function bend(p, q) {
  const d = Math.hypot(q.x - p.x, q.z - p.z);
  const angle = Math.acos(THREE.MathUtils.clamp(p.ux * q.ux + p.uz * q.uz, -1, 1));
  const h = angle < 0.05 ? d / 3 : ((4 / 3) * Math.tan(angle / 4) * d) / (2 * Math.sin(angle / 2));
  const xs = [p.x, p.x + p.ux * h, q.x - q.ux * h, q.x];
  const zs = [p.z, p.z + p.uz * h, q.z - q.uz * h, q.z];
  const at = (c, u) => { const w = 1 - u; return w * w * w * c[0] + 3 * w * w * u * c[1] + 3 * w * u * u * c[2] + u * u * u * c[3]; };
  const slope = (c, u) => { const w = 1 - u; return w * w * (c[1] - c[0]) + 2 * w * u * (c[2] - c[1]) + u * u * (c[3] - c[2]); };
  const N = 20;
  const far = [0];
  for (let i = 1; i <= N; i++) far.push(far[i - 1] + Math.hypot(at(xs, i / N) - at(xs, (i - 1) / N), at(zs, i / N) - at(zs, (i - 1) / N)));
  const length = far[N];
  return {
    length,
    getSegmentHeadingAt(t, dir, pos, next) {
      const want = THREE.MathUtils.clamp(t, 0, 1) * length;
      let i = 1;
      while (i < N && far[i] < want) i++;
      const u = (i - 1 + (want - far[i - 1]) / (far[i] - far[i - 1] || 1)) / N;
      pos.set(at(xs, u), 0, at(zs, u));
      return next.set(pos.x + slope(xs, u), 0, pos.z + slope(zs, u));
    },
  };
}

const axisCos = (ax, az, bx, bz) => Math.abs(ax * bx + az * bz);

export function createTraffic() {
  const group = new THREE.Group();
  group.name = 'TrafficLights';
  const heads = []; // { x, z, ux, uz, lamps: { red: [Vector3], … } } where x, z is the junction the head belongs to
  const lanes = [];
  const vehicles = [];
  const stopLines = [];
  let junctions = null;
  let lensInst = null;
  let clock = 0;
  let demand = 1;
  let marketClosed = false;

  /**
   * A lane is a path plus a direction and a sideways offset. `s` is metres travelled along it.
   * `share` says how much of the car traffic belongs here, `slot` is 0 for the inner and 1 for the outer of two lanes.
   */
  function addLane({ curve, length, dir = 1, offset = 0, share = 0, speed = 14, lift = 0.53, slot = -1, isMarket = false, name = '' }) {
    const lane = {
      curve, length, dir, offset, share, speed, lift, slot, isMarket, name,
      stops: [], vehicles: [], samples: [], turns: [], count: 0, want: 0, usable: share > 0, last: length, fadeIn: true, fadeOut: true,
    };
    lanes.push(lane);
    return lane;
  }

  /** A short lane that carries a vehicle from one lane into another. */
  function addLink(from, at, to, into, speed = TURN_SPEED) {
    const curve = bend(locate(from, at, {}), locate(to, into, {}));
    const path = {
      curve, length: curve.length, dir: 1, offset: 0, share: 0, speed, lift: Math.max(from.lift, to.lift), isMarket: from.isMarket && to.isMarket,
      stops: [], vehicles: [], turns: [], isLink: true,
    };
    return { from, at, path, to, into, speed, j: null, weight: 1 };
  }

  /** At the end of a line that stays inside the model, buses and streetcars turn round into the lane back. */
  function turnBack(from, to) {
    const end = locate(from, from.length, {});
    const start = locate(to, 0, {});
    if (fromEdge(end) < EDGE || Math.hypot(end.x - start.x, end.z - start.z) > 45) return;
    from.back = addLink(from, from.length, to, 0, 4);
    from.fadeOut = false;
    to.fadeIn = false;
  }

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const tOf = (lane, s) => (lane.dir > 0 ? s / lane.length : 1 - s / lane.length);
  function locate(lane, s, out) {
    lane.curve.getSegmentHeadingAt(tOf(lane, s), lane.dir, a, b);
    let ux = b.x - a.x;
    let uz = b.z - a.z;
    const l = Math.hypot(ux, uz) || 1;
    ux /= l;
    uz /= l;
    out.x = a.x - uz * lane.offset;
    out.z = a.z + ux * lane.offset;
    out.ux = ux;
    out.uz = uz;
    return out;
  }

  const fromEdge = (p) => Math.min(WORLD_WIDTH / 2 - Math.abs(p.x), WORLD_DEPTH / 2 - Math.abs(p.z));

  function addVehicle(lane, s, { speed, half = 2.4, car = false, onEnd = null }) {
    const v = { lane, s, speed, v: speed * 0.6, half, wide: car ? 1 : 1.65, car, onEnd, on: true, show: 1, x: 0, z: 0, ux: 0, uz: 1, waited: 0, turn: null, kept: false };
    lane.vehicles.push(v);
    vehicles.push(v);
    return v;
  }

  // ---- Junctions, worked out once everything has been placed ----

  const CELL = 24;
  const segments = new Map(); // short pieces of every lane, by grid cell
  const cellKey = (gx, gz) => gx * 4096 + gz;
  function* around(x, z) {
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gz = cz - 1; gz <= cz + 1; gz++) yield* segments.get(cellKey(gx, gz)) || [];
  }

  function findCrossings() {
    const STEP = 5;
    const crossings = [];
    for (const lane of lanes) {
      const n = Math.max(2, Math.ceil(lane.length / STEP));
      for (let i = 0; i <= n; i++) lane.samples.push({ s: (i / n) * lane.length, ...locate(lane, (i / n) * lane.length, {}) });
      for (let i = 0; i < n; i++) {
        const p = lane.samples[i];
        const q = lane.samples[i + 1];
        const x = (p.x + q.x) / 2;
        const z = (p.z + q.z) / 2;
        const rx = q.x - p.x, rz = q.z - p.z;
        for (const o of around(x, z)) {
          if (o.lane === lane || Math.abs(o.x - x) + Math.abs(o.z - z) > 11) continue;
          const sx = o.q.x - o.p.x, sz = o.q.z - o.p.z;
          const den = rx * sz - rz * sx;
          const sin = Math.abs(den) / ((Math.hypot(rx, rz) * Math.hypot(sx, sz)) || 1);
          if (sin < 0.42) continue;
          const t = ((o.p.x - p.x) * sz - (o.p.z - p.z) * sx) / den;
          const u = ((o.p.x - p.x) * rz - (o.p.z - p.z) * rx) / den;
          if (t < 0 || t > 1 || u < 0 || u > 1) continue;
          crossings.push({ x: p.x + rx * t, z: p.z + rz * t, at: [[lane, p.s + (q.s - p.s) * t], [o.lane, o.p.s + (o.q.s - o.p.s) * u]] });
        }
        const key = cellKey(Math.floor(x / CELL), Math.floor(z / CELL));
        if (!segments.has(key)) segments.set(key, []);
        segments.get(key).push({ lane, p, q, x, z });
      }
    }
    return crossings;
  }

  // ---- Turning from one street into another ----

  /** Adds the way from `from` into `to`, whose lines cross at `sa` and `sb` metres (these may lie past an end). */
  function addTurn(from, sa, to, sb) {
    const at = THREE.MathUtils.clamp(sa - TURN_IN, 0, from.length - 1);
    const into = THREE.MathUtils.clamp(sb + TURN_IN, 1, to.length);
    if (from.turns.some((t) => t.to === to && Math.abs(t.at - at) < 25)) return;
    const p = locate(from, at, {});
    const q = locate(to, into, {});
    const dx = q.x - p.x;
    const dz = q.z - p.z;
    const d = Math.hypot(dx, dz);
    const straight = p.ux * q.ux + p.uz * q.uz;
    if (d < 1.5 || d > 46 || straight < -0.6) return; // never back the way it came
    if (dx * p.ux + dz * p.uz < 0.3 * d || dx * q.ux + dz * q.uz < 0.3 * d) return;
    const link = addLink(from, at, to, into, straight > 0.9 ? Math.min(from.speed, to.speed) : TURN_SPEED);
    const right = p.ux * q.uz - p.uz * q.ux > 0;
    if (straight < 0.8) {
      // Right turns from and into the outer lane, left turns from and into the inner one
      if (from.slot >= 0 && from.slot !== (right ? 1 : 0)) link.weight *= 0.04;
      if (to.slot >= 0 && to.slot !== (right ? 1 : 0)) link.weight *= 0.3;
    } else {
      link.weight *= from.slot >= 0 && to.slot >= 0 && from.slot !== to.slot ? 0.2 : 3;
    }
    from.turns.push(link);
  }

  function findTurns(crossings) {
    for (const { at: [[p, sp], [q, sq]] } of [...crossings]) {
      if (!p.share || !q.share) continue;
      addTurn(p, sp, q, sq);
      addTurn(q, sq, p, sp);
    }
    // Streets often stop just short of the lane they lead to
    for (const lane of lanes) {
      if (!lane.share) continue;
      for (const isEnd of [true, false]) {
        const tip = lane.samples[isEnd ? lane.samples.length - 1 : 0];
        if (fromEdge(tip) < EDGE) continue;
        const nearest = new Map();
        for (const o of around(tip.x, tip.z)) {
          if (o.lane === lane || !o.lane.share) continue;
          const d = Math.hypot(o.x - tip.x, o.z - tip.z);
          if (d < 26 && d < (nearest.get(o.lane)?.d ?? Infinity)) nearest.set(o.lane, { d, p: o.p });
        }
        for (const [other, { p }] of nearest) {
          const den = tip.ux * p.uz - tip.uz * p.ux;
          const dx = p.x - tip.x;
          const dz = p.z - tip.z;
          let mine = tip.s;
          let theirs;
          if (Math.abs(den) > 0.4) {
            const e = (dx * p.uz - dz * p.ux) / den;
            const f = (dx * tip.uz - dz * tip.ux) / den;
            if (Math.abs(e) > 26 || Math.abs(f) > 26) continue;
            mine += e;
            theirs = p.s + f;
            if (isEnd ? e > 0 : e < 0) crossings.push({ x: tip.x + tip.ux * e, z: tip.z + tip.uz * e, at: [[lane, tip.s], [other, THREE.MathUtils.clamp(theirs, 0, other.length)]] });
          } else {
            theirs = p.s - (dx * p.ux + dz * p.uz);
          }
          if (isEnd) addTurn(lane, mine, other, theirs);
          else addTurn(other, theirs, lane, mine);
        }
      }
    }

    // Leave out turns into streets with no way on, until every turn that is left leads somewhere
    for (const lane of lanes) {
      lane.turns.sort((p, q) => p.at - q.at);
      lane.fadeIn &&= !lane.share || fromEdge(lane.samples[0]) < EDGE;
      lane.fadeOut &&= !lane.share || fromEdge(lane.samples[lane.samples.length - 1]) < EDGE;
    }
    for (let changed = true; changed;) {
      changed = false;
      for (const lane of lanes) {
        if (!lane.usable) continue;
        lane.turns = lane.turns.filter((t) => t.to.usable && t.into < t.to.last - 2);
        const last = lane.fadeOut ? lane.length : lane.turns.length ? lane.turns[lane.turns.length - 1].at : 0;
        if (last === lane.last) continue;
        changed = true;
        lane.last = last;
        lane.usable = last > 0;
      }
    }
  }

  /** Decides where a car leaves the lane it is on. */
  function plan(v) {
    v.turn = null;
    const { lane } = v;
    const options = lane.turns.filter((t) => t.at > v.s + 1 && !(marketClosed && t.to.isMarket));
    for (let i = 0; i < options.length;) {
      let k = i;
      while (k < options.length && options[k].at - options[i].at < 25) k++;
      const here = options.slice(i, k).map((t) => [t, (t.weight * (t.to.want + 0.05)) / (t.to.count + 1)]);
      i = k;
      const must = k === options.length && (!lane.fadeOut || v.kept); // someone riding along stays in the city
      const total = here.reduce((sum, [, w]) => sum + w, 0);
      if (!must && Math.random() > 0.2 * Math.min(1, total)) continue;
      let r = Math.random() * total;
      for (const [t, w] of here) {
        v.turn = t;
        r -= w;
        if (r <= 0) break;
      }
      return;
    }
    if (!lane.fadeOut) v.leaving = true;
  }

  function build() {
    const crossings = findCrossings();
    findTurns(crossings);
    const nearest = (list, x, z, within) => {
      let best = null;
      let bestD = within;
      for (const j of list) {
        const d = Math.hypot(j.x - x, j.z - z);
        if (d < bestD) { bestD = d; best = j; }
      }
      return best;
    };

    junctions = [];
    for (const h of heads) {
      let j = nearest(junctions, h.x, h.z, 24);
      if (!j) {
        j = { x: h.x, z: h.z, lit: true, heads: [], crossings: [] };
        junctions.push(j);
      }
      j.heads.push(h);
    }
    for (const c of crossings) {
      let j = nearest(junctions, c.x, c.z, 30);
      if (!j) {
        j = { x: c.x, z: c.z, lit: false, heads: [], crossings: [] };
        junctions.push(j);
      }
      j.crossings.push(c);
    }

    // Two junctions with no room for a car between them work as one, or cars would block each other
    const along = new Map();
    for (const j of junctions) {
      for (const c of j.crossings) {
        for (const [lane, s] of c.at) {
          if (!along.has(lane)) along.set(lane, []);
          along.get(lane).push({ s, j });
        }
      }
    }
    const merged = new Map();
    const whole = (j) => { while (merged.has(j)) j = merged.get(j); return j; };
    for (const list of along.values()) {
      list.sort((p, q) => p.s - q.s);
      for (let i = 1; i < list.length; i++) {
        let p = whole(list[i - 1].j);
        let q = whole(list[i].j);
        if (p === q || (p.lit && q.lit) || list[i].s - list[i - 1].s > 23) continue;
        if (Math.hypot(p.x - q.x, p.z - q.z) > 48) continue;
        if (q.lit) [p, q] = [q, p];
        p.crossings.push(...q.crossings);
        merged.set(q, p);
      }
    }
    junctions = junctions.filter((j) => !merged.has(j));

    for (const j of junctions) {
      // The stretch of each lane that lies inside this junction
      const spans = new Map();
      const mark = (lane, s) => {
        // A lane can pass the same junction twice (a cable car loop), far apart along the way
        const list = spans.get(lane) || [];
        spans.set(lane, list);
        const near = list.find((r) => s > r.from - 60 && s < r.to + 60);
        if (near) {
          near.from = Math.min(near.from, s);
          near.to = Math.max(near.to, s);
        } else list.push({ from: s, to: s });
      };
      for (const c of j.crossings) for (const [lane, s] of c.at) mark(lane, s);
      if (j.lit) {
        const near = new Map();
        for (const o of around(j.x, j.z)) {
          const d = Math.hypot(o.p.x - j.x, o.p.z - j.z);
          if (d < (near.get(o.lane)?.d ?? 13)) near.set(o.lane, { d, s: o.p.s });
        }
        for (const [lane, { s }] of near) mark(lane, s);
      }

      // Directions that share a green light
      j.phases = [];
      const phaseFor = (ux, uz) => {
        let best = -1;
        let bestCos = 0.8;
        j.phases.forEach((p, i) => {
          const c = axisCos(p.ux, p.uz, ux, uz);
          if (c > bestCos) { bestCos = c; best = i; }
        });
        if (best < 0) best = j.phases.push({ ux, uz }) - 1;
        return best;
      };
      for (const h of j.heads) h.phase = phaseFor(h.ux, h.uz);
      j.inside = 0;
      j.owner = -1;
      j.wanted = -1;
      j.wantedFor = 0;

      for (const [lane, list] of spans) {
        for (const r of list) {
          const line = paintedLine(lane, r.from);
          const stop = Math.max(0, line ?? r.from - 11);
          const before = locate(lane, stop, {});
          const after = locate(lane, Math.min(lane.length, r.to + 8), {});
          lane.stops.push({
            j,
            stop,
            exit: Math.min(lane.length, r.to + 3.5),
            phase: phaseFor(before.ux, before.uz),
            turns: before.ux * after.ux + before.uz * after.uz < 0.8,
          });
        }
      }
      // A light always has a side street to give way to, even where no cars come out of it
      if (j.lit && j.phases.length === 1) j.phases.push({ ux: -j.phases[0].uz, uz: j.phases[0].ux });
      j.cycle = 0;
      j.phases.forEach((p, i) => {
        p.start = j.cycle;
        p.green = [...spans.keys()].some((lane) => lane.stops.some((st) => st.j === j && st.phase === i)) ? GREEN : SIDE_GREEN;
        j.cycle += p.green + YELLOW + ALL_RED;
      });
      // Lights along a street change one after another, so traffic flows
      j.offset = (Math.abs(j.x) + Math.abs(j.z)) / 13;
    }
    for (const lane of lanes) {
      lane.stops.sort((p, q) => p.stop - q.stop);
      // Two junctions so close that a queue for the second would stand in the first: wait before the first
      for (let i = 1; i < lane.stops.length; i++) {
        if (lane.stops[i].stop < lane.stops[i - 1].exit + 6) lane.stops[i].stop = Math.max(lane.stops[i - 1].stop, lane.stops[i].stop);
      }
    }
    // A turning car stays inside the junction until it has reached the other street
    for (const lane of lanes) {
      for (const t of lane.turns) {
        const st = lane.stops.find((o) => o.stop < t.at && t.at < o.exit + 8);
        if (!st) continue;
        t.j = st.j;
        t.path.stops.push({ j: st.j, stop: -30, exit: t.path.length + 30, phase: st.phase, turns: true });
      }
    }
    segments.clear();
    buildLenses();
    settle();
  }

  /** Where the painted stop line before a junction crosses this lane, if there is one. */
  function paintedLine(lane, from) {
    let found = null;
    for (const p of lane.samples) {
      if (p.s < from - 26) continue;
      if (p.s > from - 3) break;
      for (const l of stopLines) {
        const dx = p.x - l.x;
        const dz = p.z - l.z;
        if (Math.abs(dx) > 9 || Math.abs(dz) > 9) continue;
        if (p.ux * l.ux + p.uz * l.uz > -0.85) continue; // the line faces the other way
        const along = dx * l.ux + dz * l.uz;
        if (Math.abs(along) > 2.1 || Math.abs(dx * l.uz - dz * l.ux) > 8.5) continue;
        found = p.s + along - 0.6;
      }
      if (found !== null) return found;
    }
    return null;
  }

  function buildLenses() {
    const all = [];
    heads.forEach((h) => LAMPS.forEach((lamp) => (h.lamps[lamp] || []).forEach((p) => all.push({ h, lamp, p }))));
    if (!all.length) return;
    lensInst = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.29, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }), all.length);
    lensInst.name = 'TrafficLightLenses';
    const m = new THREE.Matrix4();
    all.forEach((l, i) => {
      lensInst.setMatrixAt(i, m.makeTranslation(l.p.x, l.p.y, l.p.z));
      l.h.lenses ||= [];
      l.h.lenses.push([l.lamp, i]);
      lensInst.setColorAt(i, LENS[l.lamp][1]);
    });
    lensInst.computeBoundingSphere();
    group.add(lensInst);
  }

  function lampOf(j, phase) {
    const { start, green } = j.phases[phase];
    const into = ((clock + j.offset) % j.cycle) - start;
    if (into < 0) return 'red';
    return into < green ? 'green' : into < green + YELLOW ? 'yellow' : 'red';
  }

  function updateLamps() {
    let changed = false;
    for (const h of heads) {
      const lamp = lampOf(h.junction, h.phase);
      if (lamp === h.shown) continue;
      h.shown = lamp;
      changed = true;
      for (const [kind, i] of h.lenses || []) lensInst.setColorAt(i, LENS[kind][kind === lamp ? 0 : 1]);
    }
    if (changed) lensInst.instanceColor.needsUpdate = true;
  }

  // ---- Vehicles ----

  const room = (lane, s, half, self) => {
    // A free place to appear: outside junctions, clear of everyone nearby
    if (s < half + 1 || s > lane.last - half - 1) return false;
    for (const st of lane.stops) if (s + half > st.stop && s - half < st.exit) return false;
    const at = locate(lane, s, {});
    return !vehicles.some((o) => o !== self && o.on && Math.hypot(o.x - at.x, o.z - at.z) < half + o.half + 7);
  };

  /** Whether a vehicle can come in at the start of a lane. */
  const entryFree = (v, lane) => {
    const s = v.half + 1.5;
    const at = locate(lane, s, {});
    return !vehicles.some((o) => o !== v && o.on && Math.hypot(o.x - at.x, o.z - at.z) < v.half + o.half + 3 && o.ux * at.ux + o.uz * at.uz > 0.5);
  };

  /** Moves vehicles that were placed inside a junction or on top of each other. */
  function settle() {
    for (const j of junctions) for (const h of j.heads) h.junction = j;
    for (const v of vehicles) v.on = false;
    for (const v of vehicles) {
      if (v.car) continue; // balance() brings the cars
      let s = v.s;
      for (let k = 0; k < 60 && !room(v.lane, s, v.half, v); k++) s = (v.s + (k + 1) * 9) % v.lane.length;
      v.s = s;
      Object.assign(v, locate(v.lane, s, {}));
      v.on = true;
      v.show = 1;
    }
    drivable = lanes.filter((lane) => lane.share && lane.usable);
    entries = drivable.filter((lane) => lane.fadeIn);
    totalShare = drivable.reduce((sum, lane) => sum + lane.share, 0);
  }

  let drivable = [];
  let entries = [];
  let totalShare = 1;

  /** Of a few lanes picked at random, the one that is furthest below its share. */
  function emptiest(list) {
    let best = null;
    for (let k = 0; k < 6; k++) {
      const lane = list[Math.floor(Math.random() * list.length)];
      if (lane.want > 0 && (!best || (lane.count + 1) / lane.want < (best.count + 1) / best.want)) best = lane;
    }
    return best;
  }

  function place(v, lane, s, show) {
    moveTo(v, lane, s);
    Object.assign(v, locate(lane, s, {}), { on: true, leaving: false, show, speed: lane.speed, v: lane.speed * 0.6, waited: 0 });
    lane.count++;
    plan(v);
  }

  /** Brings the number of cars to what the hour asks for. At a steady hour they come and go only at the slab's edge. */
  function balance(dt, instant) {
    for (const lane of lanes) lane.count = 0;
    let out = 0;
    let all = 0;
    for (const v of vehicles) {
      if (!v.car) continue;
      all++;
      if (!v.on) continue;
      if (v.lane.isMarket && marketClosed) v.leaving = true;
      if (v.waited > STUCK && !v.kept) v.leaving = true; // never let a jam last
      if (v.leaving) continue;
      out++;
      (v.lane.isLink ? v.turn.to : v.lane).count++;
    }
    const want = Math.round(all * demand);
    for (const lane of drivable) lane.want = lane.isMarket && marketClosed ? 0 : (want * lane.share) / totalShare;

    const slack = instant ? 0 : Math.max(4, want * 0.05);
    for (const v of vehicles) {
      if (!v.car) continue;
      if (v.on && !v.leaving && !v.kept && out > want + slack) {
        v.leaving = true;
        out--;
      } else if (!v.on && out < want) {
        if (instant || out < want - slack) {
          for (let k = 0; k < 8; k++) {
            const lane = emptiest(drivable);
            const s = lane ? Math.random() * lane.last : 0;
            if (!lane || !room(lane, s, v.half, v)) continue;
            place(v, lane, s, 0);
            out++;
            break;
          }
        } else {
          const lane = emptiest(entries);
          if (lane && entryFree(v, lane)) {
            place(v, lane, v.half + 1.5, 1);
            out++;
          }
        }
      }
      v.show = THREE.MathUtils.clamp(v.show + (v.leaving ? -1 : 1) * (instant ? 1 : dt * 1.4), 0, 1);
      if (v.leaving && v.show === 0) { v.on = false; v.leaving = false; v.waited = 0; }
    }
  }

  const NEAR = 40;
  const grid = new Map();
  const cellOf = (x, z) => Math.floor(x / NEAR) * 1000 + Math.floor(z / NEAR);

  /** The fastest a vehicle may go so that it can still stop `d` metres ahead, or match a leader doing `vl`. */
  const safeSpeed = (d, vl = 0) => (d <= 0 ? vl : Math.sqrt(vl * vl + 2 * BRAKE * d));

  function step(dt) {
    clock += dt;
    updateLamps();

    grid.clear();
    for (const j of junctions) { j.inside = 0; j.owner = -1; j.wantedFor = j.wanted < 0 ? 0 : j.wantedFor + dt; j.wanted = -1; }
    for (const v of vehicles) {
      if (!v.on) continue;
      const key = cellOf(v.x, v.z);
      const cell = grid.get(key);
      if (cell) cell.push(v);
      else grid.set(key, [v]);
      for (const st of v.lane.stops) {
        if (st.stop > v.s + v.half) break;
        if (v.s + v.half > st.stop + 0.8 && v.s - v.half < st.exit) {
          st.j.inside++;
          // Someone turning crosses everybody's way
          st.j.owner = st.j.owner === -1 || st.j.owner === st.phase ? (st.turns ? -2 : st.phase) : -2;
        }
      }
    }

    for (const v of vehicles) {
      if (!v.on) continue;
      const { lane } = v;
      const nose = v.s + v.half;

      // Who is in front, on this lane or on one that runs along it
      let limit = v.speed;
      let ahead = null;
      let aheadGap = 60;
      const cx = Math.floor(v.x / NEAR);
      const cz = Math.floor(v.z / NEAR);
      for (let gx = cx - 1; gx <= cx + 1; gx++) {
        for (let gz = cz - 1; gz <= cz + 1; gz++) {
          for (const o of grid.get(gx * 1000 + gz) || []) {
            if (o === v) continue;
            let gap;
            if (o.lane === lane) gap = o.s - v.s;
            else {
              if (o.ux * v.ux + o.uz * v.uz < 0.6) continue;
              const dx = o.x - v.x;
              const dz = o.z - v.z;
              // Measured along the shared direction, so of two vehicles only one can be the one in front
              gap = (dx * (v.ux + o.ux) + dz * (v.uz + o.uz)) / 2;
              if (gap > 46 || Math.abs(dx * v.uz - dz * v.ux) > v.wide + o.wide - 0.15) continue;
            }
            if (gap <= 0) continue;
            gap -= v.half + o.half;
            if (gap < aheadGap) { aheadGap = gap; ahead = o; }
          }
        }
      }
      if (ahead) limit = Math.min(limit, safeSpeed(aheadGap - GAP, aheadGap < GAP ? 0 : ahead.v));

      const turn = lane.isLink ? null : v.turn;
      if (turn && turn.speed < v.speed) limit = Math.min(limit, safeSpeed(turn.at - v.s, turn.speed));

      // The next junctions
      for (const st of lane.stops) {
        if (turn && st.stop > turn.at) break;
        const turns = st.turns || (turn && turn.at < st.exit + 8);
        const d = st.stop - nose;
        if (d < -0.8) continue; // already in or past it
        if (d > 45) break;
        if (marketClosed && !lane.isMarket && st.market) continue;
        const { j } = st;
        let go;
        if (j.lit) {
          const lamp = lampOf(j, st.phase);
          // On yellow, stop only if there is still room to
          go = lamp === 'green' || (lamp === 'yellow' && d < (v.v * v.v) / (2 * BRAKE));
        } else {
          // No lights: slow down, and let whoever has waited longest go first
          limit = Math.min(limit, safeSpeed(d, 6));
          if (d > 12) break;
          go = j.wantedFor < 3 || j.wanted === st.phase || v.waited > 3 || j.owner === -1;
        }
        // Never into the path of someone still crossing, nor into a junction with no space behind it
        const conflict = j.inside > 0 && (turns || j.owner !== st.phase);
        const blocked = ahead && ahead.v < 2 && v.s + v.half + aheadGap < st.exit + v.half * 2 + 1 && aheadGap + nose > st.stop;
        const full = turn && turns && turn.to.vehicles.some((o) => o.on && o.s > turn.into - 14 && o.s < turn.into + v.half + o.half + 3 && (o.v < 3 || o.s < turn.into));
        if (go && !conflict && !blocked && !full) {
          if (d < 0.6) { j.inside++; j.owner = turns ? -2 : st.phase; }
        } else {
          limit = Math.min(limit, safeSpeed(d - 0.1));
          if (!j.lit && d < 3) j.wanted = st.phase;
        }
        break;
      }

      v.v = Math.min(v.v + PULL * dt, limit);
      if (v.v < 0.05) v.v = 0;
      v.waited = v.v < 0.5 ? v.waited + dt : 0;
      v.s += v.v * dt;
    }

    for (const v of vehicles) {
      if (!v.on) continue;
      const { lane, turn } = v;
      if (lane.isLink) {
        if (v.s >= lane.length) {
          moveTo(v, turn.to, turn.into + v.s - lane.length);
          v.turn = null;
          if (v.car) {
            v.speed = turn.to.speed;
            plan(v);
          } else v.speed = v.cruise;
        }
      } else if (turn && v.s >= turn.at) {
        moveTo(v, turn.path, v.s - turn.at);
        v.speed = turn.speed;
      } else if (v.s >= lane.length - 0.5) {
        if (v.onEnd) v.onEnd(v);
        else if (lane.back) {
          v.turn = lane.back;
          v.cruise = v.speed;
          v.speed = lane.back.speed;
          moveTo(v, lane.back.path, 0);
        } else if (v.car) v.on = false; // over the edge, and back in from another side
        else if (entryFree(v, lane)) v.s = v.half + 1.5;
        else { v.s = lane.length - 0.5; v.v = 0; }
      }
      locate(v.lane, v.s, v);
    }
  }

  function moveTo(v, lane, s) {
    v.lane.vehicles.splice(v.lane.vehicles.indexOf(v), 1);
    lane.vehicles.push(v);
    v.lane = lane;
    v.s = s;
  }

  /** Vehicles shrink away at the slab's edge, 1 = full size. */
  function sizeAt(v) {
    const { lane } = v;
    if (lane.isLink) return v.show;
    const edge = Math.min(lane.fadeIn ? v.s : Infinity, lane.fadeOut ? lane.length - v.s : Infinity);
    return v.on ? THREE.MathUtils.smoothstep(edge, 0, 26) * v.show : 0;
  }

  return {
    group,
    addLane,
    addVehicle,
    moveTo,
    turnBack,
    sizeAt,
    /** Keeps a car on the road while someone rides along. */
    keep(v, on) {
      if (v.kept === on) return;
      v.kept = on;
      if (on && v.car && !v.lane.isLink && !v.turn) plan(v);
    },
    anyLane: () => lanes.find((lane) => lane.share),
    tOf,
    addHead: (head) => heads.push(head),
    addStopLine: (line) => stopLines.push(line),
    setMarketClosed(closed) {
      marketClosed = closed;
      if (!junctions) return;
      for (const v of vehicles) if (v.car && v.on && !v.lane.isLink && v.turn?.to.isMarket) plan(v);
      balance(0, true);
    },
    update(dt, playing, hour) {
      demand = trafficDemand(hour);
      if (!junctions) {
        build();
        for (const lane of lanes) for (const st of lane.stops) st.market = lanes.some((l) => l.isMarket && l.stops.some((o) => o.j === st.j));
        balance(0, true);
        updateLamps();
      }
      if (!playing) return balance(0, true);
      if (dt <= 0) return;
      balance(dt, false);
      step(dt);
    },
    inspect: () => ({ junctions, lanes, vehicles, heads, clock }),
  };
}
