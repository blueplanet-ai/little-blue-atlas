import * as THREE from 'three';

/**
 * Traffic lights and the vehicles that obey them.
 *
 * Every vehicle follows a fixed lane. Where lanes cross there is a junction. Junctions with lights give each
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

  /** A lane is a path plus a direction and a sideways offset. `s` is metres travelled along it. */
  function addLane({ curve, length, dir = 1, offset = 0, cars = 0, isMarket = false }) {
    const lane = { curve, length, dir, offset, cars, isMarket, stops: [], vehicles: [], samples: [] };
    lanes.push(lane);
    return lane;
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

  function addVehicle(lane, s, { speed, half = 2.4, car = false, onEnd = null }) {
    const v = { lane, s, speed, v: speed * 0.6, half, wide: car ? 1 : 1.65, car, onEnd, on: true, show: 1, x: 0, z: 0, ux: 0, uz: 1, waited: 0 };
    lane.vehicles.push(v);
    vehicles.push(v);
    return v;
  }

  // ---- Junctions, worked out once everything has been placed ----

  function findCrossings() {
    const CELL = 24;
    const STEP = 4;
    const grid = new Map();
    const crossings = [];
    lanes.forEach((lane, li) => {
      const n = Math.max(2, Math.ceil(lane.length / STEP));
      for (let i = 0; i <= n; i++) lane.samples.push({ s: (i / n) * lane.length, ...locate(lane, (i / n) * lane.length, {}) });
      for (let i = 0; i < n; i++) {
        const p = lane.samples[i];
        const q = lane.samples[i + 1];
        const cx = Math.floor((p.x + q.x) / 2 / CELL);
        const cz = Math.floor((p.z + q.z) / 2 / CELL);
        for (let gx = cx - 1; gx <= cx + 1; gx++) {
          for (let gz = cz - 1; gz <= cz + 1; gz++) {
            for (const o of grid.get(`${gx},${gz}`) || []) {
              if (o.li === li) continue;
              const rx = q.x - p.x, rz = q.z - p.z;
              const sx = o.q.x - o.p.x, sz = o.q.z - o.p.z;
              const den = rx * sz - rz * sx;
              const sin = Math.abs(den) / ((Math.hypot(rx, rz) * Math.hypot(sx, sz)) || 1);
              if (sin < 0.42) continue;
              const t = ((o.p.x - p.x) * sz - (o.p.z - p.z) * sx) / den;
              const u = ((o.p.x - p.x) * rz - (o.p.z - p.z) * rx) / den;
              if (t < 0 || t > 1 || u < 0 || u > 1) continue;
              crossings.push({
                x: p.x + rx * t,
                z: p.z + rz * t,
                at: [[lane, p.s + (q.s - p.s) * t], [lanes[o.li], o.p.s + (o.q.s - o.p.s) * u]],
              });
            }
          }
        }
        const key = `${cx},${cz}`;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push({ li, p, q });
      }
    });
    return crossings;
  }

  function build() {
    const crossings = findCrossings();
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
        for (const lane of lanes) {
          let best = null;
          let bestD = 13;
          for (const p of lane.samples) {
            const d = Math.hypot(p.x - j.x, p.z - j.z);
            if (d < bestD) { bestD = d; best = p; }
          }
          if (best) mark(lane, best.s);
        }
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
    lensInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.27, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), all.length);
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
    if (s < half + 1 || s > lane.length - half - 1) return false;
    for (const st of lane.stops) if (s + half > st.stop && s - half < st.exit) return false;
    const at = locate(lane, s, {});
    return !vehicles.some((o) => o !== self && o.on && Math.hypot(o.x - at.x, o.z - at.z) < half + o.half + 7);
  };

  /** Whether a vehicle can come back in at the start of its lane. */
  const entryFree = (v) => {
    const s = v.half + 1.5;
    const at = locate(v.lane, s, {});
    return !vehicles.some((o) => o !== v && o.on && Math.hypot(o.x - at.x, o.z - at.z) < v.half + o.half + 3 && o.ux * at.ux + o.uz * at.uz > 0.5);
  };

  /** Moves vehicles that were placed inside a junction or on top of each other. */
  function settle() {
    for (const j of junctions) for (const h of j.heads) h.junction = j;
    for (const v of vehicles) v.on = false;
    for (const v of vehicles) {
      let s = v.s;
      for (let k = 0; k < 60 && !room(v.lane, s, v.half, v); k++) s = (v.s + (k + 1) * 9) % v.lane.length;
      v.s = s;
      Object.assign(v, locate(v.lane, s, {}));
      v.on = room(v.lane, s, v.half, v) || !v.car;
      v.show = v.on ? 1 : 0;
    }
  }

  /** Brings the number of cars on each lane to what the hour asks for. */
  function balance(dt, instant) {
    for (const lane of lanes) {
      if (!lane.cars) continue;
      const want = lane.isMarket && marketClosed ? 0 : Math.max(1, Math.round(lane.cars * demand));
      let out = 0;
      for (const v of lane.vehicles) if (v.car && v.on && !v.leaving) out++;
      for (const v of lane.vehicles) {
        if (!v.car) continue;
        if (v.waited > STUCK) v.leaving = true; // never let a jam last
        else if (out > want && v.on && !v.leaving) { v.leaving = true; out--; }
        else if (out < want && v.leaving) { v.leaving = false; out++; }
        else if (out < want && !v.on) {
          for (let k = 0; k < 4; k++) {
            const s = Math.random() * lane.length;
            if (!room(lane, s, v.half, v)) continue;
            Object.assign(v, locate(lane, s, {}), { s, on: true, leaving: false, show: 0, v: v.speed * 0.5, waited: 0 });
            out++;
            break;
          }
        }
        v.show = THREE.MathUtils.clamp(v.show + (v.leaving ? -1 : 1) * (instant ? 1 : dt * 1.4), 0, 1);
        if (v.leaving && v.show === 0) { v.on = false; v.leaving = false; v.waited = 0; }
      }
    }
  }

  const CELL = 40;
  const grid = new Map();
  const cellOf = (x, z) => Math.floor(x / CELL) * 1000 + Math.floor(z / CELL);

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
      const cx = Math.floor(v.x / CELL);
      const cz = Math.floor(v.z / CELL);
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

      // The next junctions
      for (const st of lane.stops) {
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
        const conflict = j.inside > 0 && (st.turns || j.owner !== st.phase);
        const blocked = ahead && ahead.v < 2 && v.s + v.half + aheadGap < st.exit + v.half * 2 + 1 && aheadGap + nose > st.stop;
        if (go && !conflict && !blocked) {
          if (d < 0.6) { j.inside++; j.owner = st.turns ? -2 : st.phase; }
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
      if (v.s >= v.lane.length - 0.5) {
        if (v.onEnd) v.onEnd(v);
        else if (entryFree(v)) v.s = v.half + 1.5;
        else if (v.car) v.on = false; // comes back when there is space
        else { v.s = v.lane.length - 0.5; v.v = 0; }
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

  return {
    group,
    addLane,
    addVehicle,
    moveTo,
    tOf,
    addHead: (head) => heads.push(head),
    addStopLine: (line) => stopLines.push(line),
    setMarketClosed(closed) {
      marketClosed = closed;
      if (junctions) balance(0, true);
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
