import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { latLonToXZ } from './config.js';
import { isLite } from './device.js';
import { pointInPoly } from './ground.js';

// Exact real-world anchors for hand-finished SF features (verified clear of roads and buildings).
// Exported and parsed directly by scripts/qa_geometry.py.
const _benFranklin = latLonToXZ(37.80083, -122.41000);
export const PLACE_ANCHORS = [
  { name: 'Washington Sq Ben Franklin Statue', x: Math.round(_benFranklin.x * 10) / 10, z: Math.round(_benFranklin.z * 10) / 10, r: 3.2 },
  { name: 'Marini Plaza Fountain', x: -346.0, z: -704.5, r: 4.2 },
  { name: 'Sue Bierman Playground Boat', x: 948.0, z: -248.5, r: 5.5 },
  { name: 'Yerba Buena MLK Memorial Center', x: 407.0, z: 1063.5, r: 5.0 },
  { name: 'Yerba Buena East Garden Terrace', x: 438.5, z: 954.0, r: 4.0 },
  { name: "Levi's Plaza Hard Park Fountain", x: 403.0, z: -924.0, r: 7.5 },
  { name: "Levi's Plaza Soft Park Stream Bridge", x: 465.0, z: -922.0, r: 3.5 },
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

// ---- Sidewalk-life baked vertex-color instanced geometries (no dark instanceColor multiplication!) ----

function buildPlanterGeometry() {
  const parts = [];
  // Tapered sandstone/terracotta planter box (base extends -0.25 m into slope)
  const box = new THREE.CylinderGeometry(0.68, 0.56, 0.98, 4, 1, false);
  box.rotateY(Math.PI / 4);
  box.translate(0, 0.24, 0);
  parts.push(paintGeo(box, 0xc1a98e, 0.84, 1.04));

  const rim = new THREE.BoxGeometry(1.12, 0.14, 1.12);
  rim.translate(0, 0.74, 0);
  parts.push(paintGeo(rim, 0xb28a68, 0.92, 1.04));

  const soil = new THREE.BoxGeometry(0.92, 0.08, 0.92);
  soil.translate(0, 0.78, 0);
  parts.push(paintGeo(soil, 0x4c3a2b, 0.9, 1.0));

  // Lush leafy tuft inside planter
  for (const [px, py, pz, r, col] of [
    [0, 1.06, 0, 0.44, 0x4d823b],
    [0.24, 0.98, 0.18, 0.30, 0x5f9646],
    [-0.22, 0.96, -0.18, 0.30, 0x3e6d32],
    [0.10, 1.24, -0.10, 0.22, 0xd87a8c],
  ]) {
    const s = new THREE.SphereGeometry(r, 5, 3);
    s.scale(1, 0.85, 1);
    s.translate(px, py, pz);
    parts.push(paintGeo(s, col, 0.78, 1.06));
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

function buildCafeSetGeometry(stripeHex) {
  const parts = [];
  // Iron base + pole + round bistro table
  const base = new THREE.CylinderGeometry(0.42, 0.46, 0.08, 6);
  base.translate(0, 0.04, 0);
  parts.push(paintGeo(base, 0x313840, 0.9, 1.0));

  const pole = new THREE.CylinderGeometry(0.045, 0.055, 2.55, 5);
  pole.translate(0, 1.28, 0);
  parts.push(paintGeo(pole, 0x313840, 0.9, 1.0));

  const table = new THREE.CylinderGeometry(0.62, 0.60, 0.07, 8);
  table.translate(0, 0.76, 0);
  parts.push(paintGeo(table, 0xf2ede3, 0.94, 1.02));

  // Two cafe chairs on opposite sides
  for (const side of [-1, 1]) {
    const seat = new THREE.BoxGeometry(0.42, 0.05, 0.42);
    seat.translate(side * 0.84, 0.46, 0);
    parts.push(paintGeo(seat, 0x7d583c, 0.9, 1.04));

    const back = new THREE.BoxGeometry(0.05, 0.42, 0.42);
    back.translate(side * 1.04, 0.68, 0);
    parts.push(paintGeo(back, 0x7d583c, 0.9, 1.04));

    const leg = new THREE.CylinderGeometry(0.14, 0.18, 0.46, 4);
    leg.translate(side * 0.84, 0.23, 0);
    parts.push(paintGeo(leg, 0x2f363e, 0.85, 1.0));
  }

  // 8-gore alternating cream & accent-stripe umbrella canopy
  const R = 1.62;
  const hTop = 2.94;
  const hEdge = 2.28;
  const cream = new THREE.Color(0xf6f0e4);
  const accent = new THREE.Color(stripeHex);
  const posArr = [];
  const colArr = [];
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * Math.PI * 2;
    const a1 = ((i + 1) / 8) * Math.PI * 2;
    const c = i % 2 === 0 ? accent : cream;
    const x0 = Math.cos(a0) * R;
    const z0 = Math.sin(a0) * R;
    const x1 = Math.cos(a1) * R;
    const z1 = Math.sin(a1) * R;
    // Outer top face
    posArr.push(0, hTop, 0, x1, hEdge, z1, x0, hEdge, z0);
    // Subtle shaded underside
    posArr.push(0, hTop - 0.04, 0, x0, hEdge, z0, x1, hEdge, z1);
    for (let k = 0; k < 3; k++) colArr.push(c.r, c.g, c.b);
    for (let k = 0; k < 3; k++) colArr.push(c.r * 0.72, c.g * 0.72, c.b * 0.72);
  }
  const canopy = new THREE.BufferGeometry();
  canopy.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  canopy.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
  canopy.computeVertexNormals();
  parts.push(canopy);

  const finial = new THREE.ConeGeometry(0.10, 0.22, 5);
  finial.translate(0, hTop + 0.08, 0);
  parts.push(paintGeo(finial, 0x313840, 0.9, 1.0));

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

function buildPlayStructureGeometry() {
  const parts = [];
  const cedar = 0x9b6b43;
  const blue = 0x3376a8;
  const yellow = 0xdfb143;
  const red = 0xc95a42;
  // 4 corner posts extending down -0.3 m for ground contact
  for (const [px, pz] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) {
    const post = new THREE.BoxGeometry(0.22, 3.6, 0.22);
    post.translate(px, 1.5, pz);
    parts.push(paintGeo(post, cedar, 0.85, 1.04));
  }
  // Raised deck
  const deck = new THREE.BoxGeometry(2.5, 0.22, 2.5);
  deck.translate(0, 1.55, 0);
  parts.push(paintGeo(deck, 0xb8895a, 0.9, 1.04));
  // Pitched canopy roof
  const roof = new THREE.ConeGeometry(2.05, 1.15, 4);
  roof.rotateY(Math.PI / 4);
  roof.translate(0, 3.65, 0);
  parts.push(paintGeo(roof, blue, 0.85, 1.06));
  // Slide ramp facing +Z
  const slide = new THREE.BoxGeometry(0.95, 0.16, 2.8);
  slide.rotateX(0.56);
  slide.translate(0, 0.86, 2.15);
  parts.push(paintGeo(slide, yellow, 0.88, 1.05));
  // Side climbing ramp facing -X
  const ramp = new THREE.BoxGeometry(1.9, 0.16, 0.9);
  ramp.rotateZ(-0.68);
  ramp.translate(-1.65, 0.82, 0);
  parts.push(paintGeo(ramp, red, 0.88, 1.05));
  // Low guard panels
  const panelN = new THREE.BoxGeometry(2.2, 0.72, 0.12);
  panelN.translate(0, 2.02, -1.12);
  parts.push(paintGeo(panelN, red, 0.9, 1.04));

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

function buildSwingSetGeometry() {
  const parts = [];
  const steel = 0x3b6e68;
  const seatCol = 0x2c3238;
  // Top crossbeam
  const bar = new THREE.CylinderGeometry(0.08, 0.08, 4.4, 6);
  bar.rotateZ(Math.PI / 2);
  bar.translate(0, 2.75, 0);
  parts.push(paintGeo(bar, steel, 0.9, 1.05));
  // A-frame legs (extend -0.25 m into turf)
  for (const sx of [-2.05, 2.05]) {
    for (const side of [-1, 1]) {
      const leg = new THREE.CylinderGeometry(0.07, 0.09, 3.25, 5);
      leg.rotateX(side * 0.34);
      leg.translate(sx, 1.25, side * 0.56);
      parts.push(paintGeo(leg, steel, 0.84, 1.02));
    }
  }
  // Two swing seats + thin hangers
  for (const ox of [-0.8, 0.8]) {
    const seat = new THREE.BoxGeometry(0.62, 0.08, 0.30);
    seat.translate(ox, 0.58, 0);
    parts.push(paintGeo(seat, seatCol, 0.9, 1.0));
    for (const ch of [-0.26, 0.26]) {
      const chain = new THREE.BoxGeometry(0.03, 2.15, 0.03);
      chain.translate(ox + ch, 1.66, 0);
      parts.push(paintGeo(chain, 0x8f969e, 0.9, 1.0));
    }
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

// ---- Hand-finished SF places + sidewalk life ----

export function buildSFPlaces(groundData, getElevation, spatial) {
  const {
    box,
    waterBasins = null,
    roadIndex = null,
    buildingIndex = null,
    pierIndex = null,
    pathIndex = null,
    waterIndex = null,
    solidIndex = null,
    ground = null,
    isClearForPlanting = null,
    obstacleIndex = null,
    cafeSpots = [],
    initialCamera = [0, 800, 0],
    smallDist = isLite ? 550 : 900,
  } = spatial;

  const group = new THREE.Group();
  group.name = 'SFPlacesGroup';

  const solidGeoms = [];
  const waterGeoms = [];

  // Adopt water basin rims & water surfaces so everything shares 2 draw calls total!
  if (waterBasins?.rimGeoms?.length) {
    for (const g of waterBasins.rimGeoms) solidGeoms.push(g);
    waterBasins.rimGeoms.length = 0;
  }
  if (waterBasins?.waterGeoms?.length) {
    for (const g of waterBasins.waterGeoms) waterGeoms.push(g);
    waterBasins.waterGeoms.length = 0;
  }

  const addSolid = (geo, hex, tx, ty, tz, ry = 0, rx = 0, rz = 0, yLow = 0.88, yHigh = 1.04) => {
    const g = paintGeo(geo, hex, yLow, yHigh);
    if (rx) g.rotateX(rx);
    if (rz) g.rotateZ(rz);
    if (ry) g.rotateY(ry);
    g.translate(tx, ty, tz);
    solidGeoms.push(g);
  };

  const addWaterPoly = (pts, y) => {
    if (pts.length < 3) return;
    let sa = 0;
    for (let i = 0; i < pts.length; i++) {
      const b = pts[(i + 1) % pts.length];
      sa += pts[i][0] * b[1] - b[0] * pts[i][1];
    }
    const ordered = sa > 0 ? pts.slice().reverse() : pts;
    const tris = THREE.ShapeUtils.triangulateShape(ordered.map(([x, z]) => new THREE.Vector2(x, -z)), []);
    const pos = [];
    for (let t = 0; t < tris.length; t++) {
      const [ia, ib, ic] = tris[t];
      const [ax, az] = ordered[ia];
      const [bx, bz] = ordered[ib];
      const [cx, cz] = ordered[ic];
      const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      if (ny >= 0) pos.push(ax, y, az, bx, y, bz, cx, y, cz);
      else pos.push(ax, y, az, cx, y, cz, bx, y, bz);
    }
    if (!pos.length) return;
    const wGeo = new THREE.BufferGeometry();
    wGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    wGeo.computeVertexNormals();
    waterGeoms.push(wGeo);
  };

  const addWaterQuad = (ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz) => {
    const pos = new Float32Array([ax, ay, az, bx, by, bz, cx, cy, cz, ax, ay, az, cx, cy, cz, dx, dy, dz]);
    const wGeo = new THREE.BufferGeometry();
    wGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    wGeo.computeVertexNormals();
    waterGeoms.push(wGeo);
  };

  const addBenchSolid = (x, z, yaw, woodHex = 0x8e5c3a, ironHex = 0x2c333a) => {
    const y = getElevation(x, z);
    if (y <= 1.0) return;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const w = (lx, ly, lz) => [x + lx * cos + lz * sin, y + ly, z - lx * sin + lz * cos];
    const [sx, sy, sz] = w(0, 0.44, 0.04);
    addSolid(new THREE.BoxGeometry(1.9, 0.10, 0.52), woodHex, sx, sy, sz, yaw);
    const [bx, by, bz] = w(0, 0.76, -0.22);
    addSolid(new THREE.BoxGeometry(1.9, 0.40, 0.08), woodHex, bx, by, bz, yaw, -0.20);
    for (const lx of [-0.78, 0.78]) {
      const [px, py, pz] = w(lx, 0.18, 0);
      addSolid(new THREE.BoxGeometry(0.11, 0.76, 0.56), ironHex, px, py, pz, yaw);
    }
    if (obstacleIndex) obstacleIndex.addCircle(x, z, 1.4);
  };

  const addFenceRing = (pts, postHex = 0x5c4330, railHex = 0x725740, height = 0.95) => {
    for (let i = 0; i < pts.length; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[(i + 1) % pts.length];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1.2) continue;
      if (roadIndex?.isOnRoadAsphalt((ax + bx) * 0.5, (az + bz) * 0.5, 1.2)) continue;
      if (buildingIndex?.isInsideBuilding((ax + bx) * 0.5, (az + bz) * 0.5, 0.6)) continue;
      const ea = getElevation(ax, az);
      const eb = getElevation(bx, bz);
      if (ea <= 1.0 || eb <= 1.0) continue;
      const yaw = Math.atan2(bx - ax, bz - az);
      // Corner post grounded -0.4 m
      addSolid(new THREE.BoxGeometry(0.16, height + 0.4, 0.16), postHex, ax, ea + (height - 0.4) * 0.5, az, yaw);
      // Leave one wide entrance gap on the first long edge facing center-sidewalk
      if (i === 0 && len > 4.5) continue;
      const my = (ea + eb) * 0.5;
      addSolid(new THREE.BoxGeometry(0.08, 0.10, len), railHex, (ax + bx) * 0.5, my + height * 0.78, (az + bz) * 0.5, yaw);
      addSolid(new THREE.BoxGeometry(0.08, 0.08, len), railHex, (ax + bx) * 0.5, my + height * 0.40, (az + bz) * 0.5, yaw);
    }
  };

  const inBox = (x, z, m = 4) => x > box.minX + m && x < box.minX + box.width - m && z > box.minZ + m && z < box.minZ + box.depth - m;
  const okSpot = (x, z, pad = 0.8) => {
    if (!inBox(x, z)) return false;
    if (getElevation(x, z) <= 1.0) return false;
    if (roadIndex?.isOnRoadAsphalt(x, z, 1.2 + pad)) return false;
    if (buildingIndex?.isInsideBuilding(x, z, 1.0 + pad)) return false;
    if (pierIndex?.isOnPier(x, z)) return false;
    if (waterIndex?.contains(x, z, 1.1 + pad)) return false;
    if (solidIndex?.isSolid(x, z, 0.8 + pad)) return false;
    return true;
  };

  const planterItems = [];
  const cafeItems = [];
  const playItems = [];
  const swingItems = [];

  const pushPlanter = (x, z, yaw = 0, scale = 1.0) => {
    if (!okSpot(x, z, 0.5)) return false;
    if (pathIndex?.isOnPath(x, z, 0.8)) return false;
    const y = getElevation(x, z);
    planterItems.push([x, y, z, scale, yaw]);
    if (obstacleIndex) obstacleIndex.addCircle(x, z, 1.05);
    return true;
  };

  const pushCafe = (x, z, yaw = 0, scale = 1.0) => {
    if (!okSpot(x, z, 0.7)) return false;
    if (ground && (ground.at(x, z) & 6) === 2) return false; // café tables stand on paving, not on lawns or beds
    const y = getElevation(x, z);
    cafeItems.push([x, y, z, scale, yaw]);
    if (obstacleIndex) obstacleIndex.addCircle(x, z, 1.5);
    return true;
  };

  // =========================================================================
  // 1. EMBARCADERO PLAZA — open red brick (NO Vaillancourt Fountain, removed 2026)
  //    Low perimeter Sierra-granite seat walls, planters, benches & west café edge
  // =========================================================================
  {
    const embSegments = [
      // Low granite seat-wall segments framing the west and south brick plaza edges (clear of roads/paths)
      [978, -146, 992, -152],
      [1016, -156, 1030, -150],
      [1019, -71, 1033, -64],
      [1055, -66, 1069, -74],
    ];
    for (const [ax, az, bx, bz] of embSegments) {
      const mx = (ax + bx) * 0.5;
      const mz = (az + bz) * 0.5;
      if (!okSpot(mx, mz, 0.4) || pathIndex?.isOnPath(mx, mz, 1.2)) continue;
      const len = Math.hypot(bx - ax, bz - az);
      const yaw = Math.atan2(bx - ax, bz - az);
      const my = getElevation(mx, mz);
      addSolid(new THREE.BoxGeometry(0.85, 1.05, len), 0x9c9488, mx, my + 0.12, mz, yaw);
      addSolid(new THREE.BoxGeometry(0.95, 0.14, len + 0.15), 0xb8b0a0, mx, my + 0.66, mz, yaw);
      if (obstacleIndex) {
        const steps = Math.max(2, Math.ceil(len / 3));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          obstacleIndex.addCircle(ax + (bx - ax) * t, az + (bz - az) * t, 1.1);
        }
      }
      // Flanking granite plaza benches beside seat wall ends
      addBenchSolid(ax - Math.sin(yaw) * 1.4, az - Math.cos(yaw) * 1.4, yaw + Math.PI * 0.5);
    }
    // Planters framing Embarcadero Plaza brick terrace
    for (const [px, pz] of [
      [974, -136], [982, -118], [988, -104], [1042, -144], [1062, -112],
      [1068, -96], [1082, -82], [1028, -56], [1046, -54], [1096, -68],
    ]) {
      pushPlanter(px, pz, detHash(px, pz) * Math.PI, 1.15);
    }
    // Cafe umbrellas along the west Embarcadero Center edge of the brick plaza
    for (const [cx, cz] of [
      [976, -128], [984, -110], [998, -88], [1010, -78], [1038, -76], [1052, -84],
    ]) {
      if (!pathIndex?.isOnPath(cx, cz, 1.6)) pushCafe(cx, cz, 0.6, 1.0);
    }
  }

  // =========================================================================
  // 2. SUE BIERMAN PARK — curved-path benches & maritime-themed fenced playground
  // =========================================================================
  {
    const sbPlay = groundData.areas.find((a) => a.k === 'play' && a.cx > 920 && a.cx < 980 && a.cz > -270 && a.cz < -230);
    if (sbPlay) {
      addFenceRing(sbPlay.p, 0x4c4034, 0x6e5b46, 0.92);
      // Custom nautical boat-shaped toddler play structure (nod to Sue Bierman playground)
      const bx = 942.0;
      const bz = -248.0;
      const by = getElevation(bx, bz);
      const yaw = 0.25;
      addSolid(new THREE.BoxGeometry(5.6, 1.25, 2.3), 0x3b6e8c, bx, by + 0.45, bz, yaw);
      // The hull runs along the boat's own x axis, so bow and sail follow (cos, -sin)
      const bow = new THREE.ConeGeometry(1.62, 2.2, 4);
      bow.rotateY(Math.PI / 4);
      bow.rotateZ(-Math.PI / 2);
      bow.scale(1, 0.55, 1);
      addSolid(bow, 0xc95a42, bx + Math.cos(yaw) * 3.9, by + 0.45, bz - Math.sin(yaw) * 3.9, yaw);
      addSolid(new THREE.BoxGeometry(5.8, 0.16, 2.5), 0xd8c39e, bx, by + 1.08, bz, yaw);
      addSolid(new THREE.CylinderGeometry(0.10, 0.12, 3.6, 6), 0x5c4632, bx, by + 2.4, bz, yaw);
      addSolid(new THREE.BoxGeometry(1.7, 1.8, 0.08), 0xf4ede0, bx + Math.cos(yaw) * 0.98, by + 2.8, bz - Math.sin(yaw) * 0.98, yaw);
      if (obstacleIndex) obstacleIndex.addCircle(bx, bz, 4.8);
      // Extra benches along mapped playground perimeter
      addBenchSolid(936, -238.2, 0.05);
      addBenchSolid(950, -237.8, -0.05);
    }
    // Benches along Sue Bierman's mapped curved paths (facing path center)
    let sbBenches = 0;
    for (const l of groundData.lines) {
      if ((l.k !== 'footway' && l.k !== 'path') || l.p.length < 4) continue;
      for (let i = 1; i < l.p.length - 1 && sbBenches < 10; i += 2) {
        const [px, pz] = l.p[i];
        if (px < 880 || px > 1015 || pz < -250 || pz > -165) continue;
        const [ax, az] = l.p[i - 1];
        const [bx, bz] = l.p[i + 1];
        const len = Math.hypot(bx - ax, bz - az) || 1;
        const nx = -(bz - az) / len;
        const nz = (bx - ax) / len;
        const ox = px + nx * 2.6;
        const oz = pz + nz * 2.6;
        if (!okSpot(ox, oz, 0.5) || pathIndex?.isOnPath(ox, oz, 1.3)) continue;
        addBenchSolid(ox, oz, Math.atan2(px - ox, pz - oz));
        sbBenches++;
      }
    }
  }

  // =========================================================================
  // 3. WASHINGTON SQUARE — Ben Franklin Statue (1879 Cogswell), Marini Plaza Fountain,
  //    west playground fence + pieces, North Beach plaza planters & café umbrellas
  // =========================================================================
  {
    // Ben Franklin Statue & Cogswell temperance pedestal in central oval lawn
    const fx = _benFranklin.x;
    const fz = _benFranklin.z;
    const fy = getElevation(fx, fz);
    if (fy > 1.0 && okSpot(fx, fz, 0.2)) {
      addSolid(new THREE.CylinderGeometry(2.6, 3.0, 1.2, 8), 0xc7c0b3, fx, fy + 0.1, fz);
      addSolid(new THREE.CylinderGeometry(1.75, 2.0, 0.9, 8), 0xd8d1c5, fx, fy + 0.95, fz);
      addSolid(new THREE.BoxGeometry(1.35, 2.55, 1.35), 0xd2cbc0, fx, fy + 2.55, fz, 0.2);
      addSolid(new THREE.BoxGeometry(1.65, 0.28, 1.65), 0xe2dcd0, fx, fy + 3.88, fz, 0.2);
      // Standing bronze Ben Franklin figure (~2.0 m above pedestal)
      addSolid(new THREE.CylinderGeometry(0.32, 0.42, 1.25, 7), 0x3b493f, fx, fy + 4.62, fz, 0.2);
      addSolid(new THREE.CylinderGeometry(0.36, 0.30, 0.72, 7), 0x3b493f, fx, fy + 5.25, fz, 0.2);
      addSolid(new THREE.SphereGeometry(0.24, 7, 6), 0x435247, fx, fy + 5.82, fz);
      // Small scroll/arm gesture
      addSolid(new THREE.BoxGeometry(0.16, 0.48, 0.22), 0x3b493f, fx + 0.34, fy + 5.25, fz + 0.16, 0.4, 0.35);
      if (obstacleIndex) obstacleIndex.addCircle(fx, fz, 3.2);
    }

    // Marini Plaza Fountain inside the mapped SW corner water polygon (-346.0, -704.5)
    const mx = -346.0;
    const mz = -704.5;
    const my = getElevation(mx, mz);
    if (my > 1.0) {
      addSolid(new THREE.CylinderGeometry(0.75, 1.15, 2.2, 8), 0xc9c2b6, mx, my + 0.9, mz);
      addSolid(new THREE.CylinderGeometry(1.65, 0.65, 0.42, 10), 0xd8d2c6, mx, my + 1.85, mz);
      addSolid(new THREE.CylinderGeometry(0.38, 0.50, 1.1, 8), 0xc9c2b6, mx, my + 2.45, mz);
      addSolid(new THREE.SphereGeometry(0.42, 7, 5), 0x9ac6d6, mx, my + 3.05, mz);
      if (obstacleIndex) obstacleIndex.addCircle(mx, mz, 4.2);
    }

    // West playground fence
    const wsPlay = groundData.areas.find((a) => a.k === 'play' && a.cx > -365 && a.cx < -335 && a.cz > -780 && a.cz < -750);
    if (wsPlay) addFenceRing(wsPlay.p, 0x383e42, 0x4b5358, 1.0);

    // Planters & café sets along Marini Plaza / Columbus Ave perimeter
    for (const [px, pz] of [
      [-337, -714], [-352, -715], [-334, -702], [-276, -720], [-294, -720], [-308, -718],
    ]) {
      pushPlanter(px, pz, 0.6, 1.0);
    }
    for (const [cx, cz] of [
      [-341, -718], [-333, -710], [-256, -724], [-248, -736],
    ]) {
      if (!pathIndex?.isOnPath(cx, cz, 1.6)) pushCafe(cx, cz, 0.78, 1.0);
    }
  }

  // =========================================================================
  // 4. YERBA BUENA GARDENS — MLK Memorial Waterfall + East Garden terrace + playgrounds
  // =========================================================================
  {
    // Curved dark Sierra-granite waterfall wall along the SE arc of mapped 271 m² pool,
    // strictly NW of bldg #2451 and clear of kiosk bldg #2505 at (384, 1072).
    const arc = [
      [424.5, 1039.0],
      [418.0, 1050.0],
      [409.5, 1061.5],
      [399.5, 1070.5],
      [390.5, 1076.5],
    ];
    for (let i = 0; i < arc.length - 1; i++) {
      const [ax, az] = arc[i];
      const [bx, bz] = arc[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const yaw = Math.atan2(bx - ax, bz - az);
      // Outward normal facing NW towards the reflecting pool
      const nx = -((bz - az) / len);
      const nz = (bx - ax) / len;
      const mx = (ax + bx) * 0.5;
      const mz = (az + bz) * 0.5;
      const base = Math.min(getElevation(ax, az), getElevation(bx, bz));
      const wallH = 5.4;
      // Stepped Sierra-granite wall (grounded -1.2 m)
      addSolid(new THREE.BoxGeometry(2.2, wallH + 1.2, len + 0.6), 0x5b5a56, mx, base + (wallH - 1.2) * 0.5, mz, yaw, 0, 0, 0.78, 1.04);
      // Projecting dark granite cliff piers dividing the cascade into realistic sheets
      addSolid(new THREE.BoxGeometry(2.85, wallH + 0.8, 0.95), 0x4e4d4a, ax + nx * 0.25, base + (wallH - 0.8) * 0.5, az + nz * 0.25, yaw, 0, 0, 0.78, 1.02);
      // Granite overhang lip & capstone
      addSolid(new THREE.BoxGeometry(2.9, 0.55, len + 0.9), 0x74726d, mx + nx * 0.35, base + wallH + 0.15, mz + nz * 0.35, yaw);
      // Stepped rocky splash ledge along the base of the cascade
      addSolid(new THREE.BoxGeometry(1.4, 0.85, len + 0.3), 0x676661, mx + nx * 1.35, base + 0.22, mz + nz * 1.35, yaw);
      // Walk-behind frosted glass memorial alcove band on the SE back face
      addSolid(new THREE.BoxGeometry(0.18, 2.6, len * 0.78), 0x9abed0, mx - nx * 1.12, base + 1.9, mz - nz * 1.12, yaw, 0, 0, 0.92, 1.06);
      // Falling water: many uneven white strands over the dark granite, which shows between them
      const strands = Math.round(len / 0.42);
      for (let k = 0; k < strands; k++) {
        const f = 0.05 + 0.9 * ((k + 0.5 + 0.6 * (detHash(i * 31 + k, 5) - 0.5)) / strands);
        const top = wallH - 0.1 - 0.35 * detHash(i * 31 + k, 6);
        const bottom = 0.45 + (detHash(i * 31 + k, 7) > 0.7 ? 1.4 * detHash(i * 31 + k, 8) : 0);
        const out = 1.2 + 0.12 * detHash(i * 31 + k, 9);
        addSolid(
          new THREE.BoxGeometry(0.1, top - bottom, 0.1 + 0.26 * detHash(i * 31 + k, 3)),
          detHash(i * 31 + k, 4) > 0.45 ? 0xe4f0f4 : 0xb9d3dc,
          ax + (bx - ax) * f + nx * out, base + (top + bottom) * 0.5, az + (bz - az) * f + nz * out,
          yaw, 0, 0, 1.0, 0.88
        );
      }
      addSolid(new THREE.BoxGeometry(0.95, 0.24, len * 0.92), 0xe3f1f6, mx + nx * 1.72, base + 0.42, mz + nz * 1.72, yaw, 0, 0, 0.95, 1.02);
      if (obstacleIndex) obstacleIndex.addCircle(mx, mz, len * 0.52);
    }

    // East Garden stepped stone terrace ledges beside the mapped 346.6 m² pool (460.0, 952.2)
    for (const [tx, tz, l, yaw] of [
      [441.0, 950.0, 14.0, -0.78],
      [438.5, 952.5, 16.0, -0.78],
      [447.0, 964.0, 9.0, 0.78],
    ]) {
      const ty = getElevation(tx, tz);
      addSolid(new THREE.BoxGeometry(2.1, 0.85, l), 0xcac3b5, tx, ty + 0.12, tz, yaw);
    }
    // Yerba Buena terrace planters & café umbrellas
    for (const [px, pz] of [
      [434, 944], [430, 956], [442, 970], [492, 1170], [500, 1152], [472, 1188],
      [464, 1200], [362, 1044], [350, 1062], [374, 1028],
    ]) {
      pushPlanter(px, pz, 0.78, 1.1);
    }
    for (const [cx, cz] of [
      [432, 949], [436, 962], [486, 1182], [478, 1192], [358, 1052], [366, 1038], [526, 1208], [536, 1200],
    ]) {
      if (!pathIndex?.isOnPath(cx, cz, 1.4)) pushCafe(cx, cz, 0.78, 1.0);
    }
    // Low perimeter fences on both Children's Garden playgrounds
    for (const a of groundData.areas) {
      if (a.k === 'play' && a.cx > 495 && a.cx < 560 && a.cz > 1165 && a.cz < 1205) {
        addFenceRing(a.p, 0x5c4738, 0x7e644c, 0.90);
      }
    }
  }

  // =========================================================================
  // 5. LEVI'S PLAZA — Lawrence Halprin Hard Park carnelian granite fountain
  //    + Soft Park meandering Sierra stream, boulders, footbridge & seat wall
  // =========================================================================
  {
    // Hard Park (west of Battery St, centered at 403, -924)
    const hx = 403.0;
    const hz = -924.0;
    const hy = getElevation(hx, hz);
    if (hy > 1.0) {
      // Multi-level stepped Sierra granite basin (~14 m × 11 m, grounded -0.8 m)
      addSolid(new THREE.CylinderGeometry(7.2, 7.6, 1.25, 8), 0xaba39a, hx, hy - 0.10, hz, 0.35);
      addWaterPoly(
        Array.from({ length: 8 }, (_, i) => {
          const ang = (i / 8) * Math.PI * 2 + 0.35;
          return [hx + Math.cos(ang) * 6.3, hz + Math.sin(ang) * 6.3];
        }),
        hy + 0.56
      );
      // Inner stepped granite terrace ledge + upper carnelian pool
      addSolid(new THREE.CylinderGeometry(3.8, 4.3, 1.05, 7), 0x998e86, hx + 0.5, hy + 0.42, hz - 0.4, 0.1);
      addWaterPoly(
        Array.from({ length: 7 }, (_, i) => {
          const ang = (i / 7) * Math.PI * 2 + 0.1;
          return [hx + 0.5 + Math.cos(ang) * 3.1, hz - 0.4 + Math.sin(ang) * 3.1];
        }),
        hy + 0.98
      );
      // Central rough-hewn pink carnelian granite monolith (~3.6 m tall)
      const mono = new THREE.DodecahedronGeometry(1.55, 0);
      mono.scale(1.05, 2.15, 0.90);
      addSolid(mono, 0xa8766c, hx + 0.4, hy + 1.85, hz - 0.3, 0.6, 0.12, -0.08, 0.80, 1.06);
      // Surrounding angular carnelian granite boulder blocks
      for (const [ox, oz, sx, sy, sz, ry, col] of [
        [-3.2, -1.6, 1.6, 1.25, 1.2, 0.4, 0x9d7066],
        [3.4, 1.8, 1.4, 1.05, 1.5, 1.1, 0x9b928a],
        [-1.8, 3.3, 1.5, 0.95, 1.1, 2.0, 0x8d857e],
        [2.6, -3.1, 1.3, 1.35, 1.1, 0.8, 0xa4746b],
        [-4.5, 1.0, 1.2, 0.85, 1.0, 1.6, 0x908780],
      ]) {
        const b = new THREE.DodecahedronGeometry(1.0, 0);
        b.scale(sx, sy, sz);
        addSolid(b, col, hx + ox, hy + 0.55 + sy * 0.3, hz + oz, ry, 0.1, 0.08, 0.80, 1.04);
      }
      if (obstacleIndex) obstacleIndex.addCircle(hx, hz, 8.0);
    }
    // Hard Park perimeter planters & café umbrellas
    for (const [px, pz] of [
      [386, -938], [388, -906], [420, -938], [418, -906], [394, -894], [414, -952],
    ]) {
      pushPlanter(px, pz, 0.15, 1.15);
    }
    for (const [cx, cz] of [
      [389, -928], [390, -914], [417, -928], [416, -914], [404, -944],
    ]) {
      if (!pathIndex?.isOnPath(cx, cz, 1.4)) pushCafe(cx, cz, 0.15, 1.0);
    }

    // Soft Park meandering Sierra stream (east of Battery St, clear of footways around x=475..520)
    const streamPts = [
      [455.0, -960.0],
      [458.5, -948.0],
      [464.5, -935.0],
      [466.5, -921.0],
      [462.5, -908.0],
      [459.0, -900.0],
    ];
    for (let i = 0; i < streamPts.length - 1; i++) {
      const [ax, az] = streamPts[i];
      const [bx, bz] = streamPts[i + 1];
      const len = Math.hypot(bx - ax, bz - az) || 1;
      const nx = -(bz - az) / len;
      const nz = (bx - ax) / len;
      const hw = i === 0 || i === streamPts.length - 2 ? 1.9 : 1.45;
      const ya = getElevation(ax, az) + 0.50;
      const yb = getElevation(bx, bz) + 0.50;
      addWaterQuad(
        ax - nx * hw, ya, az - nz * hw,
        ax + nx * hw, ya, az + nz * hw,
        bx + nx * hw, yb, bz + nz * hw,
        bx - nx * hw, yb, bz - nz * hw
      );
      // Low cobblestone bank rims on both sides
      const yaw = Math.atan2(bx - ax, bz - az);
      const my = (ya + yb) * 0.5 - 0.12;
      for (const side of [-1, 1]) {
        const cx = (ax + bx) * 0.5 + nx * (hw + 0.32) * side;
        const cz = (az + bz) * 0.5 + nz * (hw + 0.32) * side;
        addSolid(new THREE.BoxGeometry(0.68, 0.56, len + 0.3), 0x9b948b, cx, my, cz, yaw);
      }
      if (obstacleIndex) obstacleIndex.addCircle((ax + bx) * 0.5, (az + bz) * 0.5, hw + 0.6);
    }
    // Sierra granite boulder cascade at north head & bends of Soft Park stream
    for (const [bx, bz, sx, sy, sz, col] of [
      [454.0, -962.0, 1.9, 1.5, 1.4, 0x8e8880],
      [457.5, -960.8, 1.3, 1.1, 1.1, 0xa19990],
      [452.5, -958.0, 1.1, 0.9, 1.2, 0x857f78],
      [461.8, -943.5, 1.2, 0.8, 0.9, 0x968f86],
      [468.5, -928.0, 1.3, 0.9, 1.1, 0x8c867e],
      [459.2, -901.5, 1.2, 0.75, 1.0, 0x999288],
      [458.0, -898.5, 1.3, 0.85, 1.1, 0x8c867e],
    ]) {
      const b = new THREE.DodecahedronGeometry(1.0, 0);
      b.scale(sx, sy, sz);
      addSolid(b, col, bx, getElevation(bx, bz) + sy * 0.4, bz, detHash(bx, bz) * Math.PI, 0.08, 0.05);
      if (obstacleIndex) obstacleIndex.addCircle(bx, bz, Math.max(sx, sz) + 0.3);
    }
    // Low timber/stone footbridge crossing the Soft Park stream at (465, -922)
    {
      const fy = getElevation(465.5, -922.0);
      const yaw = 1.45;
      addSolid(new THREE.BoxGeometry(2.2, 0.24, 5.2), 0x8f6642, 465.5, fy + 0.72, -922.0, yaw);
      for (const s of [-1.0, 1.0]) {
        addSolid(new THREE.BoxGeometry(0.14, 0.78, 5.2), 0x624630, 465.5 + Math.cos(yaw) * s, fy + 1.12, -922.0 - Math.sin(yaw) * s, yaw);
      }
    }
    // Low curved concrete seating wall separating Soft Park lawn from Battery St
    for (let z = -958; z <= -892; z += 11) {
      const x = 442.5 + Math.sin((z + 925) * 0.04) * 1.4;
      if (okSpot(x, z, 0.4) && !pathIndex?.isOnPath(x, z, 1.5)) {
        addSolid(new THREE.BoxGeometry(0.75, 0.95, 9.2), 0xb8b2a7, x, getElevation(x, z) + 0.14, z, 0.04);
      }
    }
  }

  // =========================================================================
  // 6. FORT MASON'S GREAT MEADOW — open grassy meadow + bay-facing overlook benches & bollards
  // =========================================================================
  {
    const overlookBenches = [
      [-1756, -1422, 0.35], [-1742, -1426, 0.20], [-1728, -1423, 0.15],
      [-1710, -1420, -0.10], [-1695, -1410, -0.25], [-1682, -1392, -0.40],
      [-1752, -1394, 0.10], [-1736, -1374, 0.05], [-1718, -1356, -0.20],
      [-1698, -1344, -0.35],
    ];
    for (const [bx, bz, yaw] of overlookBenches) {
      if (inBox(bx, bz, 6) && getElevation(bx, bz) >= 4.0 && okSpot(bx, bz, 0.3)) {
        // Face north toward the bay (yaw ~ Math.PI)
        addBenchSolid(bx, bz, Math.PI + yaw, 0x8a6140, 0x353b3e);
      }
    }
    // Low weathered timber trail-edge bollards along bluff overlook path
    for (let i = 0; i < 16; i++) {
      const t = i / 15;
      const bx = -1762 + t * 82;
      const bz = -1428 + Math.sin(t * Math.PI) * 18;
      if (!inBox(bx, bz, 6) || getElevation(bx, bz) < 4.5 || !okSpot(bx, bz, 0.2)) continue;
      if (pathIndex?.isOnPath(bx, bz, 0.4)) continue;
      addSolid(new THREE.CylinderGeometry(0.11, 0.13, 1.05, 5), 0x6b523c, bx, getElevation(bx, bz) + 0.25, bz);
    }
  }

  // =========================================================================
  // 7. CITY-WIDE SIDEWALK LIFE — Court lines & nets, planters, cafés, playgrounds
  // =========================================================================

  // 7a. Court lines & tennis nets on mapped sports pitches (merged into PlacesSolid = 0 extra calls!)
  let courtCount = 0;
  for (const a of groundData.areas) {
    if (a.k !== 'pitch' || a.area < 140 || a.area > 900 || a.p.length < 4 || a.p.length > 6) continue;
    if (!inBox(a.cx, a.cz, 6)) continue;
    const ce = getElevation(a.cx, a.cz);
    if (ce < 1.2) continue;
    if (buildingIndex?.isInsideBuilding(a.cx, a.cz, 0)) continue;
    if (roadIndex?.isOnRoadAsphalt(a.cx, a.cz, 0)) continue;

    // Principal axis from longest polygon edge
    let bestLen = 0;
    let ux = 1;
    let uz = 0;
    for (let i = 0; i < a.p.length; i++) {
      const [ax, az] = a.p[i];
      const [bx, bz] = a.p[(i + 1) % a.p.length];
      const L = Math.hypot(bx - ax, bz - az);
      if (L > bestLen) { bestLen = L; ux = (bx - ax) / L; uz = (bz - az) / L; }
    }
    if (bestLen < 12) continue;
    const nx = -uz;
    const nz = ux;
    let minU = Infinity; let maxU = -Infinity; let minV = Infinity; let maxV = -Infinity;
    for (const [px, pz] of a.p) {
      const du = (px - a.cx) * ux + (pz - a.cz) * uz;
      const dv = (px - a.cx) * nx + (pz - a.cz) * nz;
      if (du < minU) minU = du;
      if (du > maxU) maxU = du;
      if (dv < minV) minV = dv;
      if (dv > maxV) maxV = dv;
    }
    const lenU = maxU - minU;
    const lenV = maxV - minV;
    if (lenU < 10 || lenV < 6) continue;
    // Shrink slightly inside mapped pitch boundary
    const halfU = lenU * 0.42;
    const halfV = lenV * 0.40;
    const midU = (minU + maxU) * 0.5;
    const midV = (minV + maxV) * 0.5;
    const cX = a.cx + ux * midU + nx * midV;
    const cZ = a.cz + uz * midU + nz * midV;
    const yaw = Math.atan2(ux, uz);
    const y = ce + 0.30;
    const addLine = (lu, lv, w, h, len, hex = 0xf2f0e8) => {
      const lx = cX + ux * lu + nx * lv;
      const lz = cZ + uz * lu + nz * lv;
      addSolid(new THREE.BoxGeometry(w, h, len), hex, lx, getElevation(lx, lz) + 0.30, lz, yaw);
    };
    const lw = 0.16;
    const lh = 0.06;
    // Boundary rectangle + center dividing line
    addLine(0, -halfV, lw, lh, halfU * 2);
    addLine(0, halfV, lw, lh, halfU * 2);
    addLine(-halfU, 0, halfV * 2, lh, lw);
    addLine(halfU, 0, halfV * 2, lh, lw);
    addLine(0, 0, halfV * 2, lh, lw);

    const aspect = halfU / halfV;
    if (aspect >= 1.35 && aspect <= 2.6 && halfU >= 9.0) {
      // Tennis service lines + center line + subtle net & posts
      const svc = halfU * 0.52;
      addLine(-svc, 0, halfV * 1.56, lh, lw);
      addLine(svc, 0, halfV * 1.56, lh, lw);
      addLine(0, 0, lw, lh, svc * 2);
      // Net & posts
      const netY = y + 0.48;
      addSolid(new THREE.BoxGeometry(halfV * 2.08, 0.72, 0.08), 0x3b4248, cX, netY, cZ, yaw);
      addSolid(new THREE.BoxGeometry(halfV * 2.10, 0.10, 0.10), 0xebe8e0, cX, netY + 0.38, cZ, yaw);
      for (const s of [-1, 1]) {
        const px = cX + nx * (halfV * 1.06 * s);
        const pz = cZ + nz * (halfV * 1.06 * s);
        addSolid(new THREE.CylinderGeometry(0.08, 0.09, 1.15, 5), 0x262c30, px, getElevation(px, pz) + 0.65, pz);
      }
    }
    courtCount++;
  }

  // 7b. Sidewalk planters along edges of other mapped named plazas
  for (const a of groundData.areas) {
    if ((a.k !== 'plaza' && a.k !== 'park') || !a.n) continue;
    if (!/United Nations Plaza|Hallidie Plaza|Portsmouth Square|Justin Herman|Mechanics/i.test(a.n)) continue;
    for (let i = 0; i < a.p.length; i += Math.max(1, Math.floor(a.p.length / 8))) {
      const [px, pz] = a.p[i];
      const d = Math.hypot(a.cx - px, a.cz - pz) || 1;
      const sx = px + ((a.cx - px) / d) * 2.6;
      const sz = pz + ((a.cz - pz) / d) * 2.6;
      if (isClearForPlanting ? isClearForPlanting(sx, sz, 0.7) : okSpot(sx, sz, 0.7)) {
        if (!planterItems.some((p) => Math.hypot(p[0] - sx, p[2] - sz) < 7)) {
          pushPlanter(sx, sz, Math.atan2(a.cx - sx, a.cz - sz), 1.05);
        }
      }
    }
  }

  // 7c. Café sets: replace street_details.js's 3-call Columbus Ave & Union Square umbrellas + UN Plaza
  for (let i = 0; i < cafeSpots.length; i++) {
    const u = cafeSpots[i];
    pushCafe(u.x, u.z, detHash(i, 71) * Math.PI, 1.0);
  }
  for (const [cx, cz] of [[-585, 1545], [-602, 1538], [-620, 1532]]) {
    if (!pathIndex?.isOnPath(cx, cz, 1.8)) pushCafe(cx, cz, 0.5, 1.0);
  }

  // 7d. Mapped playgrounds across the city (1 play structure + 1 swing set per polygon >= 80 m²)
  for (const a of groundData.areas) {
    if (a.k !== 'play' || a.area < 80 || !inBox(a.cx, a.cz, 6)) continue;
    const ce = getElevation(a.cx, a.cz);
    if (ce < 1.2) continue;
    if (buildingIndex?.isInsideBuilding(a.cx, a.cz, 0.5)) continue;
    if (roadIndex?.isOnRoadAsphalt(a.cx, a.cz, 1.0)) continue;
    // Place Sue Bierman's custom boat at (942, -248), so offset instanced pieces nicely
    const isSB = a.cx > 925 && a.cx < 975 && a.cz > -265 && a.cz < -235;
    const p1x = isSB ? 953.5 : a.cx + 1.8;
    const p1z = isSB ? -250.5 : a.cz;
    if (pointInPoly(p1x, p1z, a.p) && okSpot(p1x, p1z, 0.5)) {
      playItems.push([p1x, getElevation(p1x, p1z), p1z, isSB ? 0.95 : 1.0, detHash(a.cx, a.cz) * Math.PI * 2]);
      if (obstacleIndex) obstacleIndex.addCircle(p1x, p1z, 2.8);
    }
    const p2x = isSB ? 964.0 : a.cx - 3.6;
    const p2z = isSB ? -251.5 : a.cz + 1.2;
    if (pointInPoly(p2x, p2z, a.p) && okSpot(p2x, p2z, 0.5)) {
      swingItems.push([p2x, getElevation(p2x, p2z), p2z, 0.95, detHash(a.cz, a.cx) * Math.PI * 2]);
      if (obstacleIndex) obstacleIndex.addCircle(p2x, p2z, 2.6);
    }
  }

  // Merge static solids -> ONE draw call (`PlacesSolid`)
  let solidMesh = null;
  if (solidGeoms.length > 0) {
    const mergedSolid = mergeGeometries(solidGeoms, false);
    solidGeoms.forEach((g) => g.dispose());
    solidMesh = new THREE.Mesh(
      mergedSolid,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, metalness: 0.08 })
    );
    solidMesh.name = 'PlacesSolid';
    solidMesh.castShadow = true;
    solidMesh.receiveShadow = true;
    group.add(solidMesh);
  }

  // Merge all mapped water basins + MLK waterfall curtain + Levi's water -> ONE draw call (`ParkWaterBasins`)
  let waterMesh = null;
  if (waterGeoms.length > 0) {
    const mergedWater = mergeGeometries(waterGeoms, false);
    waterGeoms.forEach((g) => g.dispose());
    // Name contains "Water" so weather.js keeps snow off water surfaces
    waterMesh = new THREE.Mesh(
      mergedWater,
      new THREE.MeshStandardMaterial({ color: 0x2c7890, roughness: 0.14, metalness: 0.34, side: THREE.DoubleSide })
    );
    waterMesh.name = 'ParkWaterBasins';
    waterMesh.receiveShadow = true;
    group.add(waterMesh);
  }

  // Distance-culled instanced sidewalk-life layers (hidden > 900 m desktop / 550 m lite => 0 calls at overview!)
  const dummy = new THREE.Object3D();
  function makeCulledInst(name, geo, items, castShadow = true) {
    const n = items.length;
    if (!n) return null;
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.80, metalness: 0.08 }), n);
    mesh.name = name;
    mesh.castShadow = castShadow && !isLite;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.visible = false;
    group.add(mesh);

    const mats = new Float32Array(n * 16);
    const xz = new Float32Array(n * 2);
    const ys = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const [x, y, z, sc, yaw] = items[i];
      xz[i * 2] = x;
      xz[i * 2 + 1] = z;
      ys[i] = y;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      mats.set(dummy.matrix.elements, i * 16);
    }
    return { mesh, n, mats, xz, ys };
  }

  const layers = [
    makeCulledInst('StreetPlanters', buildPlanterGeometry(), planterItems, true),
    makeCulledInst('CafeSets', buildCafeSetGeometry(0xb84234), cafeItems, true),
    makeCulledInst('PlayStructures', buildPlayStructureGeometry(), playItems, true),
    makeCulledInst('PlaySwings', buildSwingSetGeometry(), swingItems, true),
  ].filter(Boolean);

  let lastCamX = Infinity;
  let lastCamY = Infinity;
  let lastCamZ = Infinity;
  const maxD2 = smallDist * smallDist;

  function update(camPos, force = false) {
    if (!camPos) return;
    const cx = camPos.x ?? camPos[0];
    const cy = camPos.y ?? camPos[1];
    const cz = camPos.z ?? camPos[2];
    if (!force && (cx - lastCamX) ** 2 + (cy - lastCamY) ** 2 + (cz - lastCamZ) ** 2 < 400) return;
    lastCamX = cx;
    lastCamY = cy;
    lastCamZ = cz;
    for (let s = 0; s < layers.length; s++) {
      const L = layers[s];
      if (cy > smallDist + 135) {
        if (L.mesh.visible) { L.mesh.count = 0; L.mesh.visible = false; }
        continue;
      }
      let used = 0;
      const dst = L.mesh.instanceMatrix.array;
      for (let i = 0; i < L.n; i++) {
        const dx = L.xz[i * 2] - cx;
        const dz = L.xz[i * 2 + 1] - cz;
        const dy = cy - L.ys[i];
        if (dx * dx + dz * dz + dy * dy < maxD2) {
          dst.set(L.mats.subarray(i * 16, i * 16 + 16), used * 16);
          used++;
        }
      }
      L.mesh.count = used;
      L.mesh.visible = used > 0;
      if (used > 0) L.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  update(initialCamera, true);

  return {
    group,
    counts: {
      planters: planterItems.length,
      cafes: cafeItems.length,
      courts: courtCount,
      playStructures: playItems.length,
      swings: swingItems.length,
    },
    update,
  };
}
