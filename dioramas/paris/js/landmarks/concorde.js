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
  const pinkGraniteMat = new THREE.MeshStandardMaterial({
    color: 0xc99c8c, // Authentic Aswan pink syenite granite of the Luxor Obelisk
    roughness: 0.68,
    metalness: 0.06,
    emissive: new THREE.Color(0xffc996),
    emissiveIntensity: 0.0,
  });
  const pedestalMat = new THREE.MeshStandardMaterial({
    color: 0xb5aaa0, // Brittany grey granite pedestal
    roughness: 0.78,
    metalness: 0.05,
    emissive: new THREE.Color(0xffd28c),
    emissiveIntensity: 0.0,
  });
  applyUplightShader(stoneMat, { height: 14, span: 220, baseBoost: 1.05, topKeep: 0.30, roofDamp: 0.88 });
  applyUplightShader(pinkGraniteMat, { height: 32, span: 6, baseBoost: 1.25, topKeep: 0.45, roofDamp: 0.75 });
  applyUplightShader(pedestalMat, { height: 10, span: 8, baseBoost: 1.15, topKeep: 0.35, roofDamp: 0.85 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf2c641,
    roughness: 0.22,
    metalness: 0.88,
    emissive: new THREE.Color(0xffd24d),
    emissiveIntensity: 0.0,
  });
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: 0x354d44, // Patinated bronze & gilded highlights of Hittorff's fountains
    roughness: 0.42,
    metalness: 0.65,
  });
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x459ab2,
    roughness: 0.16,
    metalness: 0.30,
    emissive: new THREE.Color(0x2d7490),
    emissiveIntensity: 0.0,
  });
  const sprayMat = new THREE.MeshStandardMaterial({
    color: 0xf4f9fc,
    emissive: new THREE.Color(0xffe5b0),
    emissiveIntensity: 0.0,
    roughness: 0.4,
    transparent: true,
    opacity: 0.75,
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
  // Stepped circular base + grey granite pedestal (9 m high)
  const step1 = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 10.2, 1.2, 16), stoneMat);
  step1.position.y = 0.6;
  const pedBase = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.2, 6.8), pedestalMat);
  pedBase.position.y = 2.2;
  const pedShaft = new THREE.Mesh(new THREE.BoxGeometry(4.6, 5.4, 4.6), pedestalMat);
  pedShaft.position.y = 6.0;
  pedShaft.castShadow = true;
  const pedCap = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.1, 5.6), pedestalMat);
  pedCap.position.y = 9.1;
  root.add(step1, pedBase, pedShaft, pedCap);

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
  for (const sz of [-1, 1]) {
    const fz = sz * 64;
    const fPad = new THREE.Mesh(new THREE.CylinderGeometry(16.5, 17.5, 1.2, 20), plazaMat);
    fPad.position.set(0, -0.25, fz);
    root.add(fPad);
    // Stone basin rim & water surface
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(12.2, 12.8, 1.6, 20), stoneMat);
    rim.position.set(0, 0.9, fz);
    const water = new THREE.Mesh(new THREE.CylinderGeometry(11.2, 11.2, 0.4, 20), waterMat);
    water.position.set(0, 1.6, fz);
    // Lower & upper tiered bronze tazza bowls
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.4, 7.6, 10), bronzeMat);
    stem.position.set(0, 4.8, fz);
    const bowlLo = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 2.8, 1.4, 16), bronzeMat);
    bowlLo.position.set(0, 4.6, fz);
    const bowlHi = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 1.5, 1.0, 14), bronzeMat);
    bowlHi.position.set(0, 8.2, fz);
    const finial = new THREE.Mesh(new THREE.ConeGeometry(1.0, 2.6, 8), goldMat);
    finial.position.set(0, 9.8, fz);
    // Translucent water spray curtain
    const spray = new THREE.Mesh(new THREE.ConeGeometry(4.8, 6.2, 12), sprayMat);
    spray.position.set(0, 5.2, fz);
    root.add(rim, water, stem, bowlLo, bowlHi, finial, spray);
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
    const statue = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.0, 4.2, 8), stoneMat);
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
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.68, 8, 6), lampGlobeMat);
    globe.position.set(lx, 7.6, lz);
    root.add(col, collar, globe);
  }

  mergeStatic(root);

  let gain = 1.0;
  function setAppearance(id) {
    const cfg = APPEARANCES[id]?.landmarkLights || APPEARANCES.normal.landmarkLights;
    gain = cfg.uplightGain ?? 1.0;
    stoneMat.emissive.setHex(cfg.uplightHex);
  }

  function update(_elapsed, nightFactor) {
    const g = Math.pow(nightFactor, 1.25) * gain;
    stoneMat.emissiveIntensity = g * 0.25;
    pinkGraniteMat.emissiveIntensity = g * 0.36;
    pedestalMat.emissiveIntensity = g * 0.26;
    goldMat.emissiveIntensity = g * 1.15;
    waterMat.emissiveIntensity = g * 0.45;
    sprayMat.emissiveIntensity = g * 0.70;
    lampGlobeMat.emissiveIntensity = Math.min(2.2, g * 2.0 + 0.12);
  }

  return { group: root, update, setAppearance };
}
