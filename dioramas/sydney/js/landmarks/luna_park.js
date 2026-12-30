import * as THREE from 'three';
import { WATER_LEVEL } from '../config.js';
import { mergeStatic } from '../batch.js';
import { addPedestrianObstacle } from '../pedestrians.js';

function createBoardwalkTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#9c8364';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 16) {
    const shade = (y / 16) % 3 === 0 ? 'rgba(65,45,28,0.12)' : 'rgba(235,212,182,0.08)';
    ctx.fillStyle = shade;
    ctx.fillRect(0, y, 256, 15);
    ctx.fillStyle = 'rgba(42,30,18,0.38)';
    ctx.fillRect(0, y + 15, 256, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createAwningTexture(hexA, hexB) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d');
  for (let x = 0; x < 128; x += 16) {
    ctx.fillStyle = (x / 16) % 2 === 0 ? hexA : hexB;
    ctx.fillRect(x, 0, 16, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Luna Park Sydney (Milsons Point, opened 1935):
 * - Timber-planked harbourfront boardwalk with balustrades, bollards, and hardwood piles
 * - ORIGINAL stylized Art Deco smiling gateway (does NOT copy the real copyrighted face artwork)
 * - Heritage Coney Island pavilion with stepped Art Deco facade & striped awnings, plus Big Top hall
 * - Striped midway booths with warm overhead festoon string lights
 * - Animated Ferris wheel, classic Carousel, Drop Tower, and compact roller-coaster silhouette
 *   (all positioned at creation and held still when prefers-reduced-motion is on)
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
  const redMat = new THREE.MeshStandardMaterial({ color: 0xc2352c, roughness: 0.56 });
  const tealMat = new THREE.MeshStandardMaterial({ color: 0x20858a, roughness: 0.56 });
  const blueMat = new THREE.MeshStandardMaterial({ color: 0x24568a, roughness: 0.58 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xe6b446, roughness: 0.42, metalness: 0.35 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x3b3532, roughness: 0.85 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xe6eaed, roughness: 0.40, metalness: 0.48 });
  const pileMat = new THREE.MeshStandardMaterial({ color: 0x453425, roughness: 0.92 });
  const boardMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: createBoardwalkTexture(),
    roughness: 0.84,
  });
  const redAwningMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: createAwningTexture('#c8342c', '#f5ecda'),
    roughness: 0.65,
  });
  const tealAwningMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: createAwningTexture('#1f7d82', '#f5ecda'),
    roughness: 0.65,
  });
  const winMat = new THREE.MeshStandardMaterial({
    color: 0x283644,
    emissive: new THREE.Color(0xffcf7e),
    emissiveIntensity: 0.0,
    roughness: 0.24,
  });
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xffefc4,
    emissive: 0xffcc6e,
    emissiveIntensity: 0.0,
    roughness: 0.35,
  });

  const staticGroup = new THREE.Group();

  // 1. Timber-planked harbourfront boardwalk apron, piles, balustrade & bollards
  const apronH = Math.max(3.5, gY - WATER_LEVEL + 2.5);
  const deckY = Math.max(WATER_LEVEL + 1.8, gY + 0.3);
  const apron = new THREE.Mesh(new THREE.BoxGeometry(72, apronH, 150), boardMat);
  apron.position.set(0, deckY - apronH * 0.5, 0);
  apron.receiveShadow = true;
  staticGroup.add(apron);

  // Harbourside balustrade along west edge (-X) + timber piles + mooring bollards
  const westRail = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.95, 148), creamMat);
  westRail.position.set(-35.2, deckY + 0.65, 0);
  const topCap = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.22, 148.4), redMat);
  topCap.position.set(-35.2, deckY + 1.2, 0);
  staticGroup.add(westRail, topCap);
  for (let z = -70; z <= 70; z += 14) {
    const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 5.2, 6), pileMat);
    pile.position.set(-35.8, deckY - 2.6, z);
    staticGroup.add(pile);
    const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.40, 0.95, 6), darkMat);
    bollard.position.set(-33.8, deckY + 0.48, z);
    staticGroup.add(bollard);
  }
  // North & south end rails
  for (const rz of [-74.2, 74.2]) {
    const endRail = new THREE.Mesh(new THREE.BoxGeometry(70, 0.9, 0.45), creamMat);
    endRail.position.set(0, deckY + 0.6, rz);
    staticGroup.add(endRail);
  }

  // 2. Original stylized smiling Art Deco entrance gateway (facing harbour -X)
  const gateGroup = new THREE.Group();
  gateGroup.position.set(-22, deckY, 22);
  gateGroup.rotation.y = -Math.PI / 2;
  for (const sx of [-11, 11]) {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(6.8, 22, 6.8), creamMat);
    tower.position.set(sx, 11, 0);
    tower.castShadow = true;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(1.4, 20, 7.6), goldMat);
    fin.position.set(sx + Math.sign(sx) * 3.1, 10.5, 0);
    const band = new THREE.Mesh(new THREE.BoxGeometry(7.3, 1.8, 7.3), redMat);
    band.position.set(sx, 19.5, 0);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 3.6, 7.5, 4), tealMat);
    cap.rotation.y = Math.PI / 4;
    cap.position.set(sx, 25.5, 0);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(1.15, 8, 6), lampMat);
    finial.position.set(sx, 29.8, 0);
    gateGroup.add(tower, fin, band, cap, finial);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(20, 12.5, 3.6), creamMat);
  lintel.position.set(0, 13.5, 0);
  gateGroup.add(lintel);
  const archDoorShape = new THREE.Shape();
  archDoorShape.moveTo(-5.4, 0);
  archDoorShape.lineTo(-5.4, 4.2);
  archDoorShape.absarc(0, 4.2, 5.4, Math.PI, 0, true);
  archDoorShape.lineTo(5.4, 0);
  archDoorShape.closePath();
  const archVoidGeo = new THREE.ExtrudeGeometry(archDoorShape, { depth: 4.1, bevelEnabled: false, curveSegments: 12 });
  archVoidGeo.translate(0, 0, -2.05);
  gateGroup.add(new THREE.Mesh(archVoidGeo, darkMat));
  // Original geometric smiling crescent & twin circular eyes (no copied artwork)
  const smile = new THREE.Mesh(new THREE.TorusGeometry(3.8, 0.52, 6, 14, Math.PI), redMat);
  smile.rotation.z = Math.PI;
  smile.position.set(0, 14.9, 2.05);
  gateGroup.add(smile);
  for (const ex of [-2.8, 2.8]) {
    const eye = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.5, 10), goldMat);
    eye.rotation.x = Math.PI / 2;
    eye.position.set(ex, 17.5, 2.0);
    gateGroup.add(eye);
  }
  const topArch = new THREE.Mesh(new THREE.BoxGeometry(26, 2.0, 4.4), redMat);
  topArch.position.set(0, 20.2, 0);
  gateGroup.add(topArch);
  staticGroup.add(gateGroup);

  // 3. Heritage Coney Island pavilion (stepped Art Deco parapet, striped awnings & glowing windows)
  const coney = new THREE.Mesh(new THREE.BoxGeometry(26, 11.5, 38), creamMat);
  coney.position.set(14, deckY + 5.75, 22);
  coney.castShadow = true;
  const coneyRoof = new THREE.Mesh(new THREE.BoxGeometry(27.6, 2.2, 39.6), redMat);
  coneyRoof.position.set(14, deckY + 12.6, 22);
  const coneyGable = new THREE.Mesh(new THREE.BoxGeometry(4.0, 4.4, 18), creamMat);
  coneyGable.position.set(1.8, deckY + 13.6, 22);
  const coneyTrim = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.9, 18.8), goldMat);
  coneyTrim.position.set(1.8, deckY + 16.0, 22);
  const coneyAwning = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.4, 34), redAwningMat);
  coneyAwning.position.set(-0.6, deckY + 4.4, 22);
  coneyAwning.rotation.z = 0.22;
  const coneyWins = new THREE.Mesh(new THREE.BoxGeometry(0.6, 3.0, 30), winMat);
  coneyWins.position.set(0.8, deckY + 7.6, 22);
  staticGroup.add(coney, coneyRoof, coneyGable, coneyTrim, coneyAwning, coneyWins);

  // Big Top auditorium pavilion (south-east corner behind gateway)
  const bigTop = new THREE.Mesh(new THREE.BoxGeometry(22, 11.0, 24), creamMat);
  bigTop.position.set(15, deckY + 5.5, 58);
  bigTop.castShadow = true;
  const btShape = new THREE.Shape();
  btShape.moveTo(-11.4, 0);
  btShape.absarc(0, 0, 11.4, Math.PI, 0, true);
  btShape.closePath();
  const btGeo = new THREE.ExtrudeGeometry(btShape, { depth: 24.8, bevelEnabled: false, curveSegments: 14 });
  btGeo.translate(0, 0, -12.4);
  btGeo.scale(1.0, 0.46, 1.0);
  const btArch = new THREE.Mesh(btGeo, blueMat);
  btArch.position.set(15, deckY + 11.0, 58);
  const btFoyer = new THREE.Mesh(new THREE.BoxGeometry(0.6, 4.2, 14), winMat);
  btFoyer.position.set(3.8, deckY + 2.8, 58);
  staticGroup.add(bigTop, btArch, btFoyer);

  // 4. Striped midway booths & warm promenade festoon string lights
  const boothSpecs = [
    { x: 16, z: -2, mat: redMat, awn: tealAwningMat },
    { x: 16, z: -15, mat: tealMat, awn: redAwningMat },
    { x: 16, z: -28, mat: goldMat, awn: tealAwningMat },
    { x: 16, z: -41, mat: blueMat, awn: redAwningMat },
    { x: -16, z: -4, mat: creamMat, awn: redAwningMat },
    { x: -16, z: 48, mat: tealMat, awn: tealAwningMat },
  ];
  for (const bs of boothSpecs) {
    const booth = new THREE.Mesh(new THREE.BoxGeometry(11.5, 6.2, 9.5), bs.mat);
    booth.position.set(bs.x, deckY + 3.1, bs.z);
    const awn = new THREE.Mesh(new THREE.BoxGeometry(13.0, 0.35, 11.0), bs.awn);
    awn.position.set(bs.x, deckY + 6.45, bs.z);
    const win = new THREE.Mesh(new THREE.BoxGeometry(bs.x > 0 ? 0.45 : 0.45, 2.2, 5.8), winMat);
    win.position.set(bs.x + (bs.x > 0 ? -5.8 : 5.8), deckY + 2.8, bs.z);
    staticGroup.add(booth, awn, win);
  }
  // Festoon light poles + bulbs along the central midway promenade
  for (let z = -44; z <= 42; z += 14) {
    for (const px of [-6.5, 4.5]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 6.5, 5), darkMat);
      pole.position.set(px, deckY + 3.25, z);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.36, 6, 5), lampMat);
      bulb.position.set(px, deckY + 6.7, z);
      staticGroup.add(pole, bulb);
    }
    for (let k = 1; k <= 3; k++) {
      const fx = -6.5 + (11.0 * k) / 4;
      const fy = deckY + 6.6 - Math.sin((k / 4) * Math.PI) * 0.7;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 5, 4), lampMat);
      bulb.position.set(fx, fy, z);
      staticGroup.add(bulb);
    }
  }

  // 5. Ferris wheel A-frame support legs (static)
  const wheelX = -14, wheelZ = -32, hubY = deckY + 23.0, wheelR = 19.5;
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

  // 6. Drop tower lattice shaft & compact roller-coaster track silhouette (north end)
  const towerX = 16, towerZ = -60, towerH = 34;
  for (const [ox, oz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.45, towerH, 0.45), steelMat);
    leg.position.set(towerX + ox, deckY + towerH * 0.5, towerZ + oz);
    staticGroup.add(leg);
  }
  const tCrown = new THREE.Mesh(new THREE.BoxGeometry(5.0, 2.2, 5.0), redMat);
  tCrown.position.set(towerX, deckY + towerH + 1.0, towerZ);
  const tBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.85, 6, 5), lampMat);
  tBeacon.position.set(towerX, deckY + towerH + 2.8, towerZ);
  staticGroup.add(tCrown, tBeacon);

  // Compact Wild-Mouse style coaster loop at north edge
  const coasterPts = [
    new THREE.Vector3(-24, deckY + 2.5, -56),
    new THREE.Vector3(-12, deckY + 12.5, -58),
    new THREE.Vector3(2, deckY + 10.0, -64),
    new THREE.Vector3(-6, deckY + 4.5, -70),
    new THREE.Vector3(-22, deckY + 7.5, -66),
    new THREE.Vector3(-24, deckY + 2.5, -56),
  ];
  const coasterCurve = new THREE.CatmullRomCurve3(coasterPts, true);
  const coasterRail = new THREE.Mesh(new THREE.TubeGeometry(coasterCurve, 32, 0.45, 5, true), redMat);
  staticGroup.add(coasterRail);
  for (const p of coasterPts.slice(0, 5)) {
    const h = p.y - deckY;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.55, h, 0.55), steelMat);
    post.position.set(p.x, deckY + h * 0.5, p.z);
    staticGroup.add(post);
  }

  // Classic carousel static plinth & steps
  const carX = -6, carZ = 4, carY = deckY;
  const carBase = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.6, 0.8, 16), creamMat);
  carBase.position.set(carX, carY + 0.4, carZ);
  staticGroup.add(carBase);

  mergeStatic(staticGroup);
  group.add(staticGroup);

  // 7. Animated Ferris Wheel (positioned at creation!)
  const wheelPivot = new THREE.Group();
  wheelPivot.position.set(wheelX, hubY, wheelZ);
  const rim1 = new THREE.Mesh(new THREE.TorusGeometry(wheelR, 0.55, 6, 28), steelMat);
  rim1.position.z = -1.6;
  const rim2 = new THREE.Mesh(new THREE.TorusGeometry(wheelR, 0.55, 6, 28), steelMat);
  rim2.position.z = 1.6;
  const rimGlow = new THREE.Mesh(new THREE.TorusGeometry(wheelR - 0.6, 0.25, 5, 28), lampMat);
  rimGlow.position.z = -1.9;
  wheelPivot.add(rim1, rim2, rimGlow);

  const gondolaColors = [0xd63e34, 0x248ea6, 0xe8b948, 0xf2f0ea];
  const gondolas = [];
  const spokeGeo = new THREE.BoxGeometry(0.32, wheelR * 2, 0.32);
  const cabGeo = new THREE.BoxGeometry(2.1, 2.2, 2.8);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    if (i < 6) {
      const sp = new THREE.Mesh(spokeGeo, steelMat);
      sp.rotation.z = a;
      wheelPivot.add(sp);
    }
    const cab = new THREE.Mesh(cabGeo, new THREE.MeshStandardMaterial({ color: gondolaColors[i % gondolaColors.length], roughness: 0.45 }));
    cab.position.set(Math.cos(a) * wheelR, Math.sin(a) * wheelR, 0);
    cab.rotation.z = -0.28;
    wheelPivot.add(cab);
    gondolas.push(cab);
  }
  wheelPivot.rotation.z = 0.28;
  group.add(wheelPivot);

  // 8. Animated Carousel canopy & horses ring
  const carPivot = new THREE.Group();
  carPivot.position.set(carX, carY + 0.8, carZ);
  const carRoof = new THREE.Mesh(new THREE.ConeGeometry(7.6, 3.6, 12), redAwningMat);
  carRoof.position.y = 6.2;
  const carTrim = new THREE.Mesh(new THREE.TorusGeometry(7.3, 0.28, 5, 16), lampMat);
  carTrim.rotation.x = Math.PI / 2;
  carTrim.position.y = 4.4;
  const carCore = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 4.6, 10), goldMat);
  carCore.position.y = 2.3;
  carPivot.add(carRoof, carTrim, carCore);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 4.5, 5), goldMat);
    pole.position.set(Math.cos(a) * 5.6, 2.25, Math.sin(a) * 5.6);
    const pony = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.0, 1.6), k % 2 === 0 ? creamMat : redMat);
    pony.position.set(Math.cos(a) * 5.6, 1.9 + (k % 2) * 0.45, Math.sin(a) * 5.6);
    pony.rotation.y = -a;
    carPivot.add(pole, pony);
  }
  group.add(carPivot);

  // 9. Animated Drop Tower gondola ring
  const dropCar = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.6, 5.6), goldMat);
  dropCar.position.set(towerX, deckY + 18.0, towerZ);
  group.add(dropCar);

  const halos = [
    { position: [wheelX, hubY, wheelZ], radius: 36, color: 0xffd282, strength: 0.28 },
    { position: [-22, deckY + 18, 22], radius: 28, color: 0xffb866, strength: 0.24 },
    { position: [carX, deckY + 6, carZ], radius: 20, color: 0xffd888, strength: 0.20 },
  ];

  const isCalm = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function update(elapsed, nightFactor) {
    lampMat.emissiveIntensity = nightFactor * 0.94;
    creamMat.emissiveIntensity = nightFactor * 0.16;
    winMat.emissiveIntensity = nightFactor * 0.72;
    if (!isCalm()) {
      wheelPivot.rotation.z = 0.28 + elapsed * 0.14;
      for (let i = 0; i < gondolas.length; i++) {
        gondolas[i].rotation.z = -wheelPivot.rotation.z;
      }
      carPivot.rotation.y = elapsed * 0.42;
      const dropPhase = (elapsed * 0.22) % 1;
      const lift = dropPhase < 0.72
        ? dropPhase / 0.72
        : Math.max(0, 1 - Math.pow((dropPhase - 0.72) / 0.18, 2.2));
      dropCar.position.y = deckY + 3.0 + lift * (towerH - 6.0);
    }
  }

  return { group, halos, update };
}
