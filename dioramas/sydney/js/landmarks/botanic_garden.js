import * as THREE from 'three';
import { WATER_LEVEL, latLonToXZ } from '../config.js';
import { mergeStatic } from '../batch.js';
import { getSandstoneTexture, applyUplightShader } from './shared.js';
import { addPedestrianObstacle } from '../pedestrians.js';

// Exact 30-vertex OSM footprint of Government House (b[308] in buildings.json)
const GOV_HOUSE_RING = [
  [250.0, 62.7], [259.0, 105.6], [249.6, 107.6], [249.9, 109.6], [242.1, 111.3],
  [241.5, 108.4], [234.0, 110.0], [232.2, 101.7], [238.5, 100.3], [239.7, 99.0],
  [236.8, 84.8], [235.4, 83.6], [228.2, 85.2], [226.4, 76.5], [229.2, 75.9],
  [227.8, 69.8], [225.0, 70.4], [222.5, 54.9], [201.1, 59.5], [199.7, 53.0],
  [209.0, 51.1], [206.2, 38.0], [212.3, 36.7], [213.3, 41.3], [219.2, 40.0],
  [217.8, 33.0], [228.3, 30.8], [234.2, 58.6], [231.7, 59.1], [233.3, 66.3],
];
// Central clock/flag tower (b[309]) & west colonnaded porte-cochère wing (b[2292])
const GOV_TOWER_RING = [[230.2, 75.5], [229.1, 69.7], [234.8, 68.6], [235.9, 74.4]];
const GOV_PORTE_RING = [
  [183.4, 86.4], [185.1, 86.1], [184.6, 83.7], [228.8, 74.5],
  [228.1, 71.0], [183.8, 80.2], [183.2, 77.9], [181.5, 78.3],
];

function extrudeWorldRing(ring, yBottom, height) {
  const shape = new THREE.Shape();
  shape.moveTo(ring[0][0], -ring[0][1]);
  for (let i = 1; i < ring.length; i++) shape.lineTo(ring[i][0], -ring[i][1]);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, yBottom, 0);
  return geo;
}

/**
 * Royal Botanic Garden and Government House (Farm Cove / Wahganmuggalee):
 * - 1845 Gothic Revival Government House (Edward Blore): exact 30-vertex OSM footprint b[308],
 *   b[309] flag tower, b[2292] west porte-cochère wing, continuous crenellated sandstone battlements,
 *   octagonal corner turrets, recessed slate roofs, and tall Gothic windows
 * - Curved sandstone Farm Cove sea wall hugging the mapped OSM shoreline
 * - Carved sandstone Mrs Macquarie's Chair bench at Mrs Macquaries Point / Yurong
 */
export function buildBotanicGarden(getElevation) {
  const group = new THREE.Group();
  group.name = 'RoyalBotanicGarden';

  const sandstoneTex = getSandstoneTexture();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xd8b882,
    map: sandstoneTex,
    roughness: 0.85,
    emissive: new THREE.Color(0xffd28c),
    emissiveIntensity: 0.0,
  });
  const stoneUplight = applyUplightShader(stoneMat, { height: 22, span: 65, baseBoost: 1.15, topKeep: 0.3 });
  const slateMat = new THREE.MeshStandardMaterial({ name: 'LandmarkRoof', color: 0x3b4248, roughness: 0.82 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x263542,
    emissive: new THREE.Color(0xffcf82),
    emissiveIntensity: 0.0,
    roughness: 0.22,
    metalness: 0.45,
  });

  const staticGroup = new THREE.Group();

  // 1. Government House (1845) built directly on exact OSM polygons in world XZ
  const ghX = 229.1, ghZ = 72.8;
  const ghY = Math.max(12.0, getElevation(ghX, ghZ));
  addPedestrianObstacle(ghX, ghZ, 38);

  const mainH = 13.4;
  const mainBase = ghY - 1.4;
  const mainTop = mainBase + mainH;

  // Main sandstone block & recessed slate roof cap
  const mainBody = new THREE.Mesh(extrudeWorldRing(GOV_HOUSE_RING, mainBase, mainH), stoneMat);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  staticGroup.add(mainBody);

  const slateCap = new THREE.Mesh(extrudeWorldRing(GOV_HOUSE_RING, mainTop - 0.65, 0.85), slateMat);
  staticGroup.add(slateCap);

  // Continuous sandstone Gothic Revival battlements & pointed windows along every exterior edge
  for (let i = 0; i < GOV_HOUSE_RING.length; i++) {
    const [x1, z1] = GOV_HOUSE_RING[i];
    const [x2, z2] = GOV_HOUSE_RING[(i + 1) % GOV_HOUSE_RING.length];
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 1.2) continue;
    const yaw = -Math.atan2(dz, dx);
    // Outward normal for clockwise ring in screen-flipped XZ (verify via signed area -> right-hand outward)
    const nx = dz / len;
    const nz = -dx / len;

    // Parapet base coping wall
    const para = new THREE.Mesh(new THREE.BoxGeometry(len + 0.3, 1.35, 0.9), stoneMat);
    para.position.set((x1 + x2) * 0.5, mainTop + 0.55, (z1 + z2) * 0.5);
    para.rotation.y = yaw;
    staticGroup.add(para);

    // Individual crenellated merlons every ~2.4 m
    const merlons = Math.max(1, Math.floor(len / 2.4));
    for (let m = 0; m < merlons; m++) {
      const f = (m + 0.5) / merlons;
      const merlon = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.05, 1.05), stoneMat);
      merlon.position.set(x1 + dx * f, mainTop + 1.55, z1 + dz * f);
      merlon.rotation.y = yaw;
      staticGroup.add(merlon);
    }

    // Tall Gothic Revival window bays on walls >= 5.5 m
    if (len >= 5.5) {
      const bays = Math.max(1, Math.floor(len / 4.8));
      for (let b = 0; b < bays; b++) {
        const f = (b + 0.5) / bays;
        for (const wy of [4.2, 9.2]) {
          const win = new THREE.Mesh(new THREE.BoxGeometry(1.45, 3.2, 0.45), glassMat);
          win.position.set(x1 + dx * f + nx * 0.22, ghY + wy - 0.6, z1 + dz * f + nz * 0.22);
          win.rotation.y = yaw;
          staticGroup.add(win);
        }
      }
    }
  }

  // Octagonal crenellated turrets at key projecting perimeter corners of b[308]
  const turretCorners = [
    [250.0, 62.7], [259.0, 105.6], [234.0, 110.0],
    [226.4, 76.5], [199.7, 53.0], [228.3, 30.8],
  ];
  for (const [tx, tz] of turretCorners) {
    const tH = mainH + 3.4;
    const turret = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.3, tH, 8), stoneMat);
    turret.position.set(tx, mainBase + tH * 0.5, tz);
    turret.castShadow = true;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(2.45, 2.2, 1.3, 8), stoneMat);
    crown.position.set(tx, mainBase + tH + 0.35, tz);
    staticGroup.add(turret, crown);
    for (let m = 0; m < 8; m++) {
      const a = (m / 8) * Math.PI * 2;
      const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.82, 1.0, 0.72), stoneMat);
      merlon.position.set(tx + Math.cos(a) * 2.15, mainBase + tH + 1.35, tz + Math.sin(a) * 2.15);
      merlon.rotation.y = -a;
      staticGroup.add(merlon);
    }
  }

  // Central Gothic flag tower (b[309]) rising proudly above roof + flagpole
  const towerH = 19.6;
  const towerBody = new THREE.Mesh(extrudeWorldRing(GOV_TOWER_RING, mainBase, towerH), stoneMat);
  towerBody.castShadow = true;
  const tCx = 232.5, tCz = 72.05;
  const tCap = new THREE.Mesh(new THREE.BoxGeometry(6.4, 1.2, 6.4), stoneMat);
  tCap.position.set(tCx, mainBase + towerH + 0.4, tCz);
  tCap.rotation.y = 0.206;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 8.5, 5), new THREE.MeshStandardMaterial({ color: 0xe6e8ea, roughness: 0.45 }));
  pole.position.set(tCx, mainBase + towerH + 4.8, tCz);
  staticGroup.add(towerBody, tCap, pole);

  // West arrival porte-cochère / arcade wing (b[2292])
  const porteBody = new THREE.Mesh(extrudeWorldRing(GOV_PORTE_RING, mainBase, 6.8), stoneMat);
  porteBody.castShadow = true;
  porteBody.receiveShadow = true;
  const porteCap = new THREE.Mesh(extrudeWorldRing(GOV_PORTE_RING, mainBase + 6.5, 0.55), slateMat);
  staticGroup.add(porteBody, porteCap);

  // 2. Curved Farm Cove sandstone sea wall & promenade cap hugging exact mapped OSM shoreline
  const covePts = [
    [921.0, -20.4], [878.0, -22.6], [859.6, -7.3], [818.9, 60.3], [795.4, 155.9],
    [775.8, 213.5], [711.1, 357.8], [684.4, 394.5], [654.8, 423.3], [593.1, 450.5],
    [556.6, 453.7], [502.4, 441.4], [471.3, 422.8], [434.6, 385.0], [411.8, 328.0],
    [411.1, 276.6], [437.0, 149.7], [436.5, 103.4], [422.8, 53.5], [383.3, -6.6],
    [342.5, -41.0], [295.9, -93.5],
  ];
  for (let i = 0; i < covePts.length - 1; i++) {
    const [x1, z1] = covePts[i];
    const [x2, z2] = covePts[i + 1];
    const len = Math.hypot(x2 - x1, z2 - z1);
    const seg = new THREE.Mesh(new THREE.BoxGeometry(len + 2.5, 3.2, 3.6), stoneMat);
    seg.position.set((x1 + x2) * 0.5, WATER_LEVEL + 1.4, (z1 + z2) * 0.5);
    seg.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
    seg.receiveShadow = true;
    staticGroup.add(seg);
  }

  // 3. Mrs Macquarie's Chair carved sandstone bench at Mrs Macquaries Point / Yurong
  const mcPt = latLonToXZ(-33.85970, 151.22250);
  const mcY = Math.max(2.6, getElevation(mcPt.x, mcPt.z));
  const chairGroup = new THREE.Group();
  chairGroup.position.set(mcPt.x, mcY, mcPt.z);
  chairGroup.rotation.y = -0.8;
  const seat = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.2, 2.2), stoneMat);
  seat.position.y = 0.6;
  const back = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.2, 0.8), stoneMat);
  back.position.set(0, 1.6, 0.7);
  chairGroup.add(seat, back);
  staticGroup.add(chairGroup);
  addPedestrianObstacle(mcPt.x, mcPt.z, 4);

  mergeStatic(staticGroup);
  group.add(staticGroup);

  const halos = [
    { position: [ghX, ghY + 14, ghZ], radius: 32, color: 0xffd084, strength: 0.24 },
  ];

  function setAppearance(id) {
    stoneUplight.uUplightMode.value = id === 'vivid' ? 1 : id === 'nye' ? 2 : 0;
  }

  function update(elapsed, nightFactor) {
    stoneUplight.uUplightTime.value = elapsed;
    stoneMat.emissiveIntensity = nightFactor * 0.26;
    glassMat.emissiveIntensity = nightFactor * 0.68;
  }

  return { group, halos, update, setAppearance };
}
