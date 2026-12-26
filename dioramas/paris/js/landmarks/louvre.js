import * as THREE from 'three';
import { mergeStatic } from '../batch.js';
import { APPEARANCES, latLonToXZ } from '../config.js';
import { getAshlarTexture, getPalaceFacadeTextures } from './shared.js';

/**
 * Landmark 3: Palais du Louvre & Cour Napoléon Pyramid
 * Verified facts:
 * - Cour Carrée + Sully, Denon (South) & Richelieu (North) wings + Flore & Marsan western arms
 * - I. M. Pei's Pyramid (opened 1989): 35.4 m square base, 21.6 m high, 673 glass panes,
 *   flanked by 3 smaller pyramids and 3 triangular reflecting pools
 * - Arc de Triomphe du Carrousel (1806–1808): 19 m high, 23 m wide, 7.3 m deep
 */
export function buildLouvre(getElevation) {
  const pos = latLonToXZ(48.86102, 2.33585); // Center of the Louvre Pyramid
  const baseY = Math.max(4.5, getElevation(pos.x, pos.z));

  const root = new THREE.Group();
  root.name = 'Landmark_Louvre';
  root.position.set(pos.x, baseY, pos.z);
  // Real palace axis: east-southeast (+18.8 deg in XZ -> -18.8 deg Three.js rotation.y)
  root.rotation.y = (-18.8 * Math.PI) / 180;

  const { map: facadeMap, emissiveMap: facadeEmissive } = getPalaceFacadeTextures();
  const ashlarTex = getAshlarTexture();

  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xe5dac4,
    map: facadeMap,
    emissive: new THREE.Color(0xffd088),
    emissiveMap: facadeEmissive,
    emissiveIntensity: 0.0,
    roughness: 0.82,
    metalness: 0.04,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xd9cbb2,
    map: ashlarTex,
    roughness: 0.86,
    metalness: 0.03,
    emissive: new THREE.Color(0xffcf88),
    emissiveIntensity: 0.0,
  });
  const plazaMat = new THREE.MeshStandardMaterial({
    color: 0xd5cdb9,
    roughness: 0.92,
  });
  const slateRoofMat = new THREE.MeshStandardMaterial({
    color: 0x3f4a56,
    roughness: 0.52,
    metalness: 0.28,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xe4b846,
    roughness: 0.28,
    metalness: 0.82,
    emissive: new THREE.Color(0xffcc55),
    emissiveIntensity: 0.0,
  });
  const poolWaterMat = new THREE.MeshStandardMaterial({
    color: 0x3b8ea5,
    roughness: 0.16,
    metalness: 0.35,
    emissive: new THREE.Color(0x1f566e),
    emissiveIntensity: 0.0,
  });
  const pyramidGlassMat = new THREE.MeshStandardMaterial({
    color: 0x9cd2e6,
    emissive: new THREE.Color(0xffbd5e),
    emissiveIntensity: 0.0,
    roughness: 0.12,
    metalness: 0.22,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
  });
  const pyramidFrameMat = new THREE.MeshStandardMaterial({
    color: 0x2c343d,
    roughness: 0.42,
    metalness: 0.72,
  });
  const innerGlowMat = new THREE.MeshStandardMaterial({
    color: 0xf4dca8,
    emissive: new THREE.Color(0xffb84d),
    emissiveIntensity: 0.0,
    roughness: 0.5,
  });

  // Helper: Renaissance palace wing with mansard/pitched slate pavilion roof & ridge trim
  const addWing = (x1, x2, z1, z2, wallH, roofH = 7.5, isPavilion = false) => {
    const w = Math.abs(x2 - x1);
    const d = Math.abs(z2 - z1);
    const cx = (x1 + x2) * 0.5;
    const cz = (z1 + z2) * 0.5;

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, d), wallMat);
    body.position.set(cx, wallH * 0.5, cz);
    body.castShadow = true;
    body.receiveShadow = true;
    root.add(body);

    // Cornice ledge
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(w + 1.4, 1.4, d + 1.4), stoneMat);
    cornice.position.set(cx, wallH + 0.4, cz);
    root.add(cornice);

    // Sloped slate mansard roof (4-sided frustum)
    const topW = Math.max(2, w - roofH * 1.15);
    const topD = Math.max(2, d - roofH * 1.15);
    const roofGeo = new THREE.CylinderGeometry(1, 1, roofH, 4, 1);
    roofGeo.rotateY(Math.PI / 4);
    // Custom vertex scaling for rectangular frustum
    const posAttr = roofGeo.attributes.position;
    const sTopX = topW / Math.SQRT2;
    const sTopZ = topD / Math.SQRT2;
    const sBotX = (w + 0.6) / Math.SQRT2;
    const sBotZ = (d + 0.6) / Math.SQRT2;
    for (let i = 0; i < posAttr.count; i++) {
      const y = posAttr.getY(i);
      const isTop = y > 0;
      posAttr.setX(i, posAttr.getX(i) * (isTop ? sTopX : sBotX));
      posAttr.setZ(i, posAttr.getZ(i) * (isTop ? sTopZ : sBotZ));
    }
    roofGeo.computeVertexNormals();
    const roof = new THREE.Mesh(roofGeo, slateRoofMat);
    roof.position.set(cx, wallH + 1.0 + roofH * 0.5, cz);
    roof.castShadow = true;
    root.add(roof);

    if (isPavilion) {
      // Slim gilded crest ridge rail along the pavilion crown (not a wide solid slab)
      const rw = topW >= topD ? Math.max(2.0, topW * 0.72) : 0.9;
      const rd = topD > topW ? Math.max(2.0, topD * 0.72) : 0.9;
      const crest = new THREE.Mesh(new THREE.BoxGeometry(rw, 1.1, rd), goldMat);
      crest.position.set(cx, wallH + 1.5 + roofH, cz);
      root.add(crest);
    }
  };

  // Paved Cour Napoléon & Cour Carrée plinths (slightly elevated to clear micro terrain undulation)
  const napoleonPlaza = new THREE.Mesh(new THREE.BoxGeometry(232, 4.0, 130), plazaMat);
  napoleonPlaza.position.set(12, -1.1, 3);
  napoleonPlaza.receiveShadow = true;
  root.add(napoleonPlaza);

  const carreePlaza = new THREE.Mesh(new THREE.BoxGeometry(176, 4.0, 180), plazaMat);
  carreePlaza.position.set(210, -1.1, 6);
  carreePlaza.receiveShadow = true;
  root.add(carreePlaza);

  // 1. COUR CARRÉE (4 wings around open 116 × 118 m courtyard, x: 125..295, z: -82..+94)
  const cw = 26;
  addWing(125, 125 + cw, -82, 94, 24.5, 8.0); // West Sully wing
  addWing(295 - cw, 295, -82, 94, 24.5, 8.0); // East Perrault Colonnade wing
  addWing(125, 295, -82, -82 + cw, 24.5, 8.0); // North Cour Carrée wing
  addWing(125, 295, 94 - cw, 94, 24.5, 8.0); // South Cour Carrée wing
  // Iconic Pavillon de l'Horloge (Sully center, facing Pyramid)
  addWing(121, 154, -14, 26, 29.0, 12.5, true);
  // Corner & center pavilions of Cour Carrée
  addWing(122, 152, -85, -55, 27.0, 10.0, true);
  addWing(122, 152, 66, 97, 27.0, 10.0, true);
  addWing(266, 298, -85, -55, 27.0, 10.0, true);
  addWing(266, 298, 66, 97, 27.0, 10.0, true);
  // Central Cour Carrée fountain basin
  const carreeBasin = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 9.2, 1.0, 16), poolWaterMat);
  carreeBasin.position.set(210, 0.55, 6);
  root.add(carreeBasin);

  // 2. DENON WING (South, facing Seine: x: -138..+126, z: +62..+142) + Galerie du Bord de l'Eau / Pavillon de Flore
  addWing(-136, 126, 62, 86, 23.0, 7.5); // Inner Cour Napoléon south wing
  addWing(-136, 126, 118, 142, 23.5, 7.5); // Riverfront Grande Galerie
  addWing(-136, -106, 62, 142, 25.0, 9.5, true); // Pavillon Mollien / Lesdiguières link
  addWing(-14, 22, 58, 92, 27.5, 11.5, true); // Pavillon Denon centerpiece
  // Western Grande Galerie extending to Pavillon de Flore (x: -378..-136, z: 108..138)
  addWing(-376, -134, 108, 136, 23.0, 7.5);
  addWing(-382, -346, 104, 142, 27.5, 11.5, true); // Pavillon de Flore

  // 3. RICHELIEU WING (North, along Rue de Rivoli: x: -104..+126, z: -152..-56) + Marsan western arm
  addWing(-104, 126, -80, -56, 23.0, 7.5); // Inner Cour Napoléon north wing
  addWing(-104, 126, -152, -126, 23.5, 7.5); // Rue de Rivoli facade
  addWing(-104, -76, -152, -56, 25.0, 9.5, true); // West Richelieu pavilion
  addWing(2, 34, -152, -56, 24.5, 8.5); // Central divider between Cour Marly & Cour Puget
  addWing(-16, 20, -84, -52, 27.5, 11.5, true); // Pavillon Richelieu centerpiece
  // Western Marsan Wing extending to Pavillon de Marsan (x: -344..-104, z: -176..-134)
  addWing(-342, -102, -166, -138, 22.5, 7.0);
  addWing(-348, -312, -172, -132, 27.0, 11.0, true); // Pavillon de Marsan

  // 4. I. M. PEI'S LOUVRE PYRAMID (1989): 35.4 m square base, 21.6 m high
  const buildGlassPyramid = (px, pz, base, height, subdivisions) => {
    const half = base * 0.5;
    const y0 = 0.95;
    // Glazed 4-sided pyramid
    const pyrGeo = new THREE.ConeGeometry(base / Math.SQRT2, height, 4, 1, false);
    pyrGeo.rotateY(Math.PI / 4);
    const pyr = new THREE.Mesh(pyrGeo, pyramidGlassMat);
    pyr.position.set(px, height * 0.5 + y0, pz);
    root.add(pyr);

    // Warm lit interior hall beneath glass
    const innerGeo = new THREE.ConeGeometry((base * 0.62) / Math.SQRT2, height * 0.58, 4, 1, false);
    innerGeo.rotateY(Math.PI / 4);
    const inner = new THREE.Mesh(innerGeo, innerGlowMat);
    inner.position.set(px, height * 0.29 + y0, pz);
    root.add(inner);

    // Architectural steel edge mullions & diamond diagrid bars
    const corners = [
      new THREE.Vector3(px - half, y0, pz - half),
      new THREE.Vector3(px + half, y0, pz - half),
      new THREE.Vector3(px + half, y0, pz + half),
      new THREE.Vector3(px - half, y0, pz + half),
    ];
    const apex = new THREE.Vector3(px, height + y0, pz);
    const addStrut = (a, b, r) => {
      const dir = new THREE.Vector3().subVectors(b, a);
      const len = dir.length();
      if (len < 0.2) return;
      const geo = new THREE.CylinderGeometry(r, r, len, 4);
      const m = new THREE.Mesh(geo, pyramidFrameMat);
      m.position.addVectors(a, b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      root.add(m);
    };
    const rMain = base > 20 ? 0.34 : 0.16;
    const rSub = base > 20 ? 0.16 : 0.08;
    for (let i = 0; i < 4; i++) {
      const c0 = corners[i];
      const c1 = corners[(i + 1) % 4];
      addStrut(c0, apex, rMain);
      addStrut(c0, c1, rMain);
      for (let k = 1; k < subdivisions; k++) {
        const t = k / subdivisions;
        const pL = new THREE.Vector3().lerpVectors(c0, apex, t);
        const pR = new THREE.Vector3().lerpVectors(c1, apex, t);
        addStrut(pL, pR, rSub);
        const pB = new THREE.Vector3().lerpVectors(c0, c1, t);
        addStrut(pB, new THREE.Vector3().lerpVectors(c1, apex, 1 - t), rSub * 0.85);
        addStrut(pB, new THREE.Vector3().lerpVectors(c0, apex, t), rSub * 0.85);
      }
    }
  };

  // Main Pyramid (35.4 m × 21.6 m) + 3 flanking small pyramids
  buildGlassPyramid(0, 0, 35.4, 21.6, 5);
  buildGlassPyramid(-25, -24, 7.6, 5.0, 2);
  buildGlassPyramid(-25, 24, 7.6, 5.0, 2);
  buildGlassPyramid(28, 0, 7.6, 5.0, 2);

  // 3 triangular reflecting pools surrounding the Pyramid
  const addTriPool = (pts) => {
    const sh = new THREE.Shape();
    sh.moveTo(pts[0][0], -pts[0][1]);
    sh.lineTo(pts[1][0], -pts[1][1]);
    sh.lineTo(pts[2][0], -pts[2][1]);
    sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.45, bevelEnabled: false });
    g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, poolWaterMat);
    m.position.y = 0.85;
    root.add(m);
  };
  addTriPool([[-16, -21], [16, -21], [0, -40]]);
  addTriPool([[-16, 21], [16, 21], [0, 40]]);
  addTriPool([[-21, -16], [-21, 16], [-41, 0]]);

  // 5. ARC DE TRIOMPHE DU CARROUSEL (x = -232, z = 0; 19 m tall, 23 m wide, 7.3 m deep)
  const cx = -232;
  const carBase = new THREE.Mesh(new THREE.BoxGeometry(8.4, 1.2, 24.0), stoneMat);
  carBase.position.set(cx, 0.6, 0);
  root.add(carBase);
  // 4 piers leaving 3 open archways along X
  for (const pz of [-9.4, -3.4, 3.4, 9.4]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(7.3, 12.5, 3.0), stoneMat);
    pier.position.set(cx, 6.25, pz);
    pier.castShadow = true;
    root.add(pier);
  }
  const carAttic = new THREE.Mesh(new THREE.BoxGeometry(7.8, 5.2, 23.0), stoneMat);
  carAttic.position.set(cx, 15.0, 0);
  carAttic.castShadow = true;
  root.add(carAttic);
  // Gilded bronze quadriga atop Arc du Carrousel
  const quad = new THREE.Mesh(new THREE.BoxGeometry(4.0, 2.8, 6.4), goldMat);
  quad.position.set(cx, 18.8, 0);
  root.add(quad);

  mergeStatic(root);

  let gain = 1.0;
  function setAppearance(id) {
    const cfg = APPEARANCES[id]?.landmarkLights || APPEARANCES.normal.landmarkLights;
    gain = cfg.uplightGain ?? 1.0;
    stoneMat.emissive.setHex(cfg.uplightHex);
  }

  function update(_elapsed, nightFactor) {
    const g = Math.pow(nightFactor, 1.25) * gain;
    wallMat.emissiveIntensity = g * 0.85;
    stoneMat.emissiveIntensity = g * 0.22;
    pyramidGlassMat.emissiveIntensity = g * 0.95;
    innerGlowMat.emissiveIntensity = g * 1.65;
    poolWaterMat.emissiveIntensity = g * 0.45;
    goldMat.emissiveIntensity = g * 0.85;
  }

  return { group: root, update, setAppearance };
}
