import * as THREE from 'three';
import { mergeStatic } from '../batch.js';
import { APPEARANCES, latLonToXZ } from '../config.js';
import { getAshlarTexture, applyUplightShader } from './shared.js';
import { addGrandPalais } from './grand_palais.js';
import { addPetitPalais } from './petit_palais.js';

/**
 * Landmark 6: Grand Palais & Petit Palais (1900 Exposition Universelle)
 * - Grand Palais (grand_palais.js): mapped outlines, paired Ionic colonnade, triple-arched portico,
 *   mitered iron-and-glass barrel vaults with stepped 50 m central dome, Récipon quadrigas, and
 *   angled Avenue Franklin D. Roosevelt rear wing (Palais de la Découverte).
 * - Petit Palais (petit_palais.js): mapped outer & semicircular courtyard outlines, curved colonnade
 *   with gallery roof, three mapped pools & garden planting, corner pavilion domes, Porte Dorée,
 *   and ribbed grey Beaux-Arts entrance dome.
 */
export function buildGrandPetitPalais(getElevation) {
  const gpPos = latLonToXZ(48.86618, 2.31255); // Grand Palais nave center (-454.05, -409.66)
  const baseY = Math.max(4.5, getElevation(gpPos.x, gpPos.z));

  const root = new THREE.Group();
  root.name = 'Landmark_GrandPetitPalais';
  root.position.set(gpPos.x, baseY, gpPos.z);
  // Avenue Winston-Churchill & Pont Alexandre III axis: +4.5 deg east of north -> ry = -4.5 deg
  root.rotation.y = (-4.5 * Math.PI) / 180;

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

  // 1. Grand Palais
  const { galleryMat, glassVaultMat } = addGrandPalais(root, {
    stoneMat,
    slateMat,
    bronzeMat,
    goldMat,
    recessMat,
    ironGreenMat,
    naveFloorMat,
  });

  // 2. Petit Palais
  addPetitPalais(root, {
    stoneMat,
    galleryMat,
    slateMat,
    goldMat,
    recessMat,
    gardenMat,
    poolMat,
  });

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
    galleryMat.emissiveIntensity = g * 0.76;
    recessMat.emissiveIntensity = g * 0.95;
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
