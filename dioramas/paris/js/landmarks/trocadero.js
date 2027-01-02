import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { APPEARANCES } from '../config.js';
import { isLite } from '../device.js';
import { layPolygon } from '../streets.js';
import { FIGURES, FORECOURT, FORECOURT_LIFT, LEVELS, PALACE_RINGS, PIECES, TROCADERO_ROTATION, fromTrocadero, pavedLevel } from '../trocadero_ground.js';
import { getAshlarTexture, applyUplightShader } from './shared.js';
import { buildTrocaderoDetails } from './trocadero_details.js';

const UV = 1 / 14; // one repeat of the stone texture in metres, before the texture's own repeat

/** Parvis des Droits de l'Homme paving: large pale limestone slabs framed by darker geometric stone bands (14 m repeat). */
function createPavingTexture() {
  const s = 512;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d');
  // Base pale limestone
  ctx.fillStyle = '#efeae0';
  ctx.fillRect(0, 0, s, s);

  // Subtle large-slab variation (7x7 slabs per 14 m repeat = 2 m slabs) with soft non-shimmering joints
  const n = 7;
  const cell = s / n;
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < n; k++) {
      const v = 235 + ((i * 19 + k * 31) % 10);
      ctx.fillStyle = `rgb(${v},${v - 5},${v - 13})`;
      ctx.fillRect(i * cell + 1.5, k * cell + 1.5, cell - 3, cell - 3);
    }
  }
  // Soft inner slab joints (low contrast so mipmaps never shimmer)
  ctx.fillStyle = 'rgba(168, 158, 140, 0.28)';
  for (let i = 1; i < n; i++) {
    const p = Math.round(i * cell);
    ctx.fillRect(p - 1, 0, 2, s);
    ctx.fillRect(0, p - 1, s, 2);
  }

  // Primary darker stone border bands framing each 14 m coffer (authentic Parvis geometry)
  const bandW = 26;
  ctx.fillStyle = '#c5bca9';
  ctx.fillRect(0, 0, s, bandW);
  ctx.fillRect(0, 0, bandW, s);
  // Subtle inner double-filet accent framing the pale coffer
  ctx.fillStyle = '#b4aa96';
  ctx.fillRect(0, bandW, s, 4);
  ctx.fillRect(bandW, 0, 4, s);
  ctx.fillRect(0, s - 4, s, 4);
  ctx.fillRect(s - 4, 0, 4, s);
  // Darker square keystone at band intersections
  ctx.fillStyle = '#b0a692';
  ctx.fillRect(2, 2, bandW - 4, bandW - 4);
  // Secondary mid-coffer subtle cross band
  const mid = Math.round(s * 0.5);
  ctx.fillStyle = 'rgba(182, 173, 156, 0.34)';
  ctx.fillRect(0, mid - 5, s, 10);
  ctx.fillRect(mid - 5, 0, 10, s);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.offset.x = 9.05 / 14; // the terrace gets the same width of slabs on its left and right
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Collects flat faces for one material. Corners go anticlockwise as seen from outside; heights are world heights. */
function createFaces() {
  const pos = [];
  const uv = [];
  const quad = (a, b, c, d) => {
    const u = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const level = Math.abs(a[1] - c[1]) < 1e-6;
    const map = (p, along) => (level ? [p[0] * UV, p[2] * UV] : [along * UV, p[1] * UV]);
    const [ta, tb, tc, td] = [map(a, 0), map(b, u), map(c, u), map(d, 0)];
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    uv.push(...ta, ...tb, ...tc, ...ta, ...tc, ...td);
  };
  /** Face that follows the ground, facing up */
  const tri = (a, b, c) => {
    const facesUp = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 0;
    for (const p of facesUp ? [a, b, c] : [a, c, b]) {
      pos.push(...p);
      uv.push(p[0] * UV, p[2] * UV);
    }
  };
  /** Flat face over an outline, facing up (or down) */
  const cap = (ring, y, up = true) => {
    const pts = ring.map(([x, z]) => new THREE.Vector2(x, -z));
    for (const tri of THREE.ShapeUtils.triangulateShape(pts, [])) {
      const [a, b, c] = tri.map((i) => ring[i]);
      const facesUp = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0;
      for (const [x, z] of facesUp === up ? [a, b, c] : [a, c, b]) {
        pos.push(x, y, z);
        uv.push(x * UV, z * UV);
      }
    }
  };
  /** Upright faces round an outline that runs the way `outward()` returns it */
  const band = (ring, y0, y1, ring1 = ring) => {
    ring.forEach(([ax, az], i) => {
      const j = (i + 1) % ring.length;
      const [bx, bz] = ring[j];
      quad([ax, y0, az], [bx, y0, bz], [ring1[j][0], y1, ring1[j][1]], [ring1[i][0], y1, ring1[i][1]]);
    });
  };
  const box = (x0, x1, y0, y1, z0, z1) => {
    const ring = [[x0, z1], [x1, z1], [x1, z0], [x0, z0]];
    band(ring, y0, y1);
    cap(ring, y1);
  };
  const mesh = (material, name) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.translate(0, -LEVELS.terrace, 0);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, material);
    m.name = name;
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };
  return { quad, tri, cap, band, box, mesh };
}

/** The outline in the order that makes `band` face outwards: anticlockwise as seen from above */
function outward(ring) {
  let area = 0;
  ring.forEach(([ax, az], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length];
    area += ax * bz - bx * az;
  });
  return area < 0 ? ring : ring.slice().reverse();
}

/** The outline moved outwards by `d` metres, with square corners */
function grow(ring, d) {
  const n = ring.length;
  const normal = (i) => {
    const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % n];
    const l = Math.hypot(bx - ax, bz - az) || 1;
    return [-(bz - az) / l, (bx - ax) / l];
  };
  return ring.map(([x, z], i) => {
    const [px, pz] = normal((i + n - 1) % n), [qx, qz] = normal(i);
    const k = d / Math.max(0.35, 1 + px * qx + pz * qz);
    return [x + (px + qx) * k, z + (pz + qz) * k];
  });
}

/**
 * Landmark 5: Palais de Chaillot & Jardins du Trocadéro (1937, Carlu, Boileau & Azéma)
 * Two curved limestone wings on their mapped outlines, on both sides of the open Parvis des Droits de l'Homme. Stairs
 * lead down on both sides of the terrace wall to the court and the Fontaine de Varsovie, towards the Pont d'Iéna.
 * Levels and stairs are in `trocadero_ground.js`, which also tells people and walk mode how high the paving is.
 */
export function buildTrocadero(getElevation) {
  const [ox, oz] = fromTrocadero(0, 0);
  const root = new THREE.Group();
  root.name = 'Landmark_Trocadero';
  // Local +X runs NE, local +Z faces SE directly across the Seine to the Eiffel Tower; local 0 is the terrace
  root.position.set(ox, LEVELS.terrace, oz);
  root.rotation.y = TROCADERO_ROTATION;

  const ashlarTex = getAshlarTexture();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xe2d8c5,
    map: ashlarTex,
    roughness: 0.84,
    metalness: 0.03,
    emissive: new THREE.Color(0xffd28c),
    emissiveIntensity: 0.0,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xc8bca6,
    map: ashlarTex,
    roughness: 0.88,
    metalness: 0.04,
    emissive: new THREE.Color(0xffc878),
    emissiveIntensity: 0.0,
  });
  // The flat roofs: like the cornices, but midday.js turns them grey-brown so the building reads apart from the terraces
  const roofMat = trimMat.clone();
  const roofUplight = applyUplightShader(roofMat, { height: 28, span: 380, baseBoost: 0.85, topKeep: 0.18, roofDamp: 0.92 });
  const stoneUplight = applyUplightShader(stoneMat, { height: 28, span: 380, baseBoost: 1.05, topKeep: 0.25, roofDamp: 0.90 });
  const trimUplight = applyUplightShader(trimMat, { height: 28, span: 380, baseBoost: 0.85, topKeep: 0.18, roofDamp: 0.92 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x364656,
    emissive: new THREE.Color(0xffce7e),
    emissiveIntensity: 0.0,
    roughness: 0.28,
    metalness: 0.35,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xe4b844,
    roughness: 0.28,
    metalness: 0.84,
    emissive: new THREE.Color(0xffcc55),
    emissiveIntensity: 0.0,
  });
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x459cb4,
    roughness: 0.16,
    metalness: 0.32,
    emissive: new THREE.Color(0x286a82),
    emissiveIntensity: 0.0,
  });
  const sprayMat = new THREE.MeshStandardMaterial({
    color: 0xf4f9fc,
    emissive: new THREE.Color(0xffe4b8),
    emissiveIntensity: 0.0,
    roughness: 0.38,
    transparent: true,
    opacity: 0.78,
  });

  const pavingMat = new THREE.MeshStandardMaterial({ color: 0xd9d1c0, map: createPavingTexture(), roughness: 0.92, metalness: 0.02, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });

  const wallMat = new THREE.MeshStandardMaterial({ color: 0xc8bca6, map: ashlarTex, roughness: 0.9, metalness: 0.02, emissive: 0xffc878, emissiveIntensity: 0 });

  const roof = createFaces();
  const stone = createFaces();
  const trim = createFaces();
  const wall = createFaces(); // terrace walls, stairs and pool rims, which the floodlights leave alone
  const paving = createFaces();
  const forecourt = createFaces();
  const glass = createFaces();
  const gold = createFaces();
  const water = createFaces();
  const L = LEVELS;

  // 1. Terrace, stairs, court and fountain level
  for (const p of PIECES) {
    const { x0, x1, z0, z1, base } = p;
    if (!p.along) {
      paving.cap([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], p.y);
      wall.band([[x0, z1], [x1, z1], [x1, z0], [x0, z0]], base, p.y - 0.02);
      continue;
    }
    const at = (t) => (p.along === 'x' ? x0 + (x1 - x0) * t : z0 + (z1 - z0) * t);
    for (let k = 0; k < p.steps; k++) {
      const [t0, t1] = p.low < 0 ? [k / p.steps, (k + 1) / p.steps] : [1 - k / p.steps, 1 - (k + 1) / p.steps];
      const [a, b] = [at(t0), at(t1)];
      const yb = p.y0 + ((p.y1 - p.y0) * k) / p.steps;
      const y = p.y0 + ((p.y1 - p.y0) * (k + 1)) / p.steps;
      if (p.along === 'x') {
        paving.cap([[a, z0], [b, z0], [b, z1], [a, z1]], y);
        if (p.low < 0) wall.quad([a, yb, z0], [a, yb, z1], [a, y, z1], [a, y, z0]);
        else wall.quad([a, yb, z1], [a, yb, z0], [a, y, z0], [a, y, z1]);
      } else {
        paving.cap([[x0, a], [x1, a], [x1, b], [x0, b]], y);
        if (p.low < 0) wall.quad([x1, yb, a], [x0, yb, a], [x0, y, a], [x1, y, a]);
        else wall.quad([x0, yb, a], [x1, yb, a], [x1, y, a], [x0, y, a]);
      }
    }
    // Solid sides with a sloping top, which also hide the ends of the steps
    const [yLow, yHigh] = [p.y0 + 0.75, p.y1 + 0.75];
    const [yA, yB] = p.low < 0 ? [yLow, yHigh] : [yHigh, yLow];
    if (p.along === 'x') {
      for (const z of [z0, z1]) parapet(x0, z, x1, z, yA, yB, base);
    } else {
      for (const x of [x0, x1]) parapet(x, z0, x, z1, yA, yB, base);
    }
  }

  // The forecourt follows the ground from the terrace to the square
  layPolygon(forecourt, FORECOURT, [], (x, z) => pavedLevel(x, z) ?? getElevation(...fromTrocadero(x, z)) + FORECOURT_LIFT, 12);

  /** A wall 0.5 m thick along a line, from `base` up to a level or sloping top */
  function parapet(xa, za, xb, zb, ya, yb, base) {
    const len = Math.hypot(xb - xa, zb - za);
    const [ux, uz] = [((xb - xa) / len) * 0.25, ((zb - za) / len) * 0.25];
    const [a, b] = [[xa - uz, za + ux], [xb - uz, zb + ux]];
    const [c, d] = [[xb + uz, zb - ux], [xa + uz, za - ux]];
    const p = ([x, z], y) => [x, y, z];
    wall.quad(p(a, base), p(b, base), p(b, yb), p(a, ya));
    wall.quad(p(b, base), p(c, base), p(c, yb), p(b, yb));
    wall.quad(p(c, base), p(d, base), p(d, ya), p(c, yb));
    wall.quad(p(d, base), p(a, base), p(a, ya), p(d, ya));
    wall.quad(p(a, ya), p(b, yb), p(c, yb), p(d, ya));
  }
  const rail = (y, ...lines) => {
    for (const [xa, za, xb, zb] of lines) parapet(xa, za, xb, zb, y + 0.95, y + 0.95, y - 0.5);
  };
  rail(L.terrace,
    [-44, 45, 41.4, 45], [-44, 30, -44, 45], [41.4, 45, 41.4, 30],
    [-60, 30, -52.5, 30], [-46.5, 30, -44, 30], [41.4, 30, 44, 30], [50, 30, 60, 30],
    [-60, 5.5, -60, 16.5], [-60, 25.5, -60, 30], [60, 2, 60, 16.5], [60, 25.5, 60, 30]);
  rail(L.side,
    [-76, 10, -76, 28], [-71, 28, -64, 28], [75, 10, 75, 28], [64, 28, 69.5, 28], [-64, 10, -64, 16.5], [64, 10, 64, 16.5],
    [-64, 25.5, -64, 28], [64, 25.5, 64, 28], [-76, 10, -64, 10], [64, 10, 75, 10]);
  rail(L.landing,
    [-54, 56, -44, 56], [41.4, 56, 52, 56], [-44, 54, -44, 56], [41.4, 54, 41.4, 56], [-44, 45, -44, 49], [41.4, 45, 41.4, 49],
    [-54, 45, -54, 48], [-54, 55, -54, 56], [52, 45, 52, 48], [52, 55, 52, 56], [-54, 45, -52.5, 45], [50, 45, 52, 45]);

  // Tall windows of the theatre in the terrace wall, between the two long flights
  for (let x = -20; x < 16; x += 6) {
    glass.quad([x + 0.7, L.foot + 0.8, 45.08], [x + 5.3, L.foot + 0.8, 45.08], [x + 5.3, L.foot + 10, 45.08], [x + 0.7, L.foot + 10, 45.08]);
  }
  for (let x = -20; x <= 17; x += 6) stone.box(x - 0.6, x + 0.6, L.foot, L.foot + 11.2, 45, 45.8);

  // 2. The palace: walls, tall windows between stone piers, and a cornice, along the mapped outlines
  const PIER = isLite ? 9.6 : 4.8;
  function building(outline, height, { sill = 2.6, head = 4.2, depth = 11, narrowest = 6.5, only = null } = {}) {
    const ring = outward(outline);
    const top = L.terrace + height;
    stone.band(ring, L.terrace - depth, top);
    const wide = grow(ring, 0.7);
    trim.band(wide, top - 1.5, top + 0.9);
    trim.band(ring, top - 1.5, top - 1.5, wide);
    roof.cap(wide, top + 0.9);
    ring.forEach(([ax, az], i) => {
      const [bx, bz] = ring[(i + 1) % ring.length];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < narrowest || (only && !only((ax + bx) / 2, (az + bz) / 2))) return;
      const [ux, uz] = [(bx - ax) / len, (bz - az) / len];
      const at = (t, out, y) => [ax + ux * t - uz * out, y, az + uz * t + ux * out];
      const [y0, y1] = [L.terrace + sill, top - head];
      glass.quad(at(0.7, 0.07, y0), at(len - 0.7, 0.07, y0), at(len - 0.7, 0.07, y1), at(0.7, 0.07, y1));
      const n = Math.max(1, Math.round(len / PIER));
      for (let k = 0; k <= n; k++) {
        const t = Math.min(len - 0.75, Math.max(0.75, (len * k) / n));
        const [l, r, y] = [t - 0.75, t + 0.75, top - 1.5];
        const g = L.terrace - 0.5;
        stone.quad(at(l, 0.55, g), at(r, 0.55, g), at(r, 0.55, y), at(l, 0.55, y));
        stone.quad(at(l, 0, g), at(l, 0.55, g), at(l, 0.55, y), at(l, 0, y));
        stone.quad(at(r, 0.55, g), at(r, 0, g), at(r, 0, y), at(r, 0.55, y));
      }
    });
  }
  // Leave out windows where two parts of the palace meet
  PALACE_RINGS.pavilions.forEach((r) => building(r, 25, { depth: 4, narrowest: 3.3, only: (x, z) => Math.abs(x) < 66 }));
  PALACE_RINGS.wings.forEach((r) => building(r, 21, { only: (x, z) => Math.abs(x) > 73 && z > -14 + (Math.abs(x) - 70) * 0.13 && Math.abs(x) + z < 236 && z < 50 && !innerEdge(x, z) }));
  PALACE_RINGS.rear.forEach((r) => building(r, 15.5, { only: (x, z) => outerEdge(x, z) }));
  PALACE_RINGS.ends.forEach((r) => building(r, 21.6, { depth: 14 }));
  /** Middle of the two curved edges that the front and rear parts share, or of the free edge of the rear part */
  function innerEdge(x, z) { return nearShared(x, z); }
  function outerEdge(x, z) { return Math.abs(x) > 73 && !nearShared(x, z) && z < 47; }
  function nearShared(x, z) {
    return PALACE_RINGS.rear.some((rear, side) => {
      const front = PALACE_RINGS.wings[side];
      const has = (ring, px, pz) => ring.some(([ax, az], i) => {
        const [bx, bz] = ring[(i + 1) % ring.length];
        return Math.hypot((ax + bx) / 2 - px, (az + bz) / 2 - pz) < 0.6;
      });
      return has(rear, x, z) && has(front, x, z);
    });
  }

  // 3. Detailed statues, plinths, paving accents, pavilion lettering, planting, fountain jets and life (in trocadero_details.js)
  const details = buildTrocaderoDetails(getElevation, { goldMat, stoneMat, wallMat });

  // 4. Fontaine de Varsovie: two square basins and the round upper basin, a cascade, and the long pool
  const disc = (cx, cz, r, from, to, n) => Array.from({ length: n + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / n;
    return [cx + Math.cos(a) * r, cz + Math.sin(a) * r];
  });
  const arc = isLite ? 8 : 14;
  /** Stone rim and water of one pool. `ground` is the lowest ground around it */
  function pool(outline, surface, ground, wide = 0.7) {
    const ring = outward(outline);
    const edge = grow(ring, wide);
    wall.band(edge, ground - 1, surface + 0.35);
    wall.band(ring.slice().reverse(), surface - 0.4, surface + 0.35);
    ring.forEach((a, i) => {
      const j = (i + 1) % ring.length;
      wall.quad([edge[i][0], surface + 0.35, edge[i][1]], [edge[j][0], surface + 0.35, edge[j][1]], [ring[j][0], surface + 0.35, ring[j][1]], [a[0], surface + 0.35, a[1]]);
    });
    water.cap(ring, surface);
  }
  pool([[-23.4, 98.7], [-13, 98.7], [-13, 109], [-23.4, 109]], L.fountain + 0.5, L.fountain);
  pool([[11.6, 98.3], [22.1, 98.3], [22.1, 108.7], [11.6, 108.7]], L.fountain + 0.5, L.fountain);
  pool([...disc(-0.6, 121, 11.4, Math.PI, Math.PI * 2, arc), [29, 121], [29, 125], [-30, 125], [-30, 121]], L.fountain + 0.6, L.fountain);
  // Water falls over three broad steps
  const tiers = 3;
  const poolTop = L.pool + 0.5;
  for (let k = 0; k < tiers; k++) {
    const drop = (L.fountain + 0.6 - poolTop) / tiers;
    const [y1, y0] = [L.fountain + 0.6 - drop * k, L.fountain + 0.6 - drop * (k + 1)];
    const z = 126 + k * 2.6;
    if (k) water.cap([[-12.4, z - 2.6], [12.8, z - 2.6], [12.8, z], [-12.4, z]], y1);
    water.quad([-12.4, y0, z + 0.05], [12.8, y0, z + 0.05], [12.8, y1, z + 0.05], [-12.4, y1, z + 0.05]);
    if (k < tiers - 1) for (const [x0, x1] of [[-13.4, -12.4], [12.8, 13.8]]) wall.box(x0, x1, L.pool - 1, y0 + 0.7, 126, z + 2.8);
  }
  pool([[-12.4, 131.2], [12.8, 131.2], ...disc(0.2, 215, 12.5, 0, Math.PI, arc)], poolTop, 4.5);
  // The lower crescent round the end of the long pool
  pool([...disc(0.9, 215.5, 20, 0, Math.PI, arc), ...disc(0.9, 215.5, 15.4, Math.PI, 0, arc)], 7, 4.5, 0.5);

  const plumeGroup = new THREE.Group();
  plumeGroup.name = 'WarsawWaterCannons';
  const plumes = [];
  const jet = (x, y, z, height, lean, r) => plumes.push(
    new THREE.ConeGeometry(r, height, 5, 1, true).translate(0, height / 2, 0).rotateX(lean).translate(x, y - L.terrace, z)
  );
  // Twenty water cannons in four groups, aimed at the Eiffel Tower, and two rows of upright jets
  for (const cx of [-24, -16.5, 15.5, 23]) for (let k = -2; k <= 2; k++) jet(cx + k * 1.2, L.fountain + 0.8, 123.4, 11, 0.95, 0.32);
  for (let z = 142; z <= 208; z += 13) for (const x of [-6, 6.4]) jet(x, poolTop, z, 6.5, 0, 0.6);
  const plumeMesh = new THREE.Mesh(mergeGeometries(plumes), sprayMat);
  plumeGroup.add(plumeMesh);

  const forecourtMesh = forecourt.mesh(pavingMat.clone(), 'TrocaderoPavingForecourt'); // its own, so midday can shade it like the streets
  forecourtMesh.castShadow = false;
  forecourtMesh.userData.isGround = true; // people and trees may stand on it
  root.add(
    roof.mesh(roofMat, 'LandmarkRoofTrocadero'),
    stone.mesh(stoneMat, 'TrocaderoStone'),
    trim.mesh(trimMat, 'TrocaderoTrim'),
    wall.mesh(wallMat, 'TrocaderoWalls'),
    paving.mesh(pavingMat, 'TrocaderoPaving'),
    forecourtMesh,
    glass.mesh(glassMat, 'TrocaderoGlass'),
    gold.mesh(goldMat, 'TrocaderoGold'),
    water.mesh(waterMat, 'TrocaderoWater'),
    details.group,
    plumeGroup
  );

  let gain = 1.0;
  function setAppearance(id) {
    const cfg = APPEARANCES[id]?.landmarkLights || APPEARANCES.normal.landmarkLights;
    gain = cfg.uplightGain ?? 1.0;
    stoneMat.emissive.setHex(cfg.uplightHex);
    trimMat.emissive.setHex(cfg.uplightHex);
    roofMat.emissive.setHex(cfg.uplightHex);
    const mode = id === 'christmas' ? 1 : 0;
    stoneUplight.uUplightMode.value = mode;
    trimUplight.uUplightMode.value = mode;
    roofUplight.uUplightMode.value = mode;
    if (id === 'spring') sprayMat.emissive.setHex(0xffc6d6);
    else if (id === 'bastille') sprayMat.emissive.setHex(0x8ec2ff);
    else if (id === 'christmas') sprayMat.emissive.setHex(0x9ce0ff);
    else sprayMat.emissive.setHex(0xffe4b8);
    details.setAppearance(id);
  }

  function update(elapsed, nightFactor) {
    const g = Math.pow(nightFactor, 1.25) * gain;
    stoneUplight.uUplightTime.value = elapsed;
    trimUplight.uUplightTime.value = elapsed;
    roofUplight.uUplightTime.value = elapsed;
    stoneMat.emissiveIntensity = g * 0.30;
    trimMat.emissiveIntensity = g * 0.24;
    roofMat.emissiveIntensity = g * 0.24;
    wallMat.emissiveIntensity = g * 0.07;
    glassMat.emissiveIntensity = g * 0.98;
    goldMat.emissiveIntensity = g * 0.95;
    waterMat.emissiveIntensity = g * 0.55;
    sprayMat.emissiveIntensity = g * 0.95;
    // Live gentle surge in the 20 Warsaw water cannons
    plumeGroup.position.y = Math.sin(elapsed * 3.1) * 0.28;
    details.update(elapsed, nightFactor, gain);
  }

  return { group: root, update, setAppearance };
}
