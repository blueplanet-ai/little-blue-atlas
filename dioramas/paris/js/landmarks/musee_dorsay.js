import * as THREE from 'three';
import { mergeStatic } from '../batch.js';
import { APPEARANCES, latLonToXZ } from '../config.js';
import { getAshlarTexture, getScaledPalaceFacadeTextures, applyBoxBayUVs, applyUplightShader } from './shared.js';

/**
 * Landmark 10: Musée d'Orsay (Former Gare d'Orsay, Victor Laloux, 1900; Museum 1986)
 * Verified facts:
 * - 138 m long × 40 m wide × 32 m high glazed iron-and-glass barrel-vaulted train-shed nave
 * - Beaux-Arts limestone facade along Quai Anatole-France with 7 monumental semicircular arches,
 *   rooftop balustrade with allegorical statues, and twin illuminated golden station clocks
 */
export function buildMuseeDOrsay(getElevation) {
  // Exact IGN center of the former Gare d'Orsay building (585, 285 -> lat 48.85994, lon 2.32673)
  const pos = latLonToXZ(48.85994, 2.32673);
  const baseY = Math.max(4.5, getElevation(pos.x, pos.z));

  const root = new THREE.Group();
  root.name = 'Landmark_MuseeDOrsay';
  // The model's own middle lies 5 m west and 7 m south of that point; there its walls meet the mapped outline
  // and leave the Quai Anatole-France free
  const turn = (-24.1 * Math.PI) / 180;
  root.position.set(pos.x - 5 * Math.cos(turn) + 7 * Math.sin(turn), baseY, pos.z + 5 * Math.sin(turn) + 7 * Math.cos(turn));
  // Aligns along Quai Anatole-France (runs ESE +24.1 deg -> Three.js ry = -24.1 deg)
  root.rotation.y = turn;

  const { map: facadeMap, emissiveMap: facadeEmissive } = getScaledPalaceFacadeTextures();
  const ashlarTex = getAshlarTexture();

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xded2bc,
    map: ashlarTex,
    roughness: 0.85,
    metalness: 0.03,
    emissive: new THREE.Color(0xffd28c),
    emissiveIntensity: 0.0,
  });
  const stoneUplight = applyUplightShader(stoneMat, { height: 32, span: 152, baseBoost: 1.05, topKeep: 0.25, roofDamp: 0.88 });
  const facadeMat = new THREE.MeshStandardMaterial({
    color: 0xe4d9c5,
    map: facadeMap,
    emissive: new THREE.Color(0xffce84),
    emissiveMap: facadeEmissive,
    emissiveIntensity: 0.0,
    roughness: 0.82,
    metalness: 0.04,
  });
  const glassVaultMat = new THREE.MeshStandardMaterial({
    color: 0x8ebad0,
    emissive: new THREE.Color(0xffc978),
    emissiveIntensity: 0.0,
    roughness: 0.14,
    metalness: 0.28,
    transparent: true,
    opacity: 0.46,
    side: THREE.DoubleSide,
  });
  const naveFloorMat = new THREE.MeshStandardMaterial({
    color: 0x2b323b,
    emissive: new THREE.Color(0x523c24),
    emissiveIntensity: 0.0,
    roughness: 0.88,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x455059,
    roughness: 0.46,
    metalness: 0.62,
  });
  const slateMat = new THREE.MeshStandardMaterial({
    name: 'LandmarkRoof',
    color: 0x404b56,
    roughness: 0.55,
    metalness: 0.30,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf0c244,
    roughness: 0.24,
    metalness: 0.86,
    emissive: new THREE.Color(0xffcf55),
    emissiveIntensity: 0.0,
  });
  const clockFaceMat = new THREE.MeshStandardMaterial({
    color: 0xfff6dc,
    emissive: new THREE.Color(0xffdf96),
    emissiveIntensity: 0.0,
    roughness: 0.26,
    map: createClockFaceTexture(),
    emissiveMap: createClockFaceTexture(),
  });
  const archGlassMat = new THREE.MeshStandardMaterial({
    color: 0x283848,
    emissive: new THREE.Color(0xffc472),
    emissiveIntensity: 0.0,
    roughness: 0.22,
    metalness: 0.32,
  });

  // 1. Main Beaux-Arts Riverfront North Facade (facing Seine at z = -34, 152 m long × 22 m high)
  const northFacade = new THREE.Mesh(applyBoxBayUVs(new THREE.BoxGeometry(152, 22, 14), 152, 14, 5.2), facadeMat);
  northFacade.position.set(0, 11, -30);
  northFacade.castShadow = true;
  northFacade.receiveShadow = true;
  root.add(northFacade);

  // 7 monumental semicircular Beaux-Arts glass arches along the Quai Anatole-France facade
  const archW = 11.4;
  const archRectH = 11.8;
  const archBase = 0.4;
  // Plain stone behind the arches, so the wing's small windows do not show around them
  const archWall = new THREE.Mesh(new THREE.BoxGeometry(136.5, 22, 0.3), stoneMat);
  archWall.position.set(0, 11, -37.1);
  root.add(archWall);
  const archShape = new THREE.Shape();
  archShape.moveTo(-archW * 0.5, 0);
  archShape.lineTo(-archW * 0.5, archRectH);
  archShape.absarc(0, archRectH, archW * 0.5, Math.PI, 0, true);
  archShape.lineTo(archW * 0.5, 0);
  archShape.closePath();
  const archGeo = new THREE.ShapeGeometry(archShape, 10);

  for (let i = -3; i <= 3; i++) {
    const ax = i * 19.5;
    const archPane = new THREE.Mesh(archGeo, archGlassMat);
    archPane.rotation.y = Math.PI; // face -Z (toward the Seine)
    archPane.position.set(ax, archBase, -37.45);
    root.add(archPane);
    // Stone archivolt ring & iron mullion crossbars inside each riverfront arch
    const rim = new THREE.Mesh(new THREE.TorusGeometry(archW * 0.5 + 0.35, 0.5, 5, 12, Math.PI), stoneMat);
    rim.rotation.y = Math.PI;
    rim.position.set(ax, archBase + archRectH, -37.5);
    const mullionV = new THREE.Mesh(new THREE.BoxGeometry(0.45, archRectH + archW * 0.5, 0.4), ironMat);
    mullionV.position.set(ax, archBase + (archRectH + archW * 0.5) * 0.5, -37.55);
    const mullionH = new THREE.Mesh(new THREE.BoxGeometry(archW, 0.45, 0.4), ironMat);
    mullionH.position.set(ax, archBase + archRectH, -37.55);
    root.add(rim, mullionV, mullionH);

    // Rusticated dividing piers between arches
    const pier = new THREE.Mesh(new THREE.BoxGeometry(3.4, 22.5, 2.2), stoneMat);
    pier.position.set(ax + 9.75, 11.25, -37.2);
    root.add(pier);
    if (i === -3) {
      const endPier = new THREE.Mesh(new THREE.BoxGeometry(3.4, 22.5, 2.2), stoneMat);
      endPier.position.set(ax - 9.75, 11.25, -37.2);
      root.add(endPier);
    }
  }

  // Ornate parapet + 6 allegorical stone statues standing atop the riverfront cornice
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(155, 2.0, 16), stoneMat);
  cornice.position.set(0, 22.6, -30);
  root.add(cornice);
  for (let i = -2.5; i <= 2.5; i += 1) {
    const sx = i * 19.5;
    const stat = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.85, 3.6, 5), stoneMat);
    stat.position.set(sx, 25.4, -37.4);
    root.add(stat);
  }

  // Iconic twin rooftop pediment clocks flanking the riverfront facade!
  for (const cx of [-62, 62]) {
    const clockPed = new THREE.Mesh(new THREE.BoxGeometry(14, 11.5, 6), stoneMat);
    clockPed.position.set(cx, 26.8, -35);
    clockPed.castShadow = true;
    const clockCrest = new THREE.Mesh(new THREE.ConeGeometry(4.2, 3.4, 4), goldMat);
    clockCrest.rotation.y = Math.PI / 4;
    clockCrest.position.set(cx, 34.0, -35);
    const clockRing = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.4, 1.2, 16), goldMat);
    clockRing.rotation.x = Math.PI / 2;
    clockRing.position.set(cx, 27.2, -38.1);
    const clockDial = new THREE.Mesh(new THREE.CylinderGeometry(3.75, 3.75, 1.4, 16), clockFaceMat);
    clockDial.rotation.x = Math.PI / 2;
    clockDial.position.set(cx, 27.2, -38.18);
    root.add(clockPed, clockCrest, clockRing, clockDial);
  }

  // 2. South Wing & Former Hôtel d'Orsay West Corner Wing (L-shaped stone enclosure)
  const southWing = new THREE.Mesh(applyBoxBayUVs(new THREE.BoxGeometry(152, 20, 18), 152, 18, 5.2), facadeMat);
  southWing.position.set(0, 10, 28);
  southWing.castShadow = true;
  const southRoof = new THREE.Mesh(new THREE.BoxGeometry(148, 4.5, 14), slateMat);
  southRoof.position.set(0, 22.0, 28);
  root.add(southWing, southRoof);

  // Western entrance pavilion (Place Henry-de-Montherlant) with grand clock gable
  const westWing = new THREE.Mesh(applyBoxBayUVs(new THREE.BoxGeometry(23, 23, 76), 23, 76, 5.0), facadeMat);
  westWing.position.set(-77.5, 11.5, 0);
  westWing.castShadow = true;
  const westRoof = new THREE.Mesh(new THREE.BoxGeometry(21, 6.2, 72), slateMat);
  westRoof.position.set(-78, 25.8, 0);
  // Great bronze-and-glass west nave end clock (visible from Parvis)
  const westClockRim = new THREE.Mesh(new THREE.CylinderGeometry(5.1, 5.1, 1.1, 16), goldMat);
  westClockRim.rotation.z = Math.PI / 2;
  westClockRim.position.set(-89.1, 17.5, -2);
  const westClock = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 1.3, 16), clockFaceMat);
  westClock.rotation.z = Math.PI / 2;
  westClock.position.set(-89.22, 17.5, -2);
  root.add(westWing, westRoof, westClockRim, westClock);

  // Eastern end wing
  const eastWing = new THREE.Mesh(applyBoxBayUVs(new THREE.BoxGeometry(14, 21, 74), 14, 74, 5.0), facadeMat);
  eastWing.position.set(76, 10.5, 0);
  eastWing.castShadow = true;
  const eastRoof = new THREE.Mesh(new THREE.BoxGeometry(14.4, 2.2, 74.6), slateMat);
  eastRoof.position.set(76, 21.8, 0);
  root.add(eastWing, eastRoof);

  // 3. Iconic 138 m × 40 m × 32 m Glazed Barrel-Vaulted Train-Shed Nave!
  const naveFloor = new THREE.Mesh(new THREE.BoxGeometry(138, 0.8, 42), naveFloorMat);
  naveFloor.position.set(0, 0.5, -1);
  root.add(naveFloor);

  const vaultR = 19.8;
  const naveVaultGeo = new THREE.CylinderGeometry(vaultR, vaultR, 138, 18, 1, true, 0, Math.PI);
  naveVaultGeo.rotateZ(Math.PI / 2);
  const naveVault = new THREE.Mesh(naveVaultGeo, glassVaultMat);
  naveVault.position.set(0, 12.2, -1); // Peaks right at 32.0 m!
  root.add(naveVault);

  // Steel arched roof trusses across the 138 m nave
  for (let rx = -64; rx <= 64; rx += 16) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(vaultR + 0.35, 0.48, 5, 16, Math.PI), ironMat);
    rib.rotation.y = Math.PI / 2;
    rib.position.set(rx, 12.2, -1);
    root.add(rib);
  }
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(138, 2.2, 4.2), ironMat);
  ridge.position.set(0, 32.2, -1);
  root.add(ridge);

  // 4. Lower museum nave floor & Parvis entrance apron
  const parvis = new THREE.Mesh(new THREE.BoxGeometry(172, 6, 77.5), stoneMat);
  parvis.position.set(-3.5, -2.6, -0.75);
  parvis.receiveShadow = true;
  root.add(parvis);

  mergeStatic(root);

  let gain = 1.0;
  function setAppearance(id) {
    const cfg = APPEARANCES[id]?.landmarkLights || APPEARANCES.normal.landmarkLights;
    gain = cfg.uplightGain ?? 1.0;
    stoneMat.emissive.setHex(cfg.uplightHex);
    stoneUplight.uUplightMode.value = id === 'christmas' ? 1 : 0;
  }

  function update(elapsed, nightFactor) {
    const g = Math.pow(nightFactor, 1.25) * gain;
    stoneUplight.uUplightTime.value = elapsed;
    stoneMat.emissiveIntensity = g * 0.26;
    facadeMat.emissiveIntensity = g * 0.80;
    glassVaultMat.opacity = 0.46 + nightFactor * 0.22;
    glassVaultMat.emissiveIntensity = g * 1.25;
    naveFloorMat.emissiveIntensity = g * 0.35;
    archGlassMat.emissiveIntensity = g * 1.15;
    goldMat.emissiveIntensity = g * 0.95;
    clockFaceMat.emissiveIntensity = Math.min(2.2, g * 1.85 + 0.14);
  }

  return { group: root, update, setAppearance };
}

function createClockFaceTexture() {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  const cx = s / 2;
  const cy = s / 2;
  ctx.fillStyle = '#fff5d6';
  ctx.beginPath();
  ctx.arc(cx, cy, 60, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#a07824';
  ctx.lineWidth = 6;
  ctx.stroke();
  // 12 Roman-style radial hour ticks
  ctx.strokeStyle = '#2c2418';
  ctx.lineWidth = 4;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 40, cy + Math.sin(a) * 40);
    ctx.lineTo(cx + Math.cos(a) * 53, cy + Math.sin(a) * 53);
    ctx.stroke();
  }
  // Clock hands (10:10 classic pose)
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx - 24, cy - 16);
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + 30, cy - 22);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
