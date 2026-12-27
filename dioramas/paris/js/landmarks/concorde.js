import * as THREE from 'three';
import { mergeStatic } from '../batch.js';
import { APPEARANCES, latLonToXZ } from '../config.js';
import { getAshlarTexture, applyUplightShader } from './shared.js';

/**
 * Landmark 9: Place de la Concorde
 * Verified facts:
 * - Octagonal neoclassical square designed by Ange-Jacques Gabriel (1755–1775)
 * - Luxor Obelisk (from Temple of Ramesses II, raised 25 Oct 1836): 23 m pink granite shaft
 *   atop a 9 m granite pedestal, crowned with a 3.6 m gilded bronze pyramidion (1998)
 * - Twin bronze Fontaines de la Concorde (Fontaine des Fleuves north, Fontaine des Mers south, 1840)
 * - 8 octagonal corner stone pavilions & rostral green-and-gold streetlamp columns
 */
export function buildConcorde(getElevation) {
  const pos = latLonToXZ(48.86547, 2.32113); // Midway between the two mapped fountains
  const baseY = Math.max(4.5, getElevation(pos.x, pos.z));

  const root = new THREE.Group();
  root.name = 'Landmark_Concorde';
  root.position.set(pos.x, baseY, pos.z);
  // Aligns along Rue Royale -> Obelisk -> Pont de la Concorde axis (-25.8 deg, the line through both mapped fountains)
  root.rotation.y = (-25.8 * Math.PI) / 180;

  const ashlarTex = getAshlarTexture();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xded3be,
    map: ashlarTex,
    roughness: 0.86,
    metalness: 0.03,
    emissive: new THREE.Color(0xffd28c),
    emissiveIntensity: 0.0,
  });
  const plazaMat = new THREE.MeshStandardMaterial({
    color: 0xd6cfc0,
    roughness: 0.92,
  });
  const obeliskTex = createObeliskHieroglyphTexture();
  const pinkGraniteMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, // Procedural Aswan pink granite + gilded hieroglyph column bands
    map: obeliskTex,
    roughness: 0.64,
    metalness: 0.08,
    emissive: new THREE.Color(0xffcf96),
    emissiveIntensity: 0.0,
  });
  const pedestalMat = new THREE.MeshStandardMaterial({
    color: 0xb5aaa0, // Brittany grey granite pedestal
    roughness: 0.78,
    metalness: 0.05,
    emissive: new THREE.Color(0xffd28c),
    emissiveIntensity: 0.0,
  });
  const stoneUplight = applyUplightShader(stoneMat, { height: 14, span: 220, baseBoost: 1.05, topKeep: 0.30, roofDamp: 0.88 });
  const obUplight = applyUplightShader(pinkGraniteMat, { height: 32, span: 6, baseBoost: 1.25, topKeep: 0.45, roofDamp: 0.75 });
  applyUplightShader(pedestalMat, { height: 10, span: 8, baseBoost: 1.15, topKeep: 0.35, roofDamp: 0.85 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf2c641,
    roughness: 0.22,
    metalness: 0.88,
    emissive: new THREE.Color(0xffd24d),
    emissiveIntensity: 0.0,
  });
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: 0x324b42, // Patinated bronze & gilded highlights of Hittorff's fountains
    roughness: 0.42,
    metalness: 0.65,
  });
  const waterMatN = new THREE.MeshStandardMaterial({
    color: 0x459ab2,
    roughness: 0.16,
    metalness: 0.30,
    emissive: new THREE.Color(0x3a84a2),
    emissiveIntensity: 0.0,
  });
  const waterMatS = new THREE.MeshStandardMaterial({
    color: 0x459ab2,
    roughness: 0.16,
    metalness: 0.30,
    emissive: new THREE.Color(0x3a84a2),
    emissiveIntensity: 0.0,
  });
  const sprayMatN = new THREE.MeshStandardMaterial({
    color: 0xf4f9fc,
    emissive: new THREE.Color(0xffe5b0),
    emissiveIntensity: 0.0,
    roughness: 0.38,
    transparent: true,
    opacity: 0.78,
  });
  const sprayMatS = new THREE.MeshStandardMaterial({
    color: 0xf4f9fc,
    emissive: new THREE.Color(0xffe5b0),
    emissiveIntensity: 0.0,
    roughness: 0.38,
    transparent: true,
    opacity: 0.78,
  });
  const lampGlobeMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e6,
    emissive: new THREE.Color(0xffdc92),
    emissiveIntensity: 0.0,
    roughness: 0.25,
  });

  // 1. Central paved plaza ellipse / octagon around Obelisk & Fountains
  const centerPad = new THREE.Mesh(new THREE.CylinderGeometry(22, 23, 1.4, 16), plazaMat);
  centerPad.position.set(0, -0.35, 0);
  centerPad.receiveShadow = true;
  root.add(centerPad);

  // 2. LUXOR OBELISK (23 m pink granite shaft on 9 m pedestal + 3.6 m gilded pyramidion = ~35.6 m)
  const step1 = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 10.2, 1.2, 16), stoneMat);
  step1.position.y = 0.6;
  const pedBase = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.2, 6.8), pedestalMat);
  pedBase.position.y = 2.2;
  const pedShaft = new THREE.Mesh(new THREE.BoxGeometry(4.6, 5.4, 4.6), pedestalMat);
  pedShaft.position.y = 6.0;
  pedShaft.castShadow = true;
  // Gilded historical transport diagrams incised on the 4 pedestal faces
  const pedPlaque = new THREE.Mesh(new THREE.BoxGeometry(4.72, 3.0, 2.8), goldMat);
  pedPlaque.position.y = 6.0;
  const pedPlaque2 = new THREE.Mesh(new THREE.BoxGeometry(2.8, 3.0, 4.72), goldMat);
  pedPlaque2.position.y = 6.0;
  const pedCap = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.1, 5.6), pedestalMat);
  pedCap.position.y = 9.1;
  root.add(step1, pedBase, pedShaft, pedPlaque, pedPlaque2, pedCap);

  // Tapering 23 m pink granite obelisk shaft (2.4 m base tapering to 1.55 m top)
  const obeliskShaftGeo = new THREE.CylinderGeometry(1.55 / Math.SQRT2, 2.4 / Math.SQRT2, 20.0, 4);
  obeliskShaftGeo.rotateY(Math.PI / 4);
  const obeliskShaft = new THREE.Mesh(obeliskShaftGeo, pinkGraniteMat);
  obeliskShaft.position.y = 19.6;
  obeliskShaft.castShadow = true;
  root.add(obeliskShaft);

  // Gilded bronze pyramidion (3.5 m tall, added 1998)
  const pyraGeo = new THREE.ConeGeometry(1.56 / Math.SQRT2, 3.6, 4);
  pyraGeo.rotateY(Math.PI / 4);
  const pyramidion = new THREE.Mesh(pyraGeo, goldMat);
  pyramidion.position.y = 31.4;
  pyramidion.castShadow = true;
  root.add(pyramidion);

  // 3. TWIN MONUMENTAL BRONZE FOUNTAINS (Fontaine des Fleuves north z = -64, Fontaine des Mers south z = +64)
  const sprayMeshes = [];
  for (const sz of [-1, 1]) {
    const fz = sz * 64;
    const wMat = sz < 0 ? waterMatN : waterMatS;
    const sMat = sz < 0 ? sprayMatN : sprayMatS;
    const fPad = new THREE.Mesh(new THREE.CylinderGeometry(16.5, 17.5, 1.2, 20), plazaMat);
    fPad.position.set(0, -0.25, fz);
    root.add(fPad);
    // Stone basin rim & water surface
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(12.2, 12.8, 1.6, 20), stoneMat);
    rim.position.set(0, 0.9, fz);
    const water = new THREE.Mesh(new THREE.CylinderGeometry(11.2, 11.2, 0.4, 20), wMat);
    water.position.set(0, 1.6, fz);
    // Lower & upper tiered bronze tazza bowls with gilded rim bands
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 2.4, 7.8, 10), bronzeMat);
    stem.position.set(0, 4.9, fz);
    const bowlLo = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 2.6, 1.4, 16), bronzeMat);
    bowlLo.position.set(0, 4.7, fz);
    const bowlLoGold = new THREE.Mesh(new THREE.TorusGeometry(5.55, 0.22, 5, 16), goldMat);
    bowlLoGold.rotation.x = Math.PI / 2;
    bowlLoGold.position.set(0, 5.35, fz);
    const bowlHi = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 1.5, 1.0, 14), bronzeMat);
    bowlHi.position.set(0, 8.3, fz);
    const finial = new THREE.Mesh(new THREE.ConeGeometry(1.0, 2.6, 8), goldMat);
    finial.position.set(0, 10.0, fz);
    root.add(rim, water, stem, bowlLo, bowlLoGold, bowlHi, finial);

    // 6 seated bronze river/sea deity figures encircling the lower basin + gilded dolphin spouts
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const fig = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.72, 2.5, 5), bronzeMat);
      fig.position.set(Math.cos(a) * 3.8, 3.0, fz + Math.sin(a) * 3.8);
      const spout = new THREE.Mesh(new THREE.SphereGeometry(0.42, 5, 4), goldMat);
      spout.position.set(Math.cos(a) * 6.8, 2.1, fz + Math.sin(a) * 6.8);
      root.add(fig, spout);
    }

    // Animated translucent water spray plume (kept separate from mergeStatic for gentle vertical surge)
    const sprayGroup = new THREE.Group();
    sprayGroup.position.set(0, 1.6, fz);
    const mainPlume = new THREE.Mesh(new THREE.ConeGeometry(4.6, 6.8, 12), sMat);
    mainPlume.position.y = 3.6;
    const crownJet = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 1.4, 4.8, 8), sMat);
    crownJet.position.y = 8.4;
    sprayGroup.add(mainPlume, crownJet);
    sprayMeshes.push(sprayGroup);
  }

  // 4. EIGHT NEOCLASSICAL CORNER PAVILIONS (Cities of France) around octagonal terrace perimeter
  const pavCoords = [
    [-112, -82], [-56, -116], [56, -116], [112, -82],
    [112, 82], [56, 118], [-56, 118], [-112, 82],
  ];
  for (const [px, pz] of pavCoords) {
    const pav = new THREE.Mesh(new THREE.BoxGeometry(9.5, 8.2, 9.5), stoneMat);
    pav.position.set(px, 4.1, pz);
    pav.castShadow = true;
    const statue = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.0, 4.2, 6), stoneMat);
    statue.position.set(px, 10.2, pz);
    root.add(pav, statue);
  }

  // 5. Ornate Rostral Streetlamp Columns around the square
  const lampPts = [
    [-26, -34], [26, -34], [-26, 34], [26, 34],
    [-68, -56], [68, -56], [-68, 56], [68, 56],
    [-22, -92], [22, -92], [-22, 92], [22, 92],
  ];
  for (const [lx, lz] of lampPts) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.55, 7.2, 6), bronzeMat);
    col.position.set(lx, 3.6, lz);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.8, 6), goldMat);
    collar.position.set(lx, 4.8, lz);
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.68, 7, 5), lampGlobeMat);
    globe.position.set(lx, 7.6, lz);
    root.add(col, collar, globe);
  }

  mergeStatic(root);
  for (const sg of sprayMeshes) root.add(sg);

  let gain = 1.0;
  let currentAppearance = 'normal';
  function setAppearance(id) {
    currentAppearance = id;
    const cfg = APPEARANCES[id]?.landmarkLights || APPEARANCES.normal.landmarkLights;
    gain = cfg.uplightGain ?? 1.0;
    stoneMat.emissive.setHex(cfg.uplightHex);
    const mode = id === 'christmas' ? 1 : 0;
    stoneUplight.uUplightMode.value = mode;
    obUplight.uUplightMode.value = mode;

    if (id === 'bastille') {
      // Bastille Day: Fontaine des Fleuves luminous French blue, Fontaine des Mers crimson red
      waterMatN.emissive.setHex(0x2868ff);
      sprayMatN.emissive.setHex(0x5ea2ff);
      waterMatS.emissive.setHex(0xe83232);
      sprayMatS.emissive.setHex(0xff5e5e);
    } else if (id === 'christmas') {
      waterMatN.emissive.setHex(0x4ea8e8);
      sprayMatN.emissive.setHex(0xa8dcff);
      waterMatS.emissive.setHex(0x4ea8e8);
      sprayMatS.emissive.setHex(0xffe09a);
    } else if (id === 'spring') {
      waterMatN.emissive.setHex(0x4488a2);
      sprayMatN.emissive.setHex(0xffd0dc);
      waterMatS.emissive.setHex(0x4488a2);
      sprayMatS.emissive.setHex(0xffd0dc);
    } else {
      waterMatN.emissive.setHex(0x3a84a2);
      sprayMatN.emissive.setHex(0xffe5b0);
      waterMatS.emissive.setHex(0x3a84a2);
      sprayMatS.emissive.setHex(0xffe5b0);
    }
  }

  function update(elapsed, nightFactor) {
    const g = Math.pow(nightFactor, 1.25) * gain;
    stoneUplight.uUplightTime.value = elapsed;
    obUplight.uUplightTime.value = elapsed;
    stoneMat.emissiveIntensity = g * 0.25;
    pinkGraniteMat.emissiveIntensity = g * 0.42;
    pedestalMat.emissiveIntensity = g * 0.26;
    goldMat.emissiveIntensity = g * 1.2;
    const fBoost = currentAppearance === 'bastille' ? 1.55 : 1.0;
    waterMatN.emissiveIntensity = g * 0.55 * fBoost;
    waterMatS.emissiveIntensity = g * 0.55 * fBoost;
    sprayMatN.emissiveIntensity = g * 0.85 * fBoost;
    sprayMatS.emissiveIntensity = g * 0.85 * fBoost;
    lampGlobeMat.emissiveIntensity = Math.min(2.2, g * 2.0 + 0.12);

    // Subtle live water-jet surge on both fountains
    for (let i = 0; i < sprayMeshes.length; i++) {
      const surge = 1.0 + 0.08 * Math.sin(elapsed * 2.6 + i * 1.7);
      sprayMeshes[i].scale.set(1.0, surge, 1.0);
    }
  }

  return { group: root, update, setAppearance };
}

function createObeliskHieroglyphTexture() {
  const w = 128;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  // Aswan rose-pink syenite granite gradient with subtle mineral speckles
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#cfa292');
  grad.addColorStop(0.5, '#c69584');
  grad.addColorStop(1, '#b88777');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 420; i++) {
    const x = (i * 73) % w;
    const y = (i * 137) % h;
    ctx.fillStyle = i % 2 ? 'rgba(92,62,54,0.16)' : 'rgba(248,225,210,0.16)';
    ctx.fillRect(x, y, 2, 2);
  }
  // 3 vertical columns of incised gilded-ochre hieroglyph cartouches on each face
  ctx.strokeStyle = 'rgba(232, 188, 92, 0.55)';
  ctx.fillStyle = 'rgba(232, 188, 92, 0.50)';
  ctx.lineWidth = 1.5;
  for (let col = 0; col < 3; col++) {
    const cx = 24 + col * 40;
    ctx.beginPath();
    ctx.moveTo(cx - 12, 18);
    ctx.lineTo(cx - 12, h - 18);
    ctx.moveTo(cx + 12, 18);
    ctx.lineTo(cx + 12, h - 18);
    ctx.stroke();
    for (let y = 30; y < h - 26; y += 16) {
      const k = (y + col * 31) % 5;
      if (k === 0) {
        ctx.strokeRect(cx - 7, y, 14, 10);
      } else if (k === 1) {
        ctx.beginPath();
        ctx.arc(cx, y + 5, 5, 0, Math.PI * 2);
        ctx.stroke();
      } else if (k === 2) {
        ctx.fillRect(cx - 8, y + 3, 16, 3);
        ctx.fillRect(cx - 5, y + 8, 10, 2);
      } else {
        ctx.fillRect(cx - 6, y + 2, 5, 7);
        ctx.fillRect(cx + 1, y + 4, 6, 5);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(4, 1);
  return tex;
}
