import * as THREE from 'three';
import { mergeStatic } from '../batch.js';
import { APPEARANCES, latLonToXZ } from '../config.js';
import { getAshlarTexture, getPalaceFacadeTextures, applyUplightShader } from './shared.js';

/**
 * Landmark 6: Grand Palais & Petit Palais (1900 Exposition Universelle)
 * - Grand Palais: 240 m × 110 m Beaux-Arts stone colonnade enclosing a 200 m × 45 m high
 *   iron-and-glass barrel-vaulted nave with central ribbed crossing dome, green Art Nouveau
 *   steelwork, bronze quadriga statues at the corners, and western Palais de la Découverte wing.
 * - Petit Palais (Charles Girault): 130 m × 93 m trapezoidal Beaux-Arts palace facing Grand Palais
 *   across Avenue Winston-Churchill, with arched portico, central dome & semicircular garden courtyard.
 */
export function buildGrandPetitPalais(getElevation) {
  const gpPos = latLonToXZ(48.86618, 2.31255); // Grand Palais nave center (-454, -409)
  const baseY = Math.max(4.5, getElevation(gpPos.x, gpPos.z));

  const root = new THREE.Group();
  root.name = 'Landmark_GrandPetitPalais';
  root.position.set(gpPos.x, baseY, gpPos.z);
  // Avenue Winston-Churchill & Pont Alexandre III axis: +4.5 deg east of north -> ry = -4.5 deg
  root.rotation.y = (-4.5 * Math.PI) / 180;

  const { map: facadeMap, emissiveMap: facadeEmissive } = getPalaceFacadeTextures();
  const ashlarTex = getAshlarTexture();

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xe3d8c4,
    map: ashlarTex,
    roughness: 0.85,
    metalness: 0.03,
    emissive: new THREE.Color(0xffd28c),
    emissiveIntensity: 0.0,
  });
  applyUplightShader(stoneMat, { height: 32, span: 240, baseBoost: 1.05, topKeep: 0.25, roofDamp: 0.88 });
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
    color: 0xaad4df,
    emissive: new THREE.Color(0xffca7a),
    emissiveIntensity: 0.0,
    roughness: 0.16,
    metalness: 0.25,
    transparent: true,
    opacity: 0.74,
    side: THREE.DoubleSide,
  });
  const ironGreenMat = new THREE.MeshStandardMaterial({
    color: 0x5c7c72, // Authentic Réséda green painted steelwork of the Grand Palais
    roughness: 0.45,
    metalness: 0.58,
  });
  const slateMat = new THREE.MeshStandardMaterial({
    color: 0x45525e,
    roughness: 0.55,
    metalness: 0.30,
  });
  const copperMat = new THREE.MeshStandardMaterial({
    color: 0x5f8f7c,
    roughness: 0.44,
    metalness: 0.42,
  });
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: 0x3f5e4e,
    roughness: 0.42,
    metalness: 0.65,
  });
  const gardenMat = new THREE.MeshStandardMaterial({
    color: 0x5b8e4c,
    roughness: 0.90,
  });

  // =========================================================================
  // 1. GRAND PALAIS (local center around x = 0, z = 0)
  // =========================================================================
  // Main Beaux-Arts colonnaded east & west perimeter wings (232 m N-S, 20 m tall)
  const gpEast = new THREE.Mesh(new THREE.BoxGeometry(20, 21, 232), facadeMat);
  gpEast.position.set(36, 10.5, 0);
  gpEast.castShadow = true;
  gpEast.receiveShadow = true;
  const gpEastRoof = new THREE.Mesh(new THREE.BoxGeometry(20.6, 1.4, 232.6), slateMat);
  gpEastRoof.position.set(36, 21.4, 0);
  root.add(gpEast, gpEastRoof);

  const gpWest = new THREE.Mesh(new THREE.BoxGeometry(20, 20, 224), facadeMat);
  gpWest.position.set(-36, 10.0, 0);
  gpWest.castShadow = true;
  const gpWestRoof = new THREE.Mesh(new THREE.BoxGeometry(20.6, 1.4, 224.6), slateMat);
  gpWestRoof.position.set(-36, 20.4, 0);
  root.add(gpWest, gpWestRoof);

  // North & South end facades (wrapping the 232 m nave)
  for (const sz of [-1, 1]) {
    const endWall = new THREE.Mesh(new THREE.BoxGeometry(92, 21, 22), facadeMat);
    endWall.position.set(0, 10.5, sz * 106);
    endWall.castShadow = true;
    const endRoof = new THREE.Mesh(new THREE.BoxGeometry(92.6, 1.4, 22.6), slateMat);
    endRoof.position.set(0, 21.4, sz * 106);
    root.add(endWall, endRoof);
    // Corner bronze quadriga chariots (Récipon's iconic sculptures on NE & SE corners!)
    const quadBase = new THREE.Mesh(new THREE.BoxGeometry(9, 4.5, 9), stoneMat);
    quadBase.position.set(42, 23.2, sz * 108);
    root.add(quadBase);
    const quadriga = new THREE.Mesh(new THREE.BoxGeometry(5.5, 6.2, 7.5), bronzeMat);
    quadriga.position.set(42, 28.5, sz * 108);
    root.add(quadriga);
  }

  // Grand East Ionic Colonnade & Entrance Portico facing Avenue Winston-Churchill
  const portico = new THREE.Mesh(new THREE.BoxGeometry(10, 25, 58), stoneMat);
  portico.position.set(49, 12.5, 0);
  portico.castShadow = true;
  root.add(portico);
  for (let cz = -92; cz <= 92; cz += 11.5) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 17, 8), stoneMat);
    col.position.set(47.2, 10.5, cz);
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
  for (let rz = -92; rz <= 92; rz += 18.4) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(vaultR + 0.4, 0.55, 6, 18, Math.PI), ironGreenMat);
    rib.position.set(0, 18.0, rz);
    root.add(rib);
  }
  // Longitudinal steel ridge purlins
  for (const ang of [Math.PI * 0.25, Math.PI * 0.5, Math.PI * 0.75]) {
    const purlin = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 198), ironGreenMat);
    purlin.position.set(Math.cos(ang) * (vaultR + 0.4), 18.0 + Math.sin(ang) * (vaultR + 0.4), 0);
    root.add(purlin);
  }

  // Central Ribbed Glass Crossing Dome & Lantern Spire (peaking at 45 m!)
  const domeGeo = new THREE.SphereGeometry(24.5, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.48);
  const crossingDome = new THREE.Mesh(domeGeo, glassVaultMat);
  crossingDome.position.set(0, 21.0, 0);
  root.add(crossingDome);
  // Green steel meridian ribs over the crossing dome
  for (let i = 0; i < 8; i++) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(24.8, 0.5, 5, 16, Math.PI), ironGreenMat);
    rib.rotation.y = (i / 8) * Math.PI;
    rib.position.set(0, 21.0, 0);
    root.add(rib);
  }
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.4, 6.5, 10), ironGreenMat);
  lantern.position.set(0, 46.2, 0);
  root.add(lantern);

  // Western Palais de la Découverte (Antin Wing, x = -46..-136)
  const decouverte = new THREE.Mesh(new THREE.BoxGeometry(74, 20, 128), facadeMat);
  decouverte.position.set(-96, 10.0, 0);
  decouverte.castShadow = true;
  const decRoof = new THREE.Mesh(new THREE.BoxGeometry(74.6, 1.6, 128.6), slateMat);
  decRoof.position.set(-96, 20.6, 0);
  root.add(decouverte, decRoof);
  const decDome = new THREE.Mesh(new THREE.SphereGeometry(16, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), glassVaultMat);
  decDome.position.set(-116, 21.2, 0);
  root.add(decDome);

  // =========================================================================
  // 2. PETIT PALAIS (across Avenue Winston-Churchill, centered at local x = +166, z = +6)
  // =========================================================================
  const px = 166;
  const pz = 6;
  // Trapezoidal Beaux-Arts wings enclosing the semicircular garden courtyard
  const ppWest = new THREE.Mesh(new THREE.BoxGeometry(20, 19.5, 130), facadeMat); // Main facade facing Grand Palais
  ppWest.position.set(px - 36, 9.75, pz);
  ppWest.castShadow = true;
  root.add(ppWest);

  const ppNorth = new THREE.Mesh(new THREE.BoxGeometry(84, 18.5, 22), facadeMat);
  ppNorth.position.set(px + 2, 9.25, pz - 54);
  ppNorth.castShadow = true;
  root.add(ppNorth);

  const ppSouth = new THREE.Mesh(new THREE.BoxGeometry(84, 18.5, 22), facadeMat);
  ppSouth.position.set(px + 2, 9.25, pz + 54);
  ppSouth.castShadow = true;
  root.add(ppSouth);

  const ppEast = new THREE.Mesh(new THREE.BoxGeometry(20, 18.5, 96), facadeMat);
  ppEast.position.set(px + 38, 9.25, pz);
  ppEast.castShadow = true;
  root.add(ppEast);

  // Inner garden floor of Petit Palais
  const ppGarden = new THREE.Mesh(new THREE.BoxGeometry(58, 0.8, 86), gardenMat);
  ppGarden.position.set(px + 2, 0.5, pz);
  root.add(ppGarden);

  // Grand arched entrance porch & 40 m ribbed copper-and-slate dome of Petit Palais
  const ppPorch = new THREE.Mesh(new THREE.BoxGeometry(16, 24.5, 32), stoneMat);
  ppPorch.position.set(px - 44, 12.25, pz);
  ppPorch.castShadow = true;
  root.add(ppPorch);
  const ppDrum = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 12.2, 6.5, 16), stoneMat);
  ppDrum.position.set(px - 36, 23.0, pz);
  root.add(ppDrum);
  const ppDome = new THREE.Mesh(new THREE.SphereGeometry(11.4, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), copperMat);
  ppDome.position.set(px - 36, 26.2, pz);
  root.add(ppDome);
  const ppLantern = new THREE.Mesh(new THREE.ConeGeometry(2.8, 6.2, 8), copperMat);
  ppLantern.position.set(px - 36, 39.8, pz);
  root.add(ppLantern);

  // Dark slate roofs over Petit Palais wings
  const ppRoofW = new THREE.Mesh(new THREE.BoxGeometry(16, 3.8, 124), slateMat);
  ppRoofW.position.set(px - 36, 21.2, pz);
  const ppRoofN = new THREE.Mesh(new THREE.BoxGeometry(80, 3.4, 18), slateMat);
  ppRoofN.position.set(px + 2, 20.0, pz - 54);
  const ppRoofS = new THREE.Mesh(new THREE.BoxGeometry(80, 3.4, 18), slateMat);
  ppRoofS.position.set(px + 2, 20.0, pz + 54);
  const ppRoofE = new THREE.Mesh(new THREE.BoxGeometry(16, 3.4, 92), slateMat);
  ppRoofE.position.set(px + 38, 20.0, pz);
  root.add(ppRoofW, ppRoofN, ppRoofS, ppRoofE);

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
    facadeMat.emissiveIntensity = g * 0.80;
    glassVaultMat.emissiveIntensity = g * 1.15;
  }

  return { group: root, update, setAppearance };
}
