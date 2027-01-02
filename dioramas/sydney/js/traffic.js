import * as THREE from 'three';
import { laneLayout } from './config.js';
import { isLite } from './device.js';
import { ROAD_LEVEL } from './streets.js';
import { TUNNEL_MOUTHS } from './junctions.js';

/**
 * Continuous LEFT-HAND Sydney street & bridge traffic network with 2-phase signalized intersections.
 * Cars follow mapped polylines from street to street, respect one-way streets (ow),
 * obey traffic lights and queue spacing, drive smoothly across the Harbour Bridge & Circular Quay
 * Cahill Expressway decks, and enter/leave only at the model's edges or walled tunnel portals.
 */

const FADE = 9; // metres over which a car fades in/out at a boundary or tunnel mouth
const MAX_CARS = isLite ? 150 : 280;
const GREEN = 13;
const YELLOW = 3;
const ALL_RED = 2;
const HALF_CYCLE = GREEN + YELLOW + ALL_RED;
const CYCLE = HALF_CYCLE * 2;
const PULL = 2.4; // m/s^2
const BRAKE = 3.4; // m/s^2
const GAP = 3.2; // m between queued car centers beyond vehicle length
const CAR_LEN = 4.2;
const STOP_DIST = 6.5; // m back from intersection center

const LENS = {
  red: new THREE.Color(1.0, 0.14, 0.09),
  yellow: new THREE.Color(1.0, 0.68, 0.08),
  green: new THREE.Color(0.10, 0.95, 0.38),
  off: new THREE.Color(0.03, 0.03, 0.03),
};

const nodeKey = ([x, z]) => `${x.toFixed(1)},${z.toFixed(1)}`;
const isNearEdge = (x, z, hw, hd, pad = 32) =>
  Math.abs(x) >= hw - pad || Math.abs(z) >= hd - pad;
const isNearTunnel = (x, z, pad = 28) =>
  TUNNEL_MOUTHS.some((m) => Math.hypot(x - m.at[0], z - m.at[1]) <= pad);

function createNetwork({ roads, bridgePaths, heightAt, inBounds, isWater, skip, deckAt, hw, hd }) {
  const edges = [];
  const nodes = new Map();
  const ensureNode = (key) => {
    if (!nodes.has(key)) nodes.set(key, { key, out: [], all: [], pos: null });
    return nodes.get(key);
  };
  const attach = (key, edge, dir, pos) => {
    const node = ensureNode(key);
    node.pos = pos;
    node.out.push({ edge, dir });
    node.all.push({ edge, dir });
  };
  const attachPassive = (key, edge, dir, pos) => {
    const node = ensureNode(key);
    node.pos = pos;
    node.all.push({ edge, dir });
  };

  /** pts are {x, y, z}. One-way edges only allow traversal from -> to (dir = +1). */
  const addEdge = (pts, from, to, tier, bridge = false, ow = false, count = 1, laneWidth = 3.3) => {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) {
      cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    }
    const length = cum[cum.length - 1];
    if (length < 0.5) return null;
    // Middle of each lane, as metres to the left of the mapped line in the direction of travel
    const lanes = [];
    if (ow) for (let k = 0; k < count; k++) lanes.push((k - (count - 1) / 2) * laneWidth);
    else for (let k = 0; k < Math.max(1, Math.floor(count / 2)); k++) lanes.push(count < 2 ? 1.3 : (k + 0.5) * laneWidth);
    const edge = { pts, cum, length, from, to, tier, bridge, ow: Boolean(ow), lanes, cars: [] };
    edges.push(edge);
    attach(from, edge, 1, pts[0]);
    if (!ow) attach(to, edge, -1, pts[pts.length - 1]);
    else attachPassive(to, edge, -1, pts[pts.length - 1]);
    return edge;
  };

  const follow = (line, elevFn) => {
    const out = [];
    for (let i = 0; i < line.length; i++) {
      const [x, z] = line[i];
      out.push({ x, y: elevFn(x, z), z });
      if (i === line.length - 1) break;
      const [nx, nz] = line[i + 1];
      const steps = Math.ceil(Math.hypot(nx - x, nz - z) / 14);
      for (let k = 1; k < steps; k++) {
        const mx = x + ((nx - x) * k) / steps;
        const mz = z + ((nz - z) * k) / steps;
        out.push({ x: mx, y: elevFn(mx, mz), z: mz });
      }
    }
    return out;
  };

  const drawn = roads.filter((r) => r.t <= 3 && r.p?.length > 1 && !skip(r));
  const uses = new Map();
  for (const r of drawn) {
    r.p.forEach((p, i) => uses.set(nodeKey(p), (uses.get(nodeKey(p)) || 0) + (i === 0 || i === r.p.length - 1 ? 1 : 2)));
  }

  for (const r of drawn) {
    const { count, lane } = laneLayout(r);
    const elevFn = r.deck
      ? (x, z) => deckAt(r, x, z) + 0.02
      : (x, z) => heightAt(x, z, ROAD_LEVEL + 0.02);
    let run = [];
    const flush = () => {
      if (run.length > 1) {
        const [from, to] = [nodeKey(run[0]), nodeKey(run[run.length - 1])];
        addEdge(follow(run, elevFn), from, to, r.t, Boolean(r.b), Boolean(r.ow), count, lane);
      }
      run = [];
    };
    for (const p of r.p) {
      if (!inBounds(...p) || (!r.b && isWater(...p))) {
        flush();
        continue;
      }
      run.push(p);
      if (run.length > 1 && uses.get(nodeKey(p)) > 2) {
        flush();
        run = [p];
      }
    }
    flush();
  }

  const streetNodes = [...nodes.entries()].filter(([, n]) => n.pos && n.all.length > 0);
  for (const bp of bridgePaths) {
    const points = bp.points;
    const last = points.length - 1;
    const keys = [nodeKey([points[0].x, points[0].z]), nodeKey([points[last].x, points[last].z])];
    addEdge(points, keys[0], keys[1], bp.tier || 1, true, Boolean(bp.ow), bp.lanes, bp.laneWidth);

    for (const [isStart, pt, adjPt, key] of [
      [true, points[0], points[1], keys[0]],
      [false, points[last], points[last - 1], keys[1]],
    ]) {
      const node = nodes.get(key);
      if (isStart && node.all.length > 1) continue;
      if (!isStart && node.out.length > 0) continue;
      const len = Math.hypot(pt.x - adjPt.x, pt.z - adjPt.z) || 1;
      const dx = (pt.x - adjPt.x) / len;
      const dz = (pt.z - adjPt.z) / len;
      let best = null;
      let bestScore = Infinity;
      for (const [nKey, nData] of streetNodes) {
        if (nKey === key) continue;
        if (!isStart && nData.out.length === 0) continue;
        const ox = nData.pos.x - pt.x;
        const oz = nData.pos.z - pt.z;
        const gap = Math.hypot(ox, oz);
        if (gap < 0.8 || gap > 28) continue;
        const ahead = (ox * dx + oz * dz) / gap;
        if (ahead < 0.25) continue;
        const score = gap - ahead * 5;
        if (score < bestScore) {
          bestScore = score;
          best = { nKey, pos: nData.pos };
        }
      }
      if (best) {
        if (isStart) addEdge([best.pos, pt], best.nKey, key, 1, true, true, bp.lanes, bp.laneWidth);
        else addEdge([pt, best.pos], key, best.nKey, 1, true, true, bp.lanes, bp.laneWidth);
      }
    }
  }

  const removeEdge = (edge) => {
    const idx = edges.indexOf(edge);
    if (idx < 0) return;
    edges.splice(idx, 1);
    for (const k of [edge.from, edge.to]) {
      const nd = nodes.get(k);
      if (!nd) continue;
      nd.out = nd.out.filter((arm) => arm.edge !== edge);
      nd.all = nd.all.filter((arm) => arm.edge !== edge);
    }
  };

  // Strictly tighter than (30 m - FADE) so fade-in and fade-out both stay within 30 m of a portal
  const isPortal = (node) => Boolean(node?.pos && (isNearEdge(node.pos.x, node.pos.z, hw, hd, 19) || isNearTunnel(node.pos.x, node.pos.z, 19)));

  const canContinue = (edge, dir) => {
    const nextNode = nodes.get(dir > 0 ? edge.to : edge.from);
    if (!nextNode) return false;
    if (isPortal(nextNode)) return true;
    const [hx, hz] = heading(edge, dir > 0 ? edge.pts.length - 2 : 0, dir);
    for (const arm of nextNode.out) {
      if (arm.edge === edge) continue;
      const [nx, nz] = heading(arm.edge, arm.dir > 0 ? 0 : arm.edge.pts.length - 2, arm.dir);
      if (hx * nx + hz * nz > -0.25) return true;
    }
    return false;
  };

  for (let pass = 0; pass < 60; pass++) {
    const toDrop = [];
    for (const e of edges) {
      const nf = nodes.get(e.from);
      const nt = nodes.get(e.to);
      if (e.length < FADE * 2 && nf.all.length <= 1 && nt.all.length <= 1) {
        toDrop.push(e);
        continue;
      }
      if (e.ow && !canContinue(e, 1)) {
        toDrop.push(e);
        continue;
      }
      if (!e.ow && (!canContinue(e, 1) || !canContinue(e, -1))) {
        toDrop.push(e);
      }
    }
    if (!toDrop.length) break;
    for (const e of toDrop) removeEdge(e);
  }

  return { edges, nodes, isPortal, canContinue };
}

const heading = (edge, i, dir) => {
  const [a, b] = [edge.pts[i], edge.pts[i + 1]];
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return [((b.x - a.x) / len) * dir, ((b.z - a.z) / len) * dir];
};

function signalState(phaseOffset, clock) {
  const t = ((clock + phaseOffset) % CYCLE + CYCLE) % CYCLE;
  if (t < GREEN) return ['green', 'red'];
  if (t < GREEN + YELLOW) return ['yellow', 'red'];
  if (t < HALF_CYCLE) return ['red', 'red'];
  if (t < HALF_CYCLE + GREEN) return ['red', 'green'];
  if (t < HALF_CYCLE + GREEN + YELLOW) return ['red', 'yellow'];
  return ['red', 'red'];
}

export function buildTraffic(options) {
  const { edges, nodes, isPortal, canContinue } = createNetwork(options);
  const main = edges.filter((e) => e.tier <= 2);
  if (!main.length) return null;

  let seed = 11;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };

  // --- Signalized surface intersections (CBD, Circular Quay, Pyrmont, North Sydney) ---
  const signals = new Map(); // nodeKey -> { node, axis, phase, poles: [], lensIdx: [] }
  const signalList = [];
  for (const [k, node] of nodes.entries()) {
    if (signalList.length >= (isLite ? 38 : 68)) break;
    if (!node.pos || isPortal(node) || node.all.length < 3) continue;
    if (node.all.some((a) => a.edge.bridge)) continue;
    const major = node.all.filter((a) => a.edge.tier <= 2);
    if (major.length < 2) continue;
    // Check two roughly orthogonal arms
    const armDirs = node.all.map((a) => heading(a.edge, a.dir > 0 ? 0 : a.edge.pts.length - 2, a.dir));
    const ax = armDirs[0];
    let hasOrtho = false;
    for (let i = 1; i < armDirs.length; i++) {
      if (Math.abs(ax[0] * armDirs[i][0] + ax[1] * armDirs[i][1]) < 0.45) {
        hasOrtho = true;
        break;
      }
    }
    if (!hasOrtho) continue;
    // Keep minimum 48 m spacing between signalized intersections
    if (signalList.some((s) => Math.hypot(s.x - node.pos.x, s.z - node.pos.z) < 48)) continue;

    const sig = {
      key: k,
      x: node.pos.x,
      y: node.pos.y,
      z: node.pos.z,
      ax: ax[0],
      az: ax[1],
      phase: Math.abs(Math.sin(node.pos.x * 0.071 + node.pos.z * 0.043)) * CYCLE,
      state: ['green', 'red'],
    };
    signals.set(k, sig);
    signalList.push(sig);
  }

  // Helper: which signal axis (0 or 1) governs an incoming edge arriving at `node`
  const armAxis = (sig, edge, dir) => {
    const [hx, hz] = heading(edge, dir > 0 ? edge.pts.length - 2 : 0, dir);
    const cos0 = Math.abs(hx * sig.ax + hz * sig.az);
    return cos0 >= 0.65 ? 0 : 1;
  };

  // Build instanced signal poles + red/yellow/green lenses (2 diagonal corners per junction)
  const poleGeos = [];
  const lensMeta = []; // { sig, axis, color, x, y, z, yaw }
  const dummy = new THREE.Object3D();
  let poleCount = 0;
  for (const sig of signalList) {
    const px = -sig.az;
    const pz = sig.ax;
    for (const side of [-1, 1]) {
      const cx = sig.x + (sig.ax * 5.8 + px * 5.8) * side;
      const cz = sig.z + (sig.az * 5.8 + pz * 5.8) * side;
      const yaw = Math.atan2(sig.ax, sig.az);
      poleGeos.push({ cx, cy: sig.y, cz, yaw, side });
      const axis = side > 0 ? 0 : 1;
      // Red top, yellow middle, green bottom on the gantry head
      lensMeta.push({ sig, axis, color: 'red', x: cx, y: sig.y + 5.75, z: cz, yaw });
      lensMeta.push({ sig, axis, color: 'yellow', x: cx, y: sig.y + 5.42, z: cz, yaw });
      lensMeta.push({ sig, axis, color: 'green', x: cx, y: sig.y + 5.09, z: cz, yaw });
      poleCount++;
    }
  }

  const extraMeshes = [];
  let lensInst = null;
  if (poleCount > 0) {
    const postGeo = new THREE.CylinderGeometry(0.14, 0.18, 6.2, 5).translate(0, 3.1, 0);
    const boxGeo = new THREE.BoxGeometry(0.46, 1.15, 0.46).translate(0, 5.42, 0);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x262c32, roughness: 0.65, metalness: 0.45 });
    const postInst = new THREE.InstancedMesh(postGeo, poleMat, poleCount);
    const headInst = new THREE.InstancedMesh(boxGeo, poleMat, poleCount);
    poleGeos.forEach((p, idx) => {
      dummy.position.set(p.cx, p.cy - 0.1, p.cz);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postInst.setMatrixAt(idx, dummy.matrix);
      headInst.setMatrixAt(idx, dummy.matrix);
    });
    postInst.name = 'TrafficSignalPoles';
    headInst.name = 'TrafficSignalHeads';
    postInst.instanceMatrix.needsUpdate = true;
    headInst.instanceMatrix.needsUpdate = true;
    postInst.frustumCulled = false;
    headInst.frustumCulled = false;

    const lensGeo = new THREE.SphereGeometry(0.19, 6, 5);
    const lensMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    lensInst = new THREE.InstancedMesh(lensGeo, lensMat, lensMeta.length);
    lensInst.name = 'TrafficSignalLenses';
    lensMeta.forEach((lm, idx) => {
      dummy.position.set(lm.x, lm.y, lm.z);
      dummy.rotation.set(0, lm.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      lensInst.setMatrixAt(idx, dummy.matrix);
      lensInst.setColorAt(idx, LENS[lm.sig.state[lm.axis] === lm.color ? lm.color : 'off']);
    });
    lensInst.instanceMatrix.needsUpdate = true;
    if (lensInst.instanceColor) lensInst.instanceColor.needsUpdate = true;
    lensInst.frustumCulled = false;
    extraMeshes.push(postInst, headInst, lensInst);
  }

  /** Pick the next street at a junction, strictly obeying one-way (node.out) and avoiding U-turns. */
  const pickNext = (edge, dir) => {
    const [hx, hz] = heading(edge, dir > 0 ? edge.pts.length - 2 : 0, dir);
    const nextNode = nodes.get(dir > 0 ? edge.to : edge.from);
    if (!nextNode) return null;
    const choices = [];
    for (const arm of nextNode.out) {
      if (arm.edge === edge) continue;
      const [nx, nz] = heading(arm.edge, arm.dir > 0 ? 0 : arm.edge.pts.length - 2, arm.dir);
      const ahead = hx * nx + hz * nz;
      if (ahead > -0.25) {
        choices.push({ arm, weight: (ahead + 0.45) ** 2 * (arm.edge.tier <= 2 ? 1 : 0.04) * (arm.edge.bridge ? 2.2 : 1) });
      }
    }
    if (!choices.length) return null;
    let pick = random() * choices.reduce((sum, c) => sum + c.weight, 0);
    for (const c of choices) if ((pick -= c.weight) <= 0) return c.arm;
    return choices[choices.length - 1].arm;
  };

  const entries = [];
  for (const node of nodes.values()) {
    if (!isPortal(node)) continue;
    for (const arm of node.out) {
      if (arm.edge.tier <= 2 && arm.edge.length > FADE * 1.6) {
        const p0 = arm.dir > 0 ? arm.edge.pts[0] : arm.edge.pts[arm.edge.pts.length - 1];
        const nearBridgeEnd = Math.hypot(p0.x + 53, p0.z + 1535) < 40 || Math.hypot(p0.x + 556, p0.z + 23) < 40;
        const w = (arm.edge.bridge || nearBridgeEnd) ? 5 : arm.edge.tier === 1 ? 2 : 1;
        entries.push({ ...arm, weight: w });
      }
    }
  }
  if (!entries.length) {
    for (const e of main) entries.push({ edge: e, dir: 1, weight: 1 });
  }
  const entryWeightTotal = entries.reduce((sum, e) => sum + e.weight, 0);
  const pickEntry = () => {
    let r = random() * entryWeightTotal;
    for (let i = 0; i < entries.length; i++) {
      r -= entries[i].weight;
      if (r <= 0) return entries[i];
    }
    return entries[entries.length - 1];
  };

  /** The lane of a street closest to where the car already drives. */
  const nearestLane = (edge, lane, slot) => {
    const at = lane + (slot - 0.5) * 0.8;
    return edge.lanes.reduce((best, l) => (Math.abs(l - at) < Math.abs(best - at) ? l : best));
  };

  const cars = [];
  const detachCar = (car) => {
    if (!car.edge) return;
    const idx = car.edge.cars.indexOf(car);
    if (idx >= 0) car.edge.cars.splice(idx, 1);
  };
  const place = (car, edge, dir, s, fresh = false) => {
    detachCar(car);
    const lane = edge.lanes[Math.floor(car.slot * edge.lanes.length)];
    Object.assign(car, {
      edge,
      dir,
      s,
      lane,
      aim: lane,
      speedNow: edge.bridge ? car.speed * 1.25 : car.speed * 0.7,
      waited: 0,
      turn: null,
      fresh,
      next: pickNext(edge, dir),
      lastX: 0,
      lastY: 0,
      lastZ: 0,
      lastHx: 0,
      lastHz: 1,
      lastScale: 0,
    });
    edge.cars.push(car);
  };
  const addCar = (edge, dir, s) => {
    const car = { position: new THREE.Vector3(), speed: 10.0 + (cars.length % 5) * 1.8, slot: (cars.length * 0.618) % 1, edge: null };
    place(car, edge, dir, s, false);
    cars.push(car);
  };

  const bridgeEdges = main.filter((e) => e.bridge && e.length > 60);
  for (const e of bridgeEdges) {
    const count = Math.min(9, Math.max(1, Math.floor(e.length / 110))) * e.lanes.length;
    for (let k = 0; k < count && cars.length < MAX_CARS * 0.45; k++) {
      addCar(e, 1, ((k + 0.35 + 0.3 * random()) / count) * e.length);
    }
  }

  const surfaceMain = main.filter((e) => !e.bridge);
  const total = surfaceMain.reduce((sum, e) => sum + e.length, 0) || 1;
  const wanted = Math.max(0, Math.min(MAX_CARS, Math.round(total / 75) + cars.length) - cars.length);
  let at = 0;
  let k = 0;
  for (const e of surfaceMain) {
    for (; k < wanted && ((k + 0.5) / wanted) * total < at + e.length; k++) {
      const dir = e.ow ? 1 : (k % 2 ? -1 : 1);
      addCar(e, dir, ((k + 0.5) / wanted) * total - at);
    }
    at += e.length;
  }

  const bodyGeo = new THREE.BoxGeometry(1.85, 0.88, 4.0).translate(0, 0.65, 0);
  const cabinGeo = new THREE.BoxGeometry(1.60, 0.65, 2.15).translate(0, 1.35, -0.15);
  const lightGeo = new THREE.BoxGeometry(1.46, 0.24, 4.08).translate(0, 0.68, 0);
  const lightMat = new THREE.MeshStandardMaterial({
    color: 0xfff2c2,
    emissive: 0xffdf94,
    emissiveIntensity: 0.15,
    roughness: 0.3,
  });
  const body = new THREE.InstancedMesh(
    bodyGeo,
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.32 }),
    cars.length
  );
  const cabin = new THREE.InstancedMesh(
    cabinGeo,
    new THREE.MeshStandardMaterial({ color: 0x24303c, roughness: 0.24, metalness: 0.55 }),
    cars.length
  );
  const lights = new THREE.InstancedMesh(lightGeo, lightMat, cars.length);
  body.castShadow = false;
  const carParts = [body, cabin, lights];
  for (const part of carParts) part.frustumCulled = false;

  const palette = [0xf2f4f7, 0x38424d, 0x76808a, 0x242a32, 0xa8322c, 0x2a5f8c, 0xc9c2b6, 0x456b52];
  const tint = new THREE.Color();
  cars.forEach((_, i) => body.setColorAt(i, tint.setHex(palette[i % palette.length])));
  if (body.instanceColor) body.instanceColor.needsUpdate = true;

  const segmentAt = (edge, s) => {
    let i = 0;
    while (i < edge.cum.length - 2 && edge.cum[i + 1] < s) i++;
    return i;
  };

  let clock = 0;
  let lastSignalTick = -1;
  const updateSignals = (dt) => {
    clock += dt;
    const tick = Math.floor(clock * 4);
    if (tick === lastSignalTick) return;
    lastSignalTick = tick;
    for (const sig of signalList) sig.state = signalState(sig.phase, clock);
    if (lensInst) {
      lensMeta.forEach((lm, idx) => {
        lensInst.setColorAt(idx, LENS[lm.sig.state[lm.axis] === lm.color ? lm.color : 'off']);
      });
      if (lensInst.instanceColor) lensInst.instanceColor.needsUpdate = true;
    }
  };

  const drive = (car, dt) => {
    let step = 0;
    if (dt > 0) {
      const clampedDt = Math.min(dt, 0.25);
      const cruise = car.edge.bridge ? car.speed * 1.35 : car.speed;
      const [hx, hz] = heading(car.edge, segmentAt(car.edge, car.s), car.dir);
      const lined = car.turn ? Math.max(0, hx * car.turn[0] + hz * car.turn[1]) : 1;
      let targetSpd = cruise * (0.4 + 0.6 * lined);

      // Signalized stop line check on surface intersections
      const distToEnd = car.dir > 0 ? car.edge.length - car.s : car.s;
      if (!car.edge.bridge && car.next && car.waited < 45) {
        const nextKey = car.dir > 0 ? car.edge.to : car.edge.from;
        const sig = signals.get(nextKey);
        if (sig) {
          const light = sig.state[armAxis(sig, car.edge, car.dir)];
          if (light !== 'green' && distToEnd > STOP_DIST - 1.5 && distToEnd < 24) {
            targetSpd = Math.min(targetSpd, Math.max(0, (distToEnd - STOP_DIST) * 0.75));
          }
        }
      }

      // Queue spacing behind the closest car ahead on the same edge & direction
      const peers = car.edge.cars;
      let minAhead = Infinity;
      for (let p = 0; p < peers.length; p++) {
        const other = peers[p];
        if (other === car || other.dir !== car.dir || Math.abs(other.aim - car.aim) > 1.5) continue;
        const gap = car.dir > 0 ? other.s - car.s : car.s - other.s;
        if (gap > 0 && gap < minAhead) minAhead = gap;
      }
      if (minAhead < 18) {
        const clear = minAhead - (CAR_LEN + GAP);
        if (clear <= 0.2) targetSpd = 0;
        else targetSpd = Math.min(targetSpd, clear * 0.9);
      }

      if (car.speedNow < targetSpd) car.speedNow = Math.min(targetSpd, car.speedNow + PULL * clampedDt);
      else car.speedNow = Math.max(targetSpd, car.speedNow - BRAKE * clampedDt);
      if (car.speedNow < 0.35 && car.waited < 48) car.waited += clampedDt;
      else car.waited = Math.max(0, car.waited - clampedDt * 2);

      step = clampedDt * car.speedNow;
      car.s += step * car.dir;
      for (let hop = 0; hop < 4; hop++) {
        const over = car.dir > 0 ? car.s - car.edge.length : -car.s;
        if (over <= 0) break;
        if (car.next) {
          const { edge, dir } = car.next;
          detachCar(car);
          Object.assign(car, {
            edge,
            dir,
            aim: nearestLane(edge, car.lane, car.slot),
            s: dir > 0 ? Math.min(edge.length - 0.01, over) : Math.max(0.01, edge.length - over),
            next: pickNext(edge, dir),
            fresh: false,
            waited: 0,
          });
          edge.cars.push(car);
        } else {
          const pick = pickEntry();
          place(car, pick.edge, pick.dir, pick.dir > 0 ? 0.01 : pick.edge.length - 0.01, true);
          break;
        }
      }
    }

    const { edge, dir } = car;
    const i = segmentAt(edge, car.s);
    const f = THREE.MathUtils.clamp((car.s - edge.cum[i]) / (edge.cum[i + 1] - edge.cum[i] || 1), 0, 1);
    const [a, b] = [edge.pts[i], edge.pts[i + 1]];
    const aim = heading(edge, i, dir);
    if (!car.turn) {
      car.turn = aim;
    } else if (step > 0.001) {
      const blend = 1 - Math.exp(-step / 4.2);
      const x = car.turn[0] + (aim[0] - car.turn[0]) * blend;
      const z = car.turn[1] + (aim[1] - car.turn[1]) * blend;
      const len = Math.hypot(x, z);
      car.turn = len > 0.05 ? [x / len, z / len] : aim;
      car.lane += (car.aim - car.lane) * (1 - Math.exp(-step / 9));
    }
    const [tx, tz] = car.turn;
    const done = dir > 0 ? car.s : edge.length - car.s;
    const left = edge.length - done;
    const size = Math.max(0.001, Math.min(1, car.fresh ? done / FADE : 1, car.next ? 1 : left / FADE));

    // LEFT-HAND SIDE offset when facing (tx, tz): (+tz * lane, -tx * lane)
    const mx = a.x + (b.x - a.x) * f;
    const mz = a.z + (b.z - a.z) * f;
    const cx = mx + tz * car.lane;
    const cy = a.y + (b.y - a.y) * f;
    const cz = mz - tx * car.lane;

    const dy = (b.y - a.y) * dir;
    const segLen3D = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 1;
    const pitch = -Math.asin(THREE.MathUtils.clamp(dy / segLen3D, -0.35, 0.35));

    dummy.position.set(cx, cy, cz);
    dummy.rotation.set(pitch, Math.atan2(tx, tz), 0, 'YXZ');
    dummy.scale.setScalar(size);
    dummy.updateMatrix();
    car.position.copy(dummy.position); // for the sound

    car.lastX = cx;
    car.lastY = cy;
    car.lastZ = cz;
    car.lastMx = mx;
    car.lastMz = mz;
    car.lastLane = car.lane;
    car.lastHx = tx;
    car.lastHz = tz;
    car.lastScale = size;
    return dummy.matrix;
  };

  function update(dt, playing) {
    if (playing) updateSignals(Math.min(dt, 0.25));
    cars.forEach((car, i) => {
      const matrix = drive(car, playing ? dt : 0);
      for (const part of carParts) part.setMatrixAt(i, matrix);
    });
    for (const part of carParts) part.instanceMatrix.needsUpdate = true;
  }

  function getSnapshot() {
    return cars.map((c) => {
      const endNode = nodes.get(c.dir > 0 ? c.edge.to : c.edge.from);
      return {
        x: c.lastX,
        y: c.lastY,
        z: c.lastZ,
        mx: c.lastMx,
        mz: c.lastMz,
        endX: endNode?.pos?.x ?? c.lastX,
        endZ: endNode?.pos?.z ?? c.lastZ,
        lane: c.lastLane,
        hx: c.lastHx,
        hz: c.lastHz,
        scale: c.lastScale,
        ow: c.edge.ow,
        dir: c.dir,
        bridge: c.edge.bridge,
        fresh: c.fresh,
        hasNext: Boolean(c.next),
      };
    });
  }

  function getInteriorSinks() {
    const sinks = [];
    for (const e of edges) {
      if (!canContinue(e, 1)) {
        const n = nodes.get(e.to);
        sinks.push({ dir: 1, bridge: e.bridge, ow: e.ow, x: n?.pos?.x ?? 0, z: n?.pos?.z ?? 0 });
      }
      if (!e.ow && !canContinue(e, -1)) {
        const n = nodes.get(e.from);
        sinks.push({ dir: -1, bridge: e.bridge, ow: e.ow, x: n?.pos?.x ?? 0, z: n?.pos?.z ?? 0 });
      }
    }
    return sinks;
  }

  update(0, false);
  return {
    meshes: [...carParts, ...extraMeshes],
    lightMat,
    update,
    cars,
    getSnapshot,
    getInteriorSinks,
    bridgeEdgeCount: bridgeEdges.length,
    signalCount: signalList.length,
    getSignalStates: () => signalList.map((s) => ({ x: s.x, z: s.z, state: s.state })),
  };
}
