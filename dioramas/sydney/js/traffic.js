import * as THREE from 'three';
import { getRoadWidth, WATER_LEVEL } from './config.js';
import { isLite } from './device.js';
import { ROAD_LEVEL } from './streets.js';
import { TUNNEL_MOUTHS } from './junctions.js';

/**
 * Continuous LEFT-HAND Sydney street & bridge traffic network.
 * Cars follow mapped polylines from street to street, respect one-way streets (ow),
 * drive smoothly across the Harbour Bridge & Circular Quay Cahill Expressway decks,
 * and enter/leave only at the model's edges or walled tunnel portals (with smooth FADE).
 */

const FADE = 9; // metres over which a car fades in/out at a boundary or tunnel mouth
const MAX_CARS = isLite ? 150 : 280;
const nodeKey = ([x, z]) => `${x.toFixed(1)},${z.toFixed(1)}`;

const isNearEdge = (x, z, hw, hd, pad = 32) =>
  Math.abs(x) >= hw - pad || Math.abs(z) >= hd - pad;

const isNearTunnel = (x, z, pad = 28) =>
  TUNNEL_MOUTHS.some((m) => Math.hypot(x - m.at[0], z - m.at[1]) <= pad);

function createNetwork({ roads, bridgePaths, heightAt, inBounds, isWater, skip, hw, hd }) {
  const edges = [];
  const nodes = new Map();
  const ensureNode = (key) => {
    if (!nodes.has(key)) nodes.set(key, { out: [], all: [], pos: null });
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
  const addEdge = (pts, from, to, halfW, tier, bridge = false, ow = false, laneOverride = null) => {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) {
      cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    }
    const length = cum[cum.length - 1];
    if (length < 0.5) return null;
    const lane = laneOverride !== null ? laneOverride : (ow ? 0 : Math.max(1.3, Math.min(3.0, halfW * 0.42)));
    const edge = { pts, cum, length, from, to, tier, bridge, ow: Boolean(ow), lane };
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
    const elevFn = r.b
      ? (x, z) => Math.max(WATER_LEVEL + 8.5, heightAt(x, z, ROAD_LEVEL + 0.02))
      : (x, z) => heightAt(x, z, ROAD_LEVEL + 0.02);
    let run = [];
    const flush = () => {
      if (run.length > 1) {
        const [from, to] = [nodeKey(run[0]), nodeKey(run[run.length - 1])];
        addEdge(follow(run, elevFn), from, to, getRoadWidth(r) / 2, r.t, Boolean(r.b), Boolean(r.ow));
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

  // Dedicated continuous bridge/viaduct paths (Harbour Bridge 8 lanes + Cahill CQ viaduct)
  // Link each bridge endpoint to the closest aligned street node within 24 m if not already joined
  const streetNodes = [...nodes.entries()].filter(([, n]) => n.pos && n.all.length > 0);
  for (const bp of bridgePaths) {
    const points = bp.points;
    const last = points.length - 1;
    const keys = [nodeKey([points[0].x, points[0].z]), nodeKey([points[last].x, points[last].z])];
    addEdge(points, keys[0], keys[1], bp.halfW || 2.0, bp.tier || 1, true, Boolean(bp.ow), bp.laneOverride ?? 0);

    // Connect start (if entry needs incoming street) & end (if exit needs outgoing street)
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
        // For exit connectors, target node must have at least one outgoing arm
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
        if (isStart) {
          addEdge([best.pos, pt], best.nKey, key, 2.0, 1, true, true, 0);
        } else {
          addEdge([pt, best.pos], key, best.nKey, 2.0, 1, true, true, 0);
        }
      }
    }
  }

  // Remove edge helper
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

  // Prune short dangling stubs and iteratively trim interior dead-end trap sinks
  // so cars never disappear in the middle of a surface street away from an edge or tunnel!
  const isPortal = (node) => node?.pos && (isNearEdge(node.pos.x, node.pos.z, hw, hd, 32) || isNearTunnel(node.pos.x, node.pos.z, 28));

  for (let pass = 0; pass < 8; pass++) {
    const toDrop = [];
    for (const e of edges) {
      if (e.bridge) continue;
      const nf = nodes.get(e.from);
      const nt = nodes.get(e.to);
      if (e.length < FADE * 2 && nf.all.length <= 1 && nt.all.length <= 1) {
        toDrop.push(e);
        continue;
      }
      // Interior one-way sink that isn't at edge or tunnel -> drop so traffic never terminates there
      if (e.ow && nt.out.length === 0 && !isPortal(nt)) {
        toDrop.push(e);
        continue;
      }
      // Interior disconnected dead-end stub (two-way or one-way)
      if (!e.ow && nf.all.length === 1 && !isPortal(nf) && nt.all.length === 1 && !isPortal(nt)) {
        toDrop.push(e);
      }
    }
    if (!toDrop.length) break;
    for (const e of toDrop) removeEdge(e);
  }

  return { edges, nodes, isPortal };
}

const heading = (edge, i, dir) => {
  const [a, b] = [edge.pts[i], edge.pts[i + 1]];
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return [((b.x - a.x) / len) * dir, ((b.z - a.z) / len) * dir];
};

export function buildTraffic(options) {
  const { edges, nodes, isPortal } = createNetwork(options);
  const main = edges.filter((e) => e.tier <= 2);
  if (!main.length) return null;

  let seed = 11;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };

  /** Pick the next street at a junction, strictly obeying one-way (node.out) and avoiding U-turns. */
  const pickNext = (edge, dir) => {
    const [hx, hz] = heading(edge, dir > 0 ? edge.pts.length - 2 : 0, dir);
    const nextNode = nodes.get(dir > 0 ? edge.to : edge.from);
    if (!nextNode) return null;
    // If we reached an edge or tunnel portal with no forward street, exit cleanly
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

  // Valid entry portals: ONLY edges of the model or mapped TUNNEL_MOUTHS with outgoing tier <= 2 streets!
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

  const cars = [];
  const place = (car, edge, dir, s, fresh = false) => {
    Object.assign(car, {
      edge,
      dir,
      s,
      lane: edge.lane,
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
  };
  const addCar = (edge, dir, s) => {
    const car = { speed: 10.0 + (cars.length % 5) * 1.8 };
    place(car, edge, dir, s, false);
    cars.push(car);
  };

  // Seed Harbour Bridge & Cahill viaduct lanes immediately so the opening view is lively
  const bridgeEdges = main.filter((e) => e.bridge && e.length > 60);
  for (const e of bridgeEdges) {
    const count = Math.min(10, Math.max(2, Math.floor(e.length / 110)));
    for (let k = 0; k < count && cars.length < MAX_CARS * 0.45; k++) {
      addCar(e, 1, ((k + 0.35 + 0.3 * random()) / count) * e.length);
    }
  }

  // Distribute remaining cars across main arterial & secondary streets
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
  const parts = [body, cabin, lights];
  for (const part of parts) part.frustumCulled = false;

  const palette = [0xf2f4f7, 0x38424d, 0x76808a, 0x242a32, 0xa8322c, 0x2a5f8c, 0xc9c2b6, 0x456b52];
  const tint = new THREE.Color();
  cars.forEach((_, i) => body.setColorAt(i, tint.setHex(palette[i % palette.length])));
  if (body.instanceColor) body.instanceColor.needsUpdate = true;

  const segmentAt = (edge, s) => {
    let i = 0;
    while (i < edge.cum.length - 2 && edge.cum[i + 1] < s) i++;
    return i;
  };

  const dummy = new THREE.Object3D();
  const drive = (car, dt) => {
    let step = 0;
    if (dt > 0) {
      const [hx, hz] = heading(car.edge, segmentAt(car.edge, car.s), car.dir);
      const lined = car.turn ? Math.max(0, hx * car.turn[0] + hz * car.turn[1]) : 1;
      const spd = car.edge.bridge ? car.speed * 1.35 : car.speed;
      step = Math.min(dt, 0.25) * spd * (0.4 + 0.6 * lined);
      car.s += step * car.dir;
      for (let hop = 0; hop < 4; hop++) {
        const over = car.dir > 0 ? car.s - car.edge.length : -car.s;
        if (over <= 0) break;
        if (car.next) {
          const { edge, dir } = car.next;
          Object.assign(car, {
            edge,
            dir,
            s: dir > 0 ? Math.min(edge.length - 0.01, over) : Math.max(0.01, edge.length - over),
            next: pickNext(edge, dir),
            fresh: false,
          });
        } else {
          // Exited cleanly at edge or tunnel mouth -> respawn faded at another entry portal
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
    } else {
      const blend = 1 - Math.exp(-step / 4.2);
      const x = car.turn[0] + (aim[0] - car.turn[0]) * blend;
      const z = car.turn[1] + (aim[1] - car.turn[1]) * blend;
      const len = Math.hypot(x, z);
      car.turn = len > 0.05 ? [x / len, z / len] : aim;
      car.lane += (edge.lane - car.lane) * blend;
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
    cars.forEach((car, i) => {
      const matrix = drive(car, playing ? dt : 0);
      for (const part of parts) part.setMatrixAt(i, matrix);
    });
    for (const part of parts) part.instanceMatrix.needsUpdate = true;
  }

  function getSnapshot() {
    return cars.map((c) => ({
      x: c.lastX,
      y: c.lastY,
      z: c.lastZ,
      mx: c.lastMx,
      mz: c.lastMz,
      lane: c.lastLane,
      hx: c.lastHx,
      hz: c.lastHz,
      scale: c.lastScale,
      ow: c.edge.ow,
      dir: c.dir,
      bridge: c.edge.bridge,
      fresh: c.fresh,
      hasNext: Boolean(c.next),
    }));
  }

  update(0, false);
  return { meshes: parts, lightMat, update, cars, getSnapshot };
}
