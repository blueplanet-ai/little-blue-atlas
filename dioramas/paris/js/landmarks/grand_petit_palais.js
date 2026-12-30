import * as THREE from 'three';
import { mergeStatic } from '../batch.js';
import { APPEARANCES, latLonToXZ } from '../config.js';
import { getAshlarTexture, getScaledPalaceFacadeTextures, applyBoxBayUVs, applyUplightShader, addFoundation } from './shared.js';

/**
 * Landmark 6: Grand Palais & Petit Palais (1900 Exposition Universelle)
 * - Grand Palais: 240 m × 110 m Beaux-Arts stone colonnade enclosing a 200 m × 45 m high
 *   iron-and-glass barrel-vaulted nave with central ribbed crossing dome, Réséda-green Art Nouveau
 *   steelwork, sculpted Récipon bronze quadrigas, western Palais de la Découverte, and
 *   Christmas "Le Grand Palais des Glaces" festive icy-blue/violet/gold glass vault glow.
 * - Petit Palais (Charles Girault): 130 m × 93 m Beaux-Arts palace facing Grand Palais across
 *   Avenue Winston-Churchill, with monumental arched entrance portal, grand staircase, copper dome,
 *   pitched slate mansards, and semicircular peristyle garden courtyard.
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
  const glassVaultMat = new THREE.MeshStandardMaterial({
    color: 0x8cc0d4,
    emissive: new THREE.Color(0xffca7a),
    emissiveIntensity: 0.0,
    roughness: 0.14,
    metalness: 0.28,
    transparent: true,
    opacity: 0.44,
    side: THREE.DoubleSide,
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

  // Sculpted Récipon bronze quadriga (chariot + 4 rearing horses + winged figure)
  const addQuadriga = (qx, qy, qz, dirX) => {
    const chariot = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.2, 3.2), bronzeMat);
    chariot.position.set(qx - dirX * 1.4, qy + 1.1, qz);
    const victory = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 3.6, 5), bronzeMat);
    victory.position.set(qx - dirX * 1.4, qy + 3.2, qz);
    root.add(chariot, victory);
    for (const hz of [-2.4, -0.8, 0.8, 2.4]) {
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.15, 0.72), bronzeMat);
      body.position.set(qx + dirX * 1.1, qy + 1.5, qz + hz);
      body.rotation.z = dirX * 0.34;
      const neck = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.5, 0.56), bronzeMat);
      neck.position.set(qx + dirX * 2.1, qy + 2.55, qz + hz);
      neck.rotation.z = -dirX * 0.32;
      root.add(body, neck);
    }
  };

  // =========================================================================
  // 1. GRAND PALAIS (local center around x = 0, z = 0)
  // =========================================================================
  // Dark interior nave floor giving depth beneath the translucent 200 m glass vault
  const naveFloor = new THREE.Mesh(new THREE.BoxGeometry(62, 1.0, 200), naveFloorMat);
  naveFloor.position.set(0, 0.4, 0);
  root.add(naveFloor);

  // Main Beaux-Arts colonnaded east & west perimeter wings (232 m N-S, 21 m tall)
  addFacadeWing(20, 21, 232, 36, 10.5, 0, 5.4);
  const gpEastRoof = new THREE.Mesh(new THREE.BoxGeometry(20.8, 1.4, 232.8), slateMat);
  gpEastRoof.position.set(36, 21.4, 0);
  root.add(gpEastRoof);

  addFacadeWing(20, 20, 224, -36, 10.0, 0, 5.4);
  const gpWestRoof = new THREE.Mesh(new THREE.BoxGeometry(20.8, 1.4, 224.8), slateMat);
  gpWestRoof.position.set(-36, 20.4, 0);
  root.add(gpWestRoof);

  // North & South end facades (wrapping the 232 m nave)
  for (const sz of [-1, 1]) {
    addFacadeWing(92, 21, 22, 0, 10.5, sz * 106, 5.4);
    const endRoof = new THREE.Mesh(new THREE.BoxGeometry(92.8, 1.4, 22.8), slateMat);
    endRoof.position.set(0, 21.4, sz * 106);
    root.add(endRoof);
    // Récipon's iconic NE & SE corner bronze quadriga chariots
    const quadBase = new THREE.Mesh(new THREE.BoxGeometry(9.5, 4.5, 9.5), stoneMat);
    quadBase.position.set(42, 23.2, sz * 108);
    root.add(quadBase);
    addQuadriga(42, 25.5, sz * 108, 1);
  }

  // Grand East Ionic Colonnade & Triple-Arched Entrance Portico facing Avenue Winston-Churchill
  const portico = new THREE.Mesh(new THREE.BoxGeometry(10.5, 25.5, 58), stoneMat);
  portico.position.set(49, 12.75, 0);
  portico.castShadow = true;
  root.add(portico);
  addFoundation(root, stoneMat, 10.5, 58, 49, 0);
  // 3 monumental recessed entrance arches on the portico
  for (const az of [-15, 0, 15]) {
    const aOpen = new THREE.Mesh(new THREE.BoxGeometry(1.4, 11.5, 9.2), recessMat);
    aOpen.position.set(53.9, 5.75, az);
    const aHead = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.6, 1.4, 20), recessMat);
    aHead.rotation.z = Math.PI / 2;
    aHead.position.set(53.9, 11.5, az);
    root.add(aOpen, aHead);
  }
  const gpPedTri = new THREE.Shape([new THREE.Vector2(-24, 0), new THREE.Vector2(24, 0), new THREE.Vector2(0, 5.6)]);
  const gpPedGeo = new THREE.ExtrudeGeometry(gpPedTri, { depth: 4.5, bevelEnabled: false });
  gpPedGeo.rotateY(Math.PI / 2);
  const gpPed = new THREE.Mesh(gpPedGeo, stoneMat);
  gpPed.position.set(50.0, 25.4, 0);
  root.add(gpPed);
  // Paired Ionic colonnade along the east facade flanking the central portico
  for (let cz = -92; cz <= 92; cz += 9.2) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.92, 19.4, 6), stoneMat);
    col.position.set(47.2, 9.3, cz);
    root.add(col);
  }

  // Iconic 200 m × 45 m high Iron-and-Glass Barrel-Vaulted Nave
  const vaultR = 26.5;
  const vaultGeo = new THREE.CylinderGeometry(vaultR, vaultR, 198, 20, 1, true, 0, Math.PI);
  vaultGeo.rotateZ(Math.PI / 2);
  vaultGeo.rotateY(Math.PI / 2);
  const mainVault = new THREE.Mesh(vaultGeo, glassVaultMat);
  mainVault.position.set(0, 18.0, 0);
  root.add(mainVault);

  // Transverse iron-and-glass transept vault extending west toward Palais de la Découverte
  const transVaultGeo = new THREE.CylinderGeometry(23.5, 23.5, 128, 18, 1, true, 0, Math.PI);
  transVaultGeo.rotateZ(Math.PI / 2);
  const transVault = new THREE.Mesh(transVaultGeo, glassVaultMat);
  transVault.position.set(-28, 18.0, 0);
  root.add(transVault);

  // Exterior Réséda-green steel arch ribs along the 200 m barrel vault
  for (let rz = -92; rz <= 92; rz += 15.3) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(vaultR + 0.4, 0.52, 5, 16, Math.PI), ironGreenMat);
    rib.position.set(0, 18.0, rz);
    root.add(rib);
  }
  // Longitudinal steel ridge purlins
  for (const ang of [Math.PI * 0.25, Math.PI * 0.5, Math.PI * 0.75]) {
    const purlin = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.85, 198), ironGreenMat);
    purlin.position.set(Math.cos(ang) * (vaultR + 0.4), 18.0 + Math.sin(ang) * (vaultR + 0.4), 0);
    root.add(purlin);
  }

  // Central Ribbed Glass Crossing Dome & Lantern Spire (peaking at 45 m!)
  const domeGeo = new THREE.SphereGeometry(24.5, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.48);
  const crossingDome = new THREE.Mesh(domeGeo, glassVaultMat);
  crossingDome.position.set(0, 21.0, 0);
  root.add(crossingDome);
  for (let i = 0; i < 8; i++) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(24.8, 0.48, 5, 16, Math.PI), ironGreenMat);
    rib.rotation.y = (i / 8) * Math.PI;
    rib.position.set(0, 21.0, 0);
    root.add(rib);
  }
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 4.2, 6.2, 8), ironGreenMat);
  lantern.position.set(0, 46.0, 0);
  const spireTip = new THREE.Mesh(new THREE.ConeGeometry(1.1, 4.5, 6), goldMat);
  spireTip.position.set(0, 51.0, 0);
  root.add(lantern, spireTip);

  // Western Palais de la Découverte (Antin Wing, x = -46..-136)
  addFacadeWing(74, 20, 128, -96, 10.0, 0, 5.4);
  const decRoof = new THREE.Mesh(new THREE.BoxGeometry(74.6, 1.6, 128.6), slateMat);
  decRoof.position.set(-96, 20.6, 0);
  const decDome = new THREE.Mesh(new THREE.SphereGeometry(16, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), glassVaultMat);
  decDome.position.set(-116, 21.2, 0);
  root.add(decRoof, decDome);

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
    stoneMat.emissiveIntensity = g * 0.26;
    facadeMat.emissiveIntensity = g * 0.82;
    recessMat.emissiveIntensity = g * 1.15;
    copperMat.emissiveIntensity = g * 0.14;
    goldMat.emissiveIntensity = g * 0.95;

    glassVaultMat.opacity = 0.42 + nightFactor * 0.24;
    if (currentAppearance === 'christmas') {
      // Le Grand Palais des Glaces: shimmering icy-blue, royal violet & champagne gold vault show
      const w = 0.5 + 0.5 * Math.sin(elapsed * 0.65);
      if (w < 0.5) tmpVaultCol.copy(cIce).lerp(cViolet, w * 2.0);
      else tmpVaultCol.copy(cViolet).lerp(cWarmGold, (w - 0.5) * 2.0);
      glassVaultMat.emissive.copy(tmpVaultCol);
      glassVaultMat.emissiveIntensity = g * 1.65;
      naveFloorMat.emissive.copy(cIce);
      naveFloorMat.emissiveIntensity = g * 0.65;
    } else if (currentAppearance === 'bastille') {
      glassVaultMat.emissive.setHex(0xffd288);
      glassVaultMat.emissiveIntensity = g * 1.30;
      naveFloorMat.emissive.setHex(0x6e4a22);
      naveFloorMat.emissiveIntensity = g * 0.40;
    } else {
      glassVaultMat.emissive.copy(cWarmGold);
      glassVaultMat.emissiveIntensity = g * 1.25;
      naveFloorMat.emissive.setHex(0x523c24);
      naveFloorMat.emissiveIntensity = g * 0.35;
    }
  }

  return { group: root, update, setAppearance };
}
