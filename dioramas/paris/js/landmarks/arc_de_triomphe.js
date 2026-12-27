import * as THREE from 'three';
import { mergeStatic } from '../batch.js';
import { APPEARANCES, latLonToXZ } from '../config.js';
import { getAshlarTexture, applyUplightShader } from './shared.js';

/**
 * Landmark 4: Arc de Triomphe de l'Étoile (Place Charles de Gaulle, 1806–1836, Jean Chalgrin)
 * Verified dimensions: 50 m high, 45 m wide, 22 m deep.
 * Central vault: 29.19 m high × 14.62 m wide; transverse vault: 18.68 m high × 8.44 m wide.
 * Features sculpted high-relief plaques (incl. La Marseillaise), attic frieze, Tomb of the
 * Unknown Soldier & flickering eternal flame, and circular Place Charles de Gaulle apron.
 */
export function buildArcDeTriomphe(getElevation) {
  const pos = latLonToXZ(48.87379, 2.29503);
  const baseY = Math.max(20.0, getElevation(pos.x, pos.z));

  const root = new THREE.Group();
  root.name = 'Landmark_ArcDeTriomphe';
  root.position.set(pos.x, baseY, pos.z);
  // Real orientation: wide 45 m face runs perpendicular to Champs-Élysées (facing ESE down Champs-Élysées)
  // Champs-Élysées vector from Étoile to Concorde is (+1919, +908) -> atan2(908, 1919) = +25.3 deg
  // Local +Z faces Champs-Élysées -> local +X is perpendicular -> ry = +64.7 deg? Wait:
  // If ry = theta, local +Z maps to (sin(theta), cos(theta)). We want (cos(25.3°), sin(25.3°)) = (0.904, 0.427).
  // sin(64.7°) = 0.904, cos(64.7°) = 0.427 -> ry = +64.7 deg!
  root.rotation.y = (64.7 * Math.PI) / 180;

  const ashlarTex = getAshlarTexture();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xdccfb8,
    map: ashlarTex,
    roughness: 0.86,
    metalness: 0.03,
    emissive: new THREE.Color(0xffd28c),
    emissiveIntensity: 0.0,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xc4b59c,
    map: ashlarTex,
    roughness: 0.88,
    metalness: 0.03,
    emissive: new THREE.Color(0xffc878),
    emissiveIntensity: 0.0,
  });
  const reliefMat = new THREE.MeshStandardMaterial({
    color: 0xcec0a8,
    roughness: 0.84,
    metalness: 0.04,
    emissive: new THREE.Color(0xffd28a),
    emissiveIntensity: 0.0,
  });
  applyUplightShader(stoneMat, { height: 50, span: 45, baseBoost: 1.15, topKeep: 0.25, roofDamp: 0.85 });
  applyUplightShader(trimMat, { height: 50, span: 45, baseBoost: 1.0, topKeep: 0.22, roofDamp: 0.88 });
  applyUplightShader(reliefMat, { height: 50, span: 45, baseBoost: 1.3, topKeep: 0.42, roofDamp: 0.82 });
  const plazaMat = new THREE.MeshStandardMaterial({
    color: 0xcbc4b6,
    roughness: 0.92,
  });
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: 0x3b352c,
    roughness: 0.55,
    metalness: 0.65,
  });

  // Circular paved Place Charles de Gaulle central island apron (radius 38 m)
  const island = new THREE.Mesh(new THREE.CylinderGeometry(38, 39, 3.2, 32), plazaMat);
  island.position.y = -1.3;
  island.receiveShadow = true;
  root.add(island);

  // Subtle decorative bollard ring around central plaza
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 1.5, 6), trimMat);
    bollard.position.set(Math.cos(a) * 35.5, 0.85, Math.sin(a) * 35.5);
    root.add(bollard);
  }

  // Exact 45 m wide (X: -22.5..+22.5) × 22 m deep (Z: -11..+11) × 50 m tall
  // 4 corner masonry piers creating BOTH the main 14.6 m wide front/back vault AND the 8.4 m transverse vault!
  // Pier X ranges: [-22.5 .. -7.3] (width 15.2) and [+7.3 .. +22.5] (width 15.2)
  // Pier Z ranges: [-11.0 .. -4.2] (depth 6.8) and [+4.2 .. +11.0] (depth 6.8)
  const pierW = 15.2;
  const pierD = 6.8;
  const pierH = 22.0; // Up to main arch impost cornice
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const px = sx * 14.9;
      const pz = sz * 7.6;
      const pier = new THREE.Mesh(new THREE.BoxGeometry(pierW, pierH, pierD), stoneMat);
      pier.position.set(px, pierH * 0.5, pz);
      pier.castShadow = true;
      pier.receiveShadow = true;
      root.add(pier);

      // Stepped base plinth
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(pierW + 1.2, 3.2, pierD + 1.2), trimMat);
      plinth.position.set(px, 1.6, pz);
      root.add(plinth);
    }
  }

  // Side bridges above transverse 8.44 m arch (y = 18.7..36.0) on left & right wings (|x| = 14.9)
  for (const sx of [-1, 1]) {
    const px = sx * 14.9;
    // Arched spandrel block over transverse opening using Shape with semicircular cutout
    const sh = new THREE.Shape();
    sh.moveTo(-11.0, 14.5);
    sh.lineTo(-4.22, 14.5);
    sh.absarc(0, 14.5, 4.22, Math.PI, 0, true);
    sh.lineTo(11.0, 14.5);
    sh.lineTo(11.0, 35.5);
    sh.lineTo(-11.0, 35.5);
    sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: pierW, bevelEnabled: false, curveSegments: 14 });
    g.rotateY(Math.PI / 2);
    const m = new THREE.Mesh(g, stoneMat);
    m.position.set(px - pierW * 0.5, 0, 0);
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
  }

  // Main grand vault spandrel (y = 21.9..36.0) spanning front & back over the 14.62 m wide central arch!
  const mainArchShape = new THREE.Shape();
  mainArchShape.moveTo(-22.5, 21.9);
  mainArchShape.lineTo(-7.31, 21.9);
  mainArchShape.absarc(0, 21.9, 7.31, Math.PI, 0, true);
  mainArchShape.lineTo(22.5, 21.9);
  mainArchShape.lineTo(22.5, 36.2);
  mainArchShape.lineTo(-22.5, 36.2);
  mainArchShape.closePath();
  const mainSpandrelGeo = new THREE.ExtrudeGeometry(mainArchShape, { depth: 22.0, bevelEnabled: false, curveSegments: 18 });
  const mainSpandrel = new THREE.Mesh(mainSpandrelGeo, stoneMat);
  mainSpandrel.position.set(0, 0, -11.0);
  mainSpandrel.castShadow = true;
  mainSpandrel.receiveShadow = true;
  root.add(mainSpandrel);

  // Impost cornice band wrapping piers at y = 21.8 m
  for (const sx of [-1, 1]) {
    const impost = new THREE.Mesh(new THREE.BoxGeometry(16.2, 1.8, 23.2), trimMat);
    impost.position.set(sx * 14.9, 21.8, 0);
    root.add(impost);
  }

  // 4 Monumental High-Relief Sculptural Groups (including Rude's La Marseillaise) on front & back piers
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(7.2, 11.8, 1.4), reliefMat);
      panel.position.set(sx * 14.9, 11.2, sz * 11.35);
      root.add(panel);
      // Upper rectangular bas-relief above impost
      const upperRelief = new THREE.Mesh(new THREE.BoxGeometry(9.6, 5.2, 0.9), reliefMat);
      upperRelief.position.set(sx * 14.9, 27.6, sz * 11.25);
      root.add(upperRelief);
    }
  }

  // Grand entablature, dentil cornice & sculpted frieze (y = 36.2..41.2)
  const frieze = new THREE.Mesh(new THREE.BoxGeometry(45.8, 2.8, 22.8), reliefMat);
  frieze.position.set(0, 37.6, 0);
  root.add(frieze);
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(47.4, 2.2, 24.4), trimMat);
  cornice.position.set(0, 40.1, 0);
  cornice.castShadow = true;
  root.add(cornice);

  // Attic story (y = 41.2..49.6) with 30 circular battle shields along top
  const attic = new THREE.Mesh(new THREE.BoxGeometry(44.4, 7.6, 21.4), stoneMat);
  attic.position.set(0, 45.0, 0);
  attic.castShadow = true;
  root.add(attic);
  const atticCrown = new THREE.Mesh(new THREE.BoxGeometry(45.8, 1.4, 22.8), trimMat);
  atticCrown.position.set(0, 49.3, 0);
  root.add(atticCrown);

  // 30 sculpted roundels/shields on the attic (11 front, 11 back, 4 left, 4 right)
  for (let i = 0; i < 11; i++) {
    const rx = -19.0 + i * 3.8;
    for (const sz of [-1, 1]) {
      const shield = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.6, 10), trimMat);
      shield.rotation.x = Math.PI / 2;
      shield.position.set(rx, 45.2, sz * 10.85);
      root.add(shield);
    }
  }
  for (let i = 0; i < 4; i++) {
    const rz = -6.6 + i * 4.4;
    for (const sx of [-1, 1]) {
      const shield = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.6, 10), trimMat);
      shield.rotation.z = Math.PI / 2;
      shield.position.set(sx * 22.35, 45.2, rz);
      root.add(shield);
    }
  }

  // Tomb of the Unknown Soldier slab beneath the central vault
  const tombSlab = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.45, 5.2), bronzeMat);
  tombSlab.position.set(0, 0.45, 0);
  root.add(tombSlab);

  mergeStatic(root);

  // Dynamic flickering Eternal Flame (kept unmerged)
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffaa33 });
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.8, 6), flameMat);
  flame.position.set(0, 1.55, 0);
  root.add(flame);

  let gain = 1.0;
  function setAppearance(id) {
    const cfg = APPEARANCES[id]?.landmarkLights || APPEARANCES.normal.landmarkLights;
    gain = cfg.uplightGain ?? 1.0;
    stoneMat.emissive.setHex(cfg.uplightHex);
    trimMat.emissive.setHex(cfg.uplightHex);
    reliefMat.emissive.setHex(cfg.uplightHex);
  }

  function update(elapsed, nightFactor) {
    const g = Math.pow(nightFactor, 1.25) * gain;
    stoneMat.emissiveIntensity = g * 0.36;
    trimMat.emissiveIntensity = g * 0.28;
    reliefMat.emissiveIntensity = g * 0.42;
    const flick = 0.85 + 0.25 * Math.sin(elapsed * 9.5) + 0.12 * Math.sin(elapsed * 17.3);
    flame.scale.set(0.9 + 0.15 * Math.sin(elapsed * 13), flick, 0.9 + 0.15 * Math.cos(elapsed * 11));
  }

  return { group: root, update, setAppearance };
}
