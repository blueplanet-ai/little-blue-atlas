import * as THREE from 'three';
import { getRoadWidth, isMotorway, laneLayout, taperAt } from './config.js';

/**
 * Street surfaces: one continuous sheet of asphalt over one sheet of pavement, so streets
 * join cleanly at bends and junctions. Markings are laid on top, clear of the junctions.
 */

const LEVEL = { gravel: 0.34, pavement: 0.26, cobble: 0.38, asphalt: 0.48, marking: 0.58 };
export const ROAD_LEVEL = LEVEL.asphalt;

const CROSSING_LIMIT = 260;
const nodeKey = ([x, z]) => `${x.toFixed(1)},${z.toFixed(1)}`;
const direction = (a, b) => {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / len, (b[1] - a[1]) / len, len];
};
const angleBetween = (a, b) => Math.acos(THREE.MathUtils.clamp(a[0] * b[0] + a[1] * b[1], -1, 1));

/** Where two roads overlap, the lane lines of the wider one run through. */
export const outranks = (a, b) => {
  const [x, y] = [laneLayout(a).half, laneLayout(b).half];
  return x !== y ? x > y : String(a.p[0]) > String(b.p[0]);
};

/** Rounds the mapped streets into curves. Every mapped point stays where it is. */
export function smoothStreets(roadsData) {
  const roads = (roadsData?.roads || []).filter((r) => r.p?.length > 1);
  const ends = new Map();
  for (const r of roads) {
    for (const [node, next] of [[r.p[0], r.p[1]], [r.p[r.p.length - 1], r.p[r.p.length - 2]]]) {
      const key = nodeKey(node);
      if (!ends.has(key)) ends.set(key, []);
      ends.get(key).push({ road: r, dir: direction(node, next) });
    }
  }
  // The street that carries straight on from the end of this one
  const onward = (r, node, dir) => {
    let best = null;
    let bestAngle = 0.7;
    for (const e of ends.get(nodeKey(node))) {
      const angle = angleBetween(dir, e.dir);
      if (e.road !== r && angle < bestAngle) { best = e.dir; bestAngle = angle; }
    }
    return best;
  };

  const curves = roads.map((r) => {
    const pts = r.p;
    if (r.b) return pts;
    const dirs = pts.slice(1).map((p, i) => direction(pts[i], p));
    const first = dirs[0];
    const before = onward(r, pts[0], [-first[0], -first[1]]);
    const after = onward(r, pts[pts.length - 1], dirs[dirs.length - 1]);
    const incoming = [before && [-before[0], -before[1], before[2]], ...dirs];
    const outgoing = [...dirs, after];
    // At each point the curve leans towards the longer neighbour; sharp corners stay corners
    const tangents = pts.map((_, i) => {
      const a = incoming[i];
      const b = outgoing[i];
      if (!a || !b || angleBetween(a, b) > 0.95) return null;
      return direction([0, 0], [a[0] * a[2] + b[0] * b[2], a[1] * a[2] + b[1] * b[2]]);
    });

    const out = [pts[0]];
    for (let i = 0; i < dirs.length; i++) {
      const chord = dirs[i];
      const len = chord[2];
      const t0 = tangents[i] || chord;
      const t1 = tangents[i + 1] || chord;
      const turn = angleBetween(t0, chord) + angleBetween(t1, chord);
      const steps = turn < 0.05 ? 1 : Math.max(1, Math.min(Math.ceil(turn / 0.1), Math.ceil(len / 3)));
      for (let k = 1; k < steps; k++) {
        const f = k / steps;
        const f2 = f * f;
        const f3 = f2 * f;
        out.push([0, 1].map((n) => (2 * f3 - 3 * f2 + 1) * pts[i][n] + (f3 - 2 * f2 + f) * len * t0[n]
          + (3 * f2 - 2 * f3) * pts[i + 1][n] + (f3 - f2) * len * t1[n]));
      }
      out.push(pts[i + 1]);
    }
    return out;
  });
  roads.forEach((r, i) => { r.p = curves[i]; });
}

export function createSheet() {
  const pos = [];
  const tri = (a, b, c) => {
    const up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    if (Math.abs(up) < 1e-4) return;
    pos.push(...a, ...(up > 0 ? b : c), ...(up > 0 ? c : b));
  };
  return {
    tri,
    quad: (a, b, c, d) => { tri(a, b, c); tri(a, c, d); },
    mesh(name, material, tile) {
      const count = pos.length / 3;
      const normal = new Float32Array(pos.length);
      const uv = new Float32Array(count * 2);
      for (let i = 0; i < count; i++) {
        normal[i * 3 + 1] = 1;
        uv[i * 2] = pos[i * 3] / tile;
        uv[i * 2 + 1] = pos[i * 3 + 2] / tile;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      const mesh = new THREE.Mesh(geo, material);
      mesh.receiveShadow = true;
      mesh.name = name;
      return mesh;
    },
  };
}

/** Covers a mapped outline, in pieces small enough to follow the ground. */
export function layPolygon(sheet, ring, holes, heightAt) {
  const flat = (pts) => pts.map(([x, z]) => new THREE.Vector2(x, z));
  const points = [ring, ...holes].flat();
  const lay = (a, b, c) => {
    const edges = [[a, b, c], [b, c, a], [c, a, b]].map(([p, q, r]) => ({ p, q, r, len: Math.hypot(p[0] - q[0], p[1] - q[1]) }));
    const { p, q, r, len } = edges.reduce((m, e) => (e.len > m.len ? e : m));
    if (len > 24) {
      const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      lay(p, mid, r);
      lay(mid, q, r);
      return;
    }
    sheet.tri(...[a, b, c].map(([x, z]) => [x, heightAt(x, z), z]));
  };
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(flat(ring), holes.map(flat))) {
    if (points[a] && points[b] && points[c]) lay(points[a], points[b], points[c]);
  }
}

/** heightAt(x, z, lift) gives the street level; skip(road) leaves out ways that are built elsewhere. */
export function buildStreets({ roads, gardens, heightAt, inBounds, isWater, skip, aprons = [] }) {
  const pavement = createSheet();
  const cobble = createSheet();
  const asphalt = createSheet();
  const marking = createSheet();
  const gravel = createSheet();
  const drawn = roads.filter((r) => r.p?.length > 1 && !skip(r));

  // Which carriageways meet at each point, and where every carriageway runs
  const arms = new Map();
  const grid = new Map();
  const CELL = 25;
  const register = (id, pts, halfW, isWay) => {
    const motorway = isMotorway(id);
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = [pts[i], pts[i + 1]];
      if (isWay) {
        for (const [node, next] of [[a, b], [b, a]]) {
          const key = nodeKey(node);
          if (!arms.has(key)) arms.set(key, []);
          arms.get(key).push({ dir: direction(node, next), halfW, motorway });
        }
      }
      const seg = { id, a, b, halfW, lane: laneLayout(id).half };
      const pad = halfW + 4;
      for (let gx = Math.floor((Math.min(a[0], b[0]) - pad) / CELL); gx <= Math.floor((Math.max(a[0], b[0]) + pad) / CELL); gx++) {
        for (let gz = Math.floor((Math.min(a[1], b[1]) - pad) / CELL); gz <= Math.floor((Math.max(a[1], b[1]) + pad) / CELL); gz++) {
          const key = `${gx},${gz}`;
          if (!grid.has(key)) grid.set(key, []);
          grid.get(key).push(seg);
        }
      }
    }
  };
  drawn.forEach((r) => { if (r.t !== 4) register(r, r.p, getRoadWidth(r) / 2, true); });

  // Junctions: three or more carriageways. The markings stop short of them.
  const junctions = new Map();
  for (const [key, list] of arms) {
    if (list.length > 2) junctions.set(key, list);
  }
  const junctionReach = (key, dir) => {
    let reach = 0;
    for (const arm of junctions.get(key) || []) {
      const cos = Math.abs(arm.dir[0] * dir[0] + arm.dir[1] * dir[1]);
      if (cos < 0.9) reach = Math.max(reach, arm.halfW + 1);
    }
    return reach;
  };
  /** True where another carriageway runs over this spot. A way that merely ends nearby does not count. */
  const isShared = (id, x, z, pad = 0) => {
    for (const s of grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) || []) {
      if (s.id === id) continue;
      const [dx, dz, len] = direction(s.a, s.b);
      const along = (x - s.a[0]) * dx + (z - s.a[1]) * dz;
      const across = Math.abs((x - s.a[0]) * dz - (z - s.a[1]) * dx);
      if (along > 0.01 && along < len - 0.01 && across < s.halfW + pad) return true;
    }
    return false;
  };

  /** The lane lines of one road stop where they would run over the lanes of a wider one. */
  const isLaneTaken = (r, x, z, solid) => {
    for (const s of grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) || []) {
      if (s.id === r) continue;
      const wins = outranks(s.id, r);
      if (!wins && !solid) continue;
      const [dx, dz, len] = direction(s.a, s.b);
      const along = (x - s.a[0]) * dx + (z - s.a[1]) * dz;
      const across = Math.abs((x - s.a[0]) * dz - (z - s.a[1]) * dx);
      if (along > 0.01 && along < len - 0.01 && across < s.lane + (wins ? 0.45 : -0.45)) return true;
    }
    return false;
  };

  const ribbon = (sheet, pts, halfW, lift, margin = 0, road = {}) => {
    const total = pts.reduce((sum, p, i) => sum + (i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
    let gone = 0;
    const at = (x, z) => [x, heightAt(x, z, lift), z];
    // A pavement is only an edging: nothing lies under the asphalt that could poke through it
    const inner = halfW - margin - 0.3;
    const bands = margin ? [[-halfW, -inner], [inner, halfW]] : halfW > 3.2 ? [[-halfW, 0], [0, halfW]] : [[-halfW, halfW]];
    // Fills the open side of a bend, or rounds off the end of a street
    const fan = (p, from, sweep, radius = halfW) => {
      const steps = Math.max(1, Math.ceil(Math.abs(sweep) / 0.5));
      const rim = (k, r) => {
        const angle = from + (sweep * k) / steps;
        return at(p[0] + Math.cos(angle) * r, p[1] + Math.sin(angle) * r);
      };
      const hub = margin ? Math.max(0, radius - margin - 0.3) : 0;
      for (let k = 0; k < steps; k++) {
        if (hub) sheet.quad(rim(k, hub), rim(k, radius), rim(k + 1, radius), rim(k + 1, hub));
        else sheet.tri(at(p[0], p[1]), rim(k, radius), rim(k + 1, radius));
      }
    };
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = [pts[i], pts[i + 1]];
      if (!inBounds(...a) && !inBounds(...b)) continue;
      const [dx, dz, len] = direction(a, b);
      const steps = Math.max(1, Math.ceil(len / (road.taper ? 4 : 9)));
      for (let s = 0; s < steps; s++) {
        const d0 = (len * s) / steps;
        const d1 = (len * (s + 1)) / steps;
        const mid = (d0 + d1) / 2;
        if (isWater(a[0] + dx * mid, a[1] + dz * mid)) continue;
        for (const [w0, w1] of bands) {
          const spot = (d, edge) => {
            const w = edge - Math.sign(edge) * taperAt(road, gone + d, total);
            return at(a[0] + dx * d - dz * w, a[1] + dz * d + dx * w);
          };
          sheet.quad(spot(d0, w0), spot(d0, w1), spot(d1, w1), spot(d1, w0));
        }
      }
      if (i > 0) {
        const [px, pz] = direction(pts[i - 1], a);
        const turn = Math.atan2(px * dz - pz * dx, px * dx + pz * dz);
        // A right turn opens the left side, and the other way round
        if (Math.abs(turn) > 0.03) fan(a, Math.atan2(pz, px) - (Math.sign(turn) * Math.PI) / 2, turn, halfW - taperAt(road, gone, total));
      }
      gone += len;
    }
    for (const [node, next] of [[pts[0], pts[1]], [pts[pts.length - 1], pts[pts.length - 2]]]) {
      if (!inBounds(...node) || isWater(...node)) continue;
      const [dx, dz] = direction(node, next);
      // No wider than the street it meets, so an avenue does not bulge through a narrower ring road
      const others = (arms.get(nodeKey(node)) || []).filter((a) => a.dir[0] * dx + a.dir[1] * dz < 0.999);
      const widest = Math.max(0, ...others.map((a) => a.halfW + margin));
      if (widest) fan(node, Math.atan2(dz, dx) + Math.PI / 2, Math.PI, Math.min(halfW - taperAt(road, node === pts[0] ? 0 : total, total), widest));
    }
  };

  for (const r of drawn) {
    const halfW = getRoadWidth(r) / 2;
    if (r.t === 4) {
      ribbon(cobble, r.p, halfW, LEVEL.cobble);
    } else {
      const margin = isMotorway(r) ? 0.9 : r.t <= 2 ? 2 : 1.2;
      ribbon(pavement, r.p, halfW + margin, LEVEL.pavement, margin, r);
      ribbon(asphalt, r.p, halfW, LEVEL.asphalt, 0, r);
    }
  }

  // Open roadway where a wide deck fans out into several carriageways
  for (const ring of aprons) layPolygon(asphalt, ring, [], (x, z) => heightAt(x, z, LEVEL.asphalt - 0.04));

  for (const { p, w } of gardens?.paths || []) ribbon(gravel, p, w / 2, LEVEL.gravel);
  for (const ring of gardens?.areas || []) {
    if (ring.every(([x, z]) => inBounds(x, z))) layPolygon(gravel, ring, [], (x, z) => heightAt(x, z, LEVEL.gravel));
  }

  // Zebra crossings where the bigger streets reach a junction
  const crossings = [];
  const addCrossing = (r, pts, halfW) => {
    if (crossings.length >= CROSSING_LIMIT || !junctions.has(nodeKey(pts[0]))) return;
    if (isMotorway(r) && junctions.get(nodeKey(pts[0])).every((arm) => arm.motorway)) return;
    let gone = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [dx, dz, len] = direction(pts[i], pts[i + 1]);
      for (let d = gone ? 0 : 5; d < len - 2; d += 1.5) {
        if (gone + d > (r.link ? 60 : 34)) return;
        const [x, z] = [pts[i][0] + dx * d, pts[i][1] + dz * d];
        const clear = [-1, -0.5, 0, 0.5, 1].every((w) => [-1.8, 1.8].every((l) =>
          !isShared(r, x - dz * halfW * w + dx * l, z + dx * halfW * w + dz * l, 0.6)));
        if (!clear || gone + d < junctionReach(nodeKey(pts[0]), [dx, dz]) + 2) continue;
        if (!inBounds(x, z) || isWater(x, z) || crossings.some((c) => Math.hypot(c.x - x, c.z - z) < 14)) return;
        crossings.push({ x, z });
        const bars = Math.floor((halfW * 2 - 0.6) / 1.1);
        for (let k = 0; k < bars; k++) {
          const w = (k - (bars - 1) / 2) * 1.1;
          const spot = (l, e) => {
            const [sx, sz] = [x + dx * l - dz * (w + e), z + dz * l + dx * (w + e)];
            return [sx, heightAt(sx, sz, LEVEL.marking), sz];
          };
          marking.quad(spot(-1.5, -0.27), spot(-1.5, 0.27), spot(1.5, 0.27), spot(1.5, -0.27));
        }
        return;
      }
      gone += len;
    }
  };
  // Bridge ends first, so the limit on crossings never leaves them out
  const inOrder = [...drawn.filter((r) => r.link), ...drawn.filter((r) => !r.link)];
  for (const tier of [1, 2]) {
    for (const r of inOrder) {
      if (r.t !== tier) continue;
      addCrossing(r, r.p, getRoadWidth(r) / 2);
      addCrossing(r, [...r.p].reverse(), getRoadWidth(r) / 2);
    }
  }

  // Lane lines: broken between lanes, solid along the edges of a motorway and down the middle of a wide street
  for (const r of drawn) {
    if (r.t > 2) continue;
    const { dashes, solids } = laneLayout(r);
    const isClear = (x, z, off, solid) => inBounds(x, z) && !isWater(x, z) && !isLaneTaken(r, x, z, solid)
      && !crossings.some((c) => Math.hypot(c.x - x, c.z - z) < 5.5 + Math.abs(off));
    const halfW = getRoadWidth(r) / 2;
    const total = r.p.reduce((sum, p, i) => sum + (i ? Math.hypot(p[0] - r.p[i - 1][0], p[1] - r.p[i - 1][1]) : 0), 0);
    let gone = 0;
    const mark = (a, b, side, from, to, wide, solid) => {
      const [dx, dz] = direction(a, b);
      const spot = (l, e) => {
        const off = solid ? side - Math.sign(side) * taperAt(r, gone + l, total) : side;
        const [sx, sz] = [a[0] + dx * l - dz * (off + e), a[1] + dz * l + dx * (off + e)];
        return [sx, heightAt(sx, sz, LEVEL.marking), sz];
      };
      marking.quad(spot(from, -wide), spot(from, wide), spot(to, wide), spot(to, -wide));
    };
    let due = 3;
    for (let i = 0; i < r.p.length - 1; i++) {
      const [a, b] = [r.p[i], r.p[i + 1]];
      const [dx, dz, len] = direction(a, b);
      const start = junctionReach(nodeKey(a), [dx, dz]);
      const stop = len - junctionReach(nodeKey(b), [dx, dz]);
      for (; due < len; due += 9) {
        if (due < start + 1.5 || due > stop - 1.5) continue;
        for (const off of dashes) {
          if (Math.abs(off) > halfW - taperAt(r, gone + due, total) - 1.6) continue;
          if (isClear(a[0] + dx * due - dz * off, a[1] + dz * due + dx * off, off, false)) mark(a, b, off, Math.max(0, due - 1.5), Math.min(len, due + 1.5), 0.12);
        }
      }
      due -= len;
      const pieces = Math.max(1, Math.ceil((stop - start) / 5));
      for (let k = 0; k < pieces && stop > start; k++) {
        const [from, to] = [k, k + 1].map((n) => start + ((stop - start) * n) / pieces);
        const mid = (from + to) / 2;
        for (const off of solids) {
          if (isClear(a[0] + dx * mid - dz * off, a[1] + dz * mid + dx * off, off, true)) mark(a, b, off, from, to, 0.1, true);
        }
      }
      gone += len;
    }
  }

  return {
    asphalt,
    marking,
    meshes: () => [
      gravel.mesh('SydneyGardenPaths', surface({ color: 0xcbb793 }, 2), 6),
      pavement.mesh('SydneyPavements', surface({ color: 0xc4beb3 }, 1), 6),
      cobble.mesh('SydneyCobbles', surface({ map: createCobbleTexture() }, 2), 7),
      asphalt.mesh('SydneyAsphalt', createAsphaltMaterial(3), 9),
      marking.mesh('SydneyRoadMarkings', surface({ color: 0xe9ebec }, 5), 1),
    ],
  };
}

const surface = (options, order) => new THREE.MeshStandardMaterial({
  roughness: 0.9, metalness: 0.02, polygonOffset: true, polygonOffsetFactor: -order, polygonOffsetUnits: -order * 2, ...options,
});

let asphaltMap = null;
/** One look for every roadway, on the ground and on bridges. */
export function createAsphaltMaterial(order = 0) {
  asphaltMap ||= createAsphaltTexture();
  return surface({ map: asphaltMap }, order);
}

function createTexture(paint) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  paint(canvas.getContext('2d'), 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createAsphaltTexture() {
  return createTexture((ctx, size) => {
    ctx.fillStyle = '#4e5359';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 2400; i++) {
      const a = Math.sin(i * 12.9898) * 43758.5453;
      const b = Math.sin(i * 78.233) * 23421.631;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect((a - Math.floor(a)) * size, (b - Math.floor(b)) * size, 2, 2);
    }
  });
}

function createCobbleTexture() {
  return createTexture((ctx, size) => {
    ctx.fillStyle = '#9c968b';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 16) {
      const off = ((y / 16) % 2) * 8;
      for (let x = -8; x < size; x += 16) {
        const v = 148 + (((x * 13 + y * 29) & 15) - 8);
        ctx.fillStyle = `rgb(${v},${v - 4},${v - 11})`;
        ctx.fillRect(x + off + 1, y + 1, 14, 14);
      }
    }
  });
}
