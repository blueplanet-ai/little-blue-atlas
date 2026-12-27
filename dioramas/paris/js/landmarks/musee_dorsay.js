import * as THREE from 'three';
import { mergeStatic } from '../batch.js';
import { APPEARANCES, latLonToXZ } from '../config.js';
import { getAshlarTexture, getPalaceFacadeTextures, applyUplightShader } from './shared.js';

/**
 * Landmark 10: Musée d'Orsay (Former Gare d'Orsay, Victor Laloux, 1900; Museum 1986)
 * Verified facts:
 * - 138 m long × 40 m wide × 32 m high glazed iron-and-glass barrel-vaulted train-shed nave
 * - Beaux-Arts limestone facade along Quai Anatole-France with 7 monumental arches, rooftop
 *   balustrade, and twin iconic illuminated golden station clocks on the riverfront corners
 */
export function buildMuseeDOrsay(getElevation) {
  // Exact IGN center of the former Gare d'Orsay building (585, 285 -> lat 48.85994, lon 2.32673)
  const pos = latLonToXZ(48.85994, 2.32673);
  const baseY = Math.max(4.5, getElevation(pos.x, pos.z));

  const root = new THREE.Group();
  root.name = 'Landmark_MuseeDOrsay';
  root.position.set(pos.x, baseY, pos.z);
  // Aligns along Quai Anatole-France (runs ESE +24.1 deg -> Three.js ry = -24.1 deg)
  root.rotation.y = (-24.1 * Math.PI) / 180;

  const { map: facadeMap, emissiveMap: facadeEmissive } = getPalaceFacadeTextures();
  const ashlarTex = getAshlarTexture();

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xded2bc,
    map: ashlarTex,
    roughness: 0.85,
    metalness: 0.03,
    emissive: new THREE.Color(0xffd28c),
    emissiveIntensity: 0.0,
  });
  applyUplightShader(stoneMat, { height: 32, span: 152, baseBoost: 1.05, topKeep: 0.25, roofDamp: 0.88 });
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
    color: 0x9ec8d8,
    emissive: new THREE.Color(0xffc978),
    emissiveIntensity: 0.0,
    roughness: 0.16,
    metalness: 0.25,
    transparent: true,
    opacity: 0.76,
    side: THREE.DoubleSide,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x455059,
    roughness: 0.46,
    metalness: 0.62,
  });
  const slateMat = new THREE.MeshStandardMaterial({
    color: 0x404b56,
    roughness: 0.55,
    metalness: 0.30,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf0c244,
    roughness: 0.26,
    metalness: 0.84,
    emissive: new THREE.Color(0xffcf55),
    emissiveIntensity: 0.0,
  });
  const clockFaceMat = new THREE.MeshStandardMaterial({
    color: 0xfff6dc,
    emissive: new THREE.Color(0xffdf96),
    emissiveIntensity: 0.0,
    roughness: 0.28,
    map: createClockFaceTexture(),
    emissiveMap: createClockFaceTexture(),
  });
  const archGlassMat = new THREE.MeshStandardMaterial({
    color: 0x2c3c4c,
    emissive: new THREE.Color(0xffc472),
    emissiveIntensity: 0.0,
    roughness: 0.24,
    metalness: 0.30,
  });

  // 1. Main Beaux-Arts Riverfront North Facade (facing Seine at z = -34, 152 m long × 22 m high)
  const northFacade = new THREE.Mesh(new THREE.BoxGeometry(152, 22, 14), facadeMat);
  northFacade.position.set(0, 11, -30);
  northFacade.castShadow = true;
  northFacade.receiveShadow = true;
  root.add(northFacade);

  // 7 monumental recessed glass arches along the Quai Anatole-France facade
  for (let i = -3; i <= 3; i++) {
    const ax = i * 19.5;
    const archPane = new THREE.Mesh(new THREE.BoxGeometry(11.5, 14.5, 1.2), archGlassMat);
    archPane.position.set(ax, 10.5, -36.8);
    root.add(archPane);
    const pier = new THREE.Mesh(new THREE.BoxGeometry(3.2, 22.5, 2.2), stoneMat);
    pier.position.set(ax + 9.75, 11.25, -37.2);
    root.add(pier);
  }

  // Ornate parapet & projecting western corner pavilions (former Hôtel d'Orsay)
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(155, 2.0, 16), stoneMat);
  cornice.position.set(0, 22.6, -30);
  root.add(cornice);

  // Iconic twin rooftop pediment clocks flanking the riverfront facade!
  for (const cx of [-62, 62]) {
    const clockPed = new THREE.Mesh(new THREE.BoxGeometry(14, 11, 6), stoneMat);
    clockPed.position.set(cx, 26.5, -35);
    clockPed.castShadow = true;
    root.add(clockPed);
    const clockRing = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, 1.2, 16), goldMat);
    clockRing.rotation.x = Math.PI / 2;
    clockRing.position.set(cx, 27.0, -38.1);
    root.add(clockRing);
    const clockDial = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.6, 1.4, 16), clockFaceMat);
    clockDial.rotation.x = Math.PI / 2;
    clockDial.position.set(cx, 27.0, -38.15);
    root.add(clockDial);
  }

  // 2. South Wing & Former Hôtel d'Orsay West Corner Wing (L-shaped stone enclosure)
  const southWing = new THREE.Mesh(new THREE.BoxGeometry(152, 20, 18), facadeMat);
  southWing.position.set(0, 10, 28);
  southWing.castShadow = true;
  root.add(southWing);
  const southRoof = new THREE.Mesh(new THREE.BoxGeometry(148, 4.5, 14), slateMat);
  southRoof.position.set(0, 22.0, 28);
  root.add(southRoof);

  // Western entrance pavilion (Place Henry-de-Montherlant) with grand clock gable
  const westWing = new THREE.Mesh(new THREE.BoxGeometry(24, 23, 76), facadeMat);
  westWing.position.set(-78, 11.5, 0);
  westWing.castShadow = true;
  root.add(westWing);
  const westRoof = new THREE.Mesh(new THREE.BoxGeometry(21, 6.2, 72), slateMat);
  westRoof.position.set(-78, 25.8, 0);
  root.add(westRoof);
  // Great bronze-and-glass west nave end clock (visible from Parvis)
  const westClock = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 1.2, 16), clockFaceMat);
  westClock.rotation.z = Math.PI / 2;
  westClock.position.set(-90.2, 17.5, -2);
  root.add(westClock);

  // Eastern end wing
  const eastWing = new THREE.Mesh(new THREE.BoxGeometry(18, 21, 74), facadeMat);
  eastWing.position.set(78, 10.5, 0);
  eastWing.castShadow = true;
  const eastRoof = new THREE.Mesh(new THREE.BoxGeometry(18.6, 2.2, 74.6), slateMat);
  eastRoof.position.set(78, 21.8, 0);
  root.add(eastWing, eastRoof);

  // 3. Iconic 138 m × 40 m × 32 m Glazed Barrel-Vaulted Train-Shed Nave!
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
  // Longitudinal glazed skylight ridge monitor
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(138, 2.2, 4.2), ironMat);
  ridge.position.set(0, 32.2, -1);
  root.add(ridge);

  // 4. Lower museum nave floor & Parvis entrance apron
  const parvis = new THREE.Mesh(new THREE.BoxGeometry(176, 1.8, 86), stoneMat);
  parvis.position.set(-4, -0.5, 0);
  parvis.receiveShadow = true;
  root.add(parvis);

  mergeStatic(root);

  let gain = 1.0;
  function setAppearance(id) {
    const cfg = APPEARANCES[id]?.landmarkLights || APPEARANCES.normal.landmarkLights;
    gain = cfg.uplightGain ?? 1.0;
    stoneMat.emissive.setHex(cfg.uplightHex);
  }

  function update(_elapsed, nightFactor) {
    const g = Math.pow(nightFactor, 1.25) * gain;
    stoneMat.emissiveIntensity = g * 0.24;
    facadeMat.emissiveIntensity = g * 0.78;
    glassVaultMat.emissiveIntensity = g * 1.1;
    archGlassMat.emissiveIntensity = g * 1.0;
    goldMat.emissiveIntensity = g * 0.85;
    clockFaceMat.emissiveIntensity = Math.min(2.0, g * 1.65 + 0.12);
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
