import * as THREE from 'three';
import { mergeStatic } from '../batch.js';
import { getSandstoneTexture, applyUplightShader } from './shared.js';
import { addPedestrianObstacle } from '../pedestrians.js';

/**
 * St Mary's Cathedral (William Wardell, begun 1868):
 * - 107 m north-south golden Sydney sandstone Gothic Revival cathedral east of Hyde Park
 * - Twin 74.6 m spires added in 2000 at the SOUTH end (+Z)!
 * - Three pointed-arch portals, stained-glass rose windows, 46.3 m central crossing tower,
 *   transepts & flying buttresses
 */
export function buildStMarys(getElevation) {
  const group = new THREE.Group();
  group.name = 'StMarysCathedral';

  const cx = 86.2, cz = 1326.5;
  const gY = Math.max(24.0, getElevation(cx, cz));
  group.position.set(cx, gY - 0.8, cz);
  group.rotation.y = -0.113; // exact OSM bearing 173.5 deg (-6.5 deg)
  addPedestrianObstacle(cx, cz, 34);

  const sandstoneTex = getSandstoneTexture();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xd8b272,
    map: sandstoneTex,
    roughness: 0.84,
    emissive: new THREE.Color(0xffcf82),
    emissiveIntensity: 0.0,
  });
  const stoneUplight = applyUplightShader(stoneMat, { height: 75, span: 108, baseBoost: 1.25, topKeep: 0.35 });

  const copperRoofMat = new THREE.MeshStandardMaterial({ name: 'LandmarkRoof', color: 0x4b6a64, roughness: 0.65, metalness: 0.35 });
  const portalMat = new THREE.MeshStandardMaterial({ color: 0x2a231c, roughness: 0.92 });
  const roseMat = new THREE.MeshStandardMaterial({
    color: 0x483862,
    emissive: new THREE.Color(0xdca0ff),
    emissiveIntensity: 0.0,
    roughness: 0.25,
  });

  const staticGroup = new THREE.Group();

  // Main nave (107 m long N-S, 24.3 m wide, roof peak ~29 m)
  const nave = new THREE.Mesh(new THREE.BoxGeometry(24.3, 24.0, 107.0), stoneMat);
  nave.position.y = 12.0;
  nave.castShadow = true;
  nave.receiveShadow = true;
  staticGroup.add(nave);

  // Side aisles (tucked cleanly inside nave wall so inner faces never share a plane)
  for (const sx of [-15.2, 15.2]) {
    const aisle = new THREE.Mesh(new THREE.BoxGeometry(7.8, 13.5, 92.0), stoneMat);
    aisle.position.set(sx, 6.75, 0);
    aisle.castShadow = true;
    staticGroup.add(aisle);
  }

  // Pitched nave roof (exact triangular gable along Z)
  const naveRoofShape = new THREE.Shape();
  naveRoofShape.moveTo(-12.6, 0);
  naveRoofShape.lineTo(12.6, 0);
  naveRoofShape.lineTo(0, 11.2);
  naveRoofShape.closePath();
  const naveRoofGeo = new THREE.ExtrudeGeometry(naveRoofShape, { depth: 108.0, bevelEnabled: false });
  naveRoofGeo.translate(0, 0, -54.0);
  const naveRoof = new THREE.Mesh(naveRoofGeo, copperRoofMat);
  naveRoof.position.y = 24.1;
  staticGroup.add(naveRoof);

  // Transepts (east-west arms crossing near z = -10, stepped cleanly below nave roof/walls)
  const transept = new THREE.Mesh(new THREE.BoxGeometry(58.0, 23.1, 19.5), stoneMat);
  transept.position.set(0, 11.55, -10.0);
  transept.castShadow = true;
  staticGroup.add(transept);
  const trRoofShape = new THREE.Shape();
  trRoofShape.moveTo(-10.2, 0);
  trRoofShape.lineTo(10.2, 0);
  trRoofShape.lineTo(0, 9.6);
  trRoofShape.closePath();
  const trRoofGeo = new THREE.ExtrudeGeometry(trRoofShape, { depth: 59.0, bevelEnabled: false });
  trRoofGeo.translate(0, 0, -29.5);
  trRoofGeo.rotateY(Math.PI / 2);
  const trRoof = new THREE.Mesh(trRoofGeo, copperRoofMat);
  trRoof.position.set(0, 23.3, -10.0);
  staticGroup.add(trRoof);

  // Central crossing tower (46.3 m high)
  const crossing = new THREE.Mesh(new THREE.BoxGeometry(16.5, 46.3, 16.5), stoneMat);
  crossing.position.set(0, 23.15, -10.0);
  crossing.castShadow = true;
  staticGroup.add(crossing);
  for (const [cxp, czp] of [[-7.2, -7.2], [7.2, -7.2], [-7.2, 7.2], [7.2, 7.2]]) {
    const pinn = new THREE.Mesh(new THREE.ConeGeometry(1.4, 8.5, 4), stoneMat);
    pinn.position.set(cxp, 50.0, -10.0 + czp);
    staticGroup.add(pinn);
  }

  // Twin iconic 74.6 m spires at the SOUTH end (+Z), proud of nave south face to avoid coplanar overlap!
  for (const sx of [-11.5, 11.5]) {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(10.8, 41.5, 10.8), stoneMat);
    tower.position.set(sx, 20.75, 49.6);
    tower.castShadow = true;
    tower.receiveShadow = true;
    staticGroup.add(tower);

    // Tall octagonal sandstone Gothic spire reaching 74.6 m!
    const spire = new THREE.Mesh(new THREE.ConeGeometry(5.2, 33.1, 8), stoneMat);
    spire.position.set(sx, 41.5 + 16.55, 49.6);
    spire.castShadow = true;
    staticGroup.add(spire);
  }

  // Three extruded pointed Gothic arch southern entrance portals (+Z facade, offset proudly clear of wall planes)
  for (const [px, pz] of [[-11.5, 55.3], [0, 53.95], [11.5, 55.3]]) {
    const ph = px === 0 ? 10.6 : 8.2;
    const pw = px === 0 ? 5.6 : 3.8;
    const springY = ph * 0.56;
    const pShape = new THREE.Shape();
    pShape.moveTo(-pw * 0.5, 0);
    pShape.lineTo(-pw * 0.5, springY);
    pShape.quadraticCurveTo(-pw * 0.48, ph * 0.86, 0, ph);
    pShape.quadraticCurveTo(pw * 0.48, ph * 0.86, pw * 0.5, springY);
    pShape.lineTo(pw * 0.5, 0);
    pShape.closePath();
    const pGeo = new THREE.ExtrudeGeometry(pShape, { depth: 1.5, bevelEnabled: false, curveSegments: 8 });
    pGeo.translate(0, 0, -0.5);
    const portal = new THREE.Mesh(pGeo, portalMat);
    portal.position.set(px, 0, pz);
    staticGroup.add(portal);
    // Sandstone pointed arch surround moulding
    const sShape = new THREE.Shape();
    const ow = pw * 0.62, oh = ph + 1.1;
    sShape.moveTo(-ow, 0);
    sShape.lineTo(-ow, springY);
    sShape.quadraticCurveTo(-ow * 0.96, oh * 0.86, 0, oh);
    sShape.quadraticCurveTo(ow * 0.96, oh * 0.86, ow, springY);
    sShape.lineTo(ow, 0);
    sShape.closePath();
    sShape.holes.push(pShape);
    const sGeo = new THREE.ExtrudeGeometry(sShape, { depth: 1.85, bevelEnabled: false, curveSegments: 8 });
    sGeo.translate(0, 0, -0.95);
    const surround = new THREE.Mesh(sGeo, stoneMat);
    surround.position.set(px, 0, pz);
    staticGroup.add(surround);
  }

  // Rose windows with radial Gothic tracery on south facade (+Z), north facade (-Z), and transept ends
  const rc = document.createElement('canvas');
  rc.width = rc.height = 128;
  const rctx = rc.getContext('2d');
  rctx.fillStyle = '#362c54';
  rctx.fillRect(0, 0, 128, 128);
  const rgrad = rctx.createRadialGradient(64, 64, 6, 64, 64, 58);
  rgrad.addColorStop(0, '#ffd480');
  rgrad.addColorStop(0.38, '#a064c8');
  rgrad.addColorStop(0.76, '#3858a8');
  rgrad.addColorStop(1, '#261e30');
  rctx.fillStyle = rgrad;
  rctx.beginPath(); rctx.arc(64, 64, 58, 0, Math.PI * 2); rctx.fill();
  rctx.strokeStyle = '#c8a66e';
  rctx.lineWidth = 4;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    rctx.beginPath(); rctx.moveTo(64, 64); rctx.lineTo(64 + Math.cos(a) * 58, 64 + Math.sin(a) * 58); rctx.stroke();
  }
  rctx.beginPath(); rctx.arc(64, 64, 56, 0, Math.PI * 2); rctx.stroke();
  rctx.beginPath(); rctx.arc(64, 64, 28, 0, Math.PI * 2); rctx.stroke();
  const roseTex = new THREE.CanvasTexture(rc);
  roseTex.colorSpace = THREE.SRGBColorSpace;
  roseMat.color.setHex(0xffffff);
  roseMat.map = roseTex;
  roseMat.emissive.setHex(0xffffff);
  roseMat.emissiveMap = roseTex;

  const roseGeo = new THREE.CylinderGeometry(4.4, 4.4, 0.85, 16);
  const sRose = new THREE.Mesh(roseGeo, roseMat);
  sRose.rotation.x = Math.PI / 2;
  sRose.position.set(0, 18.8, 54.05);
  const nRose = new THREE.Mesh(roseGeo, roseMat);
  nRose.rotation.x = Math.PI / 2;
  nRose.position.set(0, 18.8, -54.05);
  const eRose = new THREE.Mesh(roseGeo, roseMat);
  eRose.rotation.z = Math.PI / 2;
  eRose.position.set(29.55, 16.5, -10.0);
  const wRose = new THREE.Mesh(roseGeo, roseMat);
  wRose.rotation.z = Math.PI / 2;
  wRose.position.set(-29.55, 16.5, -10.0);
  staticGroup.add(sRose, nRose, eRose, wRose);

  // Flying buttresses flanking both sides of the nave
  for (let z = -42; z <= 36; z += 11) {
    if (Math.abs(z + 10) < 12) continue;
    for (const side of [-1, 1]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(2.6, 17.5, 2.2), stoneMat);
      pier.position.set(side * 19.8, 8.75, z);
      staticGroup.add(pier);
      const flyer = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.3, 1.4), stoneMat);
      flyer.position.set(side * 15.8, 17.8, z);
      flyer.rotation.z = -side * 0.42;
      staticGroup.add(flyer);
    }
  }

  mergeStatic(staticGroup);
  group.add(staticGroup);

  const halos = [
    { position: [0, 38, 50], radius: 34, color: 0xffd088, strength: 0.24 },
    { position: [0, 22, 54], radius: 20, color: 0xd8a8ff, strength: 0.20 },
  ];

  let activeTheme = 'normal';
  function setAppearance(id) {
    activeTheme = id || 'normal';
    stoneUplight.uUplightMode.value = id === 'vivid' ? 1 : id === 'nye' ? 2 : 0;
  }

  function update(elapsed, nightFactor) {
    stoneUplight.uUplightTime.value = elapsed;
    stoneMat.emissiveIntensity = nightFactor * (activeTheme === 'vivid' ? 0.52 : 0.20);
    roseMat.emissiveIntensity = nightFactor * 0.88;
  }

  return { group, halos, update, setAppearance };
}
