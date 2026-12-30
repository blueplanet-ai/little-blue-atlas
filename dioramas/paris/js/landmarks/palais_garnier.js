import * as THREE from 'three';
import { mergeStatic } from '../batch.js';
import { APPEARANCES, latLonToXZ } from '../config.js';
import { getAshlarTexture, getScaledPalaceFacadeTextures, applyBoxBayUVs, applyUplightShader, addFoundation } from './shared.js';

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

  const { map: facadeMap, emissiveMap: facadeEmissive } = getScaledPalaceFacadeTextures();
  const ashlarTex = getAshlarTexture();

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xded2bc,
    map: ashlarTex,
    roughness: 0.84,
    metalness: 0.04,
    emissive: new THREE.Color(0xffd28c),
    emissiveIntensity: 0.0,
  });
  const stoneUplight = applyUplightShader(stoneMat, { height: 48, span: 102, baseBoost: 1.12, topKeep: 0.30, roofDamp: 0.86 });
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
    color: 0xc99684, // Rose marble columns on Second Empire loggia
    roughness: 0.52,
    metalness: 0.08,
    emissive: new THREE.Color(0xffc896),
    emissiveIntensity: 0.0,
  });
  const copperMat = new THREE.MeshStandardMaterial({
    color: 0x56917d, // Iconic verdigris green patinated copper dome & roofs
    roughness: 0.42,
    metalness: 0.42,
    emissive: new THREE.Color(0x3a6c5e),
    emissiveIntensity: 0.0,
  });
  const slateMat = new THREE.MeshStandardMaterial({
    name: 'LandmarkRoof',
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
    color: 0x261e1a,
    emissive: new THREE.Color(0xe88a2e),
    emissiveIntensity: 0.0,
    roughness: 0.72,
  });

  // The south front is drawn 72 m wide and stands 10 m further out than on the map, so it is set back here
  const FRONT_X = 0.84;
  const FRONT_Z = -10.5;
  const front = new THREE.Group();
  front.scale.x = FRONT_X;
  front.position.z = FRONT_Z;
  root.add(front);

  // 1. Stepped grand stone base & south entrance staircase (the mapped outline is about 150 m × 68 m)
  const basePlinth = new THREE.Mesh(new THREE.BoxGeometry(69, 6.0, 128), stoneMat);
  basePlinth.position.set(0.8, -0.5, -7);
  basePlinth.receiveShadow = true;
  root.add(basePlinth);
  const facadePlinth = new THREE.Mesh(new THREE.BoxGeometry(74, 6.0, 14), stoneMat);
  facadePlinth.position.set(0, -0.55, 69.5);
  front.add(facadePlinth);
  for (let s = 0; s < 3; s++) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(64 + s * 3.2, 4, 2.8), stoneMat);
    st.position.set(0, 0.57 - s * 0.58, 76.6 + s * 2.2);
    front.add(st);
  }

  // Main Palais body (south foyer to north administrative block) with scaled Beaux-Arts bays
  const mainBody = new THREE.Mesh(applyBoxBayUVs(new THREE.BoxGeometry(67, 28, 126), 67, 126, 5.2), facadeMat);
  mainBody.position.set(0.8, 15.5, -7);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  const mainRoof = new THREE.Mesh(new THREE.BoxGeometry(67.6, 1.4, 126.6), slateMat);
  mainRoof.position.set(0.8, 29.8, -7);
  root.add(mainBody, mainRoof);

  // 2. Side Rotunda Pavilions (Pavillon de l'Empereur west & Pavillon des Abonnés east -> 101.2 m total width!)
  for (const sx of [-1, 1]) {
    const rotBase = new THREE.Mesh(new THREE.CylinderGeometry(12.6, 13.2, 26, 16), stoneMat);
    rotBase.position.set(sx * 36, 10.0, -1);
    rotBase.castShadow = true;
    const rotCornice = new THREE.Mesh(new THREE.CylinderGeometry(13.8, 13.4, 1.8, 16), stoneMat);
    rotCornice.position.set(sx * 36, 22.8, -1);
    const rotDome = new THREE.Mesh(new THREE.SphereGeometry(12.6, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.48), copperMat);
    rotDome.position.set(sx * 36, 23.2, -1);
    const rotFin = new THREE.Mesh(new THREE.ConeGeometry(1.4, 3.8, 6), goldMat);
    rotFin.position.set(sx * 36, 37.0, -1);
    root.add(rotBase, rotCornice, rotDome, rotFin);
  }

  // 3. Monumental South Facade facing Place de l'Opéra (32 m high)
  const southCore = new THREE.Mesh(new THREE.BoxGeometry(72, 31.5, 10.5), stoneMat);
  southCore.position.set(0, 17.2, 68.5);
  southCore.castShadow = true;
  front.add(southCore);

  // Continuous 7-arch ground-floor entrance arcade wall over warm recessed foyer
  const arcShape = new THREE.Shape();
  arcShape.moveTo(-36, 0);
  for (let i = -3; i <= 3; i++) {
    const ax = i * 8.8;
    arcShape.lineTo(ax - 2.8, 0);
    arcShape.lineTo(ax - 2.8, 7.2);
    arcShape.absarc(ax, 7.2, 2.8, Math.PI, 0, true);
    arcShape.lineTo(ax + 2.8, 0);
  }
  arcShape.lineTo(36, 0);
  arcShape.lineTo(36, 13.0);
  arcShape.lineTo(-36, 13.0);
  arcShape.closePath();
  const arcGeo = new THREE.ExtrudeGeometry(arcShape, { depth: 2.2, bevelEnabled: false, curveSegments: 8 });
  const arcMesh = new THREE.Mesh(arcGeo, stoneMat);
  arcMesh.position.set(0, 2.2, 73.6);
  front.add(arcMesh);

  // Warm recessed ground foyer & upper loggia glass behind the 7 bays
  const foyerRecess = new THREE.Mesh(new THREE.BoxGeometry(62, 10.5, 0.8), recessMat);
  foyerRecess.position.set(0, 7.6, 73.9);
  const loggiaBack = new THREE.Mesh(new THREE.BoxGeometry(64, 12.2, 0.8), recessMat);
  loggiaBack.position.set(0, 21.2, 73.9);
  const midBalcony = new THREE.Mesh(new THREE.BoxGeometry(73.8, 1.6, 3.6), stoneMat);
  midBalcony.position.set(0, 15.2, 74.6);
  front.add(foyerRecess, loggiaBack, midBalcony);

  // 8 pairs of rose-marble Corinthian columns across the grand upper loggia + 7 gilded composer medallions
  for (let i = -3; i <= 3; i++) {
    const ax = i * 8.8;
    // Gilded oval composer medallion/bust above each loggia arch
    const med = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 0.8, 10), goldMat);
    med.rotation.x = Math.PI / 2;
    med.position.set(ax, 25.8, 75.3);
    front.add(med);
    // Warm foyer lantern hanging in each ground arch
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.55, 6, 5), goldMat);
    lamp.position.set(ax, 8.6, 74.6);
    front.add(lamp);
  }
  for (let i = -4; i <= 3; i++) {
    const px = i * 8.8 + 4.4;
    for (const dx of [-0.95, 0.95]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.62, 11.4, 6), marbleMat);
      col.position.set(px + dx, 21.4, 75.6);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.8, 1.4), goldMat);
      cap.position.set(px + dx, 27.3, 75.6);
      front.add(col, cap);
    }
  }
  // Gilded frieze & attic balustrade + sculpted gilded corner Harmony & Poetry winged groups
  const goldFrieze = new THREE.Mesh(new THREE.BoxGeometry(73.4, 2.0, 1.8), goldMat);
  goldFrieze.position.set(0, 29.2, 75.4);
  const topAttic = new THREE.Mesh(new THREE.BoxGeometry(73.0, 2.8, 4.2), stoneMat);
  topAttic.position.set(0, 32.0, 73.6);
  front.add(goldFrieze, topAttic);

  for (const sx of [-1, 1]) {
    const gx = sx * 32.2;
    const ped = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.0, 4.4), stoneMat);
    ped.position.set(gx, 34.0, 72.8);
    const fig = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.25, 5.0, 6), goldMat);
    fig.position.set(gx, 37.4, 72.8);
    front.add(ped, fig);
    for (const ws of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.6, 2.2), goldMat);
      w.position.set(gx + ws * 1.4, 38.6, 72.2);
      w.rotation.z = ws * -0.5;
      front.add(w);
    }
  }

  // 4. Iconic Green Patinated Copper Auditorium Dome (z = +13, rising to ~47 m) with 12 ribs
  const audDrum = new THREE.Mesh(new THREE.CylinderGeometry(20.5, 21.5, 9.0, 20), stoneMat);
  audDrum.position.set(0, 32.5, 13);
  const audDome = new THREE.Mesh(new THREE.SphereGeometry(20.2, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.48), copperMat);
  audDome.position.set(0, 36.8, 13);
  audDome.castShadow = true;
  const domeCrown = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 5.2, 2.4, 12), goldMat);
  domeCrown.position.set(0, 47.2, 13);
  const domeFinial = new THREE.Mesh(new THREE.ConeGeometry(1.6, 3.6, 8), goldMat);
  domeFinial.position.set(0, 50.0, 13);
  root.add(audDrum, audDome, domeCrown, domeFinial);
  for (let i = 0; i < 6; i++) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(20.35, 0.36, 4, 16, Math.PI), goldMat);
    rib.rotation.y = (i / 6) * Math.PI;
    rib.position.set(0, 36.8, 13);
    root.add(rib);
  }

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

  // Sculpted Gilded Apollo lifting his Golden Lyre at the 56 m apex + twin Winged Pegasi at pediment corners!
  const apBase = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.2, 3.2), stoneMat);
  apBase.position.set(0, 57.8, -7.2);
  const apBody = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.35, 5.2, 6), goldMat);
  apBody.position.set(0, 61.2, -7.2);
  const apLyre = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.28, 5, 10), goldMat);
  apLyre.position.set(0, 65.2, -7.2);
  root.add(apBase, apBody, apLyre);

  for (const sx of [-1, 1]) {
    const px = sx * 25.0;
    const pBody = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.85, 3.2, 6), goldMat);
    pBody.position.set(px, 49.4, -7.2);
    pBody.rotation.z = sx * -0.65;
    const pNeck = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.8, 0.8), goldMat);
    pNeck.position.set(px + sx * 1.1, 51.0, -7.2);
    const pWing = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.2, 2.2), goldMat);
    pWing.position.set(px - sx * 0.4, 51.4, -7.2);
    pWing.rotation.z = sx * 0.45;
    root.add(pBody, pNeck, pWing);
  }

  // Administration wing at the north end, narrower than the main body
  const northWing = new THREE.Mesh(applyBoxBayUVs(new THREE.BoxGeometry(54, 24, 12), 54, 12, 5.2), facadeMat);
  northWing.position.set(1, 12.5, -74);
  northWing.castShadow = true;
  const northWingRoof = new THREE.Mesh(new THREE.BoxGeometry(54.6, 1.4, 12.6), slateMat);
  northWingRoof.position.set(1, 25.0, -74);
  root.add(northWing, northWingRoof);
  addFoundation(root, stoneMat, 54.6, 12.6, 1, -74);

  // Dark slate roofs over northern administration wing
  const northRoof = new THREE.Mesh(new THREE.BoxGeometry(60, 5.0, 26), slateMat);
  northRoof.position.set(0.8, 31.8, -55);
  root.add(northRoof);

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
    stoneMat.emissiveIntensity = g * 0.32;
    facadeMat.emissiveIntensity = g * 0.80;
    marbleMat.emissiveIntensity = g * 0.28;
    recessMat.emissiveIntensity = g * 0.68;
    copperMat.emissiveIntensity = g * 0.16;
    goldMat.emissiveIntensity = g * 1.2;
  }

  return { group: root, update, setAppearance };
}
