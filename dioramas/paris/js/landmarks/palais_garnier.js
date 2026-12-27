import * as THREE from 'three';
import { mergeStatic } from '../batch.js';
import { APPEARANCES, latLonToXZ } from '../config.js';
import { getAshlarTexture, getPalaceFacadeTextures, applyUplightShader } from './shared.js';

/**
 * Landmark 11: Palais Garnier (Opéra National de Paris, Charles Garnier, 1861–1875)
 * Verified facts:
 * - Length 154.9 m (N-S), width 101.2 m across side pavilions (70 m main body)
 * - Ornate Second Empire south entrance facade (32 m high) facing Place de l'Opéra
 * - Green patinated copper ribbed dome crowning the circular auditorium
 * - 56 m tall triangular-pedimented stage flytower topped with gilded Apollo holding his lyre
 */
export function buildPalaisGarnier(getElevation) {
  const pos = latLonToXZ(48.87196, 2.33172); // Exact IGN center (950, -1052)
  const baseY = Math.max(5.5, getElevation(pos.x, pos.z));

  const root = new THREE.Group();
  root.name = 'Landmark_PalaisGarnier';
  root.position.set(pos.x, baseY, pos.z);
  // South main facade faces Place de l'Opéra & Avenue de l'Opéra (+15 deg east of south -> ry = +15 deg)
  root.rotation.y = (15.0 * Math.PI) / 180;

  const { map: facadeMap, emissiveMap: facadeEmissive } = getPalaceFacadeTextures();
  const ashlarTex = getAshlarTexture();

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xded2bc,
    map: ashlarTex,
    roughness: 0.84,
    metalness: 0.04,
    emissive: new THREE.Color(0xffd28c),
    emissiveIntensity: 0.0,
  });
  applyUplightShader(stoneMat, { height: 48, span: 102, baseBoost: 1.10, topKeep: 0.28, roofDamp: 0.86 });
  const facadeMat = new THREE.MeshStandardMaterial({
    color: 0xe3d8c4,
    map: facadeMap,
    emissive: new THREE.Color(0xffce84),
    emissiveMap: facadeEmissive,
    emissiveIntensity: 0.0,
    roughness: 0.82,
    metalness: 0.04,
  });
  const marbleMat = new THREE.MeshStandardMaterial({
    color: 0xc99c8c, // Rose marble accents on Second Empire loggia
    roughness: 0.55,
    metalness: 0.08,
  });
  const copperMat = new THREE.MeshStandardMaterial({
    color: 0x5c9482, // Iconic verdigris green patinated copper dome & roofs
    roughness: 0.42,
    metalness: 0.42,
    emissive: new THREE.Color(0x3a6c5e),
    emissiveIntensity: 0.0,
  });
  const slateMat = new THREE.MeshStandardMaterial({
    color: 0x3e4954,
    roughness: 0.54,
    metalness: 0.30,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf2c540,
    roughness: 0.22,
    metalness: 0.88,
    emissive: new THREE.Color(0xffd048),
    emissiveIntensity: 0.0,
  });
  const recessMat = new THREE.MeshStandardMaterial({
    color: 0x2c2824,
    emissive: new THREE.Color(0xffb858),
    emissiveIntensity: 0.0,
    roughness: 0.8,
  });

  // 1. Stepped grand stone base & south entrance staircase (154 m N-S × 72 m main width)
  const basePlinth = new THREE.Mesh(new THREE.BoxGeometry(74, 3.0, 152), stoneMat);
  basePlinth.position.set(0, 1.0, 0);
  basePlinth.receiveShadow = true;
  root.add(basePlinth);

  // Main Palais body (south foyer to north administrative block)
  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(68, 28, 144), facadeMat);
  mainBody.position.set(0, 15.5, 0);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  const mainRoof = new THREE.Mesh(new THREE.BoxGeometry(68.6, 1.4, 144.6), slateMat);
  mainRoof.position.set(0, 29.8, 0);
  root.add(mainBody, mainRoof);

  // 2. Side Rotunda Pavilions (Pavillon de l'Empereur west & Pavillon des Abonnés east -> 101.2 m total width!)
  for (const sx of [-1, 1]) {
    const rotBase = new THREE.Mesh(new THREE.CylinderGeometry(16.5, 17.5, 21, 16), stoneMat);
    rotBase.position.set(sx * 36, 12.0, 2);
    rotBase.castShadow = true;
    const rotDome = new THREE.Mesh(new THREE.SphereGeometry(16.2, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.48), copperMat);
    rotDome.position.set(sx * 36, 22.5, 2);
    root.add(rotBase, rotDome);
  }

  // 3. Monumental South Facade facing Place de l'Opéra (z = +72, height 32 m)
  const southFront = new THREE.Mesh(new THREE.BoxGeometry(72, 31.5, 12), stoneMat);
  southFront.position.set(0, 17.2, 69);
  southFront.castShadow = true;
  root.add(southFront);
  // 7 ground-floor entrance arches + grand upper loggia colonnade with rose marble columns
  for (let i = -3; i <= 3; i++) {
    const ax = i * 8.6;
    const arch = new THREE.Mesh(new THREE.BoxGeometry(5.2, 10.5, 1.8), recessMat);
    arch.position.set(ax, 7.5, 74.8);
    root.add(arch);
    // Paired Corinthian columns across the upper loggia
    const col1 = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.72, 12.5, 8), marbleMat);
    col1.position.set(ax - 1.1, 20.0, 75.5);
    const col2 = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.72, 12.5, 8), marbleMat);
    col2.position.set(ax + 1.1, 20.0, 75.5);
    root.add(col1, col2);
  }
  // Gilded frieze & attic medallions + twin gilded corner winged Harmony/Poetry sculptures
  const goldFrieze = new THREE.Mesh(new THREE.BoxGeometry(73.2, 2.2, 1.4), goldMat);
  goldFrieze.position.set(0, 29.0, 75.4);
  root.add(goldFrieze);
  for (const sx of [-1, 1]) {
    const cornerSculpt = new THREE.Mesh(new THREE.ConeGeometry(2.6, 6.2, 6), goldMat);
    cornerSculpt.position.set(sx * 32, 35.8, 72);
    root.add(cornerSculpt);
  }

  // 4. Iconic Green Patinated Copper Auditorium Dome (z = +16, rising to ~46 m)
  const audDrum = new THREE.Mesh(new THREE.CylinderGeometry(20.5, 21.5, 9.0, 20), stoneMat);
  audDrum.position.set(0, 32.5, 16);
  root.add(audDrum);
  const audDome = new THREE.Mesh(new THREE.SphereGeometry(20.2, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.48), copperMat);
  audDome.position.set(0, 36.8, 16);
  audDome.castShadow = true;
  root.add(audDome);
  // Gilded dome crown & vertical ribs
  const domeCrown = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 5.0, 2.2, 12), goldMat);
  domeCrown.position.set(0, 47.0, 16);
  root.add(domeCrown);

  // 5. Towering 56 m Stage Flytower behind the Dome (z = -24, width 52 m, depth 34 m)
  const flytower = new THREE.Mesh(new THREE.BoxGeometry(52, 46, 34), stoneMat);
  flytower.position.set(0, 24.5, -24);
  flytower.castShadow = true;
  root.add(flytower);

  // Iconic massive triangular pediment roof over the stage flytower (peaking at 56 m!)
  const pedShape = new THREE.Shape();
  pedShape.moveTo(-27.0, 0);
  pedShape.lineTo(27.0, 0);
  pedShape.lineTo(0, 10.5);
  pedShape.closePath();
  const flyRoofGeo = new THREE.ExtrudeGeometry(pedShape, { depth: 36, bevelEnabled: false });
  const flyRoof = new THREE.Mesh(flyRoofGeo, copperMat);
  flyRoof.position.set(0, 47.2, -42);
  flyRoof.castShadow = true;
  root.add(flyRoof);

  // Gilded statue of Apollo lifting his lyre at the 56 m apex + twin Pegasi at pediment corners!
  const apollo = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.0, 6.2, 8), goldMat);
  apollo.position.set(0, 60.2, -7.2);
  root.add(apollo);
  for (const sx of [-1, 1]) {
    const pegasus = new THREE.Mesh(new THREE.BoxGeometry(2.6, 4.4, 3.6), goldMat);
    pegasus.position.set(sx * 25.0, 49.8, -7.2);
    root.add(pegasus);
  }

  // Dark slate roofs over northern administration wing
  const northRoof = new THREE.Mesh(new THREE.BoxGeometry(62, 5.0, 28), slateMat);
  northRoof.position.set(0, 31.8, -56);
  root.add(northRoof);

  mergeStatic(root);

  let gain = 1.0;
  function setAppearance(id) {
    const cfg = APPEARANCES[id]?.landmarkLights || APPEARANCES.normal.landmarkLights;
    gain = cfg.uplightGain ?? 1.0;
    stoneMat.emissive.setHex(cfg.uplightHex);
  }

  function update(_elapsed, nightFactor) {
    const g = Math.pow(nightFactor, 1.25) * gain;
    stoneMat.emissiveIntensity = g * 0.30;
    facadeMat.emissiveIntensity = g * 0.78;
    recessMat.emissiveIntensity = g * 1.15;
    copperMat.emissiveIntensity = g * 0.14;
    goldMat.emissiveIntensity = g * 1.1;
  }

  return { group: root, update, setAppearance };
}
