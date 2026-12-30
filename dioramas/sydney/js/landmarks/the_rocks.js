import * as THREE from 'three';
import { WATER_LEVEL } from '../config.js';
import { mergeStatic } from '../batch.js';
import { getSandstoneTexture, applyUplightShader } from './shared.js';
import { addPedestrianObstacle } from '../pedestrians.js';

/**
 * The Rocks (western shore of Sydney Cove / Warrane):
 * - 1850s Campbell's Stores: 11 golden sandstone gabled warehouse bays matched to exact OSM
 *   footprint b[2513] (-305.9, -242.8), 90.0 x 16.9 m, bearing +27.2 deg along Campbells Cove
 * - Overseas Passenger Terminal (OPT): glazed cruise ship terminal matched to exact OSM footprint
 *   b[324] (-221, -133), ~154 m long, bearing -9.0 deg along West Circular Quay, with horizontal
 *   mullions, structural portal frames, roof terrace canopy, and braced boarding gantries
 * (Heritage sandstone & brick terraces along George St North remain from the mapped OSM buildings
 *  so nothing collides with mapped streets or buildings.)
 */
export function buildTheRocks(getElevation) {
  const group = new THREE.Group();
  group.name = 'TheRocks';

  const sandstoneTex = getSandstoneTexture();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xcfaa72,
    map: sandstoneTex,
    roughness: 0.88,
    emissive: new THREE.Color(0xffcf88),
    emissiveIntensity: 0.0,
  });
  const stoneUplight = applyUplightShader(stoneMat, { height: 18, span: 95, baseBoost: 1.15, topKeep: 0.32 });

  const slateMat = new THREE.MeshStandardMaterial({ name: 'LandmarkRoof', color: 0x3b4147, roughness: 0.82 });
  const awningMat = new THREE.MeshStandardMaterial({ color: 0x2f3b44, roughness: 0.65, metalness: 0.28 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xd8dde2, roughness: 0.42, metalness: 0.45 });
  const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x454e57, roughness: 0.55, metalness: 0.48 });
  const apronMat = new THREE.MeshStandardMaterial({ name: 'TheRocksApron', color: 0xbcb8af, roughness: 0.88 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x243b4f,
    emissive: new THREE.Color(0xffd28e),
    emissiveIntensity: 0.0,
    roughness: 0.20,
    metalness: 0.52,
  });
  const warmWinMat = new THREE.MeshStandardMaterial({
    color: 0x22303c,
    emissive: new THREE.Color(0xffc97a),
    emissiveIntensity: 0.0,
    roughness: 0.22,
    metalness: 0.40,
  });

  const staticGroup = new THREE.Group();

  // 1. Campbell's Stores: 11 sandstone gabled warehouse bays oriented along Campbells Cove (+Z bearing = +27.2 deg)
  const csX = -305.9, csZ = -242.8;
  const csY = Math.max(2.6, getElevation(csX, csZ));
  const csGroup = new THREE.Group();
  csGroup.position.set(csX, csY - 0.5, csZ);
  csGroup.rotation.y = 0.475; // +27.2 deg exact OSM edge bearing!

  const bays = 11;
  const bayL = 8.1; // along local Z -> 11 * 8.1 = 89.1 m total
  const bayW = 16.4; // east-west depth facing Campbells Cove
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-bayL * 0.51, 0);
  gableShape.lineTo(bayL * 0.51, 0);
  gableShape.lineTo(0, 3.6);
  gableShape.closePath();
  // Extrude along X so the triangular gable peak faces east across Campbells Cove!
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: bayW + 0.6, bevelEnabled: false });
  gableGeo.rotateY(Math.PI / 2);
  gableGeo.translate(-(bayW + 0.6) * 0.5, 0, 0);

  for (let i = 0; i < bays; i++) {
    const bz = (i - (bays - 1) * 0.5) * bayL;
    const h = 10.6 + (i % 3 === 1 ? 0.6 : 0);
    const body = new THREE.Mesh(new THREE.BoxGeometry(bayW, h, bayL - 0.14), stoneMat);
    body.position.set(0, h * 0.5, bz);
    body.castShadow = true;
    body.receiveShadow = true;
    csGroup.add(body);

    const roof = new THREE.Mesh(gableGeo, slateMat);
    roof.position.set(0, h + 0.1, bz);
    csGroup.add(roof);

    // Waterfront arched-feel dining colonnade & upper warehouse windows on both faces
    const lowWin = new THREE.Mesh(new THREE.BoxGeometry(bayW + 0.56, 2.7, bayL * 0.62), warmWinMat);
    lowWin.position.set(0, 2.1, bz);
    const upWin = new THREE.Mesh(new THREE.BoxGeometry(bayW + 0.48, 2.0, bayL * 0.44), warmWinMat);
    upWin.position.set(0, 6.8, bz);
    csGroup.add(lowWin, upWin);

    // Harbourside café awning
    const awning = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.25, bayL - 0.4), awningMat);
    awning.position.set(bayW * 0.5 + 1.1, 3.8, bz);
    awning.rotation.z = -0.18;
    csGroup.add(awning);
  }
  staticGroup.add(csGroup);
  addPedestrianObstacle(csX, csZ, 32);

  // 2. Overseas Passenger Terminal (OPT): exact OSM footprint (-221, -133), bearing -9.0 deg
  const optX = -221.0, optZ = -133.0;
  const optDeckY = WATER_LEVEL + 2.2;
  const optGroup = new THREE.Group();
  optGroup.position.set(optX, optDeckY, optZ);
  optGroup.rotation.y = -0.157; // -9.0 deg exact OSM edge bearing!

  // Concrete cruise wharf apron extending solidly down to seabed (-2.5 m)
  const apronH = optDeckY + 2.5;
  const apron = new THREE.Mesh(new THREE.BoxGeometry(36, apronH, 160), apronMat);
  apron.position.set(2, -apronH * 0.5 + 0.25, 0);
  apron.receiveShadow = true;
  optGroup.add(apron);

  // Modern 2-tier glazed hall recessed behind steel portal frames
  const hall = new THREE.Mesh(new THREE.BoxGeometry(21, 10.6, 140), glassMat);
  hall.position.set(-2.5, 5.5, 0);
  optGroup.add(hall);

  // Horizontal structural floor spandrel bands & window mullions so facade reads crisply day & night
  for (const sy of [3.8, 7.6, 10.6]) {
    const spandrel = new THREE.Mesh(new THREE.BoxGeometry(22.0, 0.55, 141.4), steelMat);
    spandrel.position.set(-2.5, sy, 0);
    optGroup.add(spandrel);
  }

  // Sweeping overhanging roof canopy & upper viewing deck parapet
  const roof = new THREE.Mesh(new THREE.BoxGeometry(28.5, 1.1, 148), steelMat);
  roof.position.set(-0.5, 11.4, 0);
  roof.castShadow = true;
  optGroup.add(roof);
  const terraceRail = new THREE.Mesh(new THREE.BoxGeometry(27.8, 0.7, 147.2), darkSteelMat);
  terraceRail.position.set(-0.5, 12.35, 0);
  optGroup.add(terraceRail);

  for (let z = -66; z <= 66; z += 16.5) {
    const colE = new THREE.Mesh(new THREE.BoxGeometry(0.9, 11.8, 0.9), darkSteelMat);
    colE.position.set(10.5, 5.9, z);
    const colW = new THREE.Mesh(new THREE.BoxGeometry(0.9, 11.8, 0.9), darkSteelMat);
    colW.position.set(-13.2, 5.9, z);
    const mullionE = new THREE.Mesh(new THREE.BoxGeometry(0.4, 10.6, 0.4), darkSteelMat);
    mullionE.position.set(8.35, 5.5, z + 8.25);
    optGroup.add(colE, colW, mullionE);
  }

  // Two braced passenger boarding gantries projecting east toward berthed cruise ship
  for (const gz of [-28, 22]) {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(4.2, 10.4, 5.8), steelMat);
    tower.position.set(12.2, 5.2, gz);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(10.0, 2.8, 4.6), steelMat);
    bridge.position.set(15.2, 8.6, gz);
    const gangGlass = new THREE.Mesh(new THREE.BoxGeometry(9.2, 1.3, 5.0), warmWinMat);
    gangGlass.position.set(15.2, 8.6, gz);
    const leg1 = new THREE.Mesh(new THREE.BoxGeometry(0.6, 8.0, 0.6), darkSteelMat);
    leg1.position.set(18.5, 4.0, gz - 1.8);
    const leg2 = new THREE.Mesh(new THREE.BoxGeometry(0.6, 8.0, 0.6), darkSteelMat);
    leg2.position.set(18.5, 4.0, gz + 1.8);
    optGroup.add(tower, bridge, gangGlass, leg1, leg2);
  }
  staticGroup.add(optGroup);
  addPedestrianObstacle(optX, optZ, 26);

  mergeStatic(staticGroup);
  group.add(staticGroup);

  const halos = [
    { position: [optX + 4, 12, optZ], radius: 36, color: 0xffd699, strength: 0.24 },
    { position: [csX, 11, csZ], radius: 30, color: 0xffc670, strength: 0.24 },
  ];

  function setAppearance(id) {
    stoneUplight.uUplightMode.value = id === 'vivid' ? 1 : id === 'nye' ? 2 : 0;
  }

  function update(elapsed, nightFactor) {
    stoneUplight.uUplightTime.value = elapsed;
    stoneMat.emissiveIntensity = nightFactor * 0.26;
    glassMat.emissiveIntensity = nightFactor * 0.42;
    warmWinMat.emissiveIntensity = nightFactor * 0.65;
  }

  return { group, halos, update, setAppearance };
}
