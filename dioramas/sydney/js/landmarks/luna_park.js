import * as THREE from 'three';
import { WATER_LEVEL } from '../config.js';
import { mergeStatic } from '../batch.js';
import { addPedestrianObstacle } from '../pedestrians.js';

/**
 * Luna Park Sydney (Milsons Point, opened 1935):
 * - Waterfront timber/concrete boardwalk facing Lavender Bay
 * - ORIGINAL simple smiling Art Deco entrance gateway (twin cream-and-red towers + friendly
 *   stylized crescent arch — does NOT copy the real copyrighted face artwork)
 * - Animated Ferris wheel (spokes, coloured gondolas, controlled rim bulbs; positioned at creation
 *   and held still when prefers-reduced-motion is on)
 * - Coney Island heritage pavilion & colourful fairground booths
 */
export function buildLunaPark(getElevation) {
  const group = new THREE.Group();
  group.name = 'LunaParkSydney';

  const cx = -238, cz = -1288;
  const gY = Math.max(2.6, getElevation(cx, cz));
  group.position.set(cx, 0, cz);
  group.rotation.y = 0.24; // faces west-southwest across Lavender Bay
  addPedestrianObstacle(cx, cz, 52);

  const creamMat = new THREE.MeshStandardMaterial({
    color: 0xf4ead6,
    roughness: 0.72,
    emissive: new THREE.Color(0xffdfa6),
    emissiveIntensity: 0.0,
  });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xc2352c, roughness: 0.58 });
  const tealMat = new THREE.MeshStandardMaterial({ color: 0x20858a, roughness: 0.58 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xe6b446, roughness: 0.42, metalness: 0.35 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x3b3532, roughness: 0.85 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xe6eaed, roughness: 0.42, metalness: 0.45 });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0xb7b3aa, roughness: 0.90 });

  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xffefc4,
    emissive: 0xffcc6e,
    emissiveIntensity: 0.0,
    roughness: 0.35,
  });

  const staticGroup = new THREE.Group();

  // Boardwalk apron grounding the park cleanly above water
  const apron = new THREE.Mesh(new THREE.BoxGeometry(68, Math.max(3.5, gY - WATER_LEVEL + 2.5), 146), deckMat);
  apron.position.set(0, Math.max(WATER_LEVEL + 1.4, gY) - Math.max(3.5, gY - WATER_LEVEL + 2.5) * 0.5, 0);
  apron.receiveShadow = true;
  staticGroup.add(apron);

  const deckY = Math.max(WATER_LEVEL + 1.8, gY + 0.3);

  // 1. Original stylized smiling Art Deco entrance gateway (facing harbour -X)
  const gateGroup = new THREE.Group();
  gateGroup.position.set(-22, deckY, 22);
  gateGroup.rotation.y = -Math.PI / 2;
  for (const sx of [-11, 11]) {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(6.8, 22, 6.8), creamMat);
    tower.position.set(sx, 11, 0);
    tower.castShadow = true;
    gateGroup.add(tower);
    const band = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.8, 7.2), redMat);
    band.position.set(sx, 19.5, 0);
    gateGroup.add(band);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 3.6, 7.5, 4), tealMat);
    cap.rotation.y = Math.PI / 4;
    cap.position.set(sx, 25.5, 0);
    gateGroup.add(cap);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(1.1, 8, 6), lampMat);
    finial.position.set(sx, 29.8, 0);
    gateGroup.add(finial);
  }
  // Friendly original Art Deco arch lintel + simple smiling crescent motif (no copied artwork)
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(20, 12.5, 3.6), creamMat);
  lintel.position.set(0, 13.5, 0);
  gateGroup.add(lintel);
  const archDoorShape = new THREE.Shape();
  archDoorShape.moveTo(-5.4, 0);
  archDoorShape.lineTo(-5.4, 4.2);
  archDoorShape.absarc(0, 4.2, 5.4, Math.PI, 0, true);
  archDoorShape.lineTo(5.4, 0);
  archDoorShape.closePath();
  const archVoidGeo = new THREE.ExtrudeGeometry(archDoorShape, { depth: 4.0, bevelEnabled: false, curveSegments: 12 });
  archVoidGeo.translate(0, 0, -2.0);
  const archVoid = new THREE.Mesh(archVoidGeo, darkMat);
  archVoid.position.set(0, 0.1, 0);
  gateGroup.add(archVoid);
  // Stylized geometric smiling crescent & twin circular eyes on outer header (clear of arch top y=9.6)
  const smile = new THREE.Mesh(new THREE.TorusGeometry(3.8, 0.52, 6, 14, Math.PI), redMat);
  smile.rotation.z = Math.PI;
  smile.position.set(0, 14.9, 2.0);
  gateGroup.add(smile);
  for (const ex of [-2.8, 2.8]) {
    const eye = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.5, 10), goldMat);
    eye.rotation.x = Math.PI / 2;
    eye.position.set(ex, 17.5, 1.9);
    gateGroup.add(eye);
  }
  const topArch = new THREE.Mesh(new THREE.BoxGeometry(26, 2.0, 4.4), redMat);
  topArch.position.set(0, 20.2, 0);
  gateGroup.add(topArch);
  staticGroup.add(gateGroup);

  // 2. Heritage Coney Island pavilion & colourful midway stalls
  const coney = new THREE.Mesh(new THREE.BoxGeometry(28, 12, 42), creamMat);
  coney.position.set(10, deckY + 6, 18);
  coney.castShadow = true;
  const coneyRoof = new THREE.Mesh(new THREE.BoxGeometry(30, 2.6, 44), redMat);
  coneyRoof.position.set(10, deckY + 13, 18);
  staticGroup.add(coney, coneyRoof);

  const stallCols = [redMat, tealMat, goldMat, creamMat];
  for (let i = 0; i < 6; i++) {
    const sz = -46 + i * 16;
    const stall = new THREE.Mesh(new THREE.BoxGeometry(14, 7.5, 11.5), stallCols[i % stallCols.length]);
    stall.position.set(14, deckY + 3.75, sz);
    staticGroup.add(stall);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(8.2, 3.8, 4), i % 2 === 0 ? redMat : tealMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.set(14, deckY + 9.4, sz);
    staticGroup.add(roof);
  }

  // Ferris wheel A-frame support legs (static)
  const wheelX = -12, wheelZ = -34, hubY = deckY + 23.0, wheelR = 19.5;
  for (const side of [-1, 1]) {
    for (const splay of [-1, 1]) {
      const p1 = new THREE.Vector3(wheelX + splay * 10, deckY, wheelZ + side * 4.5);
      const p2 = new THREE.Vector3(wheelX, hubY, wheelZ + side * 2.8);
      const seg = new THREE.Vector3().subVectors(p2, p1);
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.95, seg.length()), steelMat);
      leg.position.addVectors(p1, p2).multiplyScalar(0.5);
      leg.lookAt(p2);
      staticGroup.add(leg);
    }
  }
  mergeStatic(staticGroup);
  group.add(staticGroup);

  // 3. Animated Ferris Wheel (positioned immediately at creation so Reduce Motion shows full ride!)
  const wheelPivot = new THREE.Group();
  wheelPivot.position.set(wheelX, hubY, wheelZ);
  const rim1 = new THREE.Mesh(new THREE.TorusGeometry(wheelR, 0.55, 6, 28), steelMat);
  rim1.position.z = -1.6;
  const rim2 = new THREE.Mesh(new THREE.TorusGeometry(wheelR, 0.55, 6, 28), steelMat);
  rim2.position.z = 1.6;
  wheelPivot.add(rim1, rim2);

  // Soft controlled LED rim strip
  const rimGlow = new THREE.Mesh(new THREE.TorusGeometry(wheelR - 0.6, 0.25, 5, 28), lampMat);
  rimGlow.position.z = -1.9;
  wheelPivot.add(rimGlow);

  const gondolaColors = [0xd63e34, 0x248ea6, 0xe8b948, 0xf2f0ea];
  const gondolas = [];
  const spokeGeo = new THREE.BoxGeometry(0.32, wheelR * 2, 0.32);
  const cabGeo = new THREE.BoxGeometry(2.1, 2.2, 2.8);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    if (i < 6) {
      const sp = new THREE.Mesh(spokeGeo, steelMat);
      sp.rotation.z = a;
      sp.position.z = 0;
      wheelPivot.add(sp);
    }
    const cab = new THREE.Mesh(cabGeo, new THREE.MeshStandardMaterial({ color: gondolaColors[i % gondolaColors.length], roughness: 0.45 }));
    cab.position.set(Math.cos(a) * wheelR, Math.sin(a) * wheelR, 0);
    cab.rotation.z = -0.28;
    wheelPivot.add(cab);
    gondolas.push(cab);
  }
  wheelPivot.rotation.z = 0.28; // realistic initial angle on creation
  group.add(wheelPivot);

  const halos = [
    { position: [wheelX, hubY, wheelZ], radius: 34, color: 0xffd282, strength: 0.28 },
    { position: [-22, deckY + 18, 22], radius: 28, color: 0xffb866, strength: 0.24 },
  ];

  const isCalm = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function update(elapsed, nightFactor) {
    lampMat.emissiveIntensity = nightFactor * 0.92;
    creamMat.emissiveIntensity = nightFactor * 0.16;
    if (!isCalm()) {
      wheelPivot.rotation.z = 0.28 + elapsed * 0.14;
      for (let i = 0; i < gondolas.length; i++) {
        gondolas[i].rotation.z = -wheelPivot.rotation.z;
      }
    }
  }

  return { group, halos, update };
}
