import * as THREE from 'three';
import { mergeStatic } from '../batch.js';
import { APPEARANCES, latLonToXZ } from '../config.js';
import { getAshlarTexture, getPalaceFacadeTextures, applyUplightShader } from './shared.js';

/**
 * Landmark 8: Hôtel National des Invalides & Dôme des Invalides (1671–1706)
 * Verified facts:
 * - Libéral Bruant (Hôtel des Invalides, 1671–1676) & Jules Hardouin-Mansart (Dôme, 1677–1706)
 * - Gilded Baroque dome rises to 107 m above ground, resting on a 56 m square Greek-cross church
 * - Classical limestone Cour d'Honneur complex (~206 m × 140 m) facing north along Esplanade des Invalides
 */
export function buildLesInvalides(getElevation) {
  // Anchored on the exact IGN center of the Dôme des Invalides (-456.2, 832.7)
  const domePos = latLonToXZ(48.85502, 2.31251);
  const baseY = Math.max(5.0, getElevation(domePos.x, domePos.z));

  const root = new THREE.Group();
  root.name = 'Landmark_LesInvalides';
  root.position.set(domePos.x, baseY, domePos.z);
  // Aligns along Esplanade des Invalides -> Pont Alexandre III (+4.5 deg east of north -> ry = -4.5 deg)
  root.rotation.y = (-4.5 * Math.PI) / 180;

  const { map: facadeMap, emissiveMap: facadeEmissive } = getPalaceFacadeTextures();
  const ashlarTex = getAshlarTexture();

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xded2bc,
    map: ashlarTex,
    roughness: 0.85,
    metalness: 0.03,
    emissive: new THREE.Color(0xffd28c),
    emissiveIntensity: 0.0,
  });
  applyUplightShader(stoneMat, { height: 65, span: 206, baseBoost: 1.0, topKeep: 0.28, roofDamp: 0.88 });
  const facadeMat = new THREE.MeshStandardMaterial({
    color: 0xe3d8c4,
    map: facadeMap,
    emissive: new THREE.Color(0xffce84),
    emissiveMap: facadeEmissive,
    emissiveIntensity: 0.0,
    roughness: 0.82,
    metalness: 0.04,
  });
  const slateMat = new THREE.MeshStandardMaterial({
    color: 0x424d58,
    roughness: 0.54,
    metalness: 0.28,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf0c23c,
    roughness: 0.22,
    metalness: 0.88,
    emissive: new THREE.Color(0xffcc44),
    emissiveIntensity: 0.0,
  });
  const darkLeadMat = new THREE.MeshStandardMaterial({
    color: 0x3b444c,
    roughness: 0.52,
    metalness: 0.45,
  });
  const plazaMat = new THREE.MeshStandardMaterial({
    color: 0xd2cab8,
    roughness: 0.92,
  });

  // =========================================================================
  // 1. DÔME DES INVALIDES (107 m tall gilded Baroque royal chapel at local 0, 0)
  // =========================================================================
  // Square Greek-cross base church (56 m × 56 m, 29 m tall)
  const churchBase = new THREE.Mesh(new THREE.BoxGeometry(54, 28, 54), stoneMat);
  churchBase.position.set(0, 14, 0);
  churchBase.castShadow = true;
  churchBase.receiveShadow = true;
  root.add(churchBase);

  // Projecting classical south & north temple porticos with triangular pediments
  for (const sz of [-1, 1]) {
    const port = new THREE.Mesh(new THREE.BoxGeometry(28, 26, 8), stoneMat);
    port.position.set(0, 13, sz * 29);
    root.add(port);
    // Classical Corinthian columns across portico
    for (let cx = -10; cx <= 10; cx += 4) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, 22, 8), stoneMat);
      col.position.set(cx, 11, sz * 33.4);
      root.add(col);
    }
    const ped = new THREE.Mesh(new THREE.ConeGeometry(14.5, 6.5, 3), stoneMat);
    ped.rotation.y = sz > 0 ? 0 : Math.PI;
    ped.scale.set(1.0, 1.0, 0.22);
    ped.position.set(0, 29.2, sz * 31.5);
    root.add(ped);
  }

  // Lower colonnaded circular stone drum (y = 28..50, r = 17.5 m)
  const drumLower = new THREE.Mesh(new THREE.CylinderGeometry(17.2, 18.2, 22, 24), stoneMat);
  drumLower.position.set(0, 39, 0);
  drumLower.castShadow = true;
  root.add(drumLower);

  // Ring of 20 paired classical columns encircling the drum
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, 19, 6), stoneMat);
    col.position.set(Math.cos(a) * 18.4, 38.5, Math.sin(a) * 18.4);
    root.add(col);
  }
  const drumCornice = new THREE.Mesh(new THREE.CylinderGeometry(19.4, 18.8, 2.6, 24), stoneMat);
  drumCornice.position.set(0, 50.2, 0);
  root.add(drumCornice);

  // Upper attic drum (y = 51..61, r = 15.6 m) with arched clerestory windows
  const drumUpper = new THREE.Mesh(new THREE.CylinderGeometry(15.2, 15.8, 10.5, 24), stoneMat);
  drumUpper.position.set(0, 56.2, 0);
  root.add(drumUpper);

  // ICONIC GILDED BAROQUE CUPOLA (y = 61..82, height 21 m, r = 15.4 m)
  const cupolaGeo = new THREE.SphereGeometry(15.4, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.52);
  cupolaGeo.scale(1.0, 1.38, 1.0);
  const cupola = new THREE.Mesh(cupolaGeo, goldMat);
  cupola.position.set(0, 61.0, 0);
  cupola.castShadow = true;
  root.add(cupola);

  // 12 sculpted vertical ribs & dark lead shadow flutes giving the unmistakable Baroque gold silhouette
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const rib = new THREE.Mesh(new THREE.TorusGeometry(15.5, 0.45, 5, 14, Math.PI * 0.48), goldMat);
    rib.scale.set(1.0, 1.38, 1.0);
    rib.rotation.y = a;
    rib.position.set(0, 61.0, 0);
    root.add(rib);
  }

  // Slender Gilded Lantern & Finial Spire rising right to 107.0 m!
  const lanternBase = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 5.2, 3.5, 12), stoneMat);
  lanternBase.position.set(0, 82.8, 0);
  root.add(lanternBase);
  const lanternBody = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.8, 8.5, 12), goldMat);
  lanternBody.position.set(0, 88.6, 0);
  root.add(lanternBody);
  const spireCone = new THREE.Mesh(new THREE.ConeGeometry(3.6, 11.5, 10), goldMat);
  spireCone.position.set(0, 98.4, 0);
  root.add(spireCone);
  // Final cross finial topping at 107 m
  const crossV = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 4.4, 6), goldMat);
  crossV.position.set(0, 105.0, 0);
  const crossH = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.3, 0.3), goldMat);
  crossH.position.set(0, 105.6, 0);
  root.add(crossV, crossH);

  // =========================================================================
  // 2. HÔTEL DES INVALIDES & COUR D'HONNEUR (north of Dôme: z = -255..-55)
  // =========================================================================
  // Saint-Louis-des-Invalides nave linking the Dôme north to Cour d'Honneur
  const nave = new THREE.Mesh(new THREE.BoxGeometry(30, 22, 56), stoneMat);
  nave.position.set(0, 11, -55);
  nave.castShadow = true;
  root.add(nave);
  const naveRoof = new THREE.Mesh(new THREE.BoxGeometry(26, 6.5, 54), darkLeadMat);
  naveRoof.position.set(0, 24.5, -55);
  root.add(naveRoof);

  // Courtyard paving apron
  const courPlinth = new THREE.Mesh(new THREE.BoxGeometry(212, 2.2, 195), plazaMat);
  courPlinth.position.set(0, -0.7, -165);
  courPlinth.receiveShadow = true;
  root.add(courPlinth);

  const addClassicalWing = (cx, cz, w, d, h = 18.5) => {
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), facadeMat);
    body.position.set(cx, h * 0.5, cz);
    body.castShadow = true;
    body.receiveShadow = true;
    root.add(body);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 5.2, d + 0.4), slateMat);
    roof.position.set(cx, h + 2.6, cz);
    root.add(roof);
  };

  // Grand 206 m North Facade facing Esplanade des Invalides (z = -242)
  addClassicalWing(0, -242, 206, 20, 19.5);
  // Central triumphal arched entrance pavilion on North Facade
  const northPav = new THREE.Mesh(new THREE.BoxGeometry(34, 24.5, 24), stoneMat);
  northPav.position.set(0, 12.25, -244);
  northPav.castShadow = true;
  root.add(northPav);
  const northPed = new THREE.Mesh(new THREE.ConeGeometry(16, 7.5, 3), stoneMat);
  northPed.rotation.y = Math.PI;
  northPed.scale.set(1.0, 1.0, 0.25);
  northPed.position.set(0, 28.0, -255);
  root.add(northPed);

  // South, East, West wings enclosing Cour d'Honneur + flanking east/west outer wings
  addClassicalWing(0, -96, 206, 20, 19.0); // South Cour d'Honneur wing
  addClassicalWing(-94, -169, 20, 166, 18.5); // Outer West wing
  addClassicalWing(94, -169, 20, 166, 18.5); // Outer East wing
  addClassicalWing(-46, -169, 16, 152, 18.5); // Inner West Cour d'Honneur arcade
  addClassicalWing(46, -169, 16, 152, 18.5); // Inner East Cour d'Honneur arcade

  // Lower flanking pavilions beside the Dôme (east & west wings at z = -22..+20)
  addClassicalWing(-84, -36, 46, 86, 12.0);
  addClassicalWing(84, -36, 46, 86, 12.0);

  mergeStatic(root);

  let gain = 1.0;
  function setAppearance(id) {
    const cfg = APPEARANCES[id]?.landmarkLights || APPEARANCES.normal.landmarkLights;
    gain = cfg.uplightGain ?? 1.0;
    stoneMat.emissive.setHex(cfg.uplightHex);
  }

  function update(_elapsed, nightFactor) {
    const g = Math.pow(nightFactor, 1.25) * gain;
    stoneMat.emissiveIntensity = g * 0.34;
    facadeMat.emissiveIntensity = g * 0.72;
    goldMat.emissiveIntensity = g * 1.05;
  }

  return { group: root, update, setAppearance };
}
