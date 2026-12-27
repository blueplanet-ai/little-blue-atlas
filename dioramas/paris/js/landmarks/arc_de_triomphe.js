import * as THREE from 'three';
import { mergeStatic } from '../batch.js';
import { APPEARANCES, latLonToXZ } from '../config.js';
import { getAshlarTexture, applyUplightShader } from './shared.js';

/**
 * Landmark 4: Arc de Triomphe de l'Étoile (Place Charles de Gaulle, 1806–1836, Jean Chalgrin)
 * Verified dimensions: 50 m high, 45 m wide, 22 m deep.
 * Central vault: 29.19 m high × 14.62 m wide; transverse vault: 18.68 m high × 8.44 m wide.
 * - Sculpted multi-tier high-relief groups (La Marseillaise, Le Triomphe, La Résistance, La Paix)
 * - Coffered barrel-vault ceiling rosettes & Tomb of the Unknown Soldier with animated Eternal Flame
 * - Bastille Day: iconic giant French Tricolore flag suspended beneath the central vault, rippling in wind
 * - Christmas: festive champagne-gold cornice & arch contour illumination
 */
export function buildArcDeTriomphe(getElevation) {
  const pos = latLonToXZ(48.87379, 2.29503);
  const baseY = Math.max(20.0, getElevation(pos.x, pos.z));

  const root = new THREE.Group();
  root.name = 'Landmark_ArcDeTriomphe';
  root.position.set(pos.x, baseY, pos.z);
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
    roughness: 0.82,
    metalness: 0.04,
    emissive: new THREE.Color(0xffd28a),
    emissiveIntensity: 0.0,
  });
  const cofferMat = new THREE.MeshStandardMaterial({
    color: 0xb7a68a,
    roughness: 0.90,
    emissive: new THREE.Color(0xffcb78),
    emissiveIntensity: 0.0,
  });
  const stoneUplight = applyUplightShader(stoneMat, { height: 50, span: 45, baseBoost: 1.15, topKeep: 0.25, roofDamp: 0.86 });
  const trimUplight = applyUplightShader(trimMat, { height: 50, span: 45, baseBoost: 1.0, topKeep: 0.22, roofDamp: 0.88 });
  const reliefUplight = applyUplightShader(reliefMat, { height: 50, span: 45, baseBoost: 1.32, topKeep: 0.42, roofDamp: 0.82 });

  const plazaMat = new THREE.MeshStandardMaterial({ color: 0xcbc4b6, roughness: 0.92 });
  const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x3b352c, roughness: 0.55, metalness: 0.65 });

  // Circular paved Place Charles de Gaulle central island apron (radius 38 m)
  const island = new THREE.Mesh(new THREE.CylinderGeometry(38, 39, 3.2, 32), plazaMat);
  island.position.y = -1.3;
  island.receiveShadow = true;
  root.add(island);

  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 1.5, 6), trimMat);
    bollard.position.set(Math.cos(a) * 35.5, 0.85, Math.sin(a) * 35.5);
    root.add(bollard);
  }

  // 4 corner masonry piers creating both the main 14.62 m vault and the 8.44 m transverse vault
  const pierW = 15.2;
  const pierD = 6.8;
  const pierH = 22.0;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const px = sx * 14.9;
      const pz = sz * 7.6;
      const pier = new THREE.Mesh(new THREE.BoxGeometry(pierW, pierH, pierD), stoneMat);
      pier.position.set(px, pierH * 0.5, pz);
      pier.castShadow = true;
      pier.receiveShadow = true;
      root.add(pier);

      const plinth = new THREE.Mesh(new THREE.BoxGeometry(pierW + 1.2, 3.2, pierD + 1.2), trimMat);
      plinth.position.set(px, 1.6, pz);
      root.add(plinth);
    }
  }

  // Side bridges above transverse 8.44 m arch (y = 14.5..35.5)
  for (const sx of [-1, 1]) {
    const px = sx * 14.9;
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

  // Main grand vault spandrel (y = 21.9..36.2) spanning 14.62 m wide central arch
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

  // Coffered rosettes (caissons) ribbing the inside of the grand central barrel vault
  for (let zi = -3; zi <= 3; zi++) {
    const cz = zi * 3.0;
    const rib = new THREE.Mesh(new THREE.TorusGeometry(7.24, 0.26, 5, 16, Math.PI), cofferMat);
    rib.position.set(0, 21.9, cz);
    root.add(rib);
  }
  for (let ai = 1; ai <= 5; ai++) {
    const ang = (ai / 6) * Math.PI;
    const bx = Math.cos(ang) * 7.22;
    const by = 21.9 + Math.sin(ang) * 7.22;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 21.4), cofferMat);
    beam.position.set(bx, by, 0);
    beam.rotation.z = ang;
    root.add(beam);
  }

  // Impost cornice band wrapping piers at y = 21.8 m + arch keystones
  for (const sx of [-1, 1]) {
    const impost = new THREE.Mesh(new THREE.BoxGeometry(16.2, 1.8, 23.2), trimMat);
    impost.position.set(sx * 14.9, 21.8, 0);
    root.add(impost);
  }
  for (const sz of [-1, 1]) {
    const archRim = new THREE.Mesh(new THREE.TorusGeometry(7.65, 0.48, 6, 18, Math.PI), trimMat);
    archRim.position.set(0, 21.9, sz * 11.05);
    root.add(archRim);
    const keystone = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.6, 1.1), trimMat);
    keystone.position.set(0, 29.7, sz * 11.25);
    root.add(keystone);
  }

  // 4 Sculpted High-Relief Groups (La Marseillaise, Le Triomphe, La Résistance, La Paix)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const rx = sx * 14.9;
      const rz = sz * 11.25;
      // Stepped sculptural pedestal & backing tablet
      const ped = new THREE.Mesh(new THREE.BoxGeometry(8.2, 2.2, 1.6), trimMat);
      ped.position.set(rx, 5.2, rz);
      root.add(ped);
      const tablet = new THREE.Mesh(new THREE.BoxGeometry(7.6, 11.4, 0.9), reliefMat);
      tablet.position.set(rx, 11.8, rz);
      root.add(tablet);
      // Central winged allegorical figure (e.g. Bellona / Genius of Liberty in La Marseillaise)
      const fig = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.35, 6.2, 7), reliefMat);
      fig.position.set(rx, 14.6, rz + sz * 0.75);
      root.add(fig);
      for (const ws of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.8, 0.55), reliefMat);
        wing.position.set(rx + ws * 1.8, 16.0, rz + sz * 0.65);
        wing.rotation.z = ws * 0.42;
        root.add(wing);
        // Flanking classical warriors below
        const flank = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.95, 4.8, 6), reliefMat);
        flank.position.set(rx + ws * 2.1, 8.8, rz + sz * 0.68);
        root.add(flank);
      }
      // Upper rectangular bas-relief above impost with recessed frame
      const upperFrame = new THREE.Mesh(new THREE.BoxGeometry(10.4, 5.8, 0.65), trimMat);
      upperFrame.position.set(rx, 27.6, rz);
      const upperRelief = new THREE.Mesh(new THREE.BoxGeometry(9.2, 4.6, 1.05), reliefMat);
      upperRelief.position.set(rx, 27.6, rz + sz * 0.15);
      root.add(upperFrame, upperRelief);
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

  // Tomb of the Unknown Soldier bronze slab beneath the central vault
  const tombSlab = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.45, 5.2), bronzeMat);
  tombSlab.position.set(0, 0.45, 0);
  root.add(tombSlab);

  mergeStatic(root);

  // Dynamic elements kept unmerged: Eternal Flame, Bastille Day giant hanging Tricolore flag, Christmas arch lights
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffaa33 });
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.8, 6), flameMat);
  flame.position.set(0, 1.55, 0);
  root.add(flame);

  // Bastille Day: Iconic giant French Tricolore banner suspended beneath the central vault!
  const flagGeo = new THREE.PlaneGeometry(5.6, 14.5, 6, 14);
  const fPos = flagGeo.attributes.position;
  const fBaseZ = new Float32Array(fPos.count);
  const fColors = new Float32Array(fPos.count * 3);
  const cBlue = new THREE.Color(0x1b42a6);
  const cWhite = new THREE.Color(0xf5f5f2);
  const cRed = new THREE.Color(0xd62828);
  for (let i = 0; i < fPos.count; i++) {
    const x = fPos.getX(i);
    fBaseZ[i] = fPos.getZ(i);
    const col = x < -0.92 ? cBlue : (x > 0.92 ? cRed : cWhite);
    fColors[i * 3] = col.r;
    fColors[i * 3 + 1] = col.g;
    fColors[i * 3 + 2] = col.b;
  }
  flagGeo.setAttribute('color', new THREE.BufferAttribute(fColors, 3));
  const flagMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.72,
    side: THREE.DoubleSide,
    emissive: new THREE.Color(0xfff0d4),
    emissiveIntensity: 0.0,
  });
  const bastilleFlag = new THREE.Mesh(flagGeo, flagMat);
  bastilleFlag.position.set(0, 17.8, 0);
  bastilleFlag.visible = false;
  root.add(bastilleFlag);

  // Christmas / Holiday festive champagne-gold arch & cornice sparkle contour
  const xmasPts = [];
  for (const sz of [-1, 1]) {
    // Trace grand central arch rim
    for (let k = 0; k <= 16; k++) {
      const a = (k / 16) * Math.PI;
      xmasPts.push(Math.cos(a) * 7.8, 21.9 + Math.sin(a) * 7.8, sz * 11.45);
    }
    // Trace cornice & attic crown string lights
    for (let x = -22.5; x <= 22.5; x += 2.5) {
      xmasPts.push(x, 40.3, sz * 12.35);
      xmasPts.push(x, 49.4, sz * 11.55);
    }
  }
  const xmasGeo = new THREE.BufferGeometry();
  xmasGeo.setAttribute('position', new THREE.Float32BufferAttribute(xmasPts, 3));
  const xmasMat = new THREE.PointsMaterial({
    color: 0xffe49e,
    size: 2.8,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const xmasLights = new THREE.Points(xmasGeo, xmasMat);
  xmasLights.visible = false;
  root.add(xmasLights);

  let gain = 1.0;
  let activeTheme = 'normal';
  function setAppearance(id) {
    activeTheme = id || 'normal';
    const cfg = APPEARANCES[activeTheme]?.landmarkLights || APPEARANCES.normal.landmarkLights;
    gain = Math.min(1.4, cfg.uplightGain ?? 1.0);
    stoneMat.emissive.setHex(cfg.uplightHex);
    trimMat.emissive.setHex(cfg.uplightHex);
    reliefMat.emissive.setHex(cfg.uplightHex);
    const mode = activeTheme === 'christmas' ? 1 : 0;
    stoneUplight.uUplightMode.value = mode;
    trimUplight.uUplightMode.value = mode;
    reliefUplight.uUplightMode.value = mode;
    bastilleFlag.visible = activeTheme === 'bastille';
    xmasLights.visible = activeTheme === 'christmas';
  }

  function update(elapsed, nightFactor) {
    const g = Math.pow(nightFactor, 1.25) * gain;
    stoneUplight.uUplightTime.value = elapsed;
    trimUplight.uUplightTime.value = elapsed;
    reliefUplight.uUplightTime.value = elapsed;

    stoneMat.emissiveIntensity = g * 0.34;
    trimMat.emissiveIntensity = g * 0.26;
    reliefMat.emissiveIntensity = g * 0.42;
    cofferMat.emissiveIntensity = g * 0.52;

    const flick = 0.85 + 0.25 * Math.sin(elapsed * 9.5) + 0.12 * Math.sin(elapsed * 17.3);
    flame.scale.set(0.9 + 0.15 * Math.sin(elapsed * 13), flick, 0.9 + 0.15 * Math.cos(elapsed * 11));

    if (bastilleFlag.visible) {
      flagMat.emissiveIntensity = g * 0.42;
      const arr = flagGeo.attributes.position;
      for (let i = 0; i < arr.count; i++) {
        const y = arr.getY(i);
        const dropFrac = Math.max(0, (7.25 - y) / 14.5);
        const ripple = Math.sin(elapsed * 2.8 + y * 0.55 + arr.getX(i) * 0.35) * 0.55 * dropFrac;
        arr.setZ(i, fBaseZ[i] + ripple);
      }
      arr.needsUpdate = true;
    }
    if (xmasLights.visible) {
      xmasMat.opacity = g * (0.72 + 0.24 * Math.sin(elapsed * 3.4));
    }
  }

  return { group: root, update, setAppearance };
}
