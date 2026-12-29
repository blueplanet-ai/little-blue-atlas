import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PIER39_DECK } from './config.js';
import { createSignTexture } from './street_details.js';

/**
 * Shapes, Bay End village, breakwaters, waterfront approach, and extra sights for Pier 39.
 * Upgraded to match 2026 Google Maps 3D aerial imagery:
 * - Chamfered polygonal Bay End deck footprint (PIER39_OUTLINE, north = -168)
 * - Tightly clustered charcoal-slate courtyard blocks around the Carousel (Bubba Gump / Lorenzo's,
 *   Image Arts / Humble Sea semicircular white courtyard, SW solar-panel cluster, Sea Lion Viewing Area)
 * - Powder-blue & white Carousel ticket booths, cobalt-blue arched canopy tunnel, silver Bay Plunge tower
 * - Angled East Marina riprap/timber breakwater & single NW Pier 41 pale-concrete breakwater arm
 * - High-density East Marina (both sides of finger piers) + 2 shorter West Marina docks + 2 SW charter boats
 * - Embarcadero Pedestrian Overpass Skybridge (Pier 39 Garage -> Level 2 Pier 39), terracotta Entrance Plaza,
 *   Plaza de California curved lawns & fan palms, and angled Pier 41 Wooden Pier
 *
 * Local coordinate system (+Z south toward Embarcadero, -Z north toward Bay End / Alcatraz,
 * +X east toward East Marina / Aquarium, -X west toward West Marina / K-Dock / Pier 41).
 * Water surface is world Y = 0.65 -> local y = -1.55. Deck top is PIER39_DECK.top = 1.05.
 */

export const WHITE = new THREE.Color(0xffffff);

/** Ordered [x, z] footprint of the real chamfered Pier 39 timber deck (CCW in Three.js shape (x, -z)). */
export const PIER39_OUTLINE = [
  [-23, 136],
  [23, 136],
  [23, 90],
  [28, 90],
  [28, -76],
  [44, -104],
  [44, -148],
  [22, -168],
  [-28, -166],
  [-48, -138],
  [-46, -104],
  [-28, -76],
  [-28, 90],
  [-23, 90],
];

/** Multiplies a geometry's UVs, so one shared texture can tile at the same real size on every part. */
export function scaleUV(geo, u, v) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
  return geo;
}

/** Extruded chamfered Pier 39 deck geometry with top surface at y = deckThick and world-scaled plank UVs. */
export function createPier39DeckGeometry(deckThick = 1.4, plankTile = 9) {
  const shape = new THREE.Shape();
  PIER39_OUTLINE.forEach(([x, z], i) => {
    if (i === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
  });
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: deckThick, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2); // maps (sx, sy, sz) -> (sx, sz, -sy) = (x, sz, z)
  return scaleUV(geo, 1 / plankTile, 1 / plankTile);
}

/** Continuous perimeter railings, posts, and creosote timber pilings following the chamfered Bay End outline. */
export function addPier39Perimeter({ p39, dummy, railWoodMat, darkTimberMat, deckTop }) {
  // Edges from [28, 86] around the entire East -> North -> West Bay End back to [-28, 86]
  const perimeter = [
    [28, 86],
    [28, -76],
    [44, -104],
    [44, -148],
    [22, -168],
    [-28, -166],
    [-48, -138],
    [-46, -104],
    [-28, -76],
    [-28, 86],
  ];
  const inset = 0.45;
  const edgePosts = [];
  for (let i = 0; i < perimeter.length - 1; i++) {
    const [ax, az] = perimeter[i];
    const [bx, bz] = perimeter[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 1) continue;
    // Outward normal for this CCW walk (moving -Z on east face -> outward is +X)
    const nx = -dz / len;
    const nz = dx / len;
    const mx = (ax + bx) * 0.5 - nx * inset;
    const mz = (az + bz) * 0.5 - nz * inset;
    const yaw = Math.atan2(dx, dz);

    const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, len), railWoodMat);
    topRail.position.set(mx, deckTop + 1.1, mz);
    topRail.rotation.y = yaw;
    const midRail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, len), railWoodMat);
    midRail.position.set(mx, deckTop + 0.6, mz);
    midRail.rotation.y = yaw;
    p39.add(topRail, midRail);

    const count = Math.max(2, Math.round(len / 7.2));
    for (let k = 0; k < count; k++) {
      const f = k / count;
      edgePosts.push([ax + dx * f - nx * inset, az + dz * f - nz * inset]);
    }
  }
  edgePosts.push([perimeter[perimeter.length - 1][0] + inset, perimeter[perimeter.length - 1][1]]);

  const railPostInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.24, 1.15, 0.24), railWoodMat, edgePosts.length);
  const deckPileInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.4, 0.44, 4.4, 6), darkTimberMat, edgePosts.length);
  edgePosts.forEach(([px, pz], idx) => {
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.position.set(px, deckTop + 0.57, pz);
    dummy.updateMatrix();
    railPostInst.setMatrixAt(idx, dummy.matrix);
    dummy.position.y = -1.9;
    dummy.updateMatrix();
    deckPileInst.setMatrixAt(idx, dummy.matrix);
  });
  p39.add(railPostInst, deckPileInst);
}

/** Flat-shaded geometry from [a, b, c, d] quads and [a, b, c] triangles of [x, y, z, u, v] corners. */
function facesToGeometry(faces) {
  const pos = [];
  const uv = [];
  for (const f of faces) {
    for (const k of f.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) {
      pos.push(f[k][0], f[k][1], f[k][2]);
      uv.push(f[k][3], f[k][4]);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}

/** Gable roof with its ridge along Z and its eaves at y = 0. */
export function createGableRoofGeometry(width, height, length) {
  const w = width / 2;
  const l = length / 2;
  const tile = 9; // metres per repeat of the standing-seam texture
  const u = length / tile;
  const v = Math.hypot(w, height) / tile;
  const e = width / tile;
  return facesToGeometry([
    [[w, 0, l, 0, 0], [w, 0, -l, u, 0], [0, height, -l, u, v], [0, height, l, 0, v]],
    [[-w, 0, -l, 0, 0], [-w, 0, l, u, 0], [0, height, l, u, v], [0, height, -l, 0, v]],
    [[-w, 0, l, 0, 0], [w, 0, l, e, 0], [0, height, l, e / 2, height / tile]],
    [[w, 0, -l, 0, 0], [-w, 0, -l, e, 0], [0, height, -l, e / 2, height / tile]],
    [[-w, 0, -l, 0, 0], [w, 0, -l, e, 0], [w, 0, l, e, u], [-w, 0, l, 0, u]],
  ]);
}

/** Sloping awning with a short valance: fixed to a wall at x = 0, reaching out along +X. */
export function createAwningGeometry(length, reach, drop, valance) {
  const l = length / 2;
  const u = Math.round(length / 4.8);
  return facesToGeometry([
    [[0, 0, -l, u, 1], [0, 0, l, 0, 1], [reach, -drop, l, 0, 0.25], [reach, -drop, -l, u, 0.25]],
    [[reach, -drop, -l, u, 0.25], [reach, -drop, l, 0, 0.25], [reach, -drop - valance, l, 0, 0], [reach, -drop - valance, -l, u, 0]],
  ]);
}

/** Small carousel horse facing +Z, hooves at y = 0. */
export function createCarouselHorseGeometry() {
  const part = (geo, x, y, z, rx = 0) => geo.rotateX(rx).translate(x, y, z);
  return mergeGeometries([
    part(new THREE.CapsuleGeometry(0.3, 0.85, 4, 8), 0, 0.95, 0, Math.PI / 2),
    part(new THREE.CylinderGeometry(0.15, 0.24, 0.8, 6), 0, 1.4, 0.62, 0.5),
    part(new THREE.BoxGeometry(0.24, 0.26, 0.58), 0, 1.74, 0.98, 0.45),
    part(new THREE.CylinderGeometry(0.05, 0.11, 0.75, 5), 0, 0.85, -0.82, 0.5),
    part(new THREE.CylinderGeometry(0.08, 0.06, 0.75, 5), 0.17, 0.48, 0.6, -0.7),
    part(new THREE.CylinderGeometry(0.08, 0.06, 0.75, 5), -0.17, 0.48, 0.5, -0.3),
    part(new THREE.CylinderGeometry(0.08, 0.06, 0.75, 5), 0.17, 0.42, -0.45, 0.6),
    part(new THREE.CylinderGeometry(0.08, 0.06, 0.75, 5), -0.17, 0.42, -0.4, 0.25),
  ]);
}

export function createStarsAndStripesTexture() {
  const c = document.createElement('canvas');
  c.width = 260;
  c.height = 130;
  const ctx = c.getContext('2d');
  for (let i = 0; i < 13; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#b22234' : '#f7f4ee';
    ctx.fillRect(0, i * 10, 260, 10);
  }
  ctx.fillStyle = '#3c3b6e';
  ctx.fillRect(0, 0, 104, 70);
  ctx.fillStyle = '#ffffff';
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < (row % 2 ? 5 : 6); col++) {
      ctx.fillRect(7 + col * 17 + (row % 2 ? 8.5 : 0), 5 + row * 7, 4, 4);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Sea lion lying along +Z: a tapered body, and a neck with head and snout posed separately. */
export function createSeaLionGeometry() {
  const body = new THREE.SphereGeometry(0.5, 9, 7).scale(1.0, 0.76, 2.3);
  const tail = new THREE.ConeGeometry(0.3, 1.0, 6).rotateX(-Math.PI / 2).scale(1.2, 0.5, 1).translate(0, -0.12, -1.3);
  const neck = new THREE.CylinderGeometry(0.21, 0.38, 1.0, 7).translate(0, -0.05, 0);
  const head = new THREE.SphereGeometry(0.27, 7, 6).scale(0.95, 0.95, 1.15).translate(0, 0.52, 0.08);
  const snout = new THREE.CylinderGeometry(0.1, 0.17, 0.34, 6).rotateX(Math.PI / 2 - 0.35).translate(0, 0.56, 0.42);
  return { torsoGeo: mergeGeometries([body, tail]), neckHeadGeo: mergeGeometries([neck, head, snout]) };
}

/** Streamlined swimming sea lion facing +Z, seated at the waterline (y = 0). */
export function createSwimmingSeaLionGeometry() {
  const torso = new THREE.SphereGeometry(0.28, 10, 7).scale(0.85, 0.52, 2.35).translate(0, -0.04, -0.15);
  const hind = new THREE.ConeGeometry(0.18, 0.62, 6).rotateX(-Math.PI / 2).scale(1.25, 0.35, 1).translate(0, -0.07, -0.98);
  const flippers = [-1, 1].map((side) =>
    new THREE.BoxGeometry(0.54, 0.055, 0.22).rotateY(side * -0.45).translate(side * 0.34, -0.06, 0.12)
  );
  const neck = new THREE.CylinderGeometry(0.11, 0.20, 0.62, 7).rotateX(0.72).translate(0, 0.14, 0.52);
  const head = new THREE.SphereGeometry(0.16, 8, 6).scale(0.9, 0.88, 1.15).translate(0, 0.35, 0.78);
  const snout = new THREE.CylinderGeometry(0.055, 0.11, 0.26, 6).rotateX(Math.PI / 2 - 0.18).translate(0, 0.34, 0.98);
  return mergeGeometries([torso, hind, ...flippers, neck, head, snout]);
}

/** Soft feathered V-shaped foam ripple wake opening astern behind a swimming sea lion. */
export function createSwimWakeTexture() {
  const w = 128;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  const cx = w / 2;
  const bow = ctx.createRadialGradient(cx, 34, 2, cx, 34, 22);
  bow.addColorStop(0, 'rgba(240, 250, 255, 0.48)');
  bow.addColorStop(0.55, 'rgba(220, 242, 255, 0.20)');
  bow.addColorStop(1, 'rgba(220, 242, 255, 0)');
  ctx.fillStyle = bow;
  ctx.beginPath();
  ctx.arc(cx, 34, 22, 0, Math.PI * 2);
  ctx.fill();

  for (let y = 32; y < h - 10; y += 2) {
    const t = (y - 32) / (h - 42);
    const fade = Math.pow(1 - t, 1.45) * Math.min(1, t * 5.0 + 0.15);
    const spread = 8 + t * 44;
    const radius = 6 + t * 18;
    for (const side of [-1, 1]) {
      const gx = cx + side * spread;
      const g = ctx.createRadialGradient(gx, y, 0, gx, y, radius);
      g.addColorStop(0, `rgba(242, 250, 255, ${(fade * 0.56).toFixed(3)})`);
      g.addColorStop(0.5, `rgba(220, 242, 255, ${(fade * 0.22).toFixed(3)})`);
      g.addColorStop(1, 'rgba(220, 242, 255, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(gx, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    const trail = ctx.createRadialGradient(cx, y, 0, cx, y, 8 + t * 10);
    trail.addColorStop(0, `rgba(232, 246, 255, ${(fade * 0.22).toFixed(3)})`);
    trail.addColorStop(1, 'rgba(232, 246, 255, 0)');
    ctx.fillStyle = trail;
    ctx.beginPath();
    ctx.arc(cx, y, 8 + t * 10, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Pier polygons from the map in Pier 39's own coordinates. */
function localPiers(roadsData, p39) {
  const cos = Math.cos(p39.rotation.y);
  const sin = Math.sin(p39.rotation.y);
  return (roadsData?.piers || []).map(({ n, p }) => ({
    n,
    p: p.map(([wx, wz]) => {
      const dx = wx - p39.position.x;
      const dz = wz - p39.position.z;
      return [dx * cos - dz * sin, dx * sin + dz * cos];
    }),
  }));
}

/** Centres of the mapped K-Dock floats (tops at local y = 0.2); the modelled ones in landmarks.js fill the gaps beside them. */
export function kDockFloats(roadsData, p39) {
  return localPiers(roadsData, p39)
    .filter(({ n, p }) => !n && p.length === 4)
    .map(({ p }) => [(p[0][0] + p[1][0] + p[2][0] + p[3][0]) / 4, (p[0][1] + p[1][1] + p[2][1] + p[3][1]) / 4])
    .filter(([x, z]) => x > -112 && x < -58 && z > -150 && z < -103);
}

/**
 * High-density East Marina (both sides of all 5 parallel OSM docks), 2 shorter West Marina docks
 * south of K-Dock (clear of the organic float cluster at z <= -88), and 2 larger SW charter vessels.
 */
export function layoutMarina(roadsData, p39) {
  const fingers = [];
  const boatSpots = [];
  const addBoat = (x, z, yaw, scale = 1.0) => {
    const k = boatSpots.length;
    boatSpots.push({ x, z, yaw, cruiser: k % 3 === 1, phase: k * 1.17, scale });
  };

  // East Marina: real OSM finger piers, densely populated on BOTH sides (~120–135 boats)
  for (const { n, p } of localPiers(roadsData, p39)) {
    if (n || p.length !== 3) continue;
    const [[ax, az], , [bx, bz]] = p;
    const length = Math.hypot(bx - ax, bz - az);
    const x = (ax + bx) / 2;
    const z = (az + bz) / 2;
    if (length < 10 || x < 29 || x > 170 || z < -142 || z > 115) continue;
    const yaw = Math.atan2(bx - ax, bz - az);
    const fIdx = fingers.length;
    fingers.push({ x, z, yaw, length });
    const nx = Math.cos(yaw);
    const nz = -Math.sin(yaw);
    const tx = Math.sin(yaw);
    const tz = Math.cos(yaw);
    for (const side of [-1, 1]) {
      // Leave ~14% of slips open for realistic marina rhythm
      if ((fIdx * 7 + (side > 0 ? 3 : 0)) % 8 === 0) continue;
      const along = ((fIdx + (side > 0 ? 1 : 0)) % 2 ? 0.14 : -0.14) * length;
      const bxPos = x + nx * side * 2.55 + tx * along;
      const bzPos = z + nz * side * 2.55 + tz * along;
      const hullScale = 0.84 + ((fIdx * 5 + (side > 0 ? 2 : 0)) % 4) * 0.04;
      addBoat(bxPos, bzPos, yaw + (side > 0 ? 0 : Math.PI), hullScale);
    }
  }

  // Main walkway spine of each East Marina dock
  const walkways = [];
  for (let i = 0; i < fingers.length; i++) {
    let near = null;
    let best = 14;
    for (let j = i + 1; j < fingers.length; j++) {
      const d = Math.hypot(fingers[j].x - fingers[i].x, fingers[j].z - fingers[i].z);
      if (d < best) { best = d; near = fingers[j]; }
    }
    if (!near) continue;
    const a = fingers[i];
    walkways.push({
      x: (a.x + near.x) / 2,
      z: (a.z + near.z) / 2,
      yaw: Math.atan2(near.x - a.x, near.z - a.z),
      length: best + 1,
      width: 2.2,
    });
  }
  fingers.push(...walkways);

  // West Marina: 2 shorter docks south of K-Dock (open channel z = -66..-88 before K-Dock!)
  // Dock I (z = -12)
  fingers.push({ x: -53.5, z: -12, yaw: Math.PI / 2, length: 49, width: 2.2 });
  for (const fx of [-42, -52, -62, -72]) {
    fingers.push({ x: fx, z: -12, yaw: 0, length: 20 });
    addBoat(fx + 2.6, -20, 0, 0.9);
    if (fx !== -62) addBoat(fx - 2.6, -4, Math.PI, 0.88);
  }
  // Dock J (z = -56)
  fingers.push({ x: -55.5, z: -56, yaw: Math.PI / 2, length: 53, width: 2.2 });
  for (const fx of [-44, -56, -68, -80]) {
    fingers.push({ x: fx, z: -56, yaw: 0, length: 18 });
    addBoat(fx + 2.6, -49, Math.PI, 0.86);
    if (fx !== -44) addBoat(fx - 2.6, -63, 0, 0.84);
  }

  // 2 larger white/navy charter & excursion vessels moored in the open inner SW basin alongside Pier 39
  const charterSpots = [
    { x: -42, z: 54, yaw: 0.22, phase: 0.4 },
    { x: -48, z: 24, yaw: 0.18, phase: 2.1 },
  ];

  return { boatSpots, fingers, charterSpots };
}

/** Shared helper for crisp light-blue/white striped ticket booths & awnings. */
function createPowderStripeTexture(hexA = '#7aa8cc', hexB = '#f4f6f8') {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? hexA : hexB;
    ctx.fillRect(i * 16, 0, 16, 128);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Warm terracotta/brick paver texture for the Pier 39 Entrance Plaza. */
function createTerracottaPlazaTexture() {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#a86f54';
  ctx.fillRect(0, 0, s, s);
  const tones = ['#b8795b', '#a96e52', '#c08264', '#9e664d', '#b37558'];
  const bw = 32;
  const bh = 16;
  for (let row = 0; row < s / bh; row++) {
    const off = (row % 2) * (bw / 2);
    for (let x = -bw; x < s + bw; x += bw) {
      const idx = Math.abs(Math.round(Math.sin((x + off) * 12.9 + row * 78.2) * 100)) % tones.length;
      ctx.fillStyle = tones[idx];
      ctx.fillRect(x + off + 1, row * bh + 1, bw - 2, bh - 2);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * Bay End architectural courtyard enclosure around the Carousel (z = -118), matching Photo 2:
 * - NE Block: Bubba Gump / Candy Baron / SF Sailing Co. / Lorenzo's (L-shaped, white HVAC yard)
 * - East Block: Image Arts / Humble Sea Brewing (semicircular recessed white upper courtyard)
 * - SW/W Block: Magnetron / Love on Haight / Fudgery / Sea Lion Viewing Area (solar panels + open bevel)
 * - Courtyard highlights: 2 light-blue/white ticket booths, cobalt-blue arched canopy tunnel,
 *   animated silver Bay Plunge drop tower, Alcatraz overlook pergolas, benches & telescopes
 */
export function addBayEndVillage({
  p39, dummy, tmpCol, shopMat, roofMat, deckWoodMat, darkTimberMat, railWoodMat,
  awningMats, lampMat, nightMaterials, animatedNodes, animate,
}) {
  const deck = PIER39_DECK.top;
  const slateA = roofMat.clone(); slateA.color.setHex(0x383e44);
  const slateB = roofMat.clone(); slateB.color.setHex(0x434a52);
  const slateC = roofMat.clone(); slateC.color.setHex(0x32383e);
  const fasciaMat = new THREE.MeshStandardMaterial({ color: 0xebeef0, roughness: 0.72 });
  const hvacDeckMat = new THREE.MeshStandardMaterial({ color: 0xd4d8dc, roughness: 0.88 });
  const hvacUnitMat = new THREE.MeshStandardMaterial({ color: 0xb9bec4, roughness: 0.62, metalness: 0.25 });
  const darkPanelMat = new THREE.MeshStandardMaterial({ color: 0x1d2b3a, roughness: 0.22, metalness: 0.65 });
  const lorenzoRedMat = new THREE.MeshStandardMaterial({ color: 0x9e2d2b, roughness: 0.68 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.7 });
  const slateWallMat = shopMat.clone();
  slateWallMat.color = new THREE.Color(0xd0cac2);
  nightMaterials.push({ mat: slateWallMat, max: 1.05 });

  const add = (geo, mat, x, y, z, ry = 0, shadow = false) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.castShadow = shadow;
    p39.add(m);
    return m;
  };
  const addSign = (text, bg, fg, width, x, y, z, ry = 0, fontPx = 42) => {
    const tex = createSignTexture(text, bg, fg, fontPx);
    const mat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffe8b8, emissiveIntensity: 0, roughness: 0.5 });
    nightMaterials.push({ mat, max: 0.9 });
    add(new THREE.PlaneGeometry(width, width * 0.1875), mat, x, y, z, ry);
    add(new THREE.BoxGeometry(width + 0.25, width * 0.1875 + 0.25, 0.18), darkTimberMat, x - Math.sin(ry) * 0.11, y, z - Math.cos(ry) * 0.11, ry);
  };
  /** Flat-roofed charcoal-slate 2-story block with crisp white parapet fascia and optional rooftop HVAC. */
  const addParapetBlock = (w, h, l, x, z, ry = 0, matRoof = slateA, wallMat = slateWallMat) => {
    add(new THREE.BoxGeometry(w, h, l), wallMat, x, deck + h / 2, z, ry, true);
    // Crisp white parapet fascia collar
    add(new THREE.BoxGeometry(w + 0.5, 0.58, l + 0.5), fasciaMat, x, deck + h + 0.12, z, ry);
    // Slightly inset flat charcoal roof membrane
    add(new THREE.BoxGeometry(w - 0.5, 0.35, l - 0.5), matRoof, x, deck + h + 0.34, z, ry, true);
  };
  const addHvacCluster = (x, y, z, count = 3) => {
    for (let i = 0; i < count; i++) {
      const ox = (i % 2) * 2.2 - 1.0;
      const oz = Math.floor(i / 2) * 2.0 - 0.8;
      add(new THREE.BoxGeometry(1.5, 0.85, 1.3), hvacUnitMat, x + ox, y + 0.42, z + oz);
    }
  };
  const post = (h, r = 0.12) => new THREE.CylinderGeometry(r, r * 1.15, h, 6);

  // --- 1. NE Block: Bubba Gump Shrimp Co. / Candy Baron / SF Sailing Co. / Lorenzo's ---
  addParapetBlock(18.0, 7.6, 17.5, 21.5, -149.25, 0, slateA);
  addParapetBlock(14.5, 7.4, 21.0, 33.25, -136.5, 0, slateB);
  // Chamfered NE bevel connector strictly parallel to [44, -148] -> [22, -168] and inset inside railing
  addParapetBlock(12.0, 7.2, 9.0, 32.0, -148.5, Math.atan2(22, 20), slateC);
  // Recessed pale-grey rooftop mechanical/HVAC yard centered cleanly on the main north roof
  add(new THREE.BoxGeometry(10.8, 0.28, 9.6), hvacDeckMat, 21.8, deck + 7.98, -149.0);
  addHvacCluster(19.6, deck + 8.12, -150.0, 4);
  addHvacCluster(24.4, deck + 8.12, -148.0, 3);
  add(new THREE.BoxGeometry(2.4, 0.65, 2.0), hvacUnitMat, 20.5, deck + 8.42, -146.5);
  // Red-and-white trimmed Lorenzo's facade facing SW toward the Carousel courtyard
  addParapetBlock(9.2, 6.8, 9.6, 19.2, -133.2, -0.32, slateC, slateWallMat);
  add(new THREE.BoxGeometry(9.6, 1.3, 10.0), lorenzoRedMat, 19.2, deck + 6.75, -133.2, -0.32);
  add(new THREE.BoxGeometry(9.8, 0.35, 10.2), whiteMat, 19.2, deck + 7.52, -133.2, -0.32);
  // Selective awnings & authentic NE signage
  const bgAwning = add(createAwningGeometry(13.5, 2.1, 0.8, 0.45), awningMats[0], 40.6, deck + 3.8, -136, 0, true);
  bgAwning.castShadow = true;
  addSign('BUBBA GUMP SHRIMP CO.', '#a8322c', '#fff7e6', 11.4, 21.5, deck + 6.3, -158.35, Math.PI, 34);
  addSign('CANDY BARON', '#285a8f', '#fff7e6', 7.4, 12.15, deck + 5.8, -148.5, -Math.PI / 2, 42);
  addSign("LORENZO'S", '#9e2d2b', '#fff7e6', 6.0, 14.8, deck + 6.5, -130.5, -Math.PI / 2 - 0.32, 46);

  // --- 2. East Curved-Courtyard Block: Image Arts / Humble Sea Brewing Co. ---
  // C-shaped charcoal-slate structure wrapping a semicircular recessed white upper courtyard
  addParapetBlock(24.0, 7.2, 8.2, 27.5, -112.0, 0, slateA); // North arm
  addParapetBlock(14.2, 7.2, 7.6, 22.2, -85.0, 0, slateB);  // South arm (inset inside east flare rail)
  addParapetBlock(8.4, 7.2, 22.0, 19.2, -98.0, 0, slateC);  // West gallery wing
  // Semicircular recessed white upper courtyard terrace opening east toward East Marina
  add(new THREE.CylinderGeometry(10.8, 10.8, 0.36, 22, 1, false, Math.PI, Math.PI), hvacDeckMat, 29.8, deck + 6.65, -98.0, 0);
  add(new THREE.CylinderGeometry(10.8, 10.8, 6.5, 22, 1, false, Math.PI, Math.PI), slateWallMat, 29.8, deck + 3.25, -98.0, 0, true);
  // Crisp curved white parapet rim hugging the west semicircle (explicit geometry rotation avoids Euler ambiguity)
  const semiRimGeo = new THREE.TorusGeometry(10.6, 0.42, 6, 24, Math.PI);
  semiRimGeo.rotateX(Math.PI / 2);
  semiRimGeo.rotateY(-Math.PI / 2);
  const semiRim = new THREE.Mesh(semiRimGeo, fasciaMat);
  semiRim.position.set(29.8, deck + 7.25, -98.0);
  p39.add(semiRim);
  // Courtyard skylight strip + rooftop patio umbrellas inside the semicircular terrace
  add(new THREE.BoxGeometry(2.6, 0.45, 7.5), hvacUnitMat, 19.0, deck + 7.65, -98.0);
  for (const [ux, uz, col] of [[25.5, -93.5, 0x2a7fa3], [26.8, -101.5, 0xf7f1e2], [31.5, -97.5, 0xd8433f]]) {
    add(new THREE.ConeGeometry(1.5, 0.7, 8), new THREE.MeshStandardMaterial({ color: col, roughness: 0.78 }), ux, deck + 8.65, uz);
    add(post(1.9, 0.055), railWoodMat, ux, deck + 7.75, uz);
  }
  addSign('IMAGE ARTS', '#263848', '#fff8e8', 6.8, 14.7, deck + 5.7, -98.0, -Math.PI / 2, 44);
  addSign('HUMBLE SEA BREWING', '#1f5e56', '#fff8e8', 7.8, 20.5, deck + 5.8, -116.4, Math.PI, 36);

  // --- 3. SW/W Bay End Cluster: Magnetron / Love on Haight / Fudgery / Sea Lion Viewing Area ---
  // Interlocking charcoal-slate 2-story blocks framing the beveled Sea Lion Viewing boardwalk
  addParapetBlock(11.6, 6.8, 15.6, -20.2, -100.5, 0, slateB); // Love on Haight / Fudgery
  addParapetBlock(13.0, 7.0, 16.5, -32.2, -106.5, 0, slateA); // Magnetron (inset inside west flare rail)
  addParapetBlock(15.2, 7.2, 18.8, -29.8, -128.0, 0, slateC); // SW Sea Lion Viewing corner block
  // Recessed rooftop HVAC well between SW blocks
  add(new THREE.BoxGeometry(7.2, 0.28, 7.6), hvacDeckMat, -32.2, deck + 7.45, -120.0);
  addHvacCluster(-32.2, deck + 7.59, -120.2, 3);
  // 3 angled dark-blue photovoltaic solar panel arrays (matching Photo 2!)
  for (let sp = 0; sp < 3; sp++) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.14, 2.2), darkPanelMat);
    panel.position.set(-30.0, deck + 7.85, -127.0 - sp * 2.9);
    panel.rotation.x = 0.24;
    p39.add(panel);
  }
  addSign('LOVE ON HAIGHT', '#6b2e5e', '#fff7e6', 7.4, -14.1, deck + 5.4, -100.5, Math.PI / 2, 38);
  addSign('SEA LION VIEWING AREA', '#1e4268', '#fff8e6', 9.2, -37.8, deck + 5.8, -128.0, -Math.PI / 2, 34);

  // --- 4. Carousel Courtyard Highlights (around Carousel at x = 0, z = -118) ---
  // 2 matching light-blue & white striped octagonal ticket booths flanking the Carousel
  const ticketStripeMat = new THREE.MeshStandardMaterial({ map: createPowderStripeTexture('#7aa8cc', '#f4f6f8'), roughness: 0.65 });
  for (const [tx, tz] of [[-9.5, -105.2], [9.5, -106.0]]) {
    add(new THREE.CylinderGeometry(1.55, 1.65, 2.8, 8), whiteMat, tx, deck + 1.4, tz, 0, true);
    add(new THREE.CylinderGeometry(1.62, 1.62, 0.85, 8), new THREE.MeshStandardMaterial({ color: 0x35536e, roughness: 0.4 }), tx, deck + 2.05, tz);
    add(new THREE.ConeGeometry(2.05, 1.5, 8), ticketStripeMat, tx, deck + 3.55, tz, 0, true);
    add(new THREE.SphereGeometry(0.18, 6, 6), fasciaMat, tx, deck + 4.35, tz);
  }

  // Bright cobalt-blue arched canopy tunnel just NE of the Carousel (signature pop of color in Photo 2!)
  const tunnelX = 10.8;
  const tunnelZ = -128.5; // between the Carousel base and Lorenzo's
  const tunnelYaw = -0.34;
  const blueTunnelMat = new THREE.MeshStandardMaterial({ color: 0x1f62b5, roughness: 0.42, metalness: 0.18, side: THREE.DoubleSide });
  const tunnel = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 8, 16, 1, true, 0, Math.PI), blueTunnelMat);
  tunnel.rotation.z = Math.PI / 2; // lies on its side, arch up
  tunnel.rotation.y = Math.PI / 2 + tunnelYaw;
  tunnel.position.set(tunnelX, deck + 2.0, tunnelZ);
  tunnel.castShadow = true;
  p39.add(tunnel);
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.24, 2.0, 8), whiteMat, tunnelX + side * 1.78 * Math.cos(tunnelYaw), deck + 1.0, tunnelZ - side * 1.78 * Math.sin(tunnelYaw), tunnelYaw);
  }

  // Slender silver Bay Plunge drop tower just SW of the Carousel (animated ride car registered in animatedNodes!)
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xcfd6dc, roughness: 0.34, metalness: 0.72 });
  const plungeAccentMat = new THREE.MeshStandardMaterial({ color: 0x2674a6, roughness: 0.42, metalness: 0.35 });
  const pX = -11.2;
  const pZ = -97.5;
  add(new THREE.CylinderGeometry(2.1, 2.4, 0.7, 10), darkTimberMat, pX, deck + 0.35, pZ);
  add(new THREE.CylinderGeometry(0.38, 0.52, 15.2, 8), steelMat, pX, deck + 7.9, pZ, 0, true);
  // Subtle truss braces up the tower mast
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.14, 14.8, 0.14), steelMat, pX + side * 0.65, deck + 7.7, pZ);
  }
  add(new THREE.CylinderGeometry(1.15, 0.85, 0.8, 8), plungeAccentMat, pX, deck + 15.7, pZ);
  const bayPlungeCar = new THREE.Group();
  bayPlungeCar.name = 'Pier39BayPlungeCar';
  const carRing = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.28, 6, 12), plungeAccentMat);
  carRing.rotation.x = Math.PI / 2;
  const seatDots = new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.14, 5, 10), whiteMat);
  seatDots.rotation.x = Math.PI / 2;
  bayPlungeCar.add(carRing, seatDots);
  bayPlungeCar.position.set(pX, deck + 2.4, pZ);
  animatedNodes.add(bayPlungeCar);
  p39.add(bayPlungeCar);
  animate((t) => {
    const cycle = (t * 0.22) % 1;
    // Smooth climb, brief hold at peak, fast controlled drop & bounce cushion
    let hNorm;
    if (cycle < 0.55) hNorm = cycle / 0.55;
    else if (cycle < 0.72) hNorm = 1.0;
    else if (cycle < 0.86) {
      const d = (cycle - 0.72) / 0.14;
      hNorm = 1.0 - d * d;
    } else {
      const r = (cycle - 0.86) / 0.14;
      hNorm = Math.sin(r * Math.PI) * 0.08 * (1 - r);
    }
    bayPlungeCar.position.y = deck + 2.4 + hNorm * 11.4;
  });

  // --- 5. Alcatraz Northern Overlook & Beveled Sea Lion Viewing Promenade ---
  for (const bx of [-12, 0, 12]) {
    add(new THREE.BoxGeometry(4.2, 0.7, 1.2), darkTimberMat, bx, deck + 0.35, -160.5);
  }
  for (const x of [-12, 12]) {
    for (const [px, pz] of [[-2.8, -1.7], [2.8, -1.7], [-2.8, 1.7], [2.8, 1.7]]) {
      add(new THREE.BoxGeometry(0.26, 3.0, 0.26), darkTimberMat, x + px, deck + 1.5, -160.5 + pz, 0, true);
    }
    for (const pz of [-1.7, 1.7]) add(new THREE.BoxGeometry(6.6, 0.24, 0.24), darkTimberMat, x, deck + 3.1, -160.5 + pz);
    for (let k = 0; k < 9; k++) add(new THREE.BoxGeometry(0.16, 0.2, 4.4), darkTimberMat, x - 3 + k * 0.75, deck + 3.3, -160.5, 0, true);
  }
  // Telescopes along the northern Alcatraz rim AND along the beveled Sea Lion Viewing Area
  const scopeMat = new THREE.MeshStandardMaterial({ color: 0x3d6b82, roughness: 0.45 });
  const scopeSpots = [
    [-18, -163.5, Math.PI], [-6, -164.5, Math.PI], [6, -164.5, Math.PI], [18, -163.5, Math.PI],
    [-44.5, -133.5, -Math.PI * 0.65], [-39.5, -145.5, -Math.PI * 0.75],
  ];
  scopeSpots.forEach(([sx, sz, ry]) => {
    add(post(1.3, 0.1), scopeMat, sx, deck + 0.65, sz);
    add(new THREE.CylinderGeometry(0.24, 0.17, 0.95, 8).rotateX(Math.PI / 2), scopeMat, sx, deck + 1.45, sz, ry);
  });
}

/**
 * Embarcadero Pedestrian Overpass Skybridge (Pier 39 Garage -> Level 2 Pier 39),
 * warm terracotta Entrance Plaza inlay + circular planter/fountain medallion,
 * Plaza de California curved lawns & fan palms, and angled Pier 41 Wooden Pier.
 */
export function addPier39WaterfrontApproach({
  p39, dummy, tmpCol, deckWoodMat, darkTimberMat, railWoodMat, shopMat, lampMat, nightMaterials,
}) {
  const deck = PIER39_DECK.top;
  const paint = (color, roughness = 0.7) => new THREE.MeshStandardMaterial({ color, roughness });
  const concreteMat = paint(0xcfd3d6, 0.86);
  const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x3a424a, roughness: 0.42, metalness: 0.55 });
  const glassRailMat = new THREE.MeshStandardMaterial({
    color: 0x9ec4d8,
    roughness: 0.16,
    metalness: 0.25,
    transparent: true,
    opacity: 0.55,
  });
  const lawnMat = paint(0x528844, 0.92);
  const stoneMat = paint(0xdbd5c8, 0.84);
  const waterPoolMat = new THREE.MeshStandardMaterial({ color: 0x3582a3, roughness: 0.18, metalness: 0.3 });

  const add = (geo, mat, x, y, z, ry = 0, shadow = false) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.castShadow = shadow;
    p39.add(m);
    return m;
  };
  const addSign = (text, bg, fg, width, x, y, z, ry = 0, fontPx = 42) => {
    const tex = createSignTexture(text, bg, fg, fontPx);
    const mat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffe8b8, emissiveIntensity: 0, roughness: 0.5 });
    nightMaterials.push({ mat, max: 0.9 });
    add(new THREE.PlaneGeometry(width, width * 0.1875), mat, x, y, z, ry);
  };

  // --- 1. Embarcadero Pedestrian Overpass Skybridge (x = -22.5, z = 126..210, y = deck + 5.1) ---
  const brX = -22.5;
  const brZStart = 126;
  const brZEnd = 210; // the mapped garage's front wall, across both the Embarcadero and Beach Street
  const brLen = brZEnd - brZStart;
  const brZMid = (brZStart + brZEnd) * 0.5;
  const brY = deck + 5.1; // clears F-Market streetcars & Embarcadero traffic by ~6 m!

  // Main deck slab & underside steel fascia
  add(new THREE.BoxGeometry(4.4, 0.68, brLen), concreteMat, brX, brY, brZMid, 0, true);
  add(new THREE.BoxGeometry(4.6, 0.3, brLen), darkSteelMat, brX, brY - 0.38, brZMid);
  // Translucent tinted glass guardrails & vertical steel truss portals
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.14, 1.35, brLen), glassRailMat, brX + side * 2.1, brY + 1.0, brZMid);
    add(new THREE.BoxGeometry(0.18, 0.16, brLen), darkSteelMat, brX + side * 2.1, brY + 1.72, brZMid);
    add(new THREE.BoxGeometry(0.18, 0.16, brLen), darkSteelMat, brX + side * 2.1, brY + 3.15, brZMid);
  }
  for (let bz = brZStart + 4; bz <= brZEnd - 4; bz += 8) {
    for (const side of [-1, 1]) {
      add(new THREE.BoxGeometry(0.22, 3.05, 0.22), darkSteelMat, brX + side * 2.12, brY + 1.85, bz);
    }
    add(new THREE.BoxGeometry(4.5, 0.22, 0.28), darkSteelMat, brX, brY + 3.25, bz);
    add(new THREE.SphereGeometry(0.18, 6, 5), lampMat, brX, brY + 3.05, bz);
  }
  // Covered ribbed canopy roof strips
  add(new THREE.BoxGeometry(4.9, 0.18, brLen - 4), concreteMat, brX, brY + 3.42, brZMid, 0, true);
  // Concrete support piers, all clear of the asphalt: the Embarcadero runs under z = 169..184, Beach Street under 189..202
  for (const pz of [132, 149, 166, 186.5, 206.5]) {
    for (const side of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.45, 0.52, brY + 1.6, 8), concreteMat, brX + side * 1.45, (brY - 1.6) * 0.5, pz, 0, true);
    }
  }
  addSign('PIER 39 GARAGE', '#1e4268', '#fff7e6', 4.6, brX, brY + 4.0, brZEnd - 9, Math.PI, 38);
  // Stairs from the pier end of the bridge down to the Entrance Plaza
  const stairTop = brY + 0.34;
  const STAIR_STEPS = 18;
  for (let k = 0; k < STAIR_STEPS; k++) {
    const y = deck + (stairTop - deck) * (1 - (k + 1) / (STAIR_STEPS + 1));
    add(new THREE.BoxGeometry(2.6, 0.2, 0.55), concreteMat, brX + 0.9, y - 0.1, brZStart - 0.25 - k * 0.5, 0, true);
  }
  const stairRun = STAIR_STEPS * 0.5;
  const stairPitch = Math.atan2(stairTop - deck, stairRun);
  for (const side of [-1, 1]) {
    for (const [lift, mat, h] of [[-0.25, darkSteelMat, 0.35], [1.0, darkSteelMat, 0.12]]) {
      const beam = add(new THREE.BoxGeometry(0.14, h, Math.hypot(stairRun, stairTop - deck)), mat, brX + 0.9 + side * 1.35, (stairTop + deck) / 2 + lift, brZStart - stairRun / 2);
      beam.rotation.x = -stairPitch;
    }
  }

  // --- 2. Terracotta Brick Entrance Plaza & Circular Planter/Fountain ---
  const terraTex = createTerracottaPlazaTexture();
  terraTex.repeat.set(9, 8);
  const terraMat = new THREE.MeshStandardMaterial({ map: terraTex, roughness: 0.88 });
  const plazaInlay = new THREE.Mesh(new THREE.BoxGeometry(44.2, 0.08, 38.5), terraMat);
  plazaInlay.position.set(0, deck + 0.03, 116.5);
  plazaInlay.receiveShadow = true;
  p39.add(plazaInlay);

  // Circular stone-rimmed fountain/planter medallion (centered at z = 123, clear of Xmas tree at z = 112)
  add(new THREE.CylinderGeometry(3.4, 3.6, 0.55, 20), stoneMat, 0, deck + 0.28, 123.0);
  add(new THREE.CylinderGeometry(2.75, 2.75, 0.16, 20), waterPoolMat, 0, deck + 0.56, 123.0);
  add(new THREE.CylinderGeometry(0.45, 0.65, 1.3, 10), stoneMat, 0, deck + 1.1, 123.0);
  // Entrance coastal signage flanking the plaza
  addSign('FLYER THRILL ZONE', '#b8323a', '#fff7e6', 7.2, 20.5, deck + 6.4, 110.5, -Math.PI / 2, 36);
  addSign('PIER MARKET', '#1e4268', '#fff7e6', 6.8, -16.6, deck + 7.2, 79.0, 0, 42);

  // --- 3. Plaza de California: Curved Green Lawns & California Fan Palms ---
  for (const [lx, lz, rx, rz] of [[52, 106, 9.5, 18], [55, 76, 7.5, 11]]) {
    const lawn = add(new THREE.CylinderGeometry(1, 1, 0.45, 18), lawnMat, lx, deck - 0.18, lz);
    lawn.scale.set(rx, 1, rz);
    const curb = add(new THREE.CylinderGeometry(1.04, 1.06, 0.36, 18), stoneMat, lx, deck - 0.25, lz);
    curb.scale.set(rx, 1, rz);
  }
  const palmSpots = [
    [45, 118], [46, 102], [47, 88], [56, 116], [58, 98],
    [54, 78], [52, 68], [26, 130], [-17.8, 124.4], [18, 130],
  ];
  const trunkMat = paint(0x7c644c, 0.92);
  const frondMat = new THREE.MeshStandardMaterial({ color: 0x3b7236, roughness: 0.82, side: THREE.DoubleSide });
  const palmTrunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.3, 8.6, 6), trunkMat, palmSpots.length);
  const palmCrowns = new THREE.InstancedMesh(new THREE.ConeGeometry(2.6, 1.9, 7), frondMat, palmSpots.length);
  palmCrowns.name = 'PlazaTreeCrowns'; // weather.js finds it by this name
  palmSpots.forEach(([px, pz], idx) => {
    const sc = 0.85 + (idx % 3) * 0.15;
    dummy.rotation.set(0, idx * 1.1, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.position.set(px, deck + 4.2 * sc, pz);
    dummy.updateMatrix();
    palmTrunks.setMatrixAt(idx, dummy.matrix);
    dummy.rotation.set(Math.PI, idx * 0.8, 0);
    dummy.position.set(px, deck + 8.5 * sc, pz);
    dummy.updateMatrix();
    palmCrowns.setMatrixAt(idx, dummy.matrix);
  });
  palmTrunks.castShadow = true;
  p39.add(palmTrunks, palmCrowns);

  // --- 4. Angled Pier 41 Wooden Pier ((-58, 104) -> (-118, 8)) + Blue & Gold Gatehouse ---
  const p41Ax = -58, p41Az = 104;
  const p41Bx = -118, p41Bz = 8;
  const p41Dx = p41Bx - p41Ax;
  const p41Dz = p41Bz - p41Az;
  const p41Len = Math.hypot(p41Dx, p41Dz);
  const p41Yaw = Math.atan2(p41Dx, p41Dz);
  const p41Mx = (p41Ax + p41Bx) * 0.5;
  const p41Mz = (p41Az + p41Bz) * 0.5;
  const p41W = 11.4;
  const p41Deck = add(
    scaleUV(new THREE.BoxGeometry(p41W, 1.0, p41Len), p41W / 9, p41Len / 9),
    deckWoodMat,
    p41Mx, deck - 0.55, p41Mz, p41Yaw, true
  );
  p41Deck.receiveShadow = true;
  // Side safety rails & creosote timber pilings
  const p41Nx = -p41Dz / p41Len;
  const p41Nz = p41Dx / p41Len;
  const p41Piles = [];
  for (const side of [-1, 1]) {
    const r = add(new THREE.BoxGeometry(0.2, 0.95, p41Len), railWoodMat, p41Mx + p41Nx * side * (p41W * 0.48), deck + 0.42, p41Mz + p41Nz * side * (p41W * 0.48), p41Yaw);
    r.castShadow = false;
    for (let k = 0; k <= 10; k++) {
      const f = k / 10;
      p41Piles.push([
        p41Ax + p41Dx * f + p41Nx * side * (p41W * 0.48),
        p41Az + p41Dz * f + p41Nz * side * (p41W * 0.48),
      ]);
    }
  }
  const p41PileInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.36, 0.4, 4.2, 6), darkTimberMat, p41Piles.length);
  p41Piles.forEach(([px, pz], idx) => {
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.position.set(px, -1.9, pz);
    dummy.updateMatrix();
    p41PileInst.setMatrixAt(idx, dummy.matrix);
  });
  p39.add(p41PileInst);

  // Small Blue & Gold Fleet gatehouse canopy near Pier 41 landing
  const ghX = -67.5;
  const ghZ = 88.5;
  add(new THREE.BoxGeometry(6.8, 3.6, 9.2), shopMat, ghX, deck + 1.8, ghZ, p41Yaw, true);
  add(new THREE.BoxGeometry(7.8, 0.4, 10.4), paint(0x214a75, 0.55), ghX, deck + 3.8, ghZ, p41Yaw, true);
  addSign('PIER 41 · BAY FERRIES', '#1b4372', '#ffd866', 6.8, ghX + p41Nx * 3.55, deck + 2.8, ghZ + p41Nz * 3.55, p41Yaw + Math.PI / 2, 36);
}

/** Everything around the mid-pier shops: entrance, restaurants, stairs, lights, planting, and angled breakwaters. */
export function addPier39Sights({
  p39, dummy, tmpCol, shops, shopMat, roofMat, deckWoodMat, darkTimberMat, railWoodMat, awningMats,
  lampMat, nightMaterials, animate,
}) {
  const deck = PIER39_DECK.top;
  const add = (geo, mat, x, y, z, ry = 0, shadow = false) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    mesh.castShadow = shadow;
    p39.add(mesh);
    return mesh;
  };
  /** One instanced mesh from a list of { x, y, z, rx, ry, rz, s, sy, color }. */
  const scatter = (geo, mat, spots, shadow = false) => {
    const inst = new THREE.InstancedMesh(geo, mat, spots.length);
    spots.forEach((o, idx) => {
      dummy.position.set(o.x, o.y, o.z);
      dummy.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0);
      dummy.scale.set(o.s || 1, o.sy || o.s || 1, o.s || 1);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      if (o.color !== undefined) inst.setColorAt(idx, tmpCol.setHex(o.color));
    });
    inst.castShadow = shadow;
    p39.add(inst);
    return inst;
  };
  const paint = (color, roughness = 0.7) => new THREE.MeshStandardMaterial({ color, roughness });
  const cream = paint(0xf6efe0);
  const black = paint(0x23262b, 0.5);
  const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 });
  const post = (h, r = 0.12) => new THREE.CylinderGeometry(r, r * 1.15, h, 6);

  const addSign = (text, bg, fg, width, x, y, z, ry, fontPx) => {
    const tex = createSignTexture(text, bg, fg, fontPx);
    const mat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffe8b8, emissiveIntensity: 0, roughness: 0.5 });
    nightMaterials.push({ mat, max: 0.9 });
    add(new THREE.PlaneGeometry(width, width * 0.1875), mat, x, y, z, ry);
    add(new THREE.BoxGeometry(width + 0.3, width * 0.1875 + 0.3, 0.2), darkTimberMat, x - Math.sin(ry) * 0.12, y, z - Math.cos(ry) * 0.12, ry);
  };

  // --- Entrance: side arches and marquee bulbs, sea lion bronze, flower beds ---
  const bulbs = [];
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(1.0, 6.4, 1.0), darkTimberMat, side * 19, deck + 3.2, 132, 0, true);
    add(new THREE.TorusGeometry(4.6, 0.45, 6, 20, Math.PI), railWoodMat, side * 14.2, deck + 6.2, 132, 0, true);
    for (let k = 0; k <= 10; k++) {
      const a = (k / 10) * Math.PI;
      bulbs.push({ x: side * 14.2 + Math.cos(a) * 4.6, y: deck + 6.2 + Math.sin(a) * 4.6, z: 132.6 });
    }
  }
  for (let k = 0; k <= 16; k++) {
    const x = -10 + (k / 16) * 20;
    bulbs.push({ x, y: deck + 10.65, z: 132.75 }, { x, y: deck + 7.35, z: 132.75 });
  }
  scatter(new THREE.SphereGeometry(0.2, 6, 5), lampMat, bulbs);

  // Entrance Plaza Information Kiosk (east side, clear of Christmas tree & flower beds)
  {
    const kx = 13.5;
    const kz = 114.5;
    add(new THREE.BoxGeometry(4.4, 3.0, 4.4), shopMat, kx, deck + 1.5, kz, 0, true);
    add(new THREE.BoxGeometry(5.2, 0.25, 5.2), darkTimberMat, kx, deck + 1.15, kz);
    const kRoof = add(new THREE.ConeGeometry(3.8, 1.8, 4), roofMat, kx, deck + 3.9, kz, Math.PI / 4, true);
    kRoof.material = roofMat.clone();
    kRoof.material.color.setHex(0x3c434a);
    addSign('PIER 39 INFO', '#1e4268', '#fff7e6', 3.8, kx, deck + 2.65, kz + 2.35, 0, 48);
  }

  // "Guardians of the Gate", the bronze sea lion family at the entrance
  const bronze = new THREE.MeshStandardMaterial({ color: 0x6e5334, roughness: 0.42, metalness: 0.6 });
  const { torsoGeo, neckHeadGeo } = createSeaLionGeometry();
  add(new THREE.CylinderGeometry(3.0, 3.3, 1.2, 12), paint(0x8f9294, 0.9), -14, deck + 0.5, 119, 0, true);
  for (const [x, z, size, ry] of [[-14.4, 119, 1.5, 0.5], [-12.8, 119.6, 0.95, 0.1], [-15.6, 119.9, 0.8, 0.9]]) {
    const lion = new THREE.Group();
    const torso = new THREE.Mesh(torsoGeo, bronze);
    torso.rotation.x = -0.75;
    torso.position.y = 0.85;
    const neck = new THREE.Mesh(neckHeadGeo, bronze);
    neck.position.set(0, 1.95, 0.72);
    neck.rotation.x = -0.12;
    torso.castShadow = true;
    lion.add(torso, neck);
    lion.position.set(x, deck + 1.0, z);
    lion.rotation.y = ry;
    lion.scale.setScalar(size);
    p39.add(lion);
  }

  const flowers = [];
  const petals = [0xe8536a, 0xf5c542, 0xf7f3ee, 0xb46ad0, 0xf08a3c];
  const plant = (x, y, z, spread, count) => {
    for (let k = 0; k < count; k++) {
      const a = k * 2.399;
      const r = spread * Math.sqrt((k + 0.4) / count);
      flowers.push({ x: x + Math.cos(a) * r, y: y + (k % 2) * 0.12, z: z + Math.sin(a) * r, s: 0.8 + (k % 3) * 0.18, color: k % 3 === 2 ? 0x5f9150 : petals[(k + Math.round(Math.abs(x + z))) % petals.length] });
    }
  };
  for (const [x, z] of [[-14, 126.5], [14, 121], [14, 126.5]]) {
    add(new THREE.CylinderGeometry(2.3, 2.4, 0.7, 12), cream, x, deck + 0.3, z);
    plant(x, deck + 0.8, z, 1.9, 26);
  }
  const barrels = [];
  for (let i = 0; i < 8; i++) {
    for (const side of [-1, 1]) {
      const z = 77.2 - i * 21.5;
      barrels.push({ x: side * 8.6, y: deck + 0.45, z });
      plant(side * 8.6, deck + 1.05, z, 0.5, 6);
    }
  }
  scatter(new THREE.CylinderGeometry(0.75, 0.6, 0.9, 9), darkTimberMat, barrels);
  scatter(new THREE.IcosahedronGeometry(0.36, 0), white, flowers);

  // --- Restaurants ---
  const glassTex = createDiningGlassTexture();
  const glassMat = new THREE.MeshStandardMaterial({ map: glassTex.map, emissiveMap: glassTex.emissiveMap, emissive: 0xffd996, emissiveIntensity: 0, roughness: 0.2, metalness: 0.3 });
  nightMaterials.push({ mat: glassMat, max: 1.1 });
  for (const [side, text, bg] of [[-1, 'FOG HARBOR FISH HOUSE', '#1d3f5c'], [1, 'HARD ROCK CAFE', '#5b2320']]) {
    const x = side * 16.6;
    add(new THREE.BoxGeometry(11.4, 3.2, 3.4), glassMat, x, deck + 6.2, 99.4, 0, true);
    add(new THREE.BoxGeometry(12.2, 0.35, 4.2), railWoodMat, x, deck + 4.45, 99.6, 0, true);
    add(new THREE.BoxGeometry(12.2, 0.35, 4.2), darkTimberMat, x, deck + 7.95, 99.6, 0, true);
    for (const px of [-5.6, 0, 5.6]) add(post(4.4, 0.16), darkTimberMat, x + px, deck + 2.25, 101.2);
    addSign(text, bg, '#fff7e6', 10.5, x, deck + 9.3, 101.4, 0, 36);
  }
  addSign('WIPEOUT BAR & GRILL', '#1f7f86', '#fff7e6', 7.6, -16.6, deck + 3.6, 101.6, 0, 40);
  addSign('SWISS LOUIS', '#2c5a3c', '#fff7e6', 7, -10.3, deck + 6.9, 23.5, Math.PI / 2, 48);

  // Twin curved stairs around the Carousel at z = -118
  const brassRailMat = new THREE.MeshStandardMaterial({ color: 0xd9b14e, roughness: 0.35, metalness: 0.6 });
  const CAROUSEL_STEPS = 15;
  for (const side of [-1, 1]) {
    const rail = [];
    for (let k = 0; k < CAROUSEL_STEPS; k++) {
      const f = k / (CAROUSEL_STEPS - 1);
      const a = side * (0.5 + f * 1.0);
      const sin = Math.sin(a);
      const cos = Math.cos(a);
      const r = 10.5 - f * 1.5;
      const top = 0.3 + f * 4.3;
      add(new THREE.BoxGeometry(0.95, 0.2, 1.5), deckWoodMat, sin * r, deck + top - 0.1, -118 + cos * r, a, true);
      const outer = r + 0.65;
      if (k % 2 === 0) add(post(top + 0.95, 0.06), brassRailMat, sin * outer, deck + (top + 0.95) / 2, -118 + cos * outer);
      rail.push(new THREE.Vector3(sin * outer, deck + top + 0.95, -118 + cos * outer));
    }
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rail), 28, 0.07, 5), brassRailMat, 0, 0, 0);
  }

  // Wipeout patio umbrellas and tables
  const umbrellaSpots = [
    [-21, 105.5], [-17, 107], [-13, 105.5], [-19, 111], [-14.6, 111],
  ];
  const canopyColors = [0xd8433f, 0xf7f1e2, 0x2a7fa3, 0xf0b93a];
  scatter(new THREE.ConeGeometry(1.7, 0.8, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide }),
    umbrellaSpots.map(([x, z], k) => ({ x, y: deck + 2.9, z, color: canopyColors[k % 4] })), true);
  scatter(post(2.6, 0.06), railWoodMat, umbrellaSpots.map(([x, z]) => ({ x, y: deck + 1.3, z })));
  scatter(new THREE.CylinderGeometry(0.75, 0.75, 0.12, 10), railWoodMat, umbrellaSpots.map(([x, z]) => ({ x, y: deck + 0.9, z })));
  scatter(new THREE.CylinderGeometry(0.26, 0.26, 0.55, 7), darkTimberMat, umbrellaSpots.flatMap(([x, z]) =>
    [0, 1, 2, 3].map((k) => ({ x: x + Math.cos(k * 1.571) * 1.15, y: deck + 0.28, z: z + Math.sin(k * 1.571) * 1.15 }))));

  // --- Stairs from promenade up to balconies (i === 2 east are the Musical Piano Stairs!) ---
  const treads = [];
  const musicalTreads = [];
  const STEPS = 12;
  const landingY = deck + 4.57;
  for (const s of shops.filter((shop) => shop.hasStairs)) {
    const musical = s.i === 2 && s.side > 0;
    const x = s.side * 6.65;
    const top = s.z - 7.4;
    for (let k = 0; k < STEPS; k++) {
      const y = deck + ((k + 1) / STEPS) * (landingY - deck);
      const z = top + 7 - (k + 0.5) * (7 / STEPS);
      (musical ? musicalTreads : treads).push({ x, y: y - 0.09, z });
    }
    add(scaleUV(new THREE.BoxGeometry(2.7, 0.3, 2.5), 0.3, 0.3), deckWoodMat, x, landingY - 0.15, top - 1.25);
    const slope = Math.atan2(landingY - deck, 7);
    for (const edge of [-1.3, 1.3]) {
      const stringer = add(new THREE.BoxGeometry(0.14, 0.5, 7.9), musical ? black : darkTimberMat, x + edge, (deck + landingY) / 2 - 0.2, top + 3.5);
      stringer.rotation.x = slope;
      const rail = add(new THREE.BoxGeometry(0.12, 0.12, 7.9), railWoodMat, x + edge, (deck + landingY) / 2 + 1.0, top + 3.5);
      rail.rotation.x = slope;
      for (const t of [0.05, 0.5, 0.95]) {
        add(new THREE.BoxGeometry(0.1, 1.1, 0.1), railWoodMat, x + edge, deck + t * (landingY - deck) + 0.5, top + 7 - t * 7);
      }
      add(post(landingY - deck, 0.14), darkTimberMat, x + edge * 0.85, (deck + landingY) / 2, top - 2.2);
    }
    add(new THREE.BoxGeometry(2.7, 0.9, 0.12), railWoodMat, x, landingY + 0.5, top - 2.45);
    if (musical) addSign('MUSICAL STAIRS', '#23262b', '#ffffff', 2.9, x, deck + 6.1, top - 2.3, 0, 52);
  }
  const treadGeo = new THREE.BoxGeometry(2.5, 0.18, 0.62);
  scatter(treadGeo, deckWoodMat, treads);
  scatter(treadGeo, cream, musicalTreads);
  scatter(new THREE.BoxGeometry(1.5, 0.2, 0.36), black, musicalTreads
    .filter((_, k) => [0, 1, 3, 4, 5, 7, 8, 10].includes(k))
    .map((o) => ({ x: o.x + 0.52, y: o.y + 0.02, z: o.z - 0.3 })));

  // --- Bistro lights zigzagging over the promenade ---
  const stringBulbs = [];
  const wireMat = paint(0x3a3f44);
  for (let k = 0; k < 13; k++) {
    const z0 = 92 - k * 12.6;
    const dir = k % 2 ? -1 : 1;
    const pts = [];
    for (let j = 0; j <= 10; j++) {
      const u = j / 10;
      const at = new THREE.Vector3(dir * (-9.6 + u * 19.2), deck + 8.15 - Math.sin(u * Math.PI) * 1.2, z0 - u * 12.6);
      pts.push(at);
      if (j < 10) stringBulbs.push({ x: at.x, y: at.y - 0.14, z: at.z });
    }
    p39.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.035, 3), wireMat));
  }
  scatter(new THREE.SphereGeometry(0.17, 5, 4), lampMat, stringBulbs);

  // --- Roofline flags ---
  const flagColors = [0x2d7ab8, 0xe8483c, 0xf2c238, 0x48a862];
  const flagSpots = shops.map((s, n) => ({
    x: s.side * (10.5 + s.depth / 2), y: deck + 8.8 * s.tall + 2.4 * s.pitch, z: s.z + 8.8, color: flagColors[n % 4],
  }));
  scatter(post(3, 0.07), railWoodMat, flagSpots.map(({ x, y, z }) => ({ x, y: y + 1.4, z })));
  const flagGeo = new THREE.PlaneGeometry(1.9, 1.1).translate(0.95, 0, 0);
  const flagInst = scatter(flagGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide }), flagSpots);
  const pose = new THREE.Object3D();
  animate((t) => {
    flagSpots.forEach((o, idx) => {
      pose.position.set(o.x, o.y + 2.3, o.z);
      pose.rotation.set(0, -0.5 + Math.sin(t * 2.6 + idx * 1.1) * 0.35, Math.sin(t * 3.7 + idx) * 0.07);
      pose.updateMatrix();
      flagInst.setMatrixAt(idx, pose.matrix);
    });
    flagInst.instanceMatrix.needsUpdate = true;
  });

  // --- Dormers and rooftop skylights/mechanical boxes on mid-pier slate roofs ---
  const hvacMat = paint(0xc4c9ce, 0.65);
  const dormers = shops.filter((s) => !s.crossGable).flatMap((s) => [-5, 5].map((dz) => ({
    x: s.side * (10.5 + s.depth * 0.8), y: deck + 8.8 * s.tall + 1.1, z: s.z + dz,
  })));
  scatter(new THREE.BoxGeometry(2.6, 1.8, 2.6), shopMat, dormers.map((o) => ({ ...o, color: 0xe6e4de })), true);
  scatter(createGableRoofGeometry(3.2, 0.9, 3.0), roofMat, dormers.map((o) => ({ ...o, y: o.y + 0.9, ry: Math.PI / 2, color: 0x3c434a })));
  scatter(new THREE.BoxGeometry(1.8, 0.7, 2.2), hvacMat, shops.filter((_, idx) => idx % 2 === 0).map((s) => ({
    x: s.side * (10.5 + s.depth * 0.45), y: deck + 8.8 * s.tall + 1.4, z: s.z,
  })));

  // --- Real Angled Breakwaters (Photo 1): East Marina riprap+timber & single NW Pier 41 arm ---
  {
    const riprapMat = paint(0x464a4e, 0.96);
    const eastWallMat = paint(0x574a3e, 0.92);
    const westConcreteMat = paint(0xb8bcc0, 0.84);
    const bwPiles = [];

    const addAngledBreakwater = (ax, az, bx, bz, topMat, wallMat, width = 2.6, riprap = false) => {
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz);
      const yaw = Math.atan2(dx, dz);
      const mx = (ax + bx) * 0.5;
      const mz = (az + bz) * 0.5;
      if (riprap) {
        add(new THREE.BoxGeometry(width + 4.4, 1.6, len + 3.0), riprapMat, mx, -1.65, mz, yaw);
      }
      add(new THREE.BoxGeometry(width, 2.2, len), wallMat, mx, -0.75, mz, yaw, true);
      if (topMat) add(new THREE.BoxGeometry(width + 0.3, 0.35, len), topMat, mx, 0.45, mz, yaw, true);
      const nx = -dz / len;
      const nz = dx / len;
      const count = Math.floor(len / 11);
      for (let k = 0; k <= count; k++) {
        const f = k / count;
        const px = ax + dx * f;
        const pz = az + dz * f;
        bwPiles.push({ x: px + nx * (width * 0.62), y: -0.25, z: pz + nz * (width * 0.62) });
        bwPiles.push({ x: px - nx * (width * 0.62), y: -0.25, z: pz - nz * (width * 0.62) });
      }
    };

    // East Marina riprap & timber breakwater: along the mapped outer dock (G Dock), then south past the
    // ends of the other docks, which reach x = 169 (leaves the Plaza de California mouth open)
    addAngledBreakwater(76, -167, 185, -109, null, eastWallMat, 2.8, true);
    addAngledBreakwater(185, -109, 182, 82, null, eastWallMat, 2.8, true);
    // West Pier 41 pale-concrete/timber breakwater arm extending NW (NO north wall blocking K-Dock!)
    addAngledBreakwater(-118, 8, -126, -104, westConcreteMat, eastWallMat, 2.8, false);
    scatter(new THREE.CylinderGeometry(0.32, 0.36, 4.2, 5), darkTimberMat, bwPiles);

    // Harbor entrance navigation beacon lights
    for (const [bx, bz, col] of [[182, 82, 0x22c55e], [-126, -104, 0xef4444]]) {
      add(post(3.8, 0.16), darkTimberMat, bx, 1.8, bz);
      const beaconMat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.9 });
      nightMaterials.push({ mat: beaconMat, max: 2.2 });
      add(new THREE.SphereGeometry(0.38, 6, 6), beaconMat, bx, 3.85, bz);
    }
  }
}

/** Floor-to-ceiling restaurant windows, lit warmly at night. */
function createDiningGlassTexture() {
  const layer = (background) => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 96;
    const ctx = c.getContext('2d');
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, 256, 96);
    return [c, ctx];
  };
  const [dC, d] = layer('#e8e0d0');
  const [eC, e] = layer('#000000');
  for (let k = 0; k < 6; k++) {
    const x = 5 + k * 42;
    const sky = d.createLinearGradient(0, 6, 0, 90);
    sky.addColorStop(0, '#6d98ad');
    sky.addColorStop(1, '#27414f');
    d.fillStyle = sky;
    d.fillRect(x, 6, 36, 84);
    e.fillStyle = k % 2 ? '#ffd590' : '#ffc56e';
    e.fillRect(x, 6, 36, 84);
  }
  return Object.fromEntries([['map', dC], ['emissiveMap', eC]].map(([name, canvas]) => {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return [name, t];
  }));
}
