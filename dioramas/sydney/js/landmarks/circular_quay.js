import * as THREE from 'three';
import { WATER_LEVEL } from '../config.js';
import { mergeStatic } from '../batch.js';
import { getSandstoneTexture, applyUplightShader } from './shared.js';
import { addPedestrianObstacle } from '../pedestrians.js';
import { quayDeckY } from '../decks.js';
import { buildTunnelPortal } from './shared.js';

/**
 * Circular Quay (Sydney Cove / Warrane):
 * - Ferry Wharves 2 to 6 with green-and-cream arched canopies seated on mapped piers
 * - Elevated Circular Quay railway station (platform + rail deck aligned to mapped viaduct)
 * - Raised Cahill Expressway stacked directly above the station joining east & west ramps
 * - 1845 sandstone Customs House on Alfred Street (colonnade, clock pediment, copper roof)
 */
export function buildCircularQuay(getElevation) {
  const group = new THREE.Group();
  group.name = 'CircularQuay';

  const sandstoneTex = getSandstoneTexture();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xd6b884,
    map: sandstoneTex,
    roughness: 0.85,
    emissive: new THREE.Color(0xffd28c),
    emissiveIntensity: 0.0,
  });
  const stoneUplight = applyUplightShader(stoneMat, { height: 24, span: 55, baseBoost: 1.2, topKeep: 0.35 });

  const concreteMat = new THREE.MeshStandardMaterial({ name: 'CircularQuayWharves', color: 0xbcb7ad, roughness: 0.88 });
  const darkConcreteMat = new THREE.MeshStandardMaterial({ color: 0x76746e, roughness: 0.90 });
  const asphaltMat = new THREE.MeshStandardMaterial({ name: 'CircularQuayAsphalt', color: 0x3b4046, roughness: 0.88 });
  const ferryGreenMat = new THREE.MeshStandardMaterial({ name: 'LandmarkRoof', color: 0x1e6b4a, roughness: 0.55, metalness: 0.15 });
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xeee6d6, roughness: 0.65 });
  const copperMat = new THREE.MeshStandardMaterial({ name: 'LandmarkRoof', color: 0x5c8b79, roughness: 0.52, metalness: 0.45 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x263847,
    emissive: new THREE.Color(0xffd28a),
    emissiveIntensity: 0.0,
    roughness: 0.22,
    metalness: 0.45,
  });

  const staticGroup = new THREE.Group();

  // 1. Continuous Circular Quay foreshore promenade deck (y = WATER_LEVEL + 2.1 = 2.75 m)
  const deckY = WATER_LEVEL + 2.1;
  const promShape = new THREE.Shape();
  promShape.moveTo(-256, -164);
  promShape.lineTo(-12, -178);
  promShape.lineTo(-12, -236);
  promShape.lineTo(-256, -236);
  promShape.closePath();
  const promGeo = new THREE.ExtrudeGeometry(promShape, { depth: 4.0, bevelEnabled: false });
  promGeo.rotateX(-Math.PI / 2);
  promGeo.translate(0, deckY - 4.0, 0);
  const promMesh = new THREE.Mesh(promGeo, concreteMat);
  promMesh.receiveShadow = true;
  promMesh.castShadow = false;
  staticGroup.add(promMesh);

  // Coping strip along Circular Quay waterfront edge
  const quayLen = Math.hypot(244, 14);
  const quayCoping = new THREE.Mesh(new THREE.BoxGeometry(quayLen, 0.42, 1.3), darkConcreteMat);
  quayCoping.position.set(-134, deckY + 0.08, 171);
  quayCoping.rotation.y = -Math.atan2(14, 244);
  staticGroup.add(quayCoping);

  // Ferry Wharves 2..6 canopies seated on extended aprons overlapping solidly into the promenade
  const wharves = [
    { x: -41, z: 146, rotY: -0.05 },  // Wharf 2
    { x: -91, z: 139, rotY: -0.05 },  // Wharf 3
    { x: -136, z: 138, rotY: -0.05 }, // Wharf 4
    { x: -181, z: 133, rotY: -0.05 }, // Wharf 5
    { x: -229, z: 136, rotY: -0.05 }, // Wharf 6
  ];
  const archShape = new THREE.Shape();
  archShape.moveTo(-7.4, 0);
  archShape.absarc(0, 0, 7.4, Math.PI, 0, true);
  archShape.lineTo(-7.4, 0);
  const wharfRoofGeo = new THREE.ExtrudeGeometry(archShape, { depth: 44, bevelEnabled: false, curveSegments: 12 });
  wharfRoofGeo.translate(0, 0, -22);
  wharfRoofGeo.scale(1.0, 0.42, 1.0);

  for (const w of wharves) {
    const wg = new THREE.Group();
    wg.position.set(w.x, deckY, w.z);
    wg.rotation.y = w.rotY;

    // Extended concrete apron reaching from pontoon (-25) all the way south into promenade (+48)
    const apron = new THREE.Mesh(new THREE.BoxGeometry(16.8, 3.6, 73), concreteMat);
    apron.position.set(0, -1.8, 11.5);
    apron.receiveShadow = true;
    wg.add(apron);

    // Glazed passenger waiting shed beneath arched canopy
    const wall = new THREE.Mesh(new THREE.BoxGeometry(11.6, 3.8, 36), glassMat);
    wall.position.set(0, 1.9, 4);
    wg.add(wall);

    // Exact arched green barrel roof curving over the entire wharf
    const roof = new THREE.Mesh(wharfRoofGeo, ferryGreenMat);
    roof.position.set(0, 3.8, 2);
    roof.castShadow = true;
    wg.add(roof);

    // Cream fascia band along jetty sides
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(15.0, 0.65, 44.4), creamMat);
    fascia.position.set(0, 3.8, 2);
    wg.add(fascia);

    // Front pontoon overhang & boarding ramp
    const pontoon = new THREE.Mesh(new THREE.BoxGeometry(14.0, 1.0, 10.0), darkConcreteMat);
    pontoon.position.set(0, -1.2, -26);
    wg.add(pontoon);

    staticGroup.add(wg);
  }

  // 2. Elevated Circular Quay Station + Cahill Expressway stacked directly above it
  // Main viaduct from OSM: (-407.0, 205.5) -> (6.5, 253.0), then east ramp down to Botanic Garden road
  const pW = new THREE.Vector3(-407.0, 0, 209.6);
  const pE = new THREE.Vector3(6.5, 0, 253.0);
  const spanDir = new THREE.Vector3().subVectors(pE, pW);
  const spanLen = spanDir.length();
  const midPt = new THREE.Vector3().addVectors(pW, pE).multiplyScalar(0.5);
  const rotY = -Math.atan2(spanDir.z, spanDir.x); // local +X points east along viaduct

  const viaGroup = new THREE.Group();
  viaGroup.position.set(midPt.x, 0, midPt.z);
  viaGroup.rotation.y = rotY;
  const gY = Math.max(2.6, getElevation(midPt.x, midPt.z));

  // Long viaduct deck supporting rail tracks (y = 11.8 m) + raised Cahill Expressway (y = 18.2 m)
  const railDeckY = gY + 9.2;
  const expyDeckY = quayDeckY(getElevation); // the roadway itself is drawn in decks.js

  const railSlab = new THREE.Mesh(new THREE.BoxGeometry(spanLen + 20, 1.4, 24), concreteMat);
  railSlab.position.set(2, railDeckY - 0.7, 0);
  railSlab.castShadow = true;
  railSlab.receiveShadow = true;
  viaGroup.add(railSlab);

  // Glazed Circular Quay station concourse & platforms (centered ~x=-164 in world -> +40 local X)
  const stLen = 172;
  const stGlass = new THREE.Mesh(new THREE.BoxGeometry(stLen, expyDeckY - railDeckY - 1.6, 18.6), glassMat);
  stGlass.position.set(36, (railDeckY + expyDeckY) * 0.5 - 0.6, 0);
  viaGroup.add(stGlass);

  // Lower concourse colonnade plinth
  const stBase = new THREE.Mesh(new THREE.BoxGeometry(stLen, railDeckY - gY - 0.8, 19), concreteMat);
  stBase.position.set(36, gY + (railDeckY - gY) * 0.5 - 0.5, 0);
  viaGroup.add(stBase);

  // Columns: up to the expressway beside the station, only up to the railway west of it
  for (let lx = -spanLen * 0.48; lx <= spanLen * 0.48; lx += 22) {
    const top = lx > -92 ? expyDeckY - 0.8 : railDeckY - 0.8;
    for (const sz of [-8.8, 8.8]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(1.8, top - gY + 1.2, 1.8), darkConcreteMat);
      col.position.set(lx, (top + gY - 1.2) * 0.5, sz);
      viaGroup.add(col);
    }
  }
  staticGroup.add(viaGroup);

  const rampEndY = getElevation(69.0, 266.0) - 0.8;
  // Sandstone abutment & City Circle east tunnel portal tucked cleanly into the bluff
  const abY = getElevation(68, 265);
  const abut = new THREE.Mesh(new THREE.BoxGeometry(16, Math.max(6, rampEndY - Math.min(2, abY) + 4), 15), concreteMat);
  abut.position.set(70, rampEndY - Math.max(6, rampEndY - Math.min(2, abY) + 4) * 0.5 - 0.2, 265.5);
  abut.rotation.y = -0.22;
  staticGroup.add(abut);

  const railPortalGroup = new THREE.Group();
  railPortalGroup.position.set(22, 0, 255.2);
  railPortalGroup.rotation.y = -0.115;
  const portalWall = new THREE.Mesh(new THREE.BoxGeometry(16, expyDeckY - gY - 0.4, 19.5), concreteMat);
  portalWall.position.set(0, (gY - 1 + expyDeckY - 1.4) * 0.5, 0);
  const portalDark = new THREE.Mesh(new THREE.BoxGeometry(1.0, railDeckY - gY + 1.2, 16.5), new THREE.MeshStandardMaterial({ color: 0x16191c, roughness: 0.96 }));
  portalDark.position.set(-8.1, gY + (railDeckY - gY) * 0.5, 0);
  railPortalGroup.add(portalWall, portalDark);
  staticGroup.add(railPortalGroup);

  // The railway leaves the viaduct into its tunnel under The Rocks
  staticGroup.add(buildTunnelPortal({
    from: [-398, 210.6], to: [-424, 207.6], width: 18.5, floorY: railDeckY, height: 4.4, getElevation, stoneMat: concreteMat,
  }));

  // 3. 1845 Customs House (-151.0, 318.8) on Alfred Street
  const chX = -151.0, chZ = 318.8;
  const chY = Math.max(2.6, getElevation(chX, chZ));
  addPedestrianObstacle(chX, chZ, 28);

  const chGroup = new THREE.Group();
  chGroup.position.set(chX, chY - 0.6, chZ);
  chGroup.rotation.y = 0.08;

  const chBody = new THREE.Mesh(new THREE.BoxGeometry(44, 21, 36), stoneMat);
  chBody.position.set(0, 10.5, 0);
  chBody.castShadow = true;
  chBody.receiveShadow = true;
  chGroup.add(chBody);

  // North-facing classical colonnade portico facing Sydney Cove
  for (let i = -3; i <= 3; i++) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, 14.5, 8), stoneMat);
    col.position.set(i * 4.4, 9.5, -18.8);
    chGroup.add(col);
  }
  const entab = new THREE.Mesh(new THREE.BoxGeometry(34, 2.8, 3.4), stoneMat);
  entab.position.set(0, 17.6, -18.5);
  chGroup.add(entab);
  const pedShape = new THREE.Shape();
  pedShape.moveTo(-17.0, 0);
  pedShape.lineTo(17.0, 0);
  pedShape.lineTo(0, 5.2);
  pedShape.closePath();
  const pediment = new THREE.Mesh(new THREE.ExtrudeGeometry(pedShape, { depth: 3.4, bevelEnabled: false }), stoneMat);
  pediment.position.set(0, 19.0, -20.2);
  chGroup.add(pediment);

  // Classical clock face centered beneath the pediment
  const clockRim = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 0.45, 16), creamMat);
  clockRim.rotation.x = Math.PI / 2;
  clockRim.position.set(0, 21.0, -20.3);
  chGroup.add(clockRim);

  // Copper mansard roof crown & recessed window bands on all 4 facades
  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(42.5, 2.6, 34.5), copperMat);
  roofCap.position.set(0, 22.2, 0);
  chGroup.add(roofCap);

  const winBand1 = new THREE.Mesh(new THREE.BoxGeometry(44.4, 3.4, 30.0), glassMat);
  winBand1.position.set(0, 8.5, 0);
  const winBand2 = new THREE.Mesh(new THREE.BoxGeometry(44.4, 3.4, 30.0), glassMat);
  winBand2.position.set(0, 14.5, 0);
  const northWins = new THREE.Mesh(new THREE.BoxGeometry(28.0, 10.5, 0.4), glassMat);
  northWins.position.set(0, 9.8, -18.05);
  chGroup.add(winBand1, winBand2, northWins);

  staticGroup.add(chGroup);
  mergeStatic(staticGroup);
  group.add(staticGroup);

  const halos = [
    { position: [-136, 9, 140], radius: 34, color: 0xffe0a8, strength: 0.24 },
    { position: [-151, 22, 306], radius: 30, color: 0xffd084, strength: 0.28 },
    { position: [-136, 12, 165], radius: 64, color: 0x26d0ff, strength: 0.34, theme: 'vivid', pulse: 0.16 },
  ];

  let activeTheme = 'normal';
  function setAppearance(id) {
    activeTheme = id || 'normal';
    stoneUplight.uUplightMode.value = id === 'vivid' ? 1 : id === 'nye' ? 2 : 0;
  }

  function update(elapsed, nightFactor) {
    stoneUplight.uUplightTime.value = elapsed;
    stoneMat.emissiveIntensity = nightFactor * (activeTheme === 'vivid' ? 0.65 : 0.30);
    glassMat.emissiveIntensity = nightFactor * 0.78;
  }

  return { group, halos, update, setAppearance };
}
