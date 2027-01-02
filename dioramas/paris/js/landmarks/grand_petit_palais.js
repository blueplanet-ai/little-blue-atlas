import * as THREE from 'three';
import { mergeStatic } from '../batch.js';
import { APPEARANCES, latLonToXZ } from '../config.js';
import { getAshlarTexture, getScaledPalaceFacadeTextures, applyBoxBayUVs, applyUplightShader, addFoundation } from './shared.js';
import { addGrandPalais } from './grand_palais.js';

/**
 * Landmark 6: Grand Palais & Petit Palais (1900 Exposition Universelle)
 * - Grand Palais (grand_palais.js): mapped outline, paired Ionic colonnade, triple-arched portico,
 *   mitered iron-and-glass barrel vaults with stepped 50 m central dome, Récipon quadrigas, and
 *   angled Avenue Franklin D. Roosevelt rear wing (Palais de la Découverte).
 * - Petit Palais (Charles Girault): Beaux-Arts palace facing Grand Palais across Avenue Winston-Churchill.
 */
export function buildGrandPetitPalais(getElevation) {
  const gpPos = latLonToXZ(48.86618, 2.31255); // Grand Palais nave center (-454, -409)
  const baseY = Math.max(4.5, getElevation(gpPos.x, gpPos.z));

  const root = new THREE.Group();
  root.name = 'Landmark_GrandPetitPalais';
  root.position.set(gpPos.x, baseY, gpPos.z);
  // Avenue Winston-Churchill & Pont Alexandre III axis: +4.5 deg east of north -> ry = -4.5 deg
  root.rotation.y = (-4.5 * Math.PI) / 180;

  const { map: facadeMap, emissiveMap: facadeEmissive } = getScaledPalaceFacadeTextures();
  const ashlarTex = getAshlarTexture();

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xe3d8c4,
    map: ashlarTex,
    roughness: 0.85,
    metalness: 0.03,
    emissive: new THREE.Color(0xffd28c),
    emissiveIntensity: 0.0,
  });
  const stoneUplight = applyUplightShader(stoneMat, { height: 32, span: 240, baseBoost: 1.05, topKeep: 0.25, roofDamp: 0.88 });
  const facadeMat = new THREE.MeshStandardMaterial({
    color: 0xe7decb,
    map: facadeMap,
    emissive: new THREE.Color(0xffd088),
    emissiveMap: facadeEmissive,
    emissiveIntensity: 0.0,
    roughness: 0.82,
    metalness: 0.04,
  });
  const naveFloorMat = new THREE.MeshStandardMaterial({
    color: 0x2a3138,
    emissive: new THREE.Color(0x523c24),
    emissiveIntensity: 0.0,
    roughness: 0.88,
  });
  const ironGreenMat = new THREE.MeshStandardMaterial({
    color: 0x5c7c72, // Authentic Réséda green painted steelwork of the Grand Palais
    roughness: 0.45,
    metalness: 0.58,
  });
  const slateMat = new THREE.MeshStandardMaterial({
    name: 'LandmarkRoof',
    color: 0x424e5a,
    roughness: 0.54,
    metalness: 0.30,
  });
  const copperMat = new THREE.MeshStandardMaterial({
    color: 0x5f8f7c,
    roughness: 0.44,
    metalness: 0.42,
    emissive: new THREE.Color(0x3a6c5e),
    emissiveIntensity: 0.0,
  });
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: 0x3b5849,
    roughness: 0.40,
    metalness: 0.68,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xebc044,
    roughness: 0.25,
    metalness: 0.85,
    emissive: new THREE.Color(0xffcf55),
    emissiveIntensity: 0.0,
  });
  const recessMat = new THREE.MeshStandardMaterial({
    color: 0x262d34,
    emissive: new THREE.Color(0xffbd64),
    emissiveIntensity: 0.0,
    roughness: 0.65,
  });
  const gardenMat = new THREE.MeshStandardMaterial({
    color: 0x5b8e4c,
    roughness: 0.90,
  });
  const poolMat = new THREE.MeshStandardMaterial({
    color: 0x3f8fa6,
    roughness: 0.16,
    metalness: 0.32,
  });

  // =========================================================================
  // 1. GRAND PALAIS (exact mapped outline, mitered glass roof & rear wing)
  // =========================================================================
  const { galleryMat, glassVaultMat } = addGrandPalais(root, {
    stoneMat,
    slateMat,
    bronzeMat,
    goldMat,
    recessMat,
    ironGreenMat,
    naveFloorMat,
  });

  const addFacadeWing = (w, h, d, x, y, z, bayW = 5.2, turn = 0) => {
    const geo = applyBoxBayUVs(new THREE.BoxGeometry(w, h, d), w, d, bayW);
    const mesh = new THREE.Mesh(geo, facadeMat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = turn;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
    addFoundation(root, stoneMat, w, d, x, z).rotation.y = turn;
    return mesh;
  };

  const addMansard = (w, h, d, x, y, z, inset = 2.6, turn = 0) => {
    const geo = new THREE.CylinderGeometry(1, 1, h, 4, 1);
    geo.rotateY(Math.PI / 4);
    const rp = geo.attributes.position;
    for (let i = 0; i < rp.count; i++) {
      const cut = rp.getY(i) > 0 ? inset * 2 : -0.4;
      rp.setX(i, (rp.getX(i) * Math.max(2.0, w - cut)) / Math.SQRT2);
      rp.setZ(i, (rp.getZ(i) * Math.max(2.0, d - cut)) / Math.SQRT2);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, slateMat);
    m.position.set(x, y + h * 0.5, z);
    m.rotation.y = turn;
    m.castShadow = true;
    root.add(m);
    return m;
  };

  // =========================================================================
  // 2. PETIT PALAIS (across Avenue Winston-Churchill, centered at local x = +184, z = +6)
  // =========================================================================
  const px = 184;
  const pz = 6;
  // Trapezoidal Beaux-Arts wings enclosing the semicircular peristyle garden courtyard
  addFacadeWing(20, 19.5, 130, px - 36, 9.75, pz, 4.8); // Main facade facing Grand Palais
  // The side wings close in towards the back, as on the map
  const sideTurn = 0.36;
  addFacadeWing(68, 18.5, 20, px, 9.25, pz - 45, 4.8, -sideTurn);
  addFacadeWing(68, 18.5, 20, px, 9.25, pz + 45, 4.8, sideTurn);
  addFacadeWing(18, 18.4, 80, px + 27, 9.2, pz, 4.8);

  // Pitched Beaux-Arts slate mansard roofs with gilded cresting over Petit Palais wings
  addMansard(20.6, 4.2, 130.6, px - 36, 19.5, pz, 2.8);
  addMansard(68.6, 3.8, 20.6, px, 18.5, pz - 45, 2.6, -sideTurn);
  addMansard(68.6, 3.8, 20.6, px, 18.5, pz + 45, 2.6, sideTurn);
  addMansard(18.6, 3.8, 80.6, px + 27, 18.4, pz, 2.6);

  // Inner garden floor + semicircular colonnaded peristyle & twin reflecting pools
  const ppGarden = new THREE.Mesh(new THREE.BoxGeometry(46, 0.8, 66), gardenMat);
  ppGarden.position.set(px - 4, 0.5, pz);
  root.add(ppGarden);
  for (const sz of [-1, 1]) {
    const ppPool = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 6.5, 0.45, 12), poolMat);
    ppPool.position.set(px - 8, 0.95, pz + sz * 18);
    root.add(ppPool);
  }
  for (let i = 0; i < 9; i++) {
    const a = -Math.PI * 0.44 + (i / 8) * Math.PI * 0.88;
    const pCol = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.52, 8.5, 6), stoneMat);
    pCol.position.set(px - 22 + Math.cos(a) * 34, 4.6, pz + Math.sin(a) * 27);
    root.add(pCol);
  }

  // Monumental Beaux-Arts Arched Entrance Portal (Porte Dorée) + grand steps & ribbed copper dome
  const portalShape = new THREE.Shape();
  portalShape.moveTo(-16, 0);
  portalShape.lineTo(-7.2, 0);
  portalShape.lineTo(-7.2, 10.5);
  portalShape.absarc(0, 10.5, 7.2, Math.PI, 0, true);
  portalShape.lineTo(7.2, 0);
  portalShape.lineTo(16, 0);
  portalShape.lineTo(16, 24.8);
  portalShape.lineTo(-16, 24.8);
  portalShape.closePath();
  const portalGeo = new THREE.ExtrudeGeometry(portalShape, { depth: 10.5, bevelEnabled: false, curveSegments: 10 });
  portalGeo.translate(0, 0, -5.25);
  portalGeo.rotateY(Math.PI / 2);
  const ppPortal = new THREE.Mesh(portalGeo, stoneMat);
  ppPortal.position.set(px - 45.5, 0, pz);
  ppPortal.castShadow = true;
  root.add(ppPortal);
  addFoundation(root, stoneMat, 10.5, 32, px - 45.5, pz);
  // Warm lit recessed foyer + gilded wrought-iron Porte Dorée behind the arch
  const ppDoorBack = new THREE.Mesh(new THREE.BoxGeometry(1.0, 17.5, 14.0), recessMat);
  ppDoorBack.position.set(px - 48.6, 8.8, pz);
  const gateShape = new THREE.Shape();
  gateShape.moveTo(-5, 0);
  gateShape.lineTo(-5, 8.5);
  gateShape.absarc(0, 8.5, 5, Math.PI, 0, true);
  gateShape.lineTo(5, 0);
  gateShape.closePath();
  const gateGeo = new THREE.ExtrudeGeometry(gateShape, { depth: 0.45, bevelEnabled: false, curveSegments: 10 });
  gateGeo.rotateY(Math.PI / 2);
  const ppGate = new THREE.Mesh(gateGeo, goldMat);
  ppGate.position.set(px - 49.7, 1.6, pz);
  // Dark gaps between the gate's leaves, and under its fanlight
  for (const gz of [-1.7, 1.7]) {
    const gap = new THREE.Mesh(new THREE.BoxGeometry(0.3, 8, 0.35), recessMat);
    gap.position.set(px - 49.75, 5.6, pz + gz);
    root.add(gap);
  }
  const fanBar = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.35, 10), recessMat);
  fanBar.position.set(px - 49.75, 10, pz);
  root.add(fanBar);
  // Grand descending entrance staircase facing Avenue Winston-Churchill
  for (let s = 0; s < 3; s++) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(3.2, 4, 22 + s * 3.5), stoneMat);
    st.position.set(px - 52.0 - s * 2.4, -0.2 - s * 0.55, pz);
    root.add(st);
  }
  // Paired Ionic columns flanking the grand arch
  for (const cz of [-13.5, -10.5, 10.5, 13.5]) {
    const pCol = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.70, 18.5, 6), stoneMat);
    pCol.position.set(px - 51.2, 9.5, pz + cz);
    root.add(pCol);
  }
  root.add(ppDoorBack, ppGate);

  const ppDrum = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 12.2, 6.8, 16), stoneMat);
  ppDrum.position.set(px - 36, 23.0, pz);
  const ppDome = new THREE.Mesh(new THREE.SphereGeometry(11.4, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), copperMat);
  ppDome.position.set(px - 36, 26.2, pz);
  const ppLantern = new THREE.Mesh(new THREE.ConeGeometry(2.6, 5.8, 8), copperMat);
  ppLantern.position.set(px - 36, 39.6, pz);
  const ppFinial = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.55, 3.2, 6), goldMat);
  ppFinial.position.set(px - 36, 43.2, pz);
  root.add(ppDrum, ppDome, ppLantern, ppFinial);

  mergeStatic(root);

  let gain = 1.0;
  let currentAppearance = 'normal';
  const cIce = new THREE.Color(0x52b6ff);
  const cViolet = new THREE.Color(0x9a6dff);
  const cWarmGold = new THREE.Color(0xffca7a);
  const tmpVaultCol = new THREE.Color();

  function setAppearance(id) {
    currentAppearance = id;
    const cfg = APPEARANCES[id]?.landmarkLights || APPEARANCES.normal.landmarkLights;
    gain = cfg.uplightGain ?? 1.0;
    stoneMat.emissive.setHex(cfg.uplightHex);
    stoneUplight.uUplightMode.value = id === 'christmas' ? 1 : 0;
  }

  function update(elapsed, nightFactor) {
    const g = Math.pow(nightFactor, 1.25) * gain;
    stoneUplight.uUplightTime.value = elapsed;
    stoneMat.emissiveIntensity = g * 0.24;
    facadeMat.emissiveIntensity = g * 0.72;
    galleryMat.emissiveIntensity = g * 0.76;
    recessMat.emissiveIntensity = g * 0.95;
    copperMat.emissiveIntensity = g * 0.14;
    goldMat.emissiveIntensity = g * 0.90;

    glassVaultMat.opacity = 0.86 + nightFactor * 0.08;
    if (currentAppearance === 'christmas') {
      // Le Grand Palais des Glaces: shimmering icy-blue, royal violet & champagne gold vault show
      const w = 0.5 + 0.5 * Math.sin(elapsed * 0.65);
      if (w < 0.5) tmpVaultCol.copy(cIce).lerp(cViolet, w * 2.0);
      else tmpVaultCol.copy(cViolet).lerp(cWarmGold, (w - 0.5) * 2.0);
      glassVaultMat.emissive.copy(tmpVaultCol);
      glassVaultMat.emissiveIntensity = g * 1.15;
      naveFloorMat.emissive.copy(cIce);
      naveFloorMat.emissiveIntensity = g * 0.55;
    } else if (currentAppearance === 'bastille') {
      glassVaultMat.emissive.setHex(0xffd288);
      glassVaultMat.emissiveIntensity = g * 0.95;
      naveFloorMat.emissive.setHex(0x6e4a22);
      naveFloorMat.emissiveIntensity = g * 0.35;
    } else {
      glassVaultMat.emissive.copy(cWarmGold);
      glassVaultMat.emissiveIntensity = g * 0.90;
      naveFloorMat.emissive.setHex(0x523c24);
      naveFloorMat.emissiveIntensity = g * 0.30;
    }
  }

  return { group: root, update, setAppearance };
}
