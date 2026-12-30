import * as THREE from 'three';
import { mergeStatic } from './batch.js';
import { createBatch } from './bridges.js';

/**
 * Raised Métro line 6: one steel viaduct carrying both tracks, and the stations Passy, Bir-Hakeim and Dupleix.
 * Station positions come from the IGN and OpenStreetMap outlines.
 */
const STATIONS = [
  { name: 'Passy', x: -2411, z: 561 },
  { name: 'Bir-Hakeim', x: -2151, z: 958 },
  { name: 'Dupleix', x: -1839, z: 1346 },
];
const PLATFORM = 74; // a little longer than the train
const TRACK_GAP = 3.6;
const HALF_DECK = 4.3;

export function buildMetroLine({ track, twin, groundY, isWater }) {
  const group = new THREE.Group();
  group.name = 'MetroLine6';

  // Distance along the line, with the centre between the two mapped tracks
  const cum = [0];
  for (let i = 1; i < track.length; i++) cum.push(cum[i - 1] + Math.hypot(track[i][0] - track[i - 1][0], track[i][1] - track[i - 1][1]));
  const total = cum[cum.length - 1];
  const raw = (s) => {
    const d = Math.min(total, Math.max(0, s));
    let i = 1;
    while (i < track.length - 1 && cum[i] < d) i++;
    const f = (d - cum[i - 1]) / (cum[i] - cum[i - 1]);
    return [track[i - 1][0] + (track[i][0] - track[i - 1][0]) * f, track[i - 1][1] + (track[i][1] - track[i - 1][1]) * f];
  };
  const [p0, p1] = [raw(200), raw(202)];
  const near = twin.reduce((best, q, i) => {
    if (!i) return best;
    const [ax, az] = twin[i - 1];
    const t = Math.min(1, Math.max(0, ((p0[0] - ax) * (q[0] - ax) + (p0[1] - az) * (q[1] - az)) / ((q[0] - ax) ** 2 + (q[1] - az) ** 2)));
    const c = [ax + (q[0] - ax) * t, az + (q[1] - az) * t];
    return Math.hypot(c[0] - p0[0], c[1] - p0[1]) < Math.hypot(best[0] - p0[0], best[1] - p0[1]) ? c : best;
  }, twin[0]);
  const side = Math.sign((near[0] - p0[0]) * -(p1[1] - p0[1]) + (near[1] - p0[1]) * (p1[0] - p0[0])) || 1;

  /** Point and heading at distance s, off metres to the right of the centre line. */
  const at = (s, off = 0) => {
    const [x0, z0] = raw(s - 5);
    const [x1, z1] = raw(s + 5);
    const l = Math.hypot(x1 - x0, z1 - z0);
    const ux = (x1 - x0) / l, uz = (z1 - z0) / l;
    const [x, z] = raw(s);
    const o = off + (side * TRACK_GAP) / 2;
    return { x: x - uz * o, z: z + ux * o, ux, uz };
  };

  // One gentle profile: about 7 m above the streets, level over the river
  const STEP = 5;
  const n = Math.ceil(total / STEP);
  const rough = [];
  for (let i = 0; i <= n; i++) {
    const p = at(i * STEP);
    rough.push(isWater(p.x, p.z) ? 16.5 : Math.min(22.5, Math.max(16.5, groundY(p.x, p.z) + 7)));
  }
  const level = rough.map((_, i) => {
    let sum = 0, count = 0;
    for (let k = -16; k <= 16; k++) { sum += rough[Math.min(n, Math.max(0, i + k))]; count++; }
    return sum / count;
  });
  const deckY = (s) => {
    const f = Math.min(n - 0.001, Math.max(0, s / STEP));
    const i = Math.floor(f);
    return level[i] + (level[i + 1] - level[i]) * (f - i);
  };

  const steel = createBatch();
  const bed = createBatch();
  const stone = createBatch();
  const point = (s, off, y) => { const p = at(s, off); return [p.x, y, p.z]; };

  for (let i = 0; i < n; i++) {
    const s0 = i * STEP, s1 = Math.min(total, s0 + STEP);
    const y0 = deckY(s0), y1 = deckY(s1);
    bed.quad(point(s0, -HALF_DECK, y0), point(s1, -HALF_DECK, y1), point(s1, HALF_DECK, y1), point(s0, HALF_DECK, y0));
    steel.quad(point(s0, -HALF_DECK, y0 - 1.1), point(s1, -HALF_DECK, y1 - 1.1), point(s1, HALF_DECK, y1 - 1.1), point(s0, HALF_DECK, y0 - 1.1));
    for (const e of [-HALF_DECK, HALF_DECK]) steel.quad(point(s0, e, y0 - 1.3), point(s1, e, y1 - 1.3), point(s1, e, y1 + 0.7), point(s0, e, y0 + 0.7));
    for (const t of [-1, 1]) {
      for (const r of [-0.72, 0.72]) {
        const o = (t * TRACK_GAP) / 2 + r;
        steel.quad(point(s0, o - 0.06, y0 + 0.12), point(s1, o - 0.06, y1 + 0.12), point(s1, o + 0.06, y1 + 0.12), point(s0, o + 0.06, y0 + 0.12));
      }
    }
  }
  for (let s = 12; s < total; s += 24) {
    const p = at(s);
    const y = deckY(s) - 1.1;
    const heading = Math.atan2(p.ux, p.uz);
    steel.add(new THREE.BoxGeometry(HALF_DECK * 2, 0.8, 0.8), p.x, y - 0.4, p.z, heading);
    for (const e of [-3.1, 3.1]) {
      const c = at(s, e);
      const foot = isWater(c.x, c.z) ? 6 : groundY(c.x, c.z) - 0.4;
      if (y - foot < 1.5) continue;
      steel.add(new THREE.CylinderGeometry(0.38, 0.46, y - foot, 8), c.x, (y + foot) / 2, c.z);
      stone.add(new THREE.BoxGeometry(1.5, 1.4, 1.5), c.x, foot + 0.7, c.z, heading);
    }
  }

  // Stations
  const glass = new THREE.MeshStandardMaterial({ color: 0xbfd6dc, roughness: 0.2, metalness: 0.2, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false });
  const wall = new THREE.MeshStandardMaterial({ color: 0xd9c9ab, roughness: 0.88 });
  const paving = new THREE.MeshStandardMaterial({ color: 0x9d9a94, roughness: 0.9 });
  const ironwork = new THREE.MeshStandardMaterial({ color: 0x3b5249, roughness: 0.55, metalness: 0.45 });
  const light = new THREE.MeshStandardMaterial({ color: 0xfff4d8, emissive: 0xffdf9c, emissiveIntensity: 0.15, roughness: 0.4 });
  const nightMats = [light];
  const stops = [];
  const stationPositions = [];

  for (const st of STATIONS) {
    let best = PLATFORM / 2 + 1, bestD = Infinity;
    for (let s = PLATFORM / 2 + 1; s < total - PLATFORM / 2; s += 1) {
      const p = at(s);
      const d = Math.hypot(p.x - st.x, p.z - st.z);
      if (d < bestD) { bestD = d; best = s; }
    }
    stops.push(best);
    const tp = at(best, (-side * TRACK_GAP) / 2);
    stationPositions.push({ name: st.name, x: tp.x, z: tp.z, s: best });
    const p = at(best);
    const y = deckY(best);
    const g = new THREE.Group();
    g.name = `Metro_${st.name}`;
    g.position.set(p.x, y, p.z);
    g.rotation.set(0, Math.atan2(p.ux, p.uz), 0);
    g.updateMatrixWorld(true);
    const box = (w, h, d, x, by, z, m) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.set(x, by, z);
      mesh.castShadow = m !== glass;
      mesh.receiveShadow = true;
      g.add(mesh);
      return mesh;
    };
    const sign = signMaterial(st.name);
    nightMats.push(sign);
    for (const e of [-1, 1]) {
      box(3.4, 0.9, PLATFORM, e * 5.35, 0.75, 0, paving); // platform, level with the train floor
      box(4.4, 0.9, PLATFORM, e * 5.6, -0.75, 0, ironwork);
      box(0.35, 1.5, PLATFORM, e * 7.2, 1.7, 0, wall);
      box(0.08, 1.9, PLATFORM, e * 7.2, 3.4, 0, glass);
      const roof = box(4.6, 0.12, PLATFORM, e * 5.3, 5.0, 0, glass);
      roof.rotation.z = e * 0.16;
      box(0.18, 0.4, PLATFORM, e * 3.05, 4.62, 0, ironwork);
      box(0.25, 0.25, PLATFORM, e * 7.2, 5.35, 0, ironwork);
      box(0.12, 0.12, PLATFORM - 4, e * 5.2, 4.55, 0, light);
      for (let z = -PLATFORM / 2; z <= PLATFORM / 2 + 0.1; z += PLATFORM / 9) {
        box(0.2, 4.2, 0.2, e * 7.2, 3.3, z, ironwork);
        const rafter = box(4.5, 0.18, 0.16, e * 5.2, 4.9, z, ironwork);
        rafter.rotation.z = e * 0.16;
      }
      for (const z of [-22, 0, 22]) {
        const m = box(0.1, 0.9, 6.5, e * 6.98, 3.2, z, sign);
        m.castShadow = false;
        box(0.6, 0.45, 2.4, e * 6.5, 1.45, z + 8, ironwork);
      }
      // Columns under the platforms, down to the street
      for (let z = -30; z <= 30; z += 15) {
        const c = new THREE.Vector3(e * 6.4, 0, z).applyMatrix4(g.matrixWorld);
        const drop = y - 1.2 - (isWater(c.x, c.z) ? 0 : groundY(c.x, c.z));
        if (drop > 0.5) box(0.6, drop, 0.6, e * 6.4, -1.2 - drop / 2, z, wall);
      }
    }
    // Covered stairs at whichever end stands closer to the street
    const fall = (end) => {
      const foot = new THREE.Vector3(0, 0, end * (PLATFORM / 2 + 14)).applyMatrix4(g.matrixWorld);
      return y + 1.2 - groundY(foot.x, foot.z);
    };
    const end = fall(-1) < fall(1) ? -1 : 1;
    const drop = fall(end);
    if (drop > 1) {
      const run = drop * 1.7;
      const flight = Math.hypot(drop, run);
      for (const e of [-1, 1]) {
        for (const [w, h, dx, dy, m] of [[2.6, 0.4, 0, 0, paving], [0.2, 1.4, -1.3, 0.8, wall], [0.2, 1.4, 1.3, 0.8, wall], [2.9, 0.12, 0, 3.0, glass]]) {
          const s = box(w, h, flight, e * 5.6 + dx, 1.2 - drop / 2 + dy, end * (PLATFORM / 2 + run / 2), m);
          s.rotation.x = end * Math.atan2(drop, run);
        }
      }
    }
    mergeStatic(g);
    group.add(g);
  }

  const mat = (color, roughness, metalness) => new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.DoubleSide });
  for (const m of [
    steel.mesh('Metro6Steel', mat(0x4a635a, 0.58, 0.45)),
    bed.mesh('Metro6Trackbed', mat(0x77756f, 0.92, 0.02)),
    stone.mesh('Metro6Footings', mat(0xc3b8a4, 0.9, 0.02)),
  ]) if (m) group.add(m);

  // The train keeps to one track
  const path = [];
  for (let s = 0; s <= total; s += STEP) {
    const p = at(s, (-side * TRACK_GAP) / 2);
    path.push({ x: p.x, y: deckY(s) + 0.05, z: p.z });
  }
  if (total % STEP > 0.5) {
    const pEnd = at(total, (-side * TRACK_GAP) / 2);
    path.push({ x: pEnd.x, y: deckY(total) + 0.05, z: pEnd.z });
  }
  const centre = [];
  for (let s = 0; s <= total; s += 10) centre.push(at(s));
  return {
    group,
    path,
    stops,
    stationPositions,
    total,
    nightMats,
    isNear: (x, z, pad) => centre.some((p) => Math.abs(p.x - x) < pad + 6 && Math.abs(p.z - z) < pad + 6 && Math.hypot(p.x - x, p.z - z) < pad + 5),
  };
}

function signMaterial(name) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 72;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#17407a';
  ctx.fillRect(0, 0, 512, 72);
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 46px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, 256, 38);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.15, roughness: 0.5 });
}
