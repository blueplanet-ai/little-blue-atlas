import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PIER39_DECK } from './config.js';
import { createSignTexture } from './street_details.js';

/**
 * Shapes and extra sights for Pier 39. The pier itself is put together in landmarks.js.
 * Coordinates are the pier's own: +Z is the entrance on the Embarcadero, -Z the bay end,
 * +X the East Marina and -X the West Marina with K-Dock.
 */

export const WHITE = new THREE.Color(0xffffff);

/** Multiplies a geometry's UVs, so one shared texture can tile at the same real size on every part. */
export function scaleUV(geo, u, v) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
  return geo;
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

/** Centres of the small K-Dock floats that the sea lions really use, clear of the modelled barges. */
export function kDockFloats(roadsData, p39) {
  return localPiers(roadsData, p39)
    .filter(({ n, p }) => !n && p.length === 4)
    .map(({ p }) => [(p[0][0] + p[1][0] + p[2][0] + p[3][0]) / 4, (p[0][1] + p[1][1] + p[2][1] + p[3][1]) / 4])
    .filter(([x, z]) => x > -112 && x < -58 && z > -150 && z < -103 && (x < -81 || z < -118));
}

/** Finger piers are mapped as single lines; put one boat beside most of them. */
export function layoutMarina(roadsData, p39) {
  const fingers = [];
  const boatSpots = [];
  const addBoat = (x, z, yaw) => {
    const k = boatSpots.length;
    boatSpots.push({ x, z, yaw, cruiser: k % 3 === 1, phase: k * 1.3 });
  };
  for (const { n, p } of localPiers(roadsData, p39)) {
    if (n || p.length !== 3) continue;
    const [[ax, az], , [bx, bz]] = p;
    const length = Math.hypot(bx - ax, bz - az);
    const x = (ax + bx) / 2;
    const z = (az + bz) / 2;
    if (length < 10 || x < 27 || x > 165 || z < -125 || z > 115) continue;
    const yaw = Math.atan2(bx - ax, bz - az);
    fingers.push({ x, z, yaw, length });
    if (fingers.length % 4 === 0) continue; // some slips are empty
    const along = (fingers.length % 2 ? 0.2 : -0.2) * length;
    addBoat(x + Math.cos(yaw) * 2.3 + Math.sin(yaw) * along, z - Math.sin(yaw) * 2.3 + Math.cos(yaw) * along, yaw + (fingers.length % 2 ? 0 : Math.PI));
  }
  // Main walkway of each dock, joining the middles of neighbouring fingers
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
    walkways.push({ x: (a.x + near.x) / 2, z: (a.z + near.z) / 2, yaw: Math.atan2(near.x - a.x, near.z - a.z), length: best + 1, width: 2.2 });
  }
  fingers.push(...walkways);

  // West Marina: I-Dock and the outer end of J-Dock, clear of the sea lions
  for (const x of [-52, -62, -72]) {
    addBoat(x, 9.5, 0);
    addBoat(x, -12.5, Math.PI);
  }
  for (const x of [-94, -102]) addBoat(x, -47, 0);
  return { boatSpots, fingers };
}

/** Everything around the shops: entrance, restaurants, stairs, lights, planting and viewpoints. */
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
  const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 }); // tinted per instance
  const post = (h, r = 0.12) => new THREE.CylinderGeometry(r, r * 1.15, h, 6);

  // Shop and restaurant signs, checked against Pier 39's 2026 map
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
    add(new THREE.BoxGeometry(1.0, 6.4, 1.0), darkTimberMat, side * 19, 3.4, 132, 0, true);
    add(new THREE.TorusGeometry(4.6, 0.45, 6, 20, Math.PI), railWoodMat, side * 14.2, 6.2, 132, 0, true);
    for (let k = 0; k <= 10; k++) {
      const a = (k / 10) * Math.PI;
      bulbs.push({ x: side * 14.2 + Math.cos(a) * 4.6, y: 6.2 + Math.sin(a) * 4.6, z: 132.6 });
    }
  }
  for (let k = 0; k <= 16; k++) {
    const x = -10 + (k / 16) * 20;
    bulbs.push({ x, y: 10.65, z: 132.75 }, { x, y: 7.35, z: 132.75 });
  }
  scatter(new THREE.SphereGeometry(0.2, 6, 5), lampMat, bulbs);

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
  // Flower barrels between the shops
  const barrels = [];
  for (let i = 0; i < 8; i++) {
    for (const side of [-1, 1]) {
      const z = 76.5 - i * 23;
      barrels.push({ x: side * 8.6, y: deck + 0.45, z });
      plant(side * 8.6, deck + 1.05, z, 0.5, 6);
    }
  }
  scatter(new THREE.CylinderGeometry(0.75, 0.6, 0.9, 9), darkTimberMat, barrels);
  scatter(new THREE.IcosahedronGeometry(0.36, 0), white, flowers);

  // --- Restaurants ---
  // Fog Harbor Fish House: glass dining room on Level 2 of the first pavilion, Wipeout's patio below
  const glassTex = createDiningGlassTexture();
  const glassMat = new THREE.MeshStandardMaterial({ map: glassTex.map, emissiveMap: glassTex.emissiveMap, emissive: 0xffd996, emissiveIntensity: 0, roughness: 0.2, metalness: 0.3 });
  nightMaterials.push({ mat: glassMat, max: 1.1 });
  for (const [side, text, bg] of [[-1, 'FOG HARBOR FISH HOUSE', '#1d3f5c'], [1, 'HARD ROCK CAFE', '#5b2320']]) {
    const x = side * 16.6;
    add(new THREE.BoxGeometry(11.4, 3.2, 3.4), glassMat, x, 6.4, 99.4, 0, true);
    add(new THREE.BoxGeometry(12.2, 0.35, 4.2), railWoodMat, x, 4.65, 99.6, 0, true);
    add(new THREE.BoxGeometry(12.2, 0.35, 4.2), darkTimberMat, x, 8.15, 99.6, 0, true);
    for (const px of [-5.6, 0, 5.6]) add(post(3.6, 0.16), darkTimberMat, x + px, 2.85, 101.2);
    addSign(text, bg, '#fff7e6', 10.5, x, 9.5, 101.4, 0, 36);
  }
  addSign('WIPEOUT BAR & GRILL', '#1f7f86', '#fff7e6', 7.6, -16.6, 3.6, 101.6, 0, 40);
  // Bay End restaurant and a mid-pier favourite
  addSign('BUBBA GUMP SHRIMP CO.', '#a8322c', '#fff7e6', 11, -14.55, 6.5, -126, Math.PI / 2, 36);
  addSign('SWISS LOUIS', '#2c5a3c', '#fff7e6', 7, -10.3, 7.1, 19, Math.PI / 2, 48);

  // Patio umbrellas and tables: Wipeout, the Bay End pavilions and the overlook
  const umbrellaSpots = [
    [-21, 105.5], [-17, 107], [-13, 105.5], [-19, 111], [-14.6, 111],
    [-13, -142], [13, -142], [-17, -147], [17, -147], [-20, -141.5], [20, -141.5],
  ];
  const canopyColors = [0xd8433f, 0xf7f1e2, 0x2a7fa3, 0xf0b93a];
  scatter(new THREE.ConeGeometry(1.7, 0.8, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide }),
    umbrellaSpots.map(([x, z], k) => ({ x, y: deck + 2.9, z, color: canopyColors[k % 4] })), true);
  scatter(post(2.6, 0.06), railWoodMat, umbrellaSpots.map(([x, z]) => ({ x, y: deck + 1.3, z })));
  scatter(new THREE.CylinderGeometry(0.75, 0.75, 0.12, 10), railWoodMat, umbrellaSpots.map(([x, z]) => ({ x, y: deck + 0.9, z })));
  scatter(new THREE.CylinderGeometry(0.26, 0.26, 0.55, 7), darkTimberMat, umbrellaSpots.flatMap(([x, z]) =>
    [0, 1, 2, 3].map((k) => ({ x: x + Math.cos(k * 1.571) * 1.15, y: deck + 0.28, z: z + Math.sin(k * 1.571) * 1.15 }))));

  // --- Stairs from the promenade up to the balconies; the first on the east side are the Musical Stairs ---
  const treads = [];
  const musicalTreads = [];
  const STEPS = 12;
  const landingY = 4.72;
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
    if (musical) addSign('MUSICAL STAIRS', '#23262b', '#ffffff', 2.9, x, 6.3, top - 2.3, 0, 52);
  }
  const treadGeo = new THREE.BoxGeometry(2.5, 0.18, 0.62);
  scatter(treadGeo, deckWoodMat, treads);
  scatter(treadGeo, cream, musicalTreads);
  // Black keys: two steps, a gap, then three, like an octave on a piano
  scatter(new THREE.BoxGeometry(1.5, 0.2, 0.36), black, musicalTreads
    .filter((_, k) => [0, 1, 3, 4, 5, 7, 8, 10].includes(k))
    .map((o) => ({ x: o.x + 0.52, y: o.y + 0.02, z: o.z - 0.3 })));

  // --- Bistro lights zigzagging over the promenade ---
  const stringBulbs = [];
  const wireMat = paint(0x3a3f44);
  for (let k = 0; k < 14; k++) {
    const z0 = 92 - k * 12.6;
    const dir = k % 2 ? -1 : 1;
    const pts = [];
    for (let j = 0; j <= 10; j++) {
      const u = j / 10;
      const at = new THREE.Vector3(dir * (-9.6 + u * 19.2), 8.35 - Math.sin(u * Math.PI) * 1.2, z0 - u * 12.6);
      pts.push(at);
      if (j < 10) stringBulbs.push({ x: at.x, y: at.y - 0.14, z: at.z });
    }
    p39.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.035, 3), wireMat));
  }
  scatter(new THREE.SphereGeometry(0.17, 5, 4), lampMat, stringBulbs);

  // --- Roofline flags ---
  const flagColors = [0x2d7ab8, 0xe8483c, 0xf2c238, 0x48a862];
  const flagSpots = shops.map((s, n) => ({
    x: s.side * (10.5 + s.depth / 2), y: 8.8 * s.tall + 3.8 * s.pitch, z: s.z + 8.8, color: flagColors[n % 4],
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

  // --- Dormers on the marina side of the pavilions without a cross gable ---
  const dormers = shops.filter((s) => !s.crossGable).flatMap((s) => [-5, 5].map((dz) => ({
    x: s.side * (10.5 + s.depth * 0.8), y: 8.8 * s.tall + 1.2, z: s.z + dz,
  })));
  scatter(new THREE.BoxGeometry(2.6, 2.0, 2.6), shopMat, dormers.map((o) => ({ ...o, color: 0xe9e2d4 })), true);
  scatter(createGableRoofGeometry(3.2, 1.1, 3.0), roofMat, dormers.map((o) => ({ ...o, y: o.y + 1.0, ry: Math.PI / 2, color: 0x66798a })));

  // --- K-Dock: raised viewing deck behind the lower one ---
  add(scaleUV(new THREE.BoxGeometry(6, 1.3, 40), 0.7, 4.4), deckWoodMat, -31.4, 1.4, -78);
  add(new THREE.BoxGeometry(0.16, 0.14, 40), railWoodMat, -34.2, 3.1, -78);
  scatter(new THREE.BoxGeometry(0.16, 1.05, 0.16), railWoodMat, Array.from({ length: 11 }, (_, k) => ({ x: -34.2, y: 2.55, z: -98 + k * 4 })));
  for (const [dz, k] of [[20.4, 0], [21.1, 1], [-20.4, 0], [-21.1, 1]]) {
    add(new THREE.BoxGeometry(6, 0.9 - k * 0.45, 0.7), darkTimberMat, -31.4, 1.2 - k * 0.22, -78 + dz);
  }

  // --- Alcatraz overlook: telescopes along the rail and pergolas over the outer benches ---
  const scopes = [0.2, 0.35, 0.5, 0.65, 0.8].map((u) => ({ x: Math.cos(u * Math.PI) * 25.6, z: -152 - Math.sin(u * Math.PI) * 25.6, a: u * Math.PI }));
  scatter(post(1.3, 0.1), paint(0x3d6b82, 0.45), scopes.map(({ x, z }) => ({ x, y: deck + 0.65, z })));
  scatter(new THREE.CylinderGeometry(0.24, 0.17, 0.95, 8).rotateX(Math.PI / 2), paint(0x3d6b82, 0.45), scopes.map(({ x, z, a }) => ({ x, y: deck + 1.45, z, ry: Math.PI / 2 + a })));
  for (const x of [-12, 12]) {
    for (const [px, pz] of [[-2.8, -1.7], [2.8, -1.7], [-2.8, 1.7], [2.8, 1.7]]) {
      add(new THREE.BoxGeometry(0.26, 3, 0.26), darkTimberMat, x + px, deck + 1.5, -162 + pz, 0, true);
    }
    for (const pz of [-1.7, 1.7]) add(new THREE.BoxGeometry(6.6, 0.24, 0.24), darkTimberMat, x, deck + 3.1, -162 + pz);
    for (let k = 0; k < 9; k++) add(new THREE.BoxGeometry(0.16, 0.2, 4.4), darkTimberMat, x - 3 + k * 0.75, deck + 3.3, -162, 0, true);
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
