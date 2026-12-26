import * as THREE from 'three';
import { mergeStatic } from '../batch.js';
import { APPEARANCES, latLonToXZ } from '../config.js';

/**
 * Landmark 2: Cathédrale Notre-Dame de Paris (1163–1345, Île de la Cité)
 * Verified dimensions: 128 m long, 48 m wide, 35 m nave walls (43.5 m roof ridge),
 * twin 69 m western towers, 96 m crossing spire (flèche), flying buttresses & rose windows.
 */
export function buildNotreDame(getElevation) {
  const pos = latLonToXZ(48.85298, 2.35003);
  const baseY = Math.max(2.4, getElevation(pos.x, pos.z));

  const root = new THREE.Group();
  root.name = 'Landmark_NotreDame';
  root.position.set(pos.x, baseY, pos.z);
  // Real orientation on Île de la Cité: west facade (-X) faces Parvis Notre-Dame (WNW)
  root.rotation.y = (-26.2 * Math.PI) / 180;

  const ashlarTex = createLimestoneAshlarTexture();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xd8cbb4,
    map: ashlarTex,
    roughness: 0.88,
    metalness: 0.03,
    emissive: new THREE.Color(0xffcf88),
    emissiveIntensity: 0.0,
  });
  const stoneTrimMat = new THREE.MeshStandardMaterial({
    color: 0xc2b399,
    map: ashlarTex,
    roughness: 0.90,
    metalness: 0.03,
    emissive: new THREE.Color(0xffc578),
    emissiveIntensity: 0.0,
  });
  const recessMat = new THREE.MeshStandardMaterial({
    color: 0x4b433a,
    roughness: 0.94,
  });
  const leadRoofMat = new THREE.MeshStandardMaterial({
    color: 0x56606a,
    roughness: 0.56,
    metalness: 0.32,
  });
  const spireMat = new THREE.MeshStandardMaterial({
    color: 0x454f59,
    roughness: 0.50,
    metalness: 0.42,
    emissive: new THREE.Color(0x9fb2c8),
    emissiveIntensity: 0.0,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xe8b944,
    roughness: 0.28,
    metalness: 0.82,
    emissive: new THREE.Color(0xffcc55),
    emissiveIntensity: 0.0,
  });
  const roseGlassMat = new THREE.MeshStandardMaterial({
    color: 0x2b3e5e,
    emissive: new THREE.Color(0xffb85c),
    emissiveIntensity: 0.0,
    roughness: 0.25,
    metalness: 0.25,
    map: createRoseWindowTexture(),
    emissiveMap: createRoseWindowTexture(),
  });

  const addBox = (w, h, d, x, y, z, mat = stoneMat, rotZ = 0, rotY = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    if (rotZ) m.rotation.z = rotZ;
    if (rotY) m.rotation.y = rotY;
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
    return m;
  };

  // Grounding stone plinth (Parvis terrace)
  addBox(132, 3.6, 54, 0, -1.2, 0, stoneTrimMat);

  // 1. Main Nave + Choir Body (x = -46 to +40, height 35 m, width 24 m central clerestory + 48 m lower aisles)
  addBox(86, 35, 22, -3, 17.5, 0, stoneMat);
  // Lower side aisles + chapels
  addBox(84, 19, 46, -2, 9.5, 0, stoneTrimMat);

  // Steep pitched lead roof over nave & choir (peaking at 44 m)
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-11.4, 0);
  roofShape.lineTo(11.4, 0);
  roofShape.lineTo(0, 10.5);
  roofShape.closePath();
  const naveRoofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 86, bevelEnabled: false });
  naveRoofGeo.rotateY(Math.PI / 2);
  const naveRoof = new THREE.Mesh(naveRoofGeo, leadRoofMat);
  naveRoof.position.set(-46, 34.8, 0);
  naveRoof.castShadow = true;
  root.add(naveRoof);

  // 2. Semicircular Eastern Apse (Chevet, x = +40 to +64)
  const apseBody = new THREE.Mesh(
    new THREE.CylinderGeometry(11.2, 11.4, 34.8, 12, 1, false, 0, Math.PI),
    stoneMat
  );
  apseBody.position.set(40, 17.4, 0);
  apseBody.castShadow = true;
  const apseAisle = new THREE.Mesh(
    new THREE.CylinderGeometry(23.0, 23.2, 18.5, 14, 1, false, 0, Math.PI),
    stoneTrimMat
  );
  apseAisle.position.set(40, 9.25, 0);
  const apseRoof = new THREE.Mesh(
    new THREE.ConeGeometry(11.4, 10.6, 12, 1, false, 0, Math.PI),
    leadRoofMat
  );
  apseRoof.position.set(40, 40.0, 0);
  root.add(apseBody, apseAisle, apseRoof);

  // 3. North & South Transepts (centered at x = -2, extending to z = ±27.5 m)
  addBox(20, 35, 55, -2, 17.5, 0, stoneMat);
  const transRoofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 55, bevelEnabled: false });
  transRoofGeo.scale(0.88, 1.0, 1.0);
  const transRoof = new THREE.Mesh(transRoofGeo, leadRoofMat);
  transRoof.position.set(-2, 34.8, -27.5);
  root.add(transRoof);

  // Transept Gothic gables, pinnacles & famous 13 m Rose Windows
  for (const sz of [-1, 1]) {
    const rose = new THREE.Mesh(new THREE.CylinderGeometry(6.2, 6.2, 1.2, 16), roseGlassMat);
    rose.rotation.x = Math.PI / 2;
    rose.position.set(-2, 23.5, sz * 27.6);
    root.add(rose);
    // Flanking corner turrets/pinnacles
    for (const sx of [-1, 1]) {
      addBox(2.4, 42, 2.4, -2 + sx * 9.5, 21, sz * 27.2, stoneTrimMat);
      const pin = new THREE.Mesh(new THREE.ConeGeometry(1.4, 7.5, 4), stoneTrimMat);
      pin.position.set(-2 + sx * 9.5, 45.5, sz * 27.2);
      root.add(pin);
    }
  }

  // 4. Monumental West Facade & Twin 69 m Bell Towers (x = -63 to -46)
  addBox(16, 44, 44, -55, 22, 0, stoneMat);
  // 3 recessed pointed Gothic portals
  for (const pz of [-13.5, 0, 13.5]) {
    const pw = pz === 0 ? 8.2 : 6.8;
    addBox(3.5, 13.5, pw, -62.4, 6.75, pz, recessMat);
    const gable = new THREE.Mesh(new THREE.ConeGeometry(pw * 0.62, 6.2, 3), stoneTrimMat);
    gable.rotation.y = Math.PI / 2;
    gable.position.set(-63.2, 15.8, pz);
    root.add(gable);
  }
  // Gallery of Kings horizontal frieze band
  addBox(1.8, 3.2, 44.8, -63.1, 20.0, 0, stoneTrimMat);
  // West Rose Window (10 m diameter)
  const westRose = new THREE.Mesh(new THREE.CylinderGeometry(5.0, 5.0, 1.4, 16), roseGlassMat);
  westRose.rotation.z = Math.PI / 2;
  westRose.position.set(-63.0, 29.0, 0);
  root.add(westRose);
  // Open arcaded Gallery of Chimeras
  addBox(2.0, 2.2, 44.8, -63.1, 36.2, 0, stoneTrimMat);
  addBox(2.0, 2.2, 44.8, -63.1, 43.8, 0, stoneTrimMat);
  for (let gz = -20; gz <= 20; gz += 3.3) {
    addBox(1.2, 6.0, 0.9, -63.2, 40.0, gz, stoneTrimMat);
  }

  // Twin 69 m Western Bell Towers (North & South)
  for (const sz of [-1, 1]) {
    const tz = sz * 14.5;
    addBox(15.5, 69, 15.5, -55, 34.5, tz, stoneMat);
    // Vertical corner buttress ribs on towers
    for (const bx of [-7.4, 7.4]) {
      for (const bz of [-7.4, 7.4]) {
        addBox(2.2, 69.5, 2.2, -55 + bx, 34.75, tz + bz, stoneTrimMat);
      }
    }
    // Tall twin Gothic louvered belfry windows on all 4 tower faces
    for (const off of [-3.2, 3.2]) {
      addBox(1.2, 16.5, 3.2, -62.9, 55.5, tz + off, recessMat);
      addBox(1.2, 16.5, 3.2, -47.1, 55.5, tz + off, recessMat);
      addBox(3.2, 16.5, 1.2, -55 + off, 55.5, tz + sz * 7.9, recessMat);
    }
    // Flat crowned parapet terrace at 69 m
    addBox(16.6, 2.2, 16.6, -55, 68.8, tz, stoneTrimMat);
  }

  // 5. Flying Buttresses (Arcs-Boutants) along Nave, Choir & Radiating Apse
  const buttressXs = [-40, -32, -24, -16, 12, 20, 28, 36];
  for (const bx of buttressXs) {
    for (const sz of [-1, 1]) {
      // Outer masonry pier + pinnacle
      addBox(2.4, 26, 3.8, bx, 13, sz * 23.2, stoneTrimMat);
      const pin = new THREE.Mesh(new THREE.ConeGeometry(1.2, 5.2, 4), stoneTrimMat);
      pin.position.set(bx, 28.6, sz * 23.2);
      root.add(pin);
      // Sweeping upper & lower stone flying arches bridging to clerestory wall
      const flyerHi = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.3, 13.0), stoneMat);
      flyerHi.position.set(bx, 27.5, sz * 17.0);
      flyerHi.rotation.x = sz * -0.42;
      const flyerLo = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.2, 12.6), stoneMat);
      flyerLo.position.set(bx, 21.5, sz * 17.0);
      flyerLo.rotation.x = sz * -0.36;
      root.add(flyerHi, flyerLo);
    }
  }
  // Radiating flying buttresses around the eastern apse
  for (let k = -2; k <= 2; k++) {
    const a = (k * Math.PI) / 6;
    const ca = Math.cos(a), sa = Math.sin(a);
    const px = 40 + ca * 23.2, pz = sa * 23.2;
    addBox(2.8, 25, 2.4, px, 12.5, pz, stoneTrimMat, 0, -a);
    const fx = 40 + ca * 17.0, fz = sa * 17.0;
    const fly = new THREE.Mesh(new THREE.BoxGeometry(12.6, 1.3, 1.4), stoneMat);
    fly.position.set(fx, 26.5, fz);
    fly.rotation.y = -a;
    fly.rotation.z = -0.38;
    root.add(fly);
  }

  // 6. Iconic 96 m Crossing Spire (Flèche, Viollet-le-Duc / restored 2024)
  const sx = -2;
  const spireBase = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 4.8, 12, 8), spireMat);
  spireBase.position.set(sx, 48.0, 0);
  const spireMid = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.6, 11, 8), spireMat);
  spireMid.position.set(sx, 58.5, 0);
  const spireNeedle = new THREE.Mesh(new THREE.ConeGeometry(2.6, 29.5, 8), spireMat);
  spireNeedle.position.set(sx, 78.5, 0);
  // Golden cross & rooster finial peaking right at 96.0 m
  const crossV = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 4.8, 6), goldMat);
  crossV.position.set(sx, 93.6, 0);
  const crossH = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.28, 0.28), goldMat);
  crossH.position.set(sx, 94.2, 0);
  root.add(spireBase, spireMid, spireNeedle, crossV, crossH);

  mergeStatic(root);

  let gain = 1.0;
  function setAppearance(id) {
    const cfg = APPEARANCES[id]?.landmarkLights || APPEARANCES.normal.landmarkLights;
    gain = cfg.uplightGain ?? 1.0;
    stoneMat.emissive.setHex(cfg.uplightHex);
    stoneTrimMat.emissive.setHex(cfg.uplightHex);
  }

  function update(_elapsed, nightFactor) {
    const g = Math.pow(nightFactor, 1.25) * gain;
    stoneMat.emissiveIntensity = g * 0.34;
    stoneTrimMat.emissiveIntensity = g * 0.28;
    spireMat.emissiveIntensity = g * 0.05;
    goldMat.emissiveIntensity = g * 0.9;
    roseGlassMat.emissiveIntensity = g * 1.45;
  }

  return { group: root, update, setAppearance };
}

function createLimestoneAshlarTexture() {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f2ede3';
  ctx.fillRect(0, 0, s, s);
  for (let y = 0; y < s; y += 16) {
    const row = (y / 16) | 0;
    const off = (row % 2) * 16;
    for (let x = -16; x < s; x += 32) {
      const v = 232 + ((row * 17 + x * 7) & 15);
      ctx.fillStyle = `rgb(${v},${v - 6},${v - 16})`;
      ctx.fillRect(x + off + 1, y + 1, 30, 14);
    }
    ctx.fillStyle = 'rgba(110, 96, 78, 0.18)';
    ctx.fillRect(0, y, s, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRoseWindowTexture() {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1e2738';
  ctx.fillRect(0, 0, s, s);
  const cx = s / 2, cy = s / 2;
  const rings = [
    { r: 58, col: '#b8324a' },
    { r: 46, col: '#2f5cb8' },
    { r: 32, col: '#d98a2b' },
    { r: 18, col: '#3a78c8' },
    { r: 8, col: '#f2c84b' },
  ];
  for (const rg of rings) {
    ctx.beginPath();
    ctx.arc(cx, cy, rg.r, 0, Math.PI * 2);
    ctx.fillStyle = rg.col;
    ctx.fill();
  }
  ctx.strokeStyle = '#1f2329';
  ctx.lineWidth = 3;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * 60, cy + Math.sin(a) * 60);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
