import * as THREE from 'three';
import { getRoadWidth } from './config.js';
import { isLite } from './device.js';
import { ROAD_LEVEL } from './streets.js';

/**
 * Cars that drive on from street to street, on the right. A car picks its next street before it
 * reaches the junction. Where a street leaves the model or goes underground, the car leaves too
 * and another one comes in at a different end.
 */

const FADE = 9; // metres over which a car comes or goes
const MAX_CARS = isLite ? 110 : 220;
const nodeKey = ([x, z]) => `${x.toFixed(1)},${z.toFixed(1)}`;

function createNetwork({ roads, bridgePaths, heightAt, inBounds, isWater, skip }) {
  const edges = [];
  const nodes = new Map();
  const attach = (key, edge, dir) => {
    if (!nodes.has(key)) nodes.set(key, []);
    nodes.get(key).push({ edge, dir });
  };
  /** pts are {x, y, z}. from and to name the junctions at its ends. */
  const addEdge = (pts, from, to, halfW, tier, bridge = false) => {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    const length = cum[cum.length - 1];
    if (length < 0.5) return;
    const edge = { pts, cum, length, from, to, tier, bridge, lane: Math.max(1.4, Math.min(3.2, halfW * 0.42)) };
    edges.push(edge);
    attach(from, edge, 1);
    attach(to, edge, -1);
  };
  const follow = (line) => {
    const out = [];
    for (let i = 0; i < line.length; i++) {
      const [x, z] = line[i];
      out.push({ x, y: heightAt(x, z, ROAD_LEVEL + 0.02), z });
      if (i === line.length - 1) break;
      const [nx, nz] = line[i + 1];
      const steps = Math.ceil(Math.hypot(nx - x, nz - z) / 12);
      for (let k = 1; k < steps; k++) {
        const [mx, mz] = [x + ((nx - x) * k) / steps, z + ((nz - z) * k) / steps];
        out.push({ x: mx, y: heightAt(mx, mz, ROAD_LEVEL + 0.02), z: mz });
      }
    }
    return out;
  };

  const drawn = roads.filter((r) => r.t <= 3 && r.p?.length > 1 && !skip(r));
  const uses = new Map();
  for (const r of drawn) {
    r.p.forEach((p, i) => uses.set(nodeKey(p), (uses.get(nodeKey(p)) || 0) + (i === 0 || i === r.p.length - 1 ? 1 : 2)));
  }
  const ends = [];
  for (const r of drawn) {
    let run = [];
    const flush = () => {
      if (run.length > 1) {
        const [from, to] = [nodeKey(run[0]), nodeKey(run[run.length - 1])];
        addEdge(follow(run), from, to, getRoadWidth(r) / 2, r.t);
        ends.push([run[0], run[1]], [run[run.length - 1], run[run.length - 2]]);
      }
      run = [];
    };
    for (const p of r.p) {
      if (!inBounds(...p) || isWater(...p)) { flush(); continue; }
      run.push(p);
      if (run.length > 1 && uses.get(nodeKey(p)) > 2) { flush(); run = [p]; }
    }
    flush();
  }

  // Bridge decks, and the way from each deck end to the streets in front of it
  for (const { points, halfW } of bridgePaths) {
    const last = points.length - 1;
    const keys = [points[0], points[last]].map((p) => nodeKey([p.x, p.z]));
    addEdge(points, keys[0], keys[1], halfW, 1, true);
    for (const [end, before, key] of [[points[0], points[1], keys[0]], [points[last], points[last - 1], keys[1]]]) {
      const linked = nodes.get(key).length > 1;
      const len = Math.hypot(end.x - before.x, end.z - before.z) || 1;
      const [dx, dz] = [(end.x - before.x) / len, (end.z - before.z) / len];
      const near = new Map();
      for (const [node, next] of linked ? [] : ends) {
        const [ox, oz] = [node[0] - end.x, node[1] - end.z];
        const gap = Math.hypot(ox, oz);
        const ahead = ox * dx + oz * dz;
        const aim = ((next[0] - node[0]) * dx + (next[1] - node[1]) * dz) / (Math.hypot(next[0] - node[0], next[1] - node[1]) || 1);
        if (ahead < -8 || gap > 45 || aim < 0.5 || Math.abs(ox * dz - oz * dx) > halfW + 6) continue;
        near.set(nodeKey(node), { node, gap });
      }
      const [best, second] = [...near.values()].sort((p, q) => p.gap - q.gap);
      for (const spot of [best, second]) {
        if (!spot || spot.gap > best.gap + 6) continue;
        const [x, z] = spot.node;
        addEdge([end, { x, y: heightAt(x, z, ROAD_LEVEL + 0.02), z }], key, nodeKey(spot.node), halfW, 1);
      }
      // Streets that were cut off at the water carry on over the deck too
      for (const [node] of ends) {
        const at = nodeKey(node);
        const [ox, oz] = [node[0] - end.x, node[1] - end.z];
        if (nodes.get(at).length > 1 || Math.hypot(ox, oz) > halfW + 22 || ox * dx + oz * dz < -8) continue;
        addEdge([end, { x: node[0], y: heightAt(node[0], node[1], ROAD_LEVEL + 0.02), z: node[1] }], key, at, halfW, 1);
      }
    }
  }
  // Stubs too short for a car to come or go on
  for (const edge of edges.filter((e) => e.length < FADE * 2)) {
    if (nodes.get(edge.from).length > 1 && nodes.get(edge.to).length > 1) continue;
    edges.splice(edges.indexOf(edge), 1);
    for (const key of [edge.from, edge.to]) {
      const arms = nodes.get(key);
      arms.splice(arms.findIndex((arm) => arm.edge === edge), 1);
    }
  }
  return { edges, nodes };
}

const heading = (edge, i, dir) => {
  const [a, b] = [edge.pts[i], edge.pts[i + 1]];
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return [((b.x - a.x) / len) * dir, ((b.z - a.z) / len) * dir];
};

export function buildTraffic(options) {
  const { edges, nodes } = createNetwork(options);
  const main = edges.filter((e) => e.tier <= 2);
  if (!main.length) return null;

  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };

  /** The street a car takes at the end of this one, or null where it leaves the model. */
  const pickNext = (edge, dir) => {
    const [hx, hz] = heading(edge, dir > 0 ? edge.pts.length - 2 : 0, dir);
    const choices = [];
    for (const arm of nodes.get(dir > 0 ? edge.to : edge.from)) {
      if (arm.edge === edge) continue;
      const [nx, nz] = heading(arm.edge, arm.dir > 0 ? 0 : arm.edge.pts.length - 2, arm.dir);
      const ahead = hx * nx + hz * nz;
      if (ahead > -0.5) choices.push({ arm, weight: (ahead + 0.6) ** 2 * (arm.edge.tier <= 2 ? 1 : 0.02) });
    }
    let pick = random() * choices.reduce((sum, c) => sum + c.weight, 0);
    for (const c of choices) if ((pick -= c.weight) <= 0) return c.arm;
    return choices.length ? choices[choices.length - 1].arm : null;
  };

  // Streets that start at the edge of the model or at a tunnel: new cars come in there
  const entries = [];
  for (const arms of nodes.values()) if (arms.length === 1 && arms[0].edge.tier <= 2) entries.push(arms[0]);

  const cars = [];
  const place = (car, edge, dir, s) => {
    Object.assign(car, { edge, dir, s, lane: edge.lane, turn: null, next: pickNext(edge, dir) });
  };
  const addCar = (edge, dir, s) => {
    const car = { position: new THREE.Vector3(), speed: 9 + (cars.length % 5) * 1.6, fresh: false };
    place(car, edge, dir, s);
    cars.push(car);
  };
  for (const e of main) if (e.bridge) addCar(e, cars.length % 2 ? -1 : 1, e.length * (0.25 + 0.5 * random()));
  const total = main.reduce((sum, e) => sum + e.length, 0);
  const wanted = Math.min(MAX_CARS, Math.round(total / 60)) - cars.length;
  let at = 0;
  let k = 0;
  for (const e of main) {
    for (; k < wanted && ((k + 0.5) / wanted) * total < at + e.length; k++) addCar(e, k % 2 ? -1 : 1, ((k + 0.5) / wanted) * total - at);
    at += e.length;
  }

  const bodyGeo = new THREE.BoxGeometry(1.9, 0.85, 4.1).translate(0, 0.65, 0);
  const cabinGeo = new THREE.BoxGeometry(1.65, 0.65, 2.2).translate(0, 1.35, -0.15);
  const lightGeo = new THREE.BoxGeometry(1.5, 0.25, 4.16).translate(0, 0.68, 0);
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xfff2c2, emissive: 0xffdf94, emissiveIntensity: 0.15, roughness: 0.3 });
  const body = new THREE.InstancedMesh(bodyGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.35 }), cars.length);
  const cabin = new THREE.InstancedMesh(cabinGeo, new THREE.MeshStandardMaterial({ color: 0x26323e, roughness: 0.22, metalness: 0.55 }), cars.length);
  const lights = new THREE.InstancedMesh(lightGeo, lightMat, cars.length);
  body.castShadow = true;
  const parts = [body, cabin, lights];
  // Cars roam the whole model, so the first frame's outline must not decide whether they are drawn
  for (const part of parts) part.frustumCulled = false;
  const palette = [0xe8e6e1, 0x3b424c, 0x6b737c, 0x242930, 0x8d2b2b, 0x2e4a6b, 0xc9c2b6, 0x455a52];
  const tint = new THREE.Color();
  cars.forEach((_, i) => body.setColorAt(i, tint.setHex(palette[i % palette.length])));

  const dummy = new THREE.Object3D();
  const drive = (car, dt) => {
    let step = 0;
    if (dt > 0) {
      // Slower while the car is still turning into its new street
      const [hx, hz] = heading(car.edge, segmentAt(car.edge, car.s), car.dir);
      const lined = car.turn ? Math.max(0, hx * car.turn[0] + hz * car.turn[1]) : 1;
      step = Math.min(dt, 0.1) * car.speed * (0.35 + 0.65 * lined);
      car.s += step * car.dir;
      for (let hop = 0; hop < 4; hop++) {
        const over = car.dir > 0 ? car.s - car.edge.length : -car.s;
        if (over <= 0) break;
        if (car.next) {
          const { edge, dir } = car.next;
          Object.assign(car, { edge, dir, s: dir > 0 ? over : edge.length - over, next: pickNext(edge, dir), fresh: false });
        } else {
          const { edge, dir } = entries.length ? entries[Math.floor(random() * entries.length)] : { edge: main[0], dir: 1 };
          place(car, edge, dir, dir > 0 ? 0 : edge.length);
          car.fresh = true;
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
      const blend = 1 - Math.exp(-step / 4.5);
      const [x, z] = [car.turn[0] + (aim[0] - car.turn[0]) * blend, car.turn[1] + (aim[1] - car.turn[1]) * blend];
      const len = Math.hypot(x, z);
      car.turn = len > 0.05 ? [x / len, z / len] : aim;
      car.lane += (edge.lane - car.lane) * blend;
    }
    const [tx, tz] = car.turn;
    const done = dir > 0 ? car.s : edge.length - car.s;
    const left = edge.length - done;
    const size = Math.min(1, car.fresh ? done / FADE : 1, car.next ? 1 : left / FADE);
    // Right-hand side when facing (tx, tz)
    dummy.position.set(a.x + (b.x - a.x) * f - tz * car.lane, a.y + (b.y - a.y) * f, a.z + (b.z - a.z) * f + tx * car.lane);
    dummy.rotation.set(0, Math.atan2(tx, tz), 0);
    dummy.scale.setScalar(Math.max(0.001, size));
    dummy.updateMatrix();
    car.position.copy(dummy.position); // for the sound
    return dummy.matrix;
  };
  const segmentAt = (edge, s) => {
    let i = 0;
    while (i < edge.cum.length - 2 && edge.cum[i + 1] < s) i++;
    return i;
  };

  function update(dt, playing) {
    cars.forEach((car, i) => {
      const matrix = drive(car, playing ? dt : 0);
      for (const part of parts) part.setMatrixAt(i, matrix);
    });
    for (const part of parts) part.instanceMatrix.needsUpdate = true;
  }
  update(0, false);
  return { meshes: parts, lightMat, update, cars };
}
