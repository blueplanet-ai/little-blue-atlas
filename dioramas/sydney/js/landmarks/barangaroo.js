import * as THREE from 'three';
import { WATER_LEVEL } from '../config.js';
import { mergeStatic } from '../batch.js';
import { getSandstoneTexture, applyUplightShader } from './shared.js';
import { addPedestrianObstacle } from '../pedestrians.js';

function createCrownGlassTexture() {
  const w = 128, h = 256;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const ec = document.createElement('canvas');
  ec.width = w; ec.height = h;
  const ectx = ec.getContext('2d');

  ctx.fillStyle = '#1b3854';
  ctx.fillRect(0, 0, w, h);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);

  const hash = (a, b) => {
    const v = Math.sin(a * 19.31 + b * 73.17) * 43758.5453;
    return v - Math.floor(v);
  };

  const rows = 16, cols = 8;
  const rh = h / rows, cw = w / cols;
  for (let r = 0; r < rows; r++) {
    ctx.fillStyle = '#0f2236';
    ctx.fillRect(0, r * rh, w, 3);
    for (let k = 0; k < cols; k++) {
      const rv = hash(k, r);
      ctx.fillStyle = rv > 0.72 ? '#3b6a90' : rv > 0.35 ? '#244b6d' : '#18324a';
      ctx.fillRect(k * cw + 1, r * rh + 3, cw - 2, rh - 4);
      if (rv > 0.58) {
        ectx.fillStyle = rv > 0.80 ? '#d8ecff' : '#ffd89a';
        ectx.fillRect(k * cw + 2, r * rh + 4, cw - 4, rh - 6);
      }
    }
  }
  const wrap = (cv) => {
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  return { map: wrap(c), emissiveMap: wrap(ec) };
}

/**
 * Barangaroo precinct:
 * - Barangaroo Reserve: low stepped Hawkesbury sandstone foreshore ledges tucked right along
 *   the mapped seawall edge (clear of the coastal footpath)
 * - Crown Sydney (Wilkinson Eyre, 2020): 271 m twisting 3-petal sculptural glass tower with white
 *   diagrid fins and a procedural curtain-wall window texture for crisp day & night contrast
 */
export function buildBarangaroo(getElevation) {
  const group = new THREE.Group();
  group.name = 'Barangaroo';

  // 1. Crown Sydney (271 m architectural height) at (-1055, 321)
  const cx = -1055, cz = 321;
  const gY = Math.max(2.6, getElevation(cx, cz));
  addPedestrianObstacle(cx, cz, 34);

  const glassTex = createCrownGlassTexture();
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: glassTex.map,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: glassTex.emissiveMap,
    emissiveIntensity: 0.0,
    roughness: 0.20,
    metalness: 0.58,
    envMapIntensity: 0.65,
  });
  const finMat = new THREE.MeshStandardMaterial({
    color: 0xeff2f5,
    roughness: 0.48,
    metalness: 0.24,
    emissive: new THREE.Color(0xddeaff),
    emissiveIntensity: 0.0,
  });
  const crownUplight = applyUplightShader(finMat, { height: 271, span: 65, baseBoost: 0.45, topKeep: 0.35, roofDamp: 0.1 });
  const roofCapMat = new THREE.MeshStandardMaterial({ color: 0x3a434c, roughness: 0.78, metalness: 0.22 });

  const crownGroup = new THREE.Group();
  crownGroup.position.set(cx, gY - 1.0, cz);

  // Harbourside stepped podium with glazed bands & dark terrace roof cap
  const podium = new THREE.Mesh(new THREE.BoxGeometry(58, 18, 66), finMat);
  podium.position.set(0, 9.0, 0);
  podium.castShadow = true;
  podium.receiveShadow = true;
  const podiumGlass = new THREE.Mesh(new THREE.BoxGeometry(58.6, 10.5, 66.6), glassMat);
  podiumGlass.position.set(0, 9.2, 0);
  const podiumRoof = new THREE.Mesh(new THREE.BoxGeometry(57.2, 1.0, 65.2), roofCapMat);
  podiumRoof.position.set(0, 18.2, 0);
  crownGroup.add(podium, podiumGlass, podiumRoof);

  // Sculptural twisting 3-petal geometry built in stacked tapered tiers (total height = 271 m)
  const tiers = 28;
  const maxH = 271.0;
  for (let i = 0; i < tiers; i++) {
    const f = i / tiers;
    const y0 = 16.0 + f * (maxH - 16.0);
    const th = (maxH - 16.0) / tiers + 0.18;
    const taper = f < 0.72 ? (1.0 - f * 0.22) : Math.max(0.28, (0.84 - (f - 0.72) * 1.95));
    const twist = f * 1.12; // ~64 degree helical rotation
    const petalRadius = 15.8 * taper;
    const petalOffset = 10.6 * taper;

    const tierGroup = new THREE.Group();
    tierGroup.position.y = y0 + th * 0.5;
    tierGroup.rotation.y = twist;

    for (let p = 0; p < 3; p++) {
      const a = (p / 3) * Math.PI * 2;
      const px = Math.cos(a) * petalOffset;
      const pz = Math.sin(a) * petalOffset;
      const petal = new THREE.Mesh(new THREE.CylinderGeometry(petalRadius * 0.94, petalRadius, th, 8), glassMat);
      petal.position.set(px, 0, pz);
      petal.scale.set(1.0, 1.0, 0.72);
      petal.rotation.y = -a;
      petal.castShadow = true;
      tierGroup.add(petal);

      // Signature slim white sculptural outer fin ribbon
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.85, th + 0.35, petalRadius * 1.25), finMat);
      fin.position.set(Math.cos(a) * (petalOffset + petalRadius * 0.80), 0, Math.sin(a) * (petalOffset + petalRadius * 0.80));
      fin.rotation.y = -a + 0.28;
      tierGroup.add(fin);
    }
    crownGroup.add(tierGroup);
  }
  const crownTop = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 7.2, 14, 9), finMat);
  crownTop.position.set(0, maxH - 6.0, 0);
  crownGroup.add(crownTop);

  mergeStatic(crownGroup);
  group.add(crownGroup);

  // 2. Barangaroo Reserve: low stepped Hawkesbury sandstone ledges tucked cleanly along seawall edge
  const sandstoneTex = getSandstoneTexture();
  const rockMat = new THREE.MeshStandardMaterial({ color: 0xc89f68, map: sandstoneTex, roughness: 0.92, metalness: 0.02 });
  const rockDarkMat = new THREE.MeshStandardMaterial({ color: 0xac824e, map: sandstoneTex, roughness: 0.94, metalness: 0.02 });
  const boulders = new THREE.Group();
  const shorePts = [
    [-1008, -430], [-1040, -430], [-1074, -420], [-1100, -408], [-1125, -384],
    [-1130, -352], [-1128, -314], [-1124, -274], [-1122, -234], [-1142, -206],
    [-1142, -172], [-1136, -134],
  ];
  for (let i = 0; i < shorePts.length; i++) {
    const [bx, bz] = shorePts[i];
    // Outward edge right against water (0 m) and slight low step just behind (2.8 m inland toward headland center)
    const dirX = bx < -1050 ? 1 : 0;
    const dirZ = bz < -380 ? 1 : 0;
    for (let step = 0; step < 2; step++) {
      const rx = bx + step * (dirX * 3.0 + 0.5);
      const rz = bz + step * (dirZ * 2.8);
      const h = step === 0 ? 1.85 : 1.35;
      const w = 6.8 + ((i * 7 + step * 5) % 3) * 1.1;
      const d = 5.4 + ((i * 3 + step * 4) % 3) * 0.9;
      const rock = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), (i + step) % 2 === 0 ? rockMat : rockDarkMat);
      rock.position.set(rx, WATER_LEVEL + (step === 0 ? 0.55 : 1.55), rz);
      rock.rotation.y = (i * 0.55 + step * 0.35);
      rock.receiveShadow = true;
      rock.castShadow = true;
      boulders.add(rock);
    }
  }
  mergeStatic(boulders);
  group.add(boulders);

  // 3. Central Barangaroo (between Barangaroo Reserve & Crown Sydney):
  //    - West foreshore: Harbour Park open green turf lawns & grey sandstone waterfront promenade
  //    - East lot: Fenced Central Barangaroo development site with hoarding, sheds, concrete stacks & tower crane
  //    Avoids mapped buildings b[1312..1316], b[1340..1343] (x=-1080..-1058, z=117..147), b[1484..1485], b[2974..2976]
  const centralGroup = new THREE.Group();
  const lawnMat = new THREE.MeshStandardMaterial({ color: 0x5e8d47, roughness: 0.94, metalness: 0.02 });
  const promMat = new THREE.MeshStandardMaterial({ color: 0xc0bcb3, roughness: 0.88, metalness: 0.02 });
  const padMat = new THREE.MeshStandardMaterial({ color: 0xa6a29a, roughness: 0.95, metalness: 0.03 });
  const hoardMat = new THREE.MeshStandardMaterial({ color: 0xebecee, roughness: 0.72 });
  const navyMat = new THREE.MeshStandardMaterial({ color: 0x1f3a56, roughness: 0.65 });
  const shedMat = new THREE.MeshStandardMaterial({ color: 0xdce3e8, roughness: 0.68 });
  const stackMat = new THREE.MeshStandardMaterial({ color: 0x8f8c86, roughness: 0.9 });
  const craneYellow = new THREE.MeshStandardMaterial({ color: 0xe6ad1e, roughness: 0.45, metalness: 0.35 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x45733b, roughness: 0.9 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6f553b, roughness: 0.92 });

  const layPad = (x0, x1, z0, z1, thick, mat, yLift = 0.08) => {
    const cxP = (x0 + x1) * 0.5;
    const czP = (z0 + z1) * 0.5;
    const gy = Math.max(2.6, getElevation(cxP, czP));
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, thick, z1 - z0), mat);
    mesh.position.set(cxP, gy + yLift, czP);
    mesh.receiveShadow = true;
    centralGroup.add(mesh);
    return gy;
  };

  // Harbour Park lawns (split cleanly around existing buildings b[1340..1343] at z=117..147)
  layPad(-1092, -1022, 156, 274, 0.35, lawnMat, 0.08);
  layPad(-1092, -1022, 44, 108, 0.35, lawnMat, 0.08);
  // Paved sandstone waterfront promenade along western edge (walkable, no pedestrian obstacle!)
  layPad(-1103, -1092, 44, 276, 0.38, promMat, 0.10);

  // Subtle shade trees and benches in Harbour Park
  for (const [tx, tz] of [[-1078, 178], [-1044, 194], [-1074, 232], [-1038, 250], [-1074, 68], [-1040, 86]]) {
    const ty = Math.max(2.6, getElevation(tx, tz));
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.45, 3.6, 5), trunkMat);
    trunk.position.set(tx, ty + 1.8, tz);
    const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(3.4, 0), canopyMat);
    crown.position.set(tx, ty + 4.8, tz);
    crown.scale.set(1.15, 0.78, 1.15);
    crown.castShadow = true;
    centralGroup.add(trunk, crown);
  }

  // Fenced Central Barangaroo construction compound (x in [-1010, -922], z in [52, 268])
  const siteY = layPad(-1010, -922, 52, 268, 0.36, padMat, 0.08);
  addPedestrianObstacle(-966, 160, 46);

  // 2.2 m perimeter hoarding fence with navy trim band
  const fenceSides = [
    [-966, 52, 88, 0.7],
    [-966, 268, 88, 0.7],
    [-1010, 160, 0.7, 216],
    [-922, 160, 0.7, 216],
  ];
  for (const [fx, fz, fw, fd] of fenceSides) {
    const fy = Math.max(2.6, getElevation(fx, fz));
    const wall = new THREE.Mesh(new THREE.BoxGeometry(fw, 2.2, fd), hoardMat);
    wall.position.set(fx, fy + 1.1, fz);
    const band = new THREE.Mesh(new THREE.BoxGeometry(fw + 0.06, 0.45, fd + 0.06), navyMat);
    band.position.set(fx, fy + 1.95, fz);
    centralGroup.add(wall, band);
  }

  // Site office sheds (stacked 2-storey white/blue modular cabins) & precast concrete stacks
  for (const [sx, sz, rot] of [[-990, 232, 0.0], [-990, 210, 0.0], [-944, 86, 0.05]]) {
    const sy = Math.max(2.6, getElevation(sx, sz));
    const s1 = new THREE.Mesh(new THREE.BoxGeometry(11.5, 3.2, 5.2), shedMat);
    s1.position.set(sx, sy + 1.65, sz);
    s1.rotation.y = rot;
    s1.castShadow = true;
    const s2 = new THREE.Mesh(new THREE.BoxGeometry(11.5, 3.2, 5.2), navyMat);
    s2.position.set(sx, sy + 4.85, sz);
    s2.rotation.y = rot;
    centralGroup.add(s1, s2);
  }
  for (const [bx, bz] of [[-946, 224], [-964, 108], [-980, 146]]) {
    const by = Math.max(2.6, getElevation(bx, bz));
    const stack = new THREE.Mesh(new THREE.BoxGeometry(12, 2.2, 7.5), stackMat);
    stack.position.set(bx, by + 1.2, bz);
    centralGroup.add(stack);
  }

  // Yellow lattice tower crane (58 m mast + 44 m jib + counterweight) grounded inside compound
  const crX = -964, crZ = 166;
  const crY = Math.max(2.6, getElevation(crX, crZ));
  const mast = new THREE.Mesh(new THREE.BoxGeometry(2.6, 58, 2.6), craneYellow);
  mast.position.set(crX, crY + 29, crZ);
  mast.castShadow = true;
  const cab = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.0, 4.0), hoardMat);
  cab.position.set(crX + 1.2, crY + 55.5, crZ);
  const jib = new THREE.Mesh(new THREE.BoxGeometry(44, 1.8, 1.8), craneYellow);
  jib.position.set(crX + 14, crY + 58.2, crZ);
  jib.rotation.y = 0.42;
  const jibBack = new THREE.Mesh(new THREE.BoxGeometry(16, 1.6, 1.8), craneYellow);
  jibBack.position.set(crX - 10, crY + 58.2, crZ + 4.5);
  jibBack.rotation.y = 0.42;
  const counter = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.2, 2.8), stackMat);
  counter.position.set(crX - 15.5, crY + 57.6, crZ + 6.9);
  counter.rotation.y = 0.42;
  const peak = new THREE.Mesh(new THREE.ConeGeometry(1.6, 6.5, 4), craneYellow);
  peak.position.set(crX, crY + 62.2, crZ);
  centralGroup.add(mast, cab, jib, jibBack, counter, peak);
  void siteY;

  mergeStatic(centralGroup);
  group.add(centralGroup);

  const halos = [
    { position: [cx, 258, cz], radius: 38, color: 0x99ccff, strength: 0.24, pulse: 0.08 },
  ];

  let activeTheme = 'normal';
  function setAppearance(id) {
    activeTheme = id || 'normal';
    crownUplight.uUplightMode.value = id === 'vivid' ? 1 : id === 'nye' ? 2 : 0;
  }

  function update(elapsed, nightFactor) {
    crownUplight.uUplightTime.value = elapsed;
    glassMat.emissiveIntensity = nightFactor * 0.42;
    finMat.emissiveIntensity = nightFactor * (activeTheme === 'vivid' ? 0.42 : 0.08);
    void gY;
  }

  return { group, halos, update, setAppearance };
}
