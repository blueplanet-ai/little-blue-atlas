import * as THREE from 'three';
import { mergeStatic } from '../batch.js';
import { APPEARANCES, latLonToXZ } from '../config.js';
import { getAshlarTexture, applyUplightShader, addFoundation } from './shared.js';

/**
 * Landmark 5: Palais de Chaillot & Jardins du Trocadéro (1937, Carlu, Boileau & Azéma)
 * Two symmetrical curved Art Deco / stripped-classical limestone wings flanking the
 * open Parvis des Droits de l'Homme terrace, overlooking the stepped Warsaw Fountain
 * basin and cascading pools descending toward the Pont d'Iéna & Eiffel Tower.
 */
export function buildTrocadero(getElevation) {
  const pos = latLonToXZ(48.86222, 2.28836);
  const baseY = Math.max(20.0, getElevation(pos.x, pos.z));

  const root = new THREE.Group();
  root.name = 'Landmark_Trocadero';
  root.position.set(pos.x, baseY, pos.z);
  // Local +X runs NE, local +Z faces SE directly across the Seine to the Eiffel Tower
  root.rotation.y = Math.PI / 4;

  const ashlarTex = getAshlarTexture();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xe2d8c5,
    map: ashlarTex,
    roughness: 0.84,
    metalness: 0.03,
    emissive: new THREE.Color(0xffd28c),
    emissiveIntensity: 0.0,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xc8bca6,
    map: ashlarTex,
    roughness: 0.88,
    metalness: 0.04,
    emissive: new THREE.Color(0xffc878),
    emissiveIntensity: 0.0,
  });
  const stoneUplight = applyUplightShader(stoneMat, { height: 28, span: 380, baseBoost: 1.05, topKeep: 0.25, roofDamp: 0.90 });
  const trimUplight = applyUplightShader(trimMat, { height: 28, span: 380, baseBoost: 0.85, topKeep: 0.18, roofDamp: 0.92 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x364656,
    emissive: new THREE.Color(0xffce7e),
    emissiveIntensity: 0.0,
    roughness: 0.28,
    metalness: 0.35,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xe4b844,
    roughness: 0.28,
    metalness: 0.84,
    emissive: new THREE.Color(0xffcc55),
    emissiveIntensity: 0.0,
  });
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x459cb4,
    roughness: 0.16,
    metalness: 0.32,
    emissive: new THREE.Color(0x286a82),
    emissiveIntensity: 0.0,
  });
  const sprayMat = new THREE.MeshStandardMaterial({
    color: 0xf4f9fc,
    emissive: new THREE.Color(0xffe4b8),
    emissiveIntensity: 0.0,
    roughness: 0.38,
    transparent: true,
    opacity: 0.78,
  });

  // 1. Parvis des Droits de l'Homme elevated open terrace (between the two pavilions)
  const parvis = new THREE.Mesh(new THREE.BoxGeometry(82, 8.0, 56), trimMat);
  parvis.position.set(0, -2.5, 6);
  parvis.receiveShadow = true;
  root.add(parvis);

  // Monumental descending terrace stairs from Parvis toward the Warsaw Fountain
  for (let s = 0; s < 4; s++) {
    const sz = 38 + s * 11;
    const wx = pos.x + sz * Math.SQRT1_2;
    const wz = pos.z + sz * Math.SQRT1_2;
    const stepY = Math.max(getElevation(wx, wz) - baseY + 0.6, -1.2 - s * 2.2);
    const step = new THREE.Mesh(new THREE.BoxGeometry(72 - s * 4, 9.6, 12.5), trimMat);
    step.position.set(0, stepY - 4.4, sz);
    root.add(step);
  }

  // 2. Two symmetrical curved Palais de Chaillot wings (Passy SW wing sx=-1, Paris NE wing sx=+1)
  for (const sx of [-1, 1]) {
    // Tall monumental entrance pavilion flanking the Parvis (x = ±48..±74)
    const pavX = sx * 52;
    const pav = new THREE.Mesh(new THREE.BoxGeometry(28, 25, 36), stoneMat);
    pav.position.set(pavX, 12.5, -2);
    pav.castShadow = true;
    pav.receiveShadow = true;
    root.add(pav);
    addFoundation(root, trimMat, 28, 36, pavX, -2, 10);

    // Tall vertical fluted window bays on front & Parvis sides
    const winFace = new THREE.Mesh(new THREE.BoxGeometry(20, 17, 36.6), glassMat);
    winFace.position.set(pavX, 12.5, -2);
    root.add(winFace);
    for (let cx = -8; cx <= 8; cx += 4) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(1.5, 22, 37.2), stoneMat);
      col.position.set(pavX + cx, 12.0, -2);
      root.add(col);
    }
    // Crown attic cornice + gilded Paul Valéry inscription frieze + sculpted Art Deco allegorical bronze group
    const crown = new THREE.Mesh(new THREE.BoxGeometry(30, 2.6, 38), trimMat);
    crown.position.set(pavX, 25.5, -2);
    const goldBand = new THREE.Mesh(new THREE.BoxGeometry(27, 1.1, 0.6), goldMat);
    goldBand.position.set(pavX, 23.6, 16.5);
    root.add(crown, goldBand);

    // Sculpted gilded bronze Art Deco figure (stepped plinth + standing figure + arched arm/wings)
    const stX = pavX - sx * 9.5;
    const stPlinth = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.0, 4.4), trimMat);
    stPlinth.position.set(stX, 27.6, 12);
    const stBody = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.15, 4.6, 6), goldMat);
    stBody.position.set(stX, 30.8, 12);
    const stHead = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 0), goldMat);
    stHead.position.set(stX, 33.5, 12);
    const stArm = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.75, 1.1), goldMat);
    stArm.position.set(stX, 32.0, 12);
    stArm.rotation.z = sx * 0.35;
    root.add(stPlinth, stBody, stHead, stArm);

    // Sweeping curved wing (6 articulated segments curving gently forward toward +Z)
    const segs = 6;
    for (let k = 0; k < segs; k++) {
      const t0 = k / segs;
      const t1 = (k + 1) / segs;
      const tm = (t0 + t1) * 0.5;
      const arcAngle = tm * 0.62;
      const wx = sx * (66 + tm * 124);
      const wz = -4 + Math.pow(tm, 1.65) * 62;
      const segW = 24.5;
      const segD = 22.0;
      const segH = 21.0;

      const segGroup = new THREE.Group();
      segGroup.position.set(wx, 0, wz);
      segGroup.rotation.y = -sx * arcAngle;

      const body = new THREE.Mesh(new THREE.BoxGeometry(segW, segH, segD), stoneMat);
      body.position.y = segH * 0.5;
      body.castShadow = true;
      body.receiveShadow = true;
      segGroup.add(body);
      addFoundation(segGroup, trimMat, segW, segD, 0, 0, 10);

      const glassStrip = new THREE.Mesh(new THREE.BoxGeometry(segW - 1.5, 13.5, segD + 0.5), glassMat);
      glassStrip.position.y = 11.2;
      segGroup.add(glassStrip);

      // Colonnade pilasters along the sweeping facade
      for (let px = -9; px <= 9; px += 4.5) {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(1.3, 19.5, segD + 1.0), stoneMat);
        pil.position.set(px, 10.2, 0);
        segGroup.add(pil);
      }

      const roofCornice = new THREE.Mesh(new THREE.BoxGeometry(segW + 0.8, 2.0, segD + 1.4), trimMat);
      roofCornice.position.y = segH + 0.8;
      segGroup.add(roofCornice);

      root.add(segGroup);
    }

    // End rotunda / corner pavilion anchoring each curved arm
    const endX = sx * 188;
    const endZ = 58;
    const endPav = new THREE.Mesh(new THREE.BoxGeometry(24, 22, 24), stoneMat);
    endPav.position.set(endX, 11, endZ);
    endPav.rotation.y = -sx * 0.62;
    endPav.castShadow = true;
    root.add(endPav);
    addFoundation(root, trimMat, 24, 24, endX, endZ, 10).rotation.y = -sx * 0.62;
  }

  // 3. Cascading Fontaine de Varsovie (Warsaw Fountain) terraced reflecting pools descending toward Seine
  const sampleSlopeY = (localZ) => {
    const wx = pos.x + localZ * Math.SQRT1_2;
    const wz = pos.z + localZ * Math.SQRT1_2;
    return getElevation(wx, wz) - baseY;
  };
  const pools = [
    { z: 102, len: 34, w: 26 },
    { z: 158, len: 74, w: 26 },
  ];
  const plumeGroup = new THREE.Group();
  plumeGroup.name = 'WarsawWaterCannons';
  for (const pool of pools) {
    const yHi = sampleSlopeY(pool.z - pool.len * 0.45);
    const yLo = sampleSlopeY(pool.z + pool.len * 0.45);
    const yTop = Math.max(yHi, yLo) + 1.2;
    const wallH = Math.max(4.0, (yTop - Math.min(yHi, yLo)) + 2.8);
    const basinRim = new THREE.Mesh(new THREE.BoxGeometry(pool.w + 4, wallH, pool.len + 4), trimMat);
    basinRim.position.set(0, yTop - wallH * 0.5, pool.z);
    basinRim.receiveShadow = true;
    root.add(basinRim);

    const basinWater = new THREE.Mesh(new THREE.BoxGeometry(pool.w, 0.5, pool.len), waterMat);
    basinWater.position.set(0, yTop + 0.15, pool.z);
    root.add(basinWater);

    // Iconic twin rows of 20 parabolic water-cannon plumes along the Warsaw basin
    const step = pool.len > 50 ? 11.5 : 10.5;
    for (let bz = pool.z - pool.len * 0.38; bz <= pool.z + pool.len * 0.38; bz += step) {
      for (const sx of [-7.5, 7.5]) {
        const plume = new THREE.Mesh(new THREE.ConeGeometry(1.05, 8.0, 6), sprayMat);
        plume.position.set(sx, yTop + 4.1, bz);
        plume.rotation.z = sx > 0 ? 0.42 : -0.42;
        plumeGroup.add(plume);
      }
    }
  }

  mergeStatic(root);
  mergeStatic(plumeGroup);
  root.add(plumeGroup);

  let gain = 1.0;
  function setAppearance(id) {
    const cfg = APPEARANCES[id]?.landmarkLights || APPEARANCES.normal.landmarkLights;
    gain = cfg.uplightGain ?? 1.0;
    stoneMat.emissive.setHex(cfg.uplightHex);
    trimMat.emissive.setHex(cfg.uplightHex);
    const mode = id === 'christmas' ? 1 : 0;
    stoneUplight.uUplightMode.value = mode;
    trimUplight.uUplightMode.value = mode;
    if (id === 'spring') sprayMat.emissive.setHex(0xffc6d6);
    else if (id === 'bastille') sprayMat.emissive.setHex(0x8ec2ff);
    else if (id === 'christmas') sprayMat.emissive.setHex(0x9ce0ff);
    else sprayMat.emissive.setHex(0xffe4b8);
  }

  function update(elapsed, nightFactor) {
    const g = Math.pow(nightFactor, 1.25) * gain;
    stoneUplight.uUplightTime.value = elapsed;
    trimUplight.uUplightTime.value = elapsed;
    stoneMat.emissiveIntensity = g * 0.30;
    trimMat.emissiveIntensity = g * 0.24;
    glassMat.emissiveIntensity = g * 0.98;
    goldMat.emissiveIntensity = g * 0.95;
    waterMat.emissiveIntensity = g * 0.55;
    sprayMat.emissiveIntensity = g * 0.95;
    // Live gentle surge in the 20 Warsaw water cannons
    plumeGroup.position.y = Math.sin(elapsed * 3.1) * 0.28;
  }

  return { group: root, update, setAppearance };
}
