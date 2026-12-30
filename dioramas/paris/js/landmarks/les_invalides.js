import * as THREE from 'three';
import { mergeStatic } from '../batch.js';
import { APPEARANCES, latLonToXZ } from '../config.js';
import { getAshlarTexture, getScaledPalaceFacadeTextures, applyBoxBayUVs, applyUplightShader, addFoundation } from './shared.js';

/**
 * Landmark 8: Hôtel National des Invalides & Dôme des Invalides (1671–1706)
 * Verified facts:
 * - Libéral Bruant (Hôtel des Invalides, 1671–1676) & Jules Hardouin-Mansart (Dôme, 1677–1706)
 * - Gilded Baroque dome rises to 107 m above ground, resting on a 56 m square Greek-cross church
 * - Classical limestone Cour d'Honneur complex (~200 m × 130 m) facing north along Esplanade des Invalides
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

  const { map: facadeMap, emissiveMap: facadeEmissive } = getScaledPalaceFacadeTextures();
  const ashlarTex = getAshlarTexture();

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xded2bc,
    map: ashlarTex,
    roughness: 0.85,
    metalness: 0.03,
    emissive: new THREE.Color(0xffd28c),
    emissiveIntensity: 0.0,
  });
  const stoneUplight = applyUplightShader(stoneMat, { height: 65, span: 206, baseBoost: 1.0, topKeep: 0.28, roofDamp: 0.88 });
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
    name: 'LandmarkRoof',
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
    name: 'LandmarkRoof',
    color: 0x303840,
    roughness: 0.50,
    metalness: 0.48,
  });
  const drumWinMat = new THREE.MeshStandardMaterial({
    color: 0x26313d,
    emissive: new THREE.Color(0xffc26e),
    emissiveIntensity: 0.0,
    roughness: 0.35,
  });
  // =========================================================================
  // 1. DÔME DES INVALIDES (107 m tall gilded Baroque royal chapel at local 0, 0)
  // =========================================================================
  // Square Greek-cross base church (54 m × 54 m, 28 m tall) with scaled classical bays
  const churchBase = new THREE.Mesh(applyBoxBayUVs(new THREE.BoxGeometry(54, 28, 54), 54, 54, 5.4), facadeMat);
  churchBase.position.set(0, 14, 0);
  churchBase.castShadow = true;
  churchBase.receiveShadow = true;
  const churchCornice = new THREE.Mesh(new THREE.BoxGeometry(55.4, 2.0, 55.4), stoneMat);
  churchCornice.position.set(0, 28.4, 0);
  root.add(churchBase, churchCornice);
  addFoundation(root, stoneMat, 54, 54);
  addFoundation(root, stoneMat, 27.8, 66);

  // Projecting classical south & north temple porticos with triangular pediments
  for (const sz of [-1, 1]) {
    const port = new THREE.Mesh(new THREE.BoxGeometry(28, 26, 8), stoneMat);
    port.position.set(0, 13, sz * 29);
    root.add(port);
    for (let cx = -10; cx <= 10; cx += 4) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.82, 22, 6), stoneMat);
      col.position.set(cx, 11, sz * 33.4);
      root.add(col);
    }
    const ped = new THREE.Mesh(new THREE.ConeGeometry(14.5, 6.5, 3), stoneMat);
    ped.rotation.y = sz > 0 ? 0 : Math.PI;
    ped.scale.set(1.0, 1.0, 0.22);
    ped.position.set(0, 29.2, sz * 31.5);
    root.add(ped);
  }

  // Lower colonnaded circular stone drum (y = 28..50, r = 17.5 m) with recessed tall arched windows
  const drumLower = new THREE.Mesh(new THREE.CylinderGeometry(17.2, 18.2, 22, 24), stoneMat);
  drumLower.position.set(0, 39, 0);
  drumLower.castShadow = true;
  root.add(drumLower);

  // Ring of 20 classical columns + 12 recessed tall windows around the drum
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.70, 0.80, 19, 6), stoneMat);
    col.position.set(Math.cos(a) * 18.4, 38.5, Math.sin(a) * 18.4);
    root.add(col);
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const win = new THREE.Mesh(new THREE.BoxGeometry(2.4, 12.0, 0.7), drumWinMat);
    win.position.set(Math.cos(a) * 17.5, 39.0, Math.sin(a) * 17.5);
    win.rotation.y = -a + Math.PI / 2;
    root.add(win);
  }
  const drumCornice = new THREE.Mesh(new THREE.CylinderGeometry(19.4, 18.8, 2.6, 24), stoneMat);
  drumCornice.position.set(0, 50.2, 0);
  root.add(drumCornice);

  // Upper attic drum (y = 51..61, r = 15.6 m) with 12 arched clerestory windows
  const drumUpper = new THREE.Mesh(new THREE.CylinderGeometry(15.2, 15.8, 10.5, 24), stoneMat);
  drumUpper.position.set(0, 56.2, 0);
  root.add(drumUpper);
  for (let i = 0; i < 12; i++) {
    const a = ((i + 0.5) / 12) * Math.PI * 2;
    const cWin = new THREE.Mesh(new THREE.BoxGeometry(2.6, 5.8, 0.7), drumWinMat);
    cWin.position.set(Math.cos(a) * 15.5, 56.2, Math.sin(a) * 15.5);
    cWin.rotation.y = -a + Math.PI / 2;
    root.add(cWin);
  }

  // ICONIC GILDED BAROQUE CUPOLA (y = 61..82, height 21 m) with charcoal-lead base + 12 bright gold ribs & trophies
  const cupolaLeadGeo = new THREE.SphereGeometry(15.25, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.52);
  cupolaLeadGeo.scale(1.0, 1.38, 1.0);
  const cupolaLead = new THREE.Mesh(cupolaLeadGeo, darkLeadMat);
  cupolaLead.position.set(0, 61.0, 0);
  cupolaLead.castShadow = true;
  root.add(cupolaLead);

  // 12 sculpted gilded vertical ribs + alternating gilded trophy panels giving unmistakable gold-on-charcoal contrast
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const rib = new THREE.Mesh(new THREE.TorusGeometry(15.48, 0.68, 5, 14, Math.PI * 0.48), goldMat);
    rib.scale.set(1.0, 1.38, 1.0);
    rib.rotation.y = a;
    rib.position.set(0, 61.0, 0);
    root.add(rib);
    // Gilded baroque trophy medallion centered in each dark lead bay
    const ma = a + Math.PI / 12;
    const trophy = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.45, 7.2, 5), goldMat);
    trophy.position.set(Math.cos(ma) * 13.8, 69.5, Math.sin(ma) * 13.8);
    trophy.rotation.y = -ma;
    trophy.rotation.z = 0.38;
    root.add(trophy);
  }
  // Gilded upper cupola crown collar
  const crownCapGeo = new THREE.SphereGeometry(15.5, 18, 6, 0, Math.PI * 2, 0, Math.PI * 0.22);
  crownCapGeo.scale(1.0, 1.38, 1.0);
  const crownCap = new THREE.Mesh(crownCapGeo, goldMat);
  crownCap.position.set(0, 61.0, 0);
  root.add(crownCap);

  // Slender Gilded Lantern & Finial Spire rising right to 107.0 m!
  const lanternBase = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 5.2, 3.5, 12), stoneMat);
  lanternBase.position.set(0, 82.8, 0);
  const lanternBody = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.8, 8.5, 12), goldMat);
  lanternBody.position.set(0, 88.6, 0);
  const spireCone = new THREE.Mesh(new THREE.ConeGeometry(3.6, 11.5, 10), goldMat);
  spireCone.position.set(0, 98.4, 0);
  const crossV = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 4.4, 6), goldMat);
  crossV.position.set(0, 105.0, 0);
  const crossH = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.3, 0.3), goldMat);
  crossH.position.set(0, 105.6, 0);
  root.add(lanternBase, lanternBody, spireCone, crossV, crossH);

  // =========================================================================
  // 2. HÔTEL DES INVALIDES & COUR D'HONNEUR (north of Dôme: z = -255..-55)
  // =========================================================================
  // Saint-Louis-des-Invalides nave linking the Dôme north to Cour d'Honneur
  const nave = new THREE.Mesh(applyBoxBayUVs(new THREE.BoxGeometry(26, 22, 73), 26, 73, 5.0), facadeMat);
  nave.position.set(1, 11, -62.5);
  nave.castShadow = true;
  root.add(nave);
  addFoundation(root, stoneMat, 26, 73, 1, -62.5);
  const naveRoofShape = new THREE.Shape([new THREE.Vector2(-13.4, 0), new THREE.Vector2(13.4, 0), new THREE.Vector2(0, 7.2)]);
  const naveRoofGeo = new THREE.ExtrudeGeometry(naveRoofShape, { depth: 73, bevelEnabled: false });
  const naveRoof = new THREE.Mesh(naveRoofGeo, darkLeadMat);
  naveRoof.position.set(1, 22.0, -99);
  root.add(naveRoof);

  const addClassicalWing = (cx, cz, w, d, h = 18.5, roofH = 5.4) => {
    const body = new THREE.Mesh(applyBoxBayUVs(new THREE.BoxGeometry(w, h, d), w, d, 4.8), facadeMat);
    body.position.set(cx, h * 0.5, cz);
    body.castShadow = true;
    body.receiveShadow = true;
    root.add(body);
    addFoundation(root, stoneMat, w, d, cx, cz);
    // Pitched slate mansard roof
    const inset = Math.min(w, d) * 0.16;
    const rGeo = new THREE.CylinderGeometry(1, 1, roofH, 4, 1);
    rGeo.rotateY(Math.PI / 4);
    const rp = rGeo.attributes.position;
    for (let i = 0; i < rp.count; i++) {
      const cut = rp.getY(i) > 0 ? inset * 2 : -0.4;
      rp.setX(i, (rp.getX(i) * Math.max(2.0, w - cut)) / Math.SQRT2);
      rp.setZ(i, (rp.getZ(i) * Math.max(2.0, d - cut)) / Math.SQRT2);
    }
    rGeo.computeVertexNormals();
    const roof = new THREE.Mesh(rGeo, slateMat);
    roof.position.set(cx, h + roofH * 0.5, cz);
    roof.castShadow = true;
    root.add(roof);
  };

  // The wings follow the mapped outline, in metres from the Dôme. Each is given by its edges.
  const wing = (x0, x1, z0, z1, h, roofH) => addClassicalWing((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, h, roofH);

  // Grand 200 m North Facade facing Esplanade des Invalides
  wing(-99, 101, -232, -215.5, 19.5, 5.6);
  // Central triumphal arched entrance pavilion on North Facade (Louis XIV equestrian relief crest)
  const northPav = new THREE.Mesh(new THREE.BoxGeometry(34, 24.5, 20), stoneMat);
  northPav.position.set(1, 12.25, -224);
  northPav.castShadow = true;
  addFoundation(root, stoneMat, 34, 20, 1, -224);
  const northArch = new THREE.Mesh(new THREE.BoxGeometry(10.5, 13.5, 1.4), drumWinMat);
  northArch.position.set(1, 6.8, -233.8);
  const northCrest = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, 1.0, 10), goldMat);
  northCrest.rotation.x = Math.PI / 2;
  northCrest.position.set(1, 20.5, -234.2);
  const northPed = new THREE.Mesh(new THREE.ConeGeometry(16, 7.5, 3), stoneMat);
  northPed.rotation.y = Math.PI;
  northPed.scale.set(1.0, 1.0, 0.25);
  northPed.position.set(1, 28.0, -233);
  root.add(northPav, northArch, northCrest, northPed);

  // Cour d'Honneur in the middle, two smaller courtyards on each side
  wing(-98.6, 100.6, -111, -98.5, 19.0, 5.4);
  wing(-96, -84, -216, -110, 18.5, 5.2);
  wing(87, 98, -216, -110, 18.5, 5.2);
  wing(-41, -33, -216, -110, 18.6, 4.2);
  wing(35, 45, -216, -110, 18.6, 4.2);
  wing(-85, -40, -170, -158.5, 18.2, 4.6);
  wing(44, 88, -170, -158.5, 18.2, 4.6);

  // Lower courtyard buildings on both sides of the church and the Dôme
  for (const [x0, x1, z0, z1, h] of [
    [-136.0, -98, -103, -94, 11.6],
    [-136.3, -126, -103.3, 22.3, 11.3],
    [-96.5, -87, -99, 14, 11.1],
    [-43, -30.5, -99, -44, 11.4],
    [-47, -38, -44, 21.7, 11.2],
    [-136.0, -38.3, -44, -35, 11.5],
    [-136.0, -37.6, 13, 22, 11.7],
    [100, 136.0, -103, -95, 11.6],
    [128, 136.3, -103.3, 21.3, 11.3],
    [84, 93, -99, 14, 11.1],
    [33.5, 47, -99, -44, 11.4],
    [42, 54, -45, 20.7, 11.2],
    [42.3, 136.0, -61, -50, 11.5],
    [42.3, 136.0, -23, -15, 11.0],
    [41.7, 136.0, 13, 21, 11.7],
  ]) wing(x0, x1, z0, z1, h, 3.4 + h / 40);

  mergeStatic(root);

  let gain = 1.0;
  function setAppearance(id) {
    const cfg = APPEARANCES[id]?.landmarkLights || APPEARANCES.normal.landmarkLights;
    gain = cfg.uplightGain ?? 1.0;
    stoneMat.emissive.setHex(cfg.uplightHex);
    stoneUplight.uUplightMode.value = id === 'christmas' ? 1 : 0;
  }

  function update(elapsed, nightFactor) {
    const g = Math.pow(nightFactor, 1.25) * gain;
    stoneUplight.uUplightTime.value = elapsed;
    stoneMat.emissiveIntensity = g * 0.34;
    facadeMat.emissiveIntensity = g * 0.74;
    drumWinMat.emissiveIntensity = g * 0.95;
    goldMat.emissiveIntensity = g * 1.15;
  }

  return { group: root, update, setAppearance };
}
