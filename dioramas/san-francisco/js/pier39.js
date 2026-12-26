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
  // Subtle bow ripple right around the swimmer's chest/head
  const bow = ctx.createRadialGradient(cx, 34, 2, cx, 34, 22);
  bow.addColorStop(0, 'rgba(240, 250, 255, 0.48)');
  bow.addColorStop(0.55, 'rgba(220, 242, 255, 0.20)');
  bow.addColorStop(1, 'rgba(220, 242, 255, 0)');
  ctx.fillStyle = bow;
  ctx.beginPath();
  ctx.arc(cx, 34, 22, 0, Math.PI * 2);
  ctx.fill();

  // Feathered V-wake arms opening toward the bottom edge (astern after rotateX(-PI/2) + rotateY(PI))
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
    // Faint central turbulence trail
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
    kRoof.material.color.setHex(0x4b748f);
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
    add(new THREE.BoxGeometry(11.4, 3.2, 3.4), glassMat, x, deck + 6.2, 99.4, 0, true);
    add(new THREE.BoxGeometry(12.2, 0.35, 4.2), railWoodMat, x, deck + 4.45, 99.6, 0, true);
    add(new THREE.BoxGeometry(12.2, 0.35, 4.2), darkTimberMat, x, deck + 7.95, 99.6, 0, true);
    for (const px of [-5.6, 0, 5.6]) add(post(4.4, 0.16), darkTimberMat, x + px, deck + 2.25, 101.2);
    addSign(text, bg, '#fff7e6', 10.5, x, deck + 9.3, 101.4, 0, 36);
  }
  addSign('WIPEOUT BAR & GRILL', '#1f7f86', '#fff7e6', 7.6, -16.6, deck + 3.6, 101.6, 0, 40);
  // Bay End restaurant and a mid-pier favourite
  addSign('BUBBA GUMP SHRIMP CO.', '#a8322c', '#fff7e6', 11, -14.55, deck + 6.4, -126, Math.PI / 2, 36);
  addSign('SWISS LOUIS', '#2c5a3c', '#fff7e6', 7, -10.3, deck + 6.9, 19, Math.PI / 2, 48);

  // Bay End wrap-around restaurant decks, railings, awnings & cross-gable accents (Bubba Gump & East Pavilion)
  const pavAccentRoofMat = roofMat.clone();
  pavAccentRoofMat.color.setHex(0x66798a);
  for (const side of [-1, 1]) {
    const px = side * 20;
    const deckX = px + side * 6.8;
    // Projecting bay-side dining deck
    add(scaleUV(new THREE.BoxGeometry(3.6, 0.45, 19.6), 0.4, 2.2), deckWoodMat, deckX, deck + 0.22, -126);
    add(new THREE.BoxGeometry(0.2, 1.0, 19.6), railWoodMat, px + side * 8.5, deck + 0.9, -126);
    for (const dz of [-9.7, 9.7]) {
      add(new THREE.BoxGeometry(3.6, 1.0, 0.2), railWoodMat, deckX, deck + 0.9, -126 + dz);
    }
    // Striped awnings along both promenade and bay-view sides
    const promAwning = add(createAwningGeometry(15.2, 2.1, 0.8, 0.45), awningMats[side < 0 ? 0 : 1], px - side * 5.25, deck + 3.8, -126, side < 0 ? 0 : Math.PI, true);
    promAwning.castShadow = true;
    const bayAwning = add(createAwningGeometry(15.2, 2.4, 0.85, 0.45), awningMats[side < 0 ? 1 : 2], px + side * 5.25, deck + 3.8, -126, side < 0 ? Math.PI : 0, true);
    bayAwning.castShadow = true;
    // Cross-gable roof accent
    const cg = add(createGableRoofGeometry(6.8, 2.2, 12.2), pavAccentRoofMat, px, deck + 7.2, -126, Math.PI / 2, true);
    cg.castShadow = true;
  }

  // Twin curved stairs that start on the deck, clear the carousel base and end at its second level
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
      const top = 0.3 + f * 4.3; // above the deck
      add(new THREE.BoxGeometry(0.95, 0.2, 1.5), deckWoodMat, sin * r, deck + top - 0.1, -110 + cos * r, a, true);
      const outer = r + 0.65;
      if (k % 2 === 0) add(post(top + 0.95, 0.06), brassRailMat, sin * outer, deck + (top + 0.95) / 2, -110 + cos * outer);
      rail.push(new THREE.Vector3(sin * outer, deck + top + 0.95, -110 + cos * outer));
    }
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rail), 28, 0.07, 5), brassRailMat, 0, 0, 0);
  }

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
    x: s.side * (10.5 + s.depth / 2), y: deck + 8.8 * s.tall + 3.8 * s.pitch, z: s.z + 8.8, color: flagColors[n % 4],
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
    x: s.side * (10.5 + s.depth * 0.8), y: deck + 8.8 * s.tall + 1.2, z: s.z + dz,
  })));
  scatter(new THREE.BoxGeometry(2.6, 2.0, 2.6), shopMat, dormers.map((o) => ({ ...o, color: 0xe9e2d4 })), true);
  scatter(createGableRoofGeometry(3.2, 1.1, 3.0), roofMat, dormers.map((o) => ({ ...o, y: o.y + 1.0, ry: Math.PI / 2, color: 0x66798a })));

  // --- K-Dock: raised viewing deck behind the lower one + Sea Lion Center pavilion ---
  add(scaleUV(new THREE.BoxGeometry(6, 1.9, 40), 0.7, 4.4), deckWoodMat, -31.4, deck + 0.95, -78);
  add(new THREE.BoxGeometry(0.16, 0.14, 40), railWoodMat, -34.2, deck + 2.95, -78);
  scatter(new THREE.BoxGeometry(0.16, 1.05, 0.16), railWoodMat, Array.from({ length: 11 }, (_, k) => ({ x: -34.2, y: deck + 2.45, z: -98 + k * 4 })));
  for (const [dz, k] of [[20.4, 0], [21.1, 1], [-20.4, 0], [-21.1, 1]]) {
    add(new THREE.BoxGeometry(6, 1.2 - k * 0.55, 0.7), darkTimberMat, -31.4, deck + (0.6 - k * 0.27), -78 + dz);
  }

  // Sea Lion Center interpretive pavilion seated on the raised K-Dock deck
  {
    const slX = -30.5;
    const slZ = -66;
    const slBaseY = deck + 1.9;
    add(new THREE.BoxGeometry(5.4, 3.8, 9.5), shopMat, slX, slBaseY + 1.9, slZ, 0, true);
    const slWin = add(new THREE.BoxGeometry(0.2, 1.4, 7.6), glassMat, slX - 2.72, slBaseY + 2.1, slZ);
    slWin.castShadow = false;
    const slRoof = add(createGableRoofGeometry(6.4, 1.6, 10.4), roofMat, slX, slBaseY + 3.8, slZ, 0, true);
    slRoof.material = roofMat.clone();
    slRoof.material.color.setHex(0x3f7b8a);
    addSign('SEA LION CENTER', '#1d4f63', '#e8f7fa', 6.4, slX - 2.85, slBaseY + 3.3, slZ, -Math.PI / 2, 42);
  }

  // --- Creosote-timber wave-attenuator breakwaters enclosing East & West Marinas ---
  {
    const bwMat = paint(0x473a2f, 0.94);
    const bwSegments = [
      // East Marina outer & north walls (leaving south entrance channel open)
      { x: 166, z: -11.5, w: 2.2, l: 233 },
      { x: 100, z: -128, w: 132, l: 2.2 },
      // West Marina outer & north walls (clear of Pier 41 & K-Dock swimming loops)
      { x: -114, z: -78, w: 2.2, l: 136 },
      { x: -79, z: -146, w: 70, l: 2.2 },
    ];
    const bwPiles = [];
    for (const seg of bwSegments) {
      add(new THREE.BoxGeometry(seg.w, 2.4, seg.l), bwMat, seg.x, -0.7, seg.z, 0, true);
      if (seg.l > seg.w) {
        for (let pz = seg.z - seg.l / 2; pz <= seg.z + seg.l / 2; pz += 10) {
          bwPiles.push({ x: seg.x - 1.25, y: -0.2, z: pz });
          bwPiles.push({ x: seg.x + 1.25, y: -0.2, z: pz });
        }
      } else {
        for (let px = seg.x - seg.w / 2; px <= seg.x + seg.w / 2; px += 10) {
          bwPiles.push({ x: px, y: -0.2, z: seg.z - 1.25 });
          bwPiles.push({ x: px, y: -0.2, z: seg.z + 1.25 });
        }
      }
    }
    scatter(new THREE.CylinderGeometry(0.32, 0.36, 4.2, 5), darkTimberMat, bwPiles);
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
