import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { latLonToXZ, getRoadWidth } from './config.js';
import { isLite } from './device.js';
import { pointInPoly } from './ground.js';

// Verified real-world anchors for hand-finished Paris places (checked by scripts/qa_geometry.py).
const _concorde = latLonToXZ(48.86547, 2.32113);
export const PLACE_ANCHORS = [
  { name: 'Tuileries Grand Bassin Rond', x: 772.4, z: -41.6, r: 20.0 },
  { name: 'Tuileries Bassin Octogonal', x: 394.4, z: -225.0, r: 34.0 },
  { name: 'Palais-Royal Central Fountain', x: 1394.9, z: -277.7, r: 12.5 },
  { name: "Palais-Royal Colonnes de Buren (Cour d'Honneur)", x: 1338.7, z: -106.1, r: 14.0 },
  { name: 'Place de la Concorde Paving Ring', x: Math.round(_concorde.x * 10) / 10, z: Math.round(_concorde.z * 10) / 10, r: 22.0 },
  { name: 'Esplanade des Invalides Lawns', x: -420.0, z: 220.0, r: 12.0 },
  { name: 'Champ de Mars South Lawns', x: -1310.0, z: 970.0, r: 12.0 },
];

function paintGeo(geo, hex, yShadeLow = 0.88, yShadeHigh = 1.04) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  if (!g.attributes.normal) g.computeVertexNormals();
  const pos = g.attributes.position;
  const n = pos.count;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    const y = pos.getY(i);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const span = Math.max(0.01, maxY - minY);
  const c = new THREE.Color(hex);
  const cols = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const t = (pos.getY(i) - minY) / span;
    const s = yShadeLow + (yShadeHigh - yShadeLow) * t;
    cols[i * 3] = Math.min(1, c.r * s);
    cols[i * 3 + 1] = Math.min(1, c.g * s);
    cols[i * 3 + 2] = Math.min(1, c.b * s);
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return g;
}

function detHash(i, k) {
  const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

// ---- Geometry builders (one instanced mesh per kind) ----

/** Iconic Fermob Luxembourg green steel park chair (Tuileries & Palais-Royal). */
function buildGreenChairGeometry() {
  const parts = [];
  const green = 0x3b6e4c;
  const darkGreen = 0x2c5439;

  const seat = new THREE.BoxGeometry(0.54, 0.05, 0.50);
  seat.translate(0, 0.45, 0);
  parts.push(paintGeo(seat, green, 0.92, 1.05));

  const back = new THREE.BoxGeometry(0.54, 0.42, 0.05);
  back.rotateX(-0.18);
  back.translate(0, 0.72, -0.25);
  parts.push(paintGeo(back, green, 0.90, 1.06));

  for (const sx of [-0.23, 0.23]) {
    const frame = new THREE.BoxGeometry(0.05, 0.46, 0.46);
    frame.translate(sx, 0.23, 0);
    parts.push(paintGeo(frame, darkGreen, 0.85, 1.0));
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

/** Clipped French formal lime/chestnut tree crown (flat-topped geometric box-canopy). */
function buildClippedCrownGeometry() {
  const g = new THREE.BoxGeometry(4.4, 3.6, 4.4);
  g.translate(0, 5.2, 0);
  return paintGeo(g, 0xffffff, 0.74, 1.05);
}

/** Clipped tree slim trunk. */
function buildClippedTrunkGeometry() {
  const g = new THREE.CylinderGeometry(0.20, 0.26, 3.6, 5, 1, true);
  g.translate(0, 1.8, 0);
  return paintGeo(g, 0x6b523e, 0.86, 1.02);
}

/** Daniel Buren black-and-white striped octagonal column (unit height = 1.0 m, scaled per instance). */
function buildBurenColumnGeometry() {
  const parts = [];
  const segs = 6;
  for (let i = 0; i < segs; i++) {
    const band = new THREE.CylinderGeometry(0.36, 0.36, 1 / segs, 8);
    band.translate(0, (i + 0.5) / segs, 0);
    parts.push(paintGeo(band, i % 2 === 0 ? 0xf2f0eb : 0x1e2226, 0.94, 1.03));
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

/** Iconic Parisian dark-green ("vert wagon") Seine bouquiniste bookstall mounted on the stone quay parapet. */
function buildBouquinisteGeometry() {
  const parts = [];
  const wagonGreen = 0x1f4733;
  const lidGreen = 0x26543d;

  // Stone parapet plinth & green steel box (2.0 m long along quay, 0.78 m deep)
  const base = new THREE.BoxGeometry(2.0, 0.92, 0.76);
  base.translate(0, 0.46, 0);
  parts.push(paintGeo(base, wagonGreen, 0.86, 1.04));

  // Open propped lid facing the pedestrian walkway (+Z)
  const lid = new THREE.BoxGeometry(2.02, 0.08, 0.78);
  lid.rotateX(-1.12);
  lid.translate(0, 1.24, -0.24);
  parts.push(paintGeo(lid, lidGreen, 0.92, 1.05));

  // Colorful vintage book & print displays inside the open tray
  for (const [bx, col] of [[-0.64, 0xd8c69e], [-0.22, 0xb85242], [0.22, 0x4c7696], [0.64, 0xe4d8b8]]) {
    const books = new THREE.BoxGeometry(0.36, 0.14, 0.52);
    books.translate(bx, 0.96, 0.04);
    parts.push(paintGeo(books, col, 0.9, 1.04));
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

/** Parisian limestone & dark-iron street planter with clipped greenery. */
function buildPlanterGeometry() {
  const parts = [];
  const box = new THREE.CylinderGeometry(0.68, 0.56, 0.96, 4, 1, false);
  box.rotateY(Math.PI / 4);
  box.translate(0, 0.28, 0);
  parts.push(paintGeo(box, 0xc8bfb0, 0.86, 1.04));

  const rim = new THREE.BoxGeometry(1.12, 0.12, 1.12);
  rim.translate(0, 0.76, 0);
  parts.push(paintGeo(rim, 0xb5aa98, 0.92, 1.04));

  for (const [px, py, pz, r, col] of [
    [0, 1.08, 0, 0.44, 0x467938],
    [0.24, 1.00, 0.18, 0.28, 0x588d42],
    [-0.22, 0.98, -0.18, 0.28, 0x3a6630],
    [0.08, 1.24, -0.08, 0.20, 0xd97d92],
  ]) {
    const s = new THREE.SphereGeometry(r, 5, 3);
    s.scale(1, 0.85, 1);
    s.translate(px, py, pz);
    parts.push(paintGeo(s, col, 0.80, 1.05));
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

/** Parisian café bistro table, two woven chairs, and striped brasserie umbrella. */
function buildCafeSetGeometry(stripeHex) {
  const parts = [];
  const base = new THREE.CylinderGeometry(0.38, 0.42, 0.08, 6);
  base.translate(0, 0.04, 0);
  parts.push(paintGeo(base, 0x262c32, 0.9, 1.0));

  const pole = new THREE.CylinderGeometry(0.045, 0.055, 2.55, 5);
  pole.translate(0, 1.28, 0);
  parts.push(paintGeo(pole, 0x262c32, 0.9, 1.0));

  const table = new THREE.CylinderGeometry(0.58, 0.56, 0.07, 8);
  table.translate(0, 0.76, 0);
  parts.push(paintGeo(table, 0xf3eee4, 0.94, 1.02));

  for (const side of [-1, 1]) {
    const seat = new THREE.BoxGeometry(0.40, 0.05, 0.40);
    seat.translate(side * 0.82, 0.46, 0);
    parts.push(paintGeo(seat, 0x8a483c, 0.9, 1.04));

    const back = new THREE.BoxGeometry(0.05, 0.42, 0.40);
    back.translate(side * 1.01, 0.68, 0);
    parts.push(paintGeo(back, 0x8a483c, 0.9, 1.04));

    const leg = new THREE.CylinderGeometry(0.13, 0.17, 0.46, 4);
    leg.translate(side * 0.82, 0.23, 0);
    parts.push(paintGeo(leg, 0x2a3036, 0.85, 1.0));
  }

  const R = 1.56;
  const hTop = 2.92;
  const hEdge = 2.26;
  const gPos = [];
  const gCol = [];
  const cA = new THREE.Color(stripeHex);
  const cB = new THREE.Color(0xf6f0e4);
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * Math.PI * 2;
    const a1 = ((i + 1) / 8) * Math.PI * 2;
    const c = i % 2 === 0 ? cA : cB;
    gPos.push(0, hTop, 0, Math.cos(a1) * R, hEdge, Math.sin(a1) * R, Math.cos(a0) * R, hEdge, Math.sin(a0) * R);
    gPos.push(0, hTop, 0, Math.cos(a0) * R, hEdge, Math.sin(a0) * R, Math.cos(a1) * R, hEdge, Math.sin(a1) * R);
    for (let k = 0; k < 6; k++) gCol.push(c.r, c.g, c.b);
  }
  const umb = new THREE.BufferGeometry();
  umb.setAttribute('position', new THREE.Float32BufferAttribute(gPos, 3));
  umb.setAttribute('color', new THREE.Float32BufferAttribute(gCol, 3));
  umb.computeVertexNormals();
  parts.push(umb);

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

/** Low-poly playground wooden climbing frame + slide. */
function buildPlaygroundGeometry() {
  const parts = [];
  const wood = 0x9c6e46;
  const red = 0xc9523c;
  const blue = 0x3b76a8;
  const yellow = 0xe3b842;

  for (const [px, pz] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) {
    const post = new THREE.BoxGeometry(0.18, 2.8, 0.18);
    post.translate(px, 1.4, pz);
    parts.push(paintGeo(post, wood, 0.85, 1.04));
  }
  const deck = new THREE.BoxGeometry(2.35, 0.16, 2.35);
  deck.translate(0, 1.55, 0);
  parts.push(paintGeo(deck, wood, 0.9, 1.02));

  const roof = new THREE.ConeGeometry(1.78, 1.1, 4);
  roof.rotateY(Math.PI / 4);
  roof.translate(0, 3.25, 0);
  parts.push(paintGeo(roof, red, 0.88, 1.06));

  const slide = new THREE.BoxGeometry(0.68, 0.12, 2.45);
  slide.rotateX(0.55);
  slide.translate(0, 0.95, 2.05);
  parts.push(paintGeo(slide, yellow, 0.9, 1.05));

  const swingBar = new THREE.BoxGeometry(3.0, 0.14, 0.14);
  swingBar.translate(2.6, 2.35, 0);
  parts.push(paintGeo(swingBar, blue, 0.9, 1.04));

  for (const side of [-0.5, 0.5]) {
    const leg = new THREE.BoxGeometry(0.14, 2.45, 0.14);
    leg.translate(4.0, 1.2, side);
    parts.push(paintGeo(leg, blue, 0.85, 1.0));
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

/**
 * Builds hand-finished Parisian places (Tuileries, Palais-Royal, Place de la Concorde paving & lamps,
 * Esplanade des Invalides borders, Champ de Mars accents, Seine quays bouquinistes) and sidewalk life
 * (planters, café umbrella sets on paving only, court lines, playground pieces).
 */
export function buildParisPlaces(groundData, getElevation, options) {
  const {
    box,
    roads = [],
    ground,
    roadIndex,
    buildingIndex,
    pathIndex,
    waterIndex,
    solidIndex,
    isWater,
    obstacleIndex,
    treePalette,
  } = options;

  const group = new THREE.Group();
  group.name = 'ParisPlacesGroup';

  const inBox = (x, z) => x > box.minX + 6 && x < box.minX + box.width - 6 && z > box.minZ + 6 && z < box.minZ + box.depth - 6;
  const isClear = (x, z, pad = 0.6) => {
    if (!inBox(x, z)) return false;
    if (isWater && isWater(x, z)) return false;
    if (getElevation(x, z) < 1.6) return false;
    if (roadIndex && roadIndex.isOnRoadAsphalt(x, z, 1.2 + pad)) return false;
    if (buildingIndex && buildingIndex.isInsideBuilding(x, z, 0.8 + pad)) return false;
    if (waterIndex && waterIndex.contains(x, z, 0.9 + pad)) return false;
    if (solidIndex && solidIndex.isSolid(x, z, 0.6 + pad)) return false;
    return true;
  };

  const dummy = new THREE.Object3D();
  const makeInstanced = (name, geo, placements, castShadow = true, useTint = null) => {
    if (!placements.length) return null;
    const mat = new THREE.MeshStandardMaterial({
      color: useTint ?? 0xffffff,
      vertexColors: Boolean(geo.attributes.color),
      roughness: 0.84,
      metalness: 0.04,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, placements.length);
    mesh.name = name;
    mesh.castShadow = castShadow && !isLite;
    mesh.receiveShadow = true;
    for (let i = 0; i < placements.length; i++) {
      const [x, y, z, yaw, sx = 1, sy = 1, sz = 1] = placements[i];
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    group.add(mesh);
    return mesh;
  };

  const staticParts = [];
  const waterParts = [];
  const greenChairSpots = [];
  const clippedTreeSpots = [];
  const burenSpots = [];
  const bouquinisteSpots = [];

  // =========================================================================
  // 1. JARDIN DES TUILERIES: green park chairs round basins & clipped tree rows
  // =========================================================================
  const tuileriesBasins = [
    { x: 772.4, z: -41.6, r: 22.8, count: isLite ? 0 : 28 },  // Grand Bassin Rond
    { x: 394.4, z: -225.0, r: 37.5, count: isLite ? 0 : 36 }, // Bassin Octogonal
    { x: 638.7, z: -64.2, r: 19.6, count: isLite ? 0 : 14 },  // Twin basin S
    { x: 670.8, z: -131.2, r: 19.6, count: isLite ? 0 : 14 }, // Twin basin N
  ];
  for (const b of tuileriesBasins) {
    for (let i = 0; i < b.count; i++) {
      const a = (i / b.count) * Math.PI * 2 + detHash(i, 1) * 0.08;
      const rad = b.r + (detHash(i, 2) - 0.5) * 1.4;
      const cx = b.x + Math.cos(a) * rad;
      const cz = b.z + Math.sin(a) * rad;
      if (!isClear(cx, cz, 0.3)) continue;
      // Face inward toward the water basin
      const yaw = Math.atan2(b.x - cx, b.z - cz) + (detHash(i, 3) - 0.5) * 0.35;
      greenChairSpots.push([cx, getElevation(cx, cz) + 0.06, cz, yaw, 1, 1, 1]);
      if (obstacleIndex) obstacleIndex.addCircle(cx, cz, 0.7);
    }
  }

  // Clipped formal tree rows along the Tuileries Grande Allée (Bassin Octogonal -> Grand Bassin Rond)
  {
    const ax = 394.4, az = -225.0;
    const bx = 772.4, bz = -41.6;
    const len = Math.hypot(bx - ax, bz - az);
    const ux = (bx - ax) / len, uz = (bz - az) / len;
    const nx = -uz, nz = ux;
    const alleyYaw = Math.atan2(ux, uz);
    const step = isLite ? 24 : 14;
    for (let s = 54; s <= len - 42; s += step) {
      for (const side of [-1, 1]) {
        const tx = ax + ux * s + nx * side * 22.5;
        const tz = az + uz * s + nz * side * 22.5;
        if (!isClear(tx, tz, 1.0)) continue;
        if (pathIndex && pathIndex.isOnPath(tx, tz, 0.9)) continue;
        clippedTreeSpots.push([tx, getElevation(tx, tz) - 0.1, tz, alleyYaw, 1.0, 1.0, 1.0]);
        if (obstacleIndex) obstacleIndex.addCircle(tx, tz, 1.8);
      }
    }
  }

  // =========================================================================
  // 2. PALAIS-ROYAL: Colonnes de Buren, central fountain, Pol Bury spheres, clipped lime rows
  // =========================================================================
  // Exact Palais-Royal axis: south lawn (1376.2, -222.8) -> north lawn (1413.8, -331.4)
  const prUx = 37.6 / Math.hypot(37.6, -108.6);
  const prUz = -108.6 / Math.hypot(37.6, -108.6);
  const prNx = -prUz;
  const prNz = prUx;
  const prYaw = Math.atan2(prUx, prUz);

  // 2a. Colonnes de Buren (Les Deux Plateaux) in Cour d'Honneur
  // Note: Cour d'Honneur is an open courtyard inside Palais-Royal's IGN outer ring, so test courHonneur.p instead of buildingIndex
  const courHonneur = groundData.areas.find((a) => /Cour d'Honneur/i.test(a.n) && a.cx > 1300 && a.cx < 1380);
  const bCx = 1338.7;
  const bCz = -106.1;
  const colsU = isLite ? 5 : 8;
  const colsV = isLite ? 5 : 7;
  const stepU = isLite ? 6.0 : 4.2;
  const stepV = isLite ? 5.8 : 4.2;
  for (let iu = 0; iu < colsU; iu++) {
    for (let iv = 0; iv < colsV; iv++) {
      const lu = (iu - (colsU - 1) * 0.5) * stepU;
      const lv = (iv - (colsV - 1) * 0.5) * stepV;
      const px = bCx + prUx * lu + prNx * lv;
      const pz = bCz + prUz * lu + prNz * lv;
      if (courHonneur && !pointInPoly(px, pz, courHonneur.p)) continue;
      if (!inBox(px, pz) || (roadIndex && roadIndex.isOnRoadAsphalt(px, pz, 1.0))) continue;
      if (solidIndex && solidIndex.isSolid(px, pz, 0.5)) continue;
      // Stepped height wave matching Daniel Buren's terraced grid (0.65 m to 2.95 m)
      const h = 0.65 + 2.30 * (0.5 + 0.5 * Math.sin(iu * 0.72 + iv * 0.45));
      burenSpots.push([px, getElevation(px, pz) + 0.04, pz, prYaw, 1.15, h, 1.15]);
      if (obstacleIndex) obstacleIndex.addCircle(px, pz, 0.8);
    }
  }

  // 2b. Palais-Royal central round fountain pedestal & spray plume at (1394.9, -277.7)
  {
    const fx = 1394.9, fz = -277.7;
    const fy = getElevation(fx, fz);
    // The basin has no statue or bowl, only a ring of jets that lean outwards
    for (let k = 0; k < 12; k++) {
      const jet = new THREE.ConeGeometry(0.28, 5.2, 5, 1, true);
      jet.translate(0, 2.6, 0);
      jet.rotateZ(-0.34);
      jet.translate(1.6, 0, 0);
      jet.rotateY((k / 12) * Math.PI * 2);
      jet.translate(fx, fy + 0.3, fz);
      waterParts.push(paintGeo(jet, 0xeef7fc, 0.92, 1.06));
    }

    // Green park chairs ringing Palais-Royal fountain
    if (!isLite) {
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        const cx = fx + Math.cos(a) * 15.8;
        const cz = fz + Math.sin(a) * 15.8;
        if (!isClear(cx, cz, 0.3)) continue;
        greenChairSpots.push([cx, getElevation(cx, cz) + 0.06, cz, Math.atan2(fx - cx, fz - cz), 1, 1, 1]);
        if (obstacleIndex) obstacleIndex.addCircle(cx, cz, 0.7);
      }
    }
  }

  // 2c. Pol Bury stainless-steel sphere fountains in Cour d'Orléans
  for (const [sx, sz] of [[1371.2, -151.1], [1335.5, -163.5]]) {
    const sy = getElevation(sx, sz) + 0.5;
    for (const [ox, oz, r] of [[0, 0, 0.82], [-1.3, 0.9, 0.54], [1.2, -0.8, 0.58], [0.6, 1.2, 0.46], [-0.9, -1.1, 0.48]]) {
      const sph = new THREE.SphereGeometry(r, 7, 5);
      sph.translate(sx + ox, sy + r * 0.8, sz + oz);
      staticParts.push(paintGeo(sph, 0xd8dfe6, 0.85, 1.08));
    }
  }

  // 2d. Palais-Royal quadruple clipped lime tree rows (*tilleuls*) flanking the parterres
  {
    const fCx = 1394.9, fCz = -277.7;
    const step = isLite ? 18 : 9.5;
    const lateralOffsets = isLite ? [-28, 28] : [-32.5, -24.5, 24.5, 32.5];
    for (let s = -94; s <= 96; s += step) {
      for (const lat of lateralOffsets) {
        const tx = fCx + prUx * s + prNx * lat;
        const tz = fCz + prUz * s + prNz * lat;
        if (!isClear(tx, tz, 0.8)) continue;
        clippedTreeSpots.push([tx, getElevation(tx, tz) - 0.1, tz, prYaw, 0.82, 0.92, 0.82]);
        if (obstacleIndex) obstacleIndex.addCircle(tx, tz, 1.6);
      }
    }
  }

  // =========================================================================
  // 3. PLACE DE LA CONCORDE: radial granite paving pattern & perimeter rostral lamp columns
  // =========================================================================
  {
    const cPos = _concorde;
    const cY = Math.max(4.5, getElevation(cPos.x, cPos.z)) + 0.40;
    const cRot = (-25.8 * Math.PI) / 180;
    const cosC = Math.cos(cRot);
    const sinC = Math.sin(cRot);
    const toConcordeWorld = (lx, lz) => [cPos.x + lx * cosC + lz * sinC, cPos.z - lx * sinC + lz * cosC];

    // Radial compass star & concentric granite rings flush atop Concorde's Obelisk & fountain pads
    const ringGeo = (rIn, rOut, segs, cx, cz, hex) => {
      const g = new THREE.RingGeometry(rIn, rOut, segs);
      g.rotateX(-Math.PI / 2);
      g.rotateY(cRot);
      const [wx, wz] = toConcordeWorld(cx, cz);
      g.translate(wx, cY, wz);
      return paintGeo(g, hex, 0.96, 1.0);
    };
    staticParts.push(ringGeo(10.4, 11.4, 24, 0, 0, 0x9c9589));
    staticParts.push(ringGeo(17.5, 19.0, 24, 0, 0, 0x9c9589));
    staticParts.push(ringGeo(21.2, 22.1, 24, 0, 0, 0x8a8275));
    for (const fz of [-64, 64]) {
      staticParts.push(ringGeo(13.0, 14.2, 20, 0, fz, 0x9c9589));
      staticParts.push(ringGeo(15.6, 16.5, 20, 0, fz, 0x8c8478));
    }
    // 8 radial granite rays around the Obelisk compass rose
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const ray = new THREE.BoxGeometry(0.65, 0.06, 11.2);
      ray.rotateY(a + cRot);
      const [wx, wz] = toConcordeWorld(Math.sin(a) * 16.0, Math.cos(a) * 16.0);
      ray.translate(wx, cY, wz);
      staticParts.push(paintGeo(ray, 0x968f83, 0.96, 1.0));
    }

    // Perimeter Hittorff rostral lamp columns along the octagonal balustrades (clear of roads)
    const extraLamps = [
      [-92, -38], [92, -38], [-92, 38], [92, 38],
      [-42, -104], [42, -104], [-42, 104], [42, 104],
    ];
    for (const [lx, lz] of extraLamps) {
      const [wx, wz] = toConcordeWorld(lx, lz);
      if (!isClear(wx, wz, 0.5)) continue;
      const ly = getElevation(wx, wz);
      const shaft = new THREE.CylinderGeometry(0.28, 0.48, 6.8, 6);
      shaft.translate(wx, ly + 3.4, wz);
      staticParts.push(paintGeo(shaft, 0x324b42, 0.85, 1.04));
      const collar = new THREE.CylinderGeometry(0.62, 0.62, 0.72, 6);
      collar.translate(wx, ly + 4.6, wz);
      staticParts.push(paintGeo(collar, 0xe5be4a, 0.9, 1.06));
      const globe = new THREE.SphereGeometry(0.58, 6, 5);
      globe.translate(wx, ly + 7.1, wz);
      staticParts.push(paintGeo(globe, 0xfff5dc, 0.96, 1.04));
      if (obstacleIndex) obstacleIndex.addCircle(wx, wz, 1.0);
    }
  }

  // =========================================================================
  // 4. ESPLANADE DES INVALIDES: low formal stone curbing & clipped box corner accents
  // =========================================================================
  if (!isLite) {
    for (const a of groundData.areas) {
      if (a.k !== 'grass' || a.area < 3500) continue;
      if (a.cx < -540 || a.cx > -310 || a.cz < 50 || a.cz > 430) continue;
      // Place crisp stone corner bollards inset 2.2 m inside each grand Invalides lawn
      for (let i = 0; i < a.p.length; i += Math.max(1, Math.floor(a.p.length / 8))) {
        const [vx, vz] = a.p[i];
        const q = Math.hypot(a.cx - vx, a.cz - vz) || 1;
        const bx = vx + ((a.cx - vx) / q) * 2.2;
        const bz = vz + ((a.cz - vz) / q) * 2.2;
        if (!isClear(bx, bz, 0.4)) continue;
        const by = getElevation(bx, bz);
        const bollard = new THREE.CylinderGeometry(0.32, 0.38, 1.05, 6);
        bollard.translate(bx, by + 0.52, bz);
        staticParts.push(paintGeo(bollard, 0xc9c0b0, 0.86, 1.04));
      }
    }
  }

  // =========================================================================
  // 5. SEINE QUAYS: iconic dark-green bouquiniste bookstalls along real parapet stretches
  // =========================================================================
  const BOUQUINISTE_QUAIS = /Quai (Voltaire|Malaquais|de Conti|des Grands Augustins|de Montebello|du Louvre|de la Mégisserie|de Gesvres|de l'Hôtel de Ville)/i;
  // Distance from (x, z) to the river along (nx, nz); null when a road or building comes first
  const quayEdge = (x, z, nx, nz) => {
    for (let d = 0; d <= 60; d += 0.5) {
      const qx = x + nx * d;
      const qz = z + nz * d;
      if (isWater(qx, qz)) return d;
      if (roadIndex && roadIndex.isOnRoadAsphalt(qx, qz, 0.2)) return null;
      if (buildingIndex && buildingIndex.isInsideBuilding(qx, qz, 0.5)) return null;
    }
    return null;
  };
  for (const r of roads) {
    if (r.b || r.t !== 1 || !r.p || r.p.length < 2) continue;
    if (!BOUQUINISTE_QUAIS.test(r.n || '')) continue;
    const start = getRoadWidth(r) * 0.5 + 1.0;
    const step = isLite ? 11.0 : 4.8;
    for (let i = 0; i < r.p.length - 1; i++) {
      const [ax, az] = r.p[i];
      const [bx, bz] = r.p[i + 1];
      const segLen = Math.hypot(bx - ax, bz - az);
      if (segLen < 1) continue;
      const ux = (bx - ax) / segLen;
      const uz = (bz - az) / segLen;
      for (const side of [-1, 1]) {
        const nx = -uz * side;
        const nz = ux * side;
        for (let s = 0; s < segLen; s += step) {
          const sx = ax + ux * s + nx * start;
          const sz = az + uz * s + nz * start;
          // The stalls stand on the quay wall itself, so follow the wall, not the road
          const d = quayEdge(sx, sz, nx, nz);
          const before = quayEdge(sx - ux * 1.5, sz - uz * 1.5, nx, nz);
          const after = quayEdge(sx + ux * 1.5, sz + uz * 1.5, nx, nz);
          if (d === null || before === null || after === null || Math.abs(after - before) > 3) continue;
          const tx = ux * 3 + nx * (after - before);
          const tz = uz * 3 + nz * (after - before);
          const tl = Math.hypot(tx, tz);
          // Unit vector from the river back towards the pavement, where the customers stand
          const inX = (tz / tl) * side;
          const inZ = (-tx / tl) * side;
          const px = sx + nx * d + inX * 1.3;
          const pz = sz + nz * d + inZ * 1.3;
          if (!inBox(px, pz) || isWater(px, pz)) continue;
          if (bouquinisteSpots.some((q) => Math.hypot(q[0] - px, q[2] - pz) < 3)) continue;
          // The coping covers the last 2.2 m before the drop, so read the height just behind it
          const py = getElevation(px + inX * 2.5, pz + inZ * 2.5);
          if (py < 1.8) continue;
          if (roadIndex && roadIndex.isOnRoadAsphalt(px, pz, 1.5)) continue;
          if (solidIndex && solidIndex.isSolid(px, pz, 1.0)) continue;
          bouquinisteSpots.push([px, py + 0.3, pz, Math.atan2(inX, inZ), 1, 1, 1]);
          if (obstacleIndex) obstacleIndex.addCircle(px, pz, 1.2);
        }
      }
    }
  }

  // =========================================================================
  // 6. SIDEWALK LIFE (desktop only so lite stays comfortably under 1.80M tris):
  //    planters, café umbrella sets on paving only (ground.at === 4), court lines, playgrounds
  // =========================================================================
  const planterSpots = [];
  const cafeSpotsA = [];
  const cafeSpotsB = [];
  const playgroundSpots = [];
  const courtLineParts = [];

  if (!isLite) {
    const usedSpot = new Set();
    const claim = (x, z, grid = 6) => {
      const k = `${Math.round(x / grid)},${Math.round(z / grid)}`;
      if (usedSpot.has(k)) return false;
      usedSpot.add(k);
      return true;
    };

    for (const a of groundData.areas) {
      if (a.k === 'plaza' && a.area >= 350 && a.area <= 42000 && a.p.length >= 3) {
        // Place planters around plaza borders and Parisian café sets ONLY on paving (ground.at === 4)
        // Concorde stays open paving
        const nPlanters = /Concorde/i.test(a.n) || Math.hypot(a.cx - _concorde.x, a.cz - _concorde.z) < 145 ? 0 : Math.min(8, Math.floor(Math.sqrt(a.area) / 14));
        for (let i = 0; i < nPlanters; i++) {
          const idx = Math.floor((i / Math.max(1, nPlanters)) * a.p.length);
          const [vx, vz] = a.p[idx];
          const q = Math.hypot(a.cx - vx, a.cz - vz) || 1;
          const px = vx + ((a.cx - vx) / q) * 2.4;
          const pz = vz + ((a.cz - vz) / q) * 2.4;
          if (!ground || ground.at(px, pz) !== 4) continue;
          if (!isClear(px, pz, 0.8) || !claim(px, pz, 8)) continue;
          planterSpots.push([px, getElevation(px, pz) + 0.04, pz, detHash(i, 51) * Math.PI * 2, 1, 1, 1]);
          if (obstacleIndex) obstacleIndex.addCircle(px, pz, 1.0);
        }

        // Skip monumental traffic/museum plazas (including Concorde) for café umbrellas
        if (/Concorde|Carrousel|Vendôme|Trocadéro|Alma|Cour d'Honneur/i.test(a.n)) continue;
        if (Math.hypot(a.cx - _concorde.x, a.cz - _concorde.z) < 145) continue;
        if (a.area >= 600 && a.area <= 14000) {
          const nCafes = Math.min(5, Math.floor(a.area / 1800));
          for (let i = 0; i < nCafes; i++) {
            const ang = detHash(Math.round(a.cx) + i * 17, 61) * Math.PI * 2;
            const rad = 4 + detHash(Math.round(a.cz) + i * 29, 62) * Math.min(18, Math.sqrt(a.area) * 0.25);
            const cx = a.cx + Math.cos(ang) * rad;
            const cz = a.cz + Math.sin(ang) * rad;
            if (!pointInPoly(cx, cz, a.p)) continue;
            // Strict paving rule: café tables stand ONLY on paving (ground.at === 4)
            if (!ground || ground.at(cx, cz) !== 4) continue;
            if (!isClear(cx, cz, 1.6) || (pathIndex && pathIndex.isOnPath(cx, cz, 1.2))) continue;
            if (!claim(cx, cz, 7)) continue;
            const spot = [cx, getElevation(cx, cz) + 0.04, cz, detHash(i, 63) * Math.PI * 2, 1, 1, 1];
            if ((i + Math.round(Math.abs(a.cx))) % 2 === 0) cafeSpotsA.push(spot);
            else cafeSpotsB.push(spot);
            if (obstacleIndex) obstacleIndex.addCircle(cx, cz, 1.8);
          }
        }
      } else if (a.k === 'play' && a.area >= 120 && a.p.length >= 3) {
        if (isClear(a.cx, a.cz, 1.8) && claim(a.cx, a.cz, 10)) {
          playgroundSpots.push([a.cx, getElevation(a.cx, a.cz) + 0.05, a.cz, detHash(Math.round(a.cx), 71) * Math.PI * 2, 1, 1, 1]);
          if (obstacleIndex) obstacleIndex.addCircle(a.cx, a.cz, 3.0);
        }
      } else if (a.k === 'pitch' && a.area >= 120 && a.p.length >= 3) {
        // White boundary and centre line, turned with the court. Only hard courts that are mapped as rectangles have them
        const [p0, p1, p2] = a.p;
        const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
        const wid = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
        const isRectangle = a.p.length === 4 && Math.abs(len * wid - a.area) < a.area * 0.06;
        if (isRectangle && !/gravel|sand/.test(a.s) && Math.min(len, wid) >= 9 && Math.max(len, wid) <= 70 && isClear(a.cx, a.cz, 0.5)) {
          const cy = getElevation(a.cx, a.cz) + 0.10;
          const yaw = Math.atan2(p1[0] - p0[0], p1[1] - p0[1]); // local z runs along the first side
          const cd = len * 0.84;
          const cw = wid * 0.84;
          const addLine = (lx, lz, lw, ld) => {
            const g = new THREE.BoxGeometry(lw, 0.04, ld);
            g.translate(lx, 0, lz);
            g.rotateY(yaw);
            g.translate(a.cx, cy, a.cz);
            courtLineParts.push(paintGeo(g, 0xf4f2ec, 0.98, 1.0));
          };
          addLine(0, -cd * 0.5, cw, 0.18);
          addLine(0, cd * 0.5, cw, 0.18);
          addLine(-cw * 0.5, 0, 0.18, cd);
          addLine(cw * 0.5, 0, 0.18, cd);
          if (cw >= cd) addLine(0, 0, 0.18, cd);
          else addLine(0, 0, cw, 0.18);
        }
      }
    }
  }

  // ---- Emit merged & instanced meshes ----
  if (staticParts.length) {
    const merged = mergeGeometries(staticParts, false);
    staticParts.forEach((g) => g.dispose());
    const mesh = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, metalness: 0.06, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    mesh.name = 'ParisPlacesFixtures';
    mesh.castShadow = !isLite;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  if (waterParts.length) {
    const merged = mergeGeometries(waterParts, false);
    waterParts.forEach((g) => g.dispose());
    const mesh = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, transparent: true, opacity: 0.76 }));
    mesh.name = 'ParisPlacesWaterPlumes';
    group.add(mesh);
  }
  if (courtLineParts.length) {
    const merged = mergeGeometries(courtLineParts, false);
    courtLineParts.forEach((g) => g.dispose());
    const mesh = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    mesh.name = 'ParisCourtLines';
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  const clippedCrowns = makeInstanced('ClippedParkTreeCrowns', buildClippedCrownGeometry(), clippedTreeSpots, true, treePalette?.[2] ?? 0x3e7842);
  makeInstanced('ClippedParkTreeTrunks', buildClippedTrunkGeometry(), clippedTreeSpots, false);
  makeInstanced('ParisGreenChairs', buildGreenChairGeometry(), greenChairSpots, false);
  makeInstanced('PalaisRoyalBurenColumns', buildBurenColumnGeometry(), burenSpots, true);
  makeInstanced('SeineBouquinistes', buildBouquinisteGeometry(), bouquinisteSpots, true);
  makeInstanced('ParisPlanters', buildPlanterGeometry(), planterSpots, false);
  makeInstanced('ParisCafeSetsBordeaux', buildCafeSetGeometry(0x8e2c36), cafeSpotsA, true);
  makeInstanced('ParisCafeSetsNavy', buildCafeSetGeometry(0x2d4868), cafeSpotsB, true);
  makeInstanced('ParisPlaygrounds', buildPlaygroundGeometry(), playgroundSpots, true);

  /** True where a clipped tree already stands, so that no round mapped tree grows through it. */
  function replacesTree(x, z) {
    const dx = x - 1394.9, dz = z + 277.7; // the whole Palais-Royal garden has clipped rows
    if (!isLite && Math.abs(dx * prUx + dz * prUz) < 104 && Math.abs(dx * prNx + dz * prNz) < 42) return true;
    return clippedTreeSpots.some((t) => Math.hypot(t[0] - x, t[2] - z) < 5);
  }

  function setTreePalette(palette) {
    if (clippedCrowns && palette?.length >= 3) {
      clippedCrowns.material.color.setHex(palette[2]);
    }
  }

  return {
    group,
    setTreePalette,
    replacesTree,
    counts: {
      chairs: greenChairSpots.length,
      clippedTrees: clippedTreeSpots.length,
      burenColumns: burenSpots.length,
      bouquinistes: bouquinisteSpots.length,
      planters: planterSpots.length,
      cafes: cafeSpotsA.length + cafeSpotsB.length,
      playgrounds: playgroundSpots.length,
    },
  };
}
