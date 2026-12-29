import * as THREE from 'three';
import { WATER_LEVEL, latLonToXZ } from '../config.js';
import { mergeStatic } from '../batch.js';
import { getSandstoneTexture, applyUplightShader } from './shared.js';
import { addPedestrianObstacle } from '../pedestrians.js';

/**
 * Royal Botanic Garden and Government House (Farm Cove / Wahganmuggalee):
 * - 1845 Gothic Revival Government House (Edward Blore): crenellated golden sandstone turrets & porte-cochère
 * - Curved sandstone Farm Cove sea wall & waterfront promenade balustrade
 * - Formal parterre garden beds, ornamental lawn urns & giant palms/figs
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
  const slateMat = new THREE.MeshStandardMaterial({ color: 0x3b4248, roughness: 0.82 });
  const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x316431, roughness: 0.90 });
  const flowerMat = new THREE.MeshStandardMaterial({ color: 0xd64860, roughness: 0.85 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x263542,
    emissive: new THREE.Color(0xffcf82),
    emissiveIntensity: 0.0,
    roughness: 0.22,
    metalness: 0.45,
  });

  const staticGroup = new THREE.Group();

  // 1. Government House (1845) at (229.1, 72.8)
  const ghX = 229.1, ghZ = 72.8;
  const ghY = Math.max(12.0, getElevation(ghX, ghZ));
  addPedestrianObstacle(ghX, ghZ, 36);

  const gh = new THREE.Group();
  gh.position.set(ghX, ghY - 0.6, ghZ);
  gh.rotation.y = 0.206; // exact OSM bearing +11.8 deg (b[308])

  const mainBlock = new THREE.Mesh(new THREE.BoxGeometry(36, 13.5, 52), stoneMat);
  mainBlock.position.y = 6.75;
  mainBlock.castShadow = true;
  mainBlock.receiveShadow = true;
  gh.add(mainBlock);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(34, 2.2, 50), slateMat);
  roof.position.y = 14.2;
  gh.add(roof);

  // Corner Gothic Revival crenellated octagonal turrets & arched porte-cochère entrance
  for (const [tx, tz] of [[-18, -26], [18, -26], [-18, 26], [18, 26]]) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.4, 17.5, 8), stoneMat);
    t.position.set(tx, 8.75, tz);
    t.castShadow = true;
    gh.add(t);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.2, 1.8, 8), stoneMat);
    crown.position.set(tx, 17.8, tz);
    gh.add(crown);
    for (let m = 0; m < 8; m++) {
      const a = (m / 8) * Math.PI * 2;
      const merlon = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.3, 0.9), stoneMat);
      merlon.position.set(tx + Math.cos(a) * 3.1, 19.2, tz + Math.sin(a) * 3.1);
      merlon.rotation.y = -a;
      gh.add(merlon);
    }
  }
  const porte = new THREE.Mesh(new THREE.BoxGeometry(10.5, 8.2, 12.0), stoneMat);
  porte.position.set(-22.5, 4.1, 0);
  const pArch = new THREE.Shape();
  pArch.moveTo(-2.8, 0);
  pArch.lineTo(-2.8, 3.6);
  pArch.absarc(0, 3.6, 2.8, Math.PI, 0, true);
  pArch.lineTo(2.8, 0);
  pArch.closePath();
  const pArchGeo = new THREE.ExtrudeGeometry(pArch, { depth: 12.4, bevelEnabled: false, curveSegments: 8 });
  pArchGeo.translate(0, 0, -6.2);
  const pVoid = new THREE.Mesh(pArchGeo, new THREE.MeshStandardMaterial({ color: 0x26221e, roughness: 0.92 }));
  pVoid.position.set(-22.5, 0, 0);
  gh.add(porte, pVoid);

  // Discrete Gothic Revival vertical window bays (east & west sides, north & south ends)
  for (let wz = -18; wz <= 18; wz += 7.2) {
    for (const wy of [4.4, 9.8]) {
      const wEast = new THREE.Mesh(new THREE.BoxGeometry(0.5, 3.0, 2.2), glassMat);
      wEast.position.set(18.05, wy, wz);
      const wWest = new THREE.Mesh(new THREE.BoxGeometry(0.5, 3.0, 2.2), glassMat);
      wWest.position.set(-18.05, wy, wz);
      gh.add(wEast, wWest);
    }
  }
  for (let wx = -10; wx <= 10; wx += 6.6) {
    for (const wy of [4.4, 9.8]) {
      const wN = new THREE.Mesh(new THREE.BoxGeometry(2.2, 3.0, 0.5), glassMat);
      wN.position.set(wx, wy, -26.05);
      const wS = new THREE.Mesh(new THREE.BoxGeometry(2.2, 3.0, 0.5), glassMat);
      wS.position.set(wx, wy, 26.05);
      gh.add(wN, wS);
    }
  }
  staticGroup.add(gh);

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

  // 3. Ornamental formal parterre beds in Royal Botanic Garden lawns
  const bedCenterX = 465, bedCenterZ = 485;
  const bedY = Math.max(4.0, getElevation(bedCenterX, bedCenterZ));
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      const bx = bedCenterX + i * 28;
      const bz = bedCenterZ + j * 28;
      if (getElevation(bx, bz) < 2.0) continue;
      const border = new THREE.Mesh(new THREE.BoxGeometry(16, 0.9, 16), hedgeMat);
      border.position.set(bx, bedY + 0.45, bz);
      const blooms = new THREE.Mesh(new THREE.BoxGeometry(12, 1.0, 12), flowerMat);
      blooms.position.set(bx, bedY + 0.55, bz);
      staticGroup.add(border, blooms);
      addPedestrianObstacle(bx, bz, 12);
    }
  }

  // 4. Mrs Macquarie's Chair carved sandstone bench at Mrs Macquaries Point / Yurong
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
