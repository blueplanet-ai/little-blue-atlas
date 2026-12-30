import * as THREE from 'three';
import { mergeStatic } from '../batch.js';
import { APPEARANCES, latLonToXZ } from '../config.js';
import { getAshlarTexture, applyUplightShader, addFoundation } from './shared.js';

/**
 * District Landmark Accents (ultra-lightweight merged static landmarks):
 * - Colonne Vendôme (1810, Place Vendôme): 44.3 m bronze-clad triumphal column crowned by Napoleon
 * - Sainte-Chapelle (1248, Île de la Cité): Royal Gothic jewel-box chapel & 75 m openwork spire
 */

export function buildColonneVendome(getElevation) {
  const pos = latLonToXZ(48.86747, 2.32944); // Exact center of Place Vendôme (779.2, -552.3)
  const baseY = Math.max(4.5, getElevation(pos.x, pos.z));

  const root = new THREE.Group();
  root.name = 'Landmark_ColonneVendome';
  root.position.set(pos.x, baseY, pos.z);
  root.rotation.y = (-18.5 * Math.PI) / 180;

  const ashlarTex = getAshlarTexture();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xd9ceba,
    map: ashlarTex,
    roughness: 0.84,
    metalness: 0.04,
    emissive: new THREE.Color(0xffd28c),
    emissiveIntensity: 0.0,
  });
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: 0x45695b, // Patinated Austerlitz cannon-bronze column shaft & Napoleon statue
    roughness: 0.42,
    metalness: 0.56,
    emissive: new THREE.Color(0x88b89e),
    emissiveIntensity: 0.0,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xebc046,
    roughness: 0.25,
    metalness: 0.86,
    emissive: new THREE.Color(0xffd055),
    emissiveIntensity: 0.0,
  });
  const stoneUplight = applyUplightShader(stoneMat, { height: 44, span: 10, baseBoost: 1.25, topKeep: 0.40, roofDamp: 0.80 });
  const bronzeUplight = applyUplightShader(bronzeMat, { height: 44, span: 6, baseBoost: 1.10, topKeep: 0.45, roofDamp: 0.70 });

  // Stepped circular granite curb & square bronze-clad pedestal (y = 0..7.2 m)
  const curb = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.6, 1.9, 12), stoneMat);
  curb.position.y = -0.05;
  const pedBase = new THREE.Mesh(new THREE.BoxGeometry(6.2, 1.8, 6.2), stoneMat);
  pedBase.position.y = 1.6;
  const pedBody = new THREE.Mesh(new THREE.BoxGeometry(5.0, 4.8, 5.0), bronzeMat);
  pedBody.position.y = 4.9;
  pedBody.castShadow = true;
  const pedCap = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.0, 5.8), bronzeMat);
  pedCap.position.y = 7.6;
  root.add(curb, pedBase, pedBody, pedCap);

  // 4 gilded imperial corner eagles atop the pedestal cornice
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const eagle = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), goldMat);
      eagle.position.set(sx * 2.4, 8.4, sz * 2.4);
      root.add(eagle);
    }
  }

  // 30 m green-bronze triumphal column shaft (y = 8.1..38.0 m) with subtle relief collar bands
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.95, 29.8, 12), bronzeMat);
  shaft.position.y = 23.0;
  shaft.castShadow = true;
  root.add(shaft);
  for (let ry = 11; ry <= 35; ry += 4.8) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(1.88, 0.14, 4, 12), goldMat);
    band.rotation.x = Math.PI / 2;
    band.position.y = ry;
    root.add(band);
  }

  // Viewing gallery platform, dome cupola & 3.6 m Napoleon statue (peaking at 44.3 m!)
  const gallery = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.4, 4.4), bronzeMat);
  gallery.position.y = 38.5;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1.75, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), bronzeMat);
  dome.position.y = 39.2;
  const napBody = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.65, 3.2, 6), bronzeMat);
  napBody.position.y = 42.2;
  const napHead = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), bronzeMat);
  napHead.position.y = 44.1;
  root.add(gallery, dome, napBody, napHead);

  mergeStatic(root);

  let gain = 1.0;
  function setAppearance(id) {
    const cfg = APPEARANCES[id]?.landmarkLights || APPEARANCES.normal.landmarkLights;
    gain = cfg.uplightGain ?? 1.0;
    stoneMat.emissive.setHex(cfg.uplightHex);
    const mode = id === 'christmas' ? 1 : 0;
    stoneUplight.uUplightMode.value = mode;
    bronzeUplight.uUplightMode.value = mode;
  }

  function update(elapsed, nightFactor) {
    const g = Math.pow(nightFactor, 1.25) * gain;
    stoneUplight.uUplightTime.value = elapsed;
    bronzeUplight.uUplightTime.value = elapsed;
    stoneMat.emissiveIntensity = g * 0.34;
    bronzeMat.emissiveIntensity = g * 0.30;
    goldMat.emissiveIntensity = g * 1.15;
  }

  return { group: root, update, setAppearance };
}

export function buildSainteChapelle(getElevation) {
  const pos = latLonToXZ(48.85537, 2.34507); // Exact IGN Sainte-Chapelle center (1924.1, 792.3)
  const baseY = Math.max(3.5, getElevation(pos.x, pos.z));

  const root = new THREE.Group();
  root.name = 'Landmark_SainteChapelle';
  root.position.set(pos.x, baseY, pos.z);
  root.rotation.y = (-26.0 * Math.PI) / 180;

  const ashlarTex = getAshlarTexture();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xdccfb8,
    map: ashlarTex,
    roughness: 0.86,
    metalness: 0.03,
    emissive: new THREE.Color(0xffd28c),
    emissiveIntensity: 0.0,
  });
  const stoneUplight = applyUplightShader(stoneMat, { height: 42, span: 38, baseBoost: 1.05, topKeep: 0.32, roofDamp: 0.86 });
  const stainedGlassMat = new THREE.MeshStandardMaterial({
    color: 0x3b3574, // Famous radiant royal cobalt-violet & ruby Rayonnant stained glass
    emissive: new THREE.Color(0xd684ff),
    emissiveIntensity: 0.0,
    roughness: 0.22,
    metalness: 0.15,
  });
  const slateMat = new THREE.MeshStandardMaterial({
    name: 'LandmarkRoof',
    color: 0x3f4a55,
    roughness: 0.50,
    metalness: 0.36,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xefc244,
    roughness: 0.24,
    metalness: 0.86,
    emissive: new THREE.Color(0xffd050),
    emissiveIntensity: 0.0,
  });

  // Lower chapel stone base (y = 0..7.5 m) & slender upper stained-glass reliquary hall (y = 7.5..22.5 m)
  const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(34, 7.8, 16.5), stoneMat);
  lowerBody.position.set(0, 3.9, 0);
  lowerBody.castShadow = true;
  const glassCore = new THREE.Mesh(new THREE.BoxGeometry(32.5, 14.5, 14.8), stainedGlassMat);
  glassCore.position.set(0, 15.0, 0);
  const apseGlass = new THREE.Mesh(new THREE.CylinderGeometry(7.3, 7.3, 14.5, 8, 1, false, 0, Math.PI), stainedGlassMat);
  apseGlass.position.set(16.2, 15.0, 0);
  root.add(lowerBody, glassCore, apseGlass);
  addFoundation(root, stoneMat, 38, 18.6, -0.5, 0);

  // Exterior Gothic buttresses & pointed pinnacles framing the 15 m tall stained-glass bays
  for (let bx = -15; bx <= 15; bx += 6) {
    for (const sz of [-1, 1]) {
      const but = new THREE.Mesh(new THREE.BoxGeometry(1.5, 22.8, 2.2), stoneMat);
      but.position.set(bx, 11.4, sz * 8.1);
      const pin = new THREE.Mesh(new THREE.ConeGeometry(0.85, 5.2, 4), stoneMat);
      pin.position.set(bx, 25.4, sz * 8.1);
      root.add(but, pin);
    }
  }
  // West facade twin stair turrets & rose window
  for (const sz of [-1, 1]) {
    const tur = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.6, 30.0, 6), stoneMat);
    tur.position.set(-17.4, 15.0, sz * 7.6);
    const tCap = new THREE.Mesh(new THREE.ConeGeometry(1.5, 6.5, 6), stoneMat);
    tCap.position.set(-17.4, 33.2, sz * 7.6);
    root.add(tur, tCap);
  }
  const westRose = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 0.8, 14), stainedGlassMat);
  westRose.rotation.z = Math.PI / 2;
  westRose.position.set(-17.2, 19.2, 0);
  root.add(westRose);

  // Steep pitched Gothic slate roof (y = 22.4..33.8 m) with gilded ridge cresting
  const roofShape = new THREE.Shape([new THREE.Vector2(-8.2, 0), new THREE.Vector2(8.2, 0), new THREE.Vector2(0, 11.4)]);
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 34, bevelEnabled: false });
  roofGeo.rotateY(Math.PI / 2);
  const roof = new THREE.Mesh(roofGeo, slateMat);
  roof.position.set(-17, 22.4, 0);
  roof.castShadow = true;
  const apseRoof = new THREE.Mesh(new THREE.ConeGeometry(8.1, 11.4, 8, 1, false, 0, Math.PI), slateMat);
  apseRoof.position.set(17, 28.1, 0);
  const ridgeGold = new THREE.Mesh(new THREE.BoxGeometry(33, 0.8, 0.4), goldMat);
  ridgeGold.position.set(0, 34.0, 0);
  root.add(roof, apseRoof, ridgeGold);

  // Iconic 75 m slender Gothic needle spire (flèche, Lassus 1853) rising 33 m above the roof!
  const sx = 9.0;
  const spireBase = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.1, 10.0, 8), slateMat);
  spireBase.position.set(sx, 38.0, 0);
  const spireRing = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.25, 4, 8), goldMat);
  spireRing.rotation.x = Math.PI / 2;
  spireRing.position.set(sx, 43.2, 0);
  const spireNeedle = new THREE.Mesh(new THREE.ConeGeometry(2.15, 29.0, 8), slateMat);
  spireNeedle.position.set(sx, 57.5, 0);
  const spireCross = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.20, 4.4, 5), goldMat);
  spireCross.position.set(sx, 73.2, 0);
  root.add(spireBase, spireRing, spireNeedle, spireCross);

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
    stoneMat.emissiveIntensity = g * 0.34;
    stainedGlassMat.emissiveIntensity = g * 1.45;
    goldMat.emissiveIntensity = g * 1.15;
  }

  return { group: root, update, setAppearance };
}
