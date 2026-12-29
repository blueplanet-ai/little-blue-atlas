import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BAY_BRIDGE, latLonToXZ } from './config.js';
import { createRoadIndex } from './spatial.js';

/**
 * Interstate 80 as a raised road: it carries on from the Bay Bridge's two decks, over Rincon Hill, to the slab edge.
 * The lines and deck heights come from data/freeway.json (see scripts/build_freeway.py).
 */

const LANE = 3.5;
const BRIDGE_HALF = 12; // half the width of the Bay Bridge's decks
const SOLID_BELOW = 3.4; // lower than this the road stands on a bank instead of columns
const BARRIER = 0.95;

const halfWidth = (way) => (way.lanes * LANE + (way.ramp ? 1.8 : 2.4)) / 2;
const same = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]) < 0.3 && Math.abs(a[1] - b[1]) < 0.5;
const heading = (a, b) => {
  const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
  return [(b[0] - a[0]) / l, (b[2] - a[2]) / l];
};

/** Gives every point of every way a right-hand unit vector and a half width that match the way it continues into. */
function prepareWays(data) {
  const ways = data.ways.map((w) => ({ ...w, half: halfWidth(w) }));
  const west = latLonToXZ(...BAY_BRIDGE.west);
  const east = latLonToXZ(...BAY_BRIDGE.east);
  const bridgeDir = heading([west.x, 0, west.z], [east.x, 0, east.z]);
  const atBridge = (p) => Math.hypot(p[0] - west.x, p[2] - west.z) < 0.5;

  for (const w of ways) {
    const n = w.p.length;
    w.rows = w.p.map((p, i) => {
      const a = w.p[Math.max(0, i - 1)];
      const b = w.p[Math.min(n - 1, i + 1)];
      let dir = heading(a, b);
      let half = w.half;
      if (i === 0 || i === n - 1) {
        if (atBridge(p)) {
          const flip = dir[0] * bridgeDir[0] + dir[1] * bridgeDir[1] < 0 ? -1 : 1;
          dir = [bridgeDir[0] * flip, bridgeDir[1] * flip];
          half = BRIDGE_HALF;
        } else {
          let best = 0.9;
          let match = null;
          for (const o of ways) {
            if (o === w || o.ramp !== w.ramp) continue;
            const end = i === 0 ? o.p.length - 1 : 0;
            if (!same(o.p[end], p)) continue;
            const od = i === 0 ? heading(o.p[end - 1], o.p[end]) : heading(o.p[0], o.p[1]);
            const dot = od[0] * dir[0] + od[1] * dir[1];
            if (dot > best) {
              best = dot;
              match = { od, half: o.half };
            }
          }
          if (match) {
            dir = heading([0, 0, 0], [dir[0] + match.od[0], 0, dir[1] + match.od[1]]);
            half = (half + match.half) / 2;
          }
        }
      }
      return { x: p[0], y: p[1], z: p[2], rx: -dir[1], rz: dir[0], half };
    });
    // Ease the wide bridge deck down to the freeway's own width over a few steps
    for (let i = 1; i < Math.min(5, n - 1); i++) {
      if (atBridge(w.p[0])) w.rows[i].half = THREE.MathUtils.lerp(BRIDGE_HALF, w.half, i / 5);
      if (atBridge(w.p[n - 1])) w.rows[n - 1 - i].half = THREE.MathUtils.lerp(BRIDGE_HALF, w.half, i / 5);
    }
  }
  return ways;
}

function createDeckTexture(lanes, ramp) {
  const w = 256;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#565f6a';
  ctx.fillRect(0, 0, w, h);
  const total = lanes * LANE + (ramp ? 1.8 : 2.4);
  const px = (m) => (m / total) * w;
  const edge = (ramp ? 1.8 : 2.4) / 2;
  const line = Math.max(2, px(0.22));
  for (let l = 0; l < lanes; l++) {
    ctx.fillStyle = 'rgba(44,50,58,0.2)';
    ctx.fillRect(px(edge + (l + 0.2) * LANE), 0, px(0.7), h);
    ctx.fillRect(px(edge + (l + 0.6) * LANE), 0, px(0.7), h);
  }
  ctx.fillStyle = '#e5b842';
  ctx.fillRect(px(edge) - line, 0, line, h);
  ctx.fillStyle = '#eef1f4';
  ctx.fillRect(w - px(edge), 0, line, h);
  for (let l = 1; l < lanes; l++) ctx.fillRect(px(edge + l * LANE) - line / 2, 20, line, 100);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildFreeway(data, getElevation, { roadsData, buildingIndex }) {
  const group = new THREE.Group();
  group.name = 'FreewayGroup';
  const ways = prepareWays(data);
  const ground = (x, z) => Math.max(0.6, getElevation(x, z));
  const streets = createRoadIndex(roadsData);

  const pieces = []; // short stretches of deck, to see what lies beside or under a spot
  ways.forEach((w, wi) => {
    for (let i = 1; i < w.rows.length; i++) pieces.push({ wi, a: w.rows[i - 1], b: w.rows[i] });
  });
  /** Heights of the decks of other ways over or under a spot. */
  function decksAt(x, z, skipWay, pad = 0) {
    const found = [];
    for (const { wi, a, b } of pieces) {
      if (wi === skipWay) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const t = THREE.MathUtils.clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      if (Math.hypot(x - a.x - dx * t, z - a.z - dz * t) < THREE.MathUtils.lerp(a.half, b.half, t) + pad) {
        found.push(a.y + (b.y - a.y) * t);
      }
    }
    return found;
  }

  const tops = new Map();
  const concrete = [];
  const quad = (list, a, b, c, d) => list.push(...a, ...b, ...c, ...a, ...c, ...d);
  const at = (r, side, y) => [r.x + r.rx * side, y, r.z + r.rz * side];

  for (const [wi, w] of ways.entries()) {
    const key = `${w.lanes}${w.ramp ? 'r' : 'm'}`;
    if (!tops.has(key)) tops.set(key, { pos: [], uv: [], lanes: w.lanes, ramp: w.ramp });
    const top = tops.get(key);
    // Ramps sit a hand's breadth lower, so the main road's paint wins where the two run together
    const drop = w.ramp ? 0.1 : 0;
    const depth = w.ramp ? 1.3 : 1.7;
    let along = 0;
    for (let i = 1; i < w.rows.length; i++) {
      const a = w.rows[i - 1];
      const b = w.rows[i];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const ya = a.y - drop;
      const yb = b.y - drop;
      const v0 = along / 12;
      const v1 = (along + len) / 12;
      along += len;
      quad(top.pos, at(a, -a.half, ya), at(a, a.half, ya), at(b, b.half, yb), at(b, -b.half, yb));
      top.uv.push(0, v0, 1, v0, 1, v1, 0, v0, 1, v1, 0, v1);

      const under = (r, side, y) => {
        const g = ground(r.x + r.rx * side, r.z + r.rz * side);
        return y - ground(r.x, r.z) < SOLID_BELOW ? g - 0.6 : y - depth;
      };
      quad(concrete, at(a, a.half, under(a, a.half, ya)), at(b, b.half, under(b, b.half, yb)), at(b, b.half, yb), at(a, a.half, ya));
      quad(concrete, at(b, -b.half, under(b, -b.half, yb)), at(a, -a.half, under(a, -a.half, ya)), at(a, -a.half, ya), at(b, -b.half, yb));
      quad(concrete, at(a, -a.half, under(a, -a.half, ya)), at(b, -b.half, under(b, -b.half, yb)), at(b, b.half, under(b, b.half, yb)), at(a, a.half, under(a, a.half, ya)));

      // Side barriers, left open where another deck joins and where a ramp reaches the street
      if (ya - ground(a.x, a.z) < 1.4 || yb - ground(b.x, b.z) < 1.4) continue;
      for (const s of [-1, 1]) {
        const mx = (a.x + a.rx * a.half * s + b.x + b.rx * b.half * s) / 2;
        const mz = (a.z + a.rz * a.half * s + b.z + b.rz * b.half * s) / 2;
        if (decksAt(mx, mz, wi, 0.2).some((y) => Math.abs(y - (ya + yb) / 2) < 2.4)) continue;
        const [o0, o1] = [a.half * s, b.half * s];
        const [i0, i1] = [(a.half - 0.4) * s, (b.half - 0.4) * s];
        const [ta, tb] = [ya + BARRIER, yb + BARRIER];
        const face = (p, q, r, t) => (s > 0 ? quad(concrete, p, q, r, t) : quad(concrete, t, r, q, p));
        face(at(a, o0, ya), at(b, o1, yb), at(b, o1, tb), at(a, o0, ta));
        face(at(b, i1, yb), at(a, i0, ya), at(a, i0, ta), at(b, i1, tb));
        face(at(a, o0, ta), at(b, o1, tb), at(b, i1, tb), at(a, i0, ta));
      }
    }
  }

  // Columns: a pair on wide decks, one under ramps, standing clear of streets, buildings and lower decks
  const columns = [];
  const caps = [];
  const legFits = (x, z, wi, y) =>
    !streets.isOnRoadAsphalt(x, z, 1.4) &&
    !buildingIndex?.isInsideBuilding(x, z, 1) &&
    !decksAt(x, z, wi, 1.1).some((deck) => deck < y - 2.4);
  for (const [wi, w] of ways.entries()) {
    const depth = w.ramp ? 1.4 : 1.7;
    let since = wi % 2 ? 14 : 24;
    for (let i = 1; i < w.rows.length; i++) {
      const r = w.rows[i];
      const p = w.rows[i - 1];
      since += Math.hypot(r.x - p.x, r.z - p.z);
      const g = ground(r.x, r.z);
      if (since < 27 || r.y - g < SOLID_BELOW + 0.6) continue;
      if (Math.hypot(r.x - ways[0].rows[0].x, r.z - ways[0].rows[0].z) < 1) continue;
      const spreads = w.half > 5 ? [w.half * 0.55, w.half * 0.8, w.half + 1.6, w.half + 4] : [0, w.half * 0.6, w.half + 1.4];
      const spread = spreads.find((s) =>
        (s ? [-s, s] : [0]).every((side) => legFits(r.x + r.rx * side, r.z + r.rz * side, wi, r.y)));
      if (spread === undefined) continue;
      since = 0;
      const capY = r.y - depth - 0.75;
      for (const side of spread ? [-spread, spread] : [0]) {
        const x = r.x + r.rx * side;
        const z = r.z + r.rz * side;
        const base = ground(x, z) - 1;
        columns.push({ x, z, base, height: capY - base, radius: w.half > 5 ? 1.05 : 0.9 });
      }
      caps.push({ x: r.x, y: capY, z: r.z, width: 2 * Math.max(spread + 1.2, w.half * 0.8), turn: Math.atan2(-r.rz, r.rx) });
    }
  }

  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xc3beb2, roughness: 0.9, side: THREE.DoubleSide });
  const flat = new THREE.BufferGeometry();
  flat.setAttribute('position', new THREE.Float32BufferAttribute(concrete, 3));
  flat.computeVertexNormals();
  const solids = [flat];
  const plain = (geo) => {
    const g = geo.toNonIndexed();
    g.deleteAttribute('uv');
    return g;
  };
  for (const c of columns) solids.push(plain(new THREE.CylinderGeometry(c.radius, c.radius, c.height, 8).translate(c.x, c.base + c.height / 2, c.z)));
  for (const c of caps) solids.push(plain(new THREE.BoxGeometry(c.width, 1.5, 2).rotateY(c.turn).translate(c.x, c.y, c.z)));
  const structure = new THREE.Mesh(mergeGeometries(solids), concreteMat);
  structure.name = 'FreewayStructure';
  structure.castShadow = true;
  structure.receiveShadow = true;
  group.add(structure);

  for (const [key, { pos, uv, lanes, ramp }] of tops) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: createDeckTexture(lanes, ramp), roughness: 0.88, side: THREE.DoubleSide }));
    mesh.name = `FreewayDeck${key}`;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // The two through routes, from the slab edge to the bridge, for traffic and lamps
  const routes = { up: traceRoute(ways, BAY_BRIDGE.upperDeckY + 1), low: traceRoute(ways, BAY_BRIDGE.lowerDeckY + 1) };

  const lampMat = new THREE.MeshStandardMaterial({ color: 0xffefc8, emissive: 0xffc878, emissiveIntensity: 0.15 });
  const postMat = new THREE.MeshStandardMaterial({ color: 0x9aa6b0, roughness: 0.42, metalness: 0.62 });
  const lamps = [];
  for (const route of Object.values(routes)) {
    let since = 20;
    for (let i = 1; i < route.length; i++) {
      const r = route[i];
      since += Math.hypot(r.x - route[i - 1].x, r.z - route[i - 1].z);
      if (since < 48) continue;
      const side = r.half - 0.2;
      const x = r.x + r.rx * side;
      const z = r.z + r.rz * side;
      if (decksAt(x, z, r.wi, 0.6).some((y) => y > r.y - 2.4 && y < r.y + 12)) continue;
      since = 0;
      lamps.push({ x, y: r.y + BARRIER, z, dx: -r.rx * 0.9, dz: -r.rz * 0.9 });
    }
  }
  const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.22, 7.2, 5), postMat, lamps.length);
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.46, 6, 6), lampMat, lamps.length);
  const m = new THREE.Matrix4();
  lamps.forEach((l, i) => {
    posts.setMatrixAt(i, m.makeTranslation(l.x, l.y + 3.6, l.z));
    bulbs.setMatrixAt(i, m.makeTranslation(l.x + l.dx, l.y + 7.2, l.z + l.dz));
  });
  group.add(posts, bulbs);

  return { group, routes, nightMats: [{ mat: lampMat, max: 1.25 }] };
}

/** Follows the main road from the bridge deck at the given height back to the slab edge. */
function traceRoute(ways, deckTop) {
  const west = latLonToXZ(...BAY_BRIDGE.west);
  const left = new Set(ways.filter((w) => !w.ramp));
  let end = [west.x, deckTop, west.z];
  const route = [];
  for (let step = 0; step < ways.length; step++) {
    let next = null;
    for (const w of left) {
      if (same(w.p[0], end)) next = { w, rows: w.rows };
      else if (same(w.p[w.p.length - 1], end)) next = { w, rows: w.rows.slice().reverse().map((r) => ({ ...r, rx: -r.rx, rz: -r.rz })) };
      if (next) break;
    }
    if (!next) break;
    left.delete(next.w);
    const wi = ways.indexOf(next.w);
    for (const r of route.length ? next.rows.slice(1) : next.rows) route.push({ ...r, lanes: next.w.lanes, wi });
    const last = next.rows[next.rows.length - 1];
    end = [last.x, last.y, last.z];
  }
  return route;
}
