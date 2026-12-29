import * as THREE from 'three';
import { mergeStatic } from '../batch.js';
import { applyUplightShader } from './shared.js';
import { addPedestrianObstacle } from '../pedestrians.js';

/**
 * Sydney Tower (Centrepoint, opened 1981):
 * - 309 m total height to spire tip above ground level (Westfield podium)
 * - Fluted central core stabilized by 56 criss-crossing hyperboloid steel tension cables
 * - Golden-bronze faceted 4-level observation turret (250–268 m) + Skywalk ring
 * - Tapered mast spire with red aviation beacon
 */
export function buildSydneyTower(getElevation) {
  const group = new THREE.Group();
  group.name = 'SydneyTower';

  const cx = -328.6, cz = 1252.0;
  const gY = Math.max(18.0, getElevation(cx, cz));
  group.position.set(cx, gY, cz);
  addPedestrianObstacle(cx, cz, 26);

  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xddd8ce, roughness: 0.72, metalness: 0.10 });
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x8b9298, roughness: 0.45, metalness: 0.75 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xd9a742,
    roughness: 0.28,
    metalness: 0.72,
    emissive: new THREE.Color(0xffc966),
    emissiveIntensity: 0.0,
  });
  const turretUplight = applyUplightShader(goldMat, { height: 280, span: 40, baseBoost: 0.5, topKeep: 1.15, roofDamp: 0.1 });

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x202e3a,
    emissive: new THREE.Color(0xffdca0),
    emissiveIntensity: 0.0,
    roughness: 0.16,
    metalness: 0.65,
  });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });

  const staticGroup = new THREE.Group();

  // Westfield retail podium block (replaces excluded b[8] so Market/Pitt St has no hole)
  const retailPodium = new THREE.Mesh(new THREE.BoxGeometry(74, 28, 38), concreteMat);
  retailPodium.position.set(-2.5, 13.0, -3.0);
  retailPodium.castShadow = true;
  retailPodium.receiveShadow = true;
  const retailGlass = new THREE.Mesh(new THREE.BoxGeometry(74.6, 12.0, 38.6), glassMat);
  retailGlass.position.set(-2.5, 12.5, -3.0);
  const retailRoof = new THREE.Mesh(new THREE.BoxGeometry(72.5, 1.2, 36.5), cableMat);
  retailRoof.position.set(-2.5, 27.4, -3.0);
  staticGroup.add(retailPodium, retailGlass, retailRoof);

  // Podium collar seated cleanly into ground (Westfield base)
  const podium = new THREE.Mesh(new THREE.CylinderGeometry(18, 22, 34, 12), concreteMat);
  podium.position.y = 14;
  podium.castShadow = true;
  podium.receiveShadow = true;
  staticGroup.add(podium);

  // Slim central fluted lift/service core rising to 250 m turret base
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.8, 248, 12), concreteMat);
  shaft.position.y = 124;
  shaft.castShadow = true;
  staticGroup.add(shaft);

  // Iconic 56 criss-crossing hyperboloid steel tension cables (28 clockwise + 28 counter-clockwise)
  const yBot = 28.0, yTop = 248.0;
  const rBot = 16.5, rTop = 10.2, twist = 1.68;
  const makeCable = (p1, p2) => {
    const seg = new THREE.Vector3().subVectors(p2, p1);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, seg.length(), 4), cableMat);
    m.position.addVectors(p1, p2).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), seg.normalize());
    return m;
  };
  for (let i = 0; i < 28; i++) {
    const a0 = (i / 28) * Math.PI * 2;
    const a1 = a0 + twist;
    const a2 = a0 - twist;
    const pBot = new THREE.Vector3(Math.cos(a0) * rBot, yBot, Math.sin(a0) * rBot);
    staticGroup.add(makeCable(pBot, new THREE.Vector3(Math.cos(a1) * rTop, yTop, Math.sin(a1) * rTop)));
    staticGroup.add(makeCable(pBot, new THREE.Vector3(Math.cos(a2) * rTop, yTop, Math.sin(a2) * rTop)));
  }

  // Faceted golden-bronze 4-level turret (248–272 m) with observation windows & Skywalk ring at 268 m
  const lowerCone = new THREE.Mesh(new THREE.CylinderGeometry(13.8, 9.2, 8.0, 14), goldMat);
  lowerCone.position.y = 249.0;
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(15.2, 13.8, 12.0, 14), goldMat);
  drum.position.y = 258.0;
  const winBand = new THREE.Mesh(new THREE.CylinderGeometry(15.45, 15.1, 4.4, 14), glassMat);
  winBand.position.y = 257.5;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 15.2, 7.0, 14), goldMat);
  cap.position.y = 267.5;
  const skywalkRing = new THREE.Mesh(new THREE.TorusGeometry(13.5, 0.55, 6, 20), cableMat);
  skywalkRing.rotation.x = Math.PI / 2;
  skywalkRing.position.y = 268.0;
  staticGroup.add(lowerCone, drum, winBand, cap, skywalkRing);

  // Tapered steel spire reaching EXACTLY 309 m above ground level!
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 2.2, 41.0, 8), cableMat);
  spire.position.y = 288.5; // top = 309.0 m
  staticGroup.add(spire);

  mergeStatic(staticGroup);
  group.add(staticGroup);

  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.95, 8, 6), beaconMat);
  beacon.position.y = 309.2;
  group.add(beacon);

  const halos = [
    { position: [0, 260, 0], radius: 42, color: 0xffd066, strength: 0.36 },
    { position: [0, 309, 0], radius: 22, color: 0xff4036, strength: 0.44, pulse: 0.45 },
  ];

  const isCalm = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let activeTheme = 'normal';
  function setAppearance(id) {
    activeTheme = id || 'normal';
    turretUplight.uUplightMode.value = id === 'vivid' ? 1 : id === 'nye' ? 2 : 0;
  }

  function update(elapsed, nightFactor) {
    turretUplight.uUplightTime.value = elapsed;
    goldMat.emissiveIntensity = nightFactor * (activeTheme === 'vivid' ? 0.68 : 0.38);
    glassMat.emissiveIntensity = nightFactor * 0.95;
    beacon.visible = isCalm() ? nightFactor > 0.1 : (nightFactor > 0.1 || Math.sin(elapsed * 3.0) > 0);
  }

  return { group, halos, update, setAppearance };
}
