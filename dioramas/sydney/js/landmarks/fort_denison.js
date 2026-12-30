import * as THREE from 'three';
import { WATER_LEVEL } from '../config.js';
import { mergeStatic } from '../batch.js';
import { getSandstoneTexture, applyUplightShader } from './shared.js';
import { addPedestrianObstacle } from '../pedestrians.js';

/**
 * Fort Denison / Muddawahnyuh (former Pinchgut Island, completed 1857):
 * - Grounded sandstone island breakwater wall reaching seabed (-2.5 m) inside OSM ring (1198.8, -473.3)
 * - 1857 round sandstone Martello tower with 1913 navigation beacon atop
 * - Stone barracks, tide-gauge house (gauge operating since 1857), eastern gun battery
 * - Solitary coastal palm and fig tree
 */
export function buildFortDenison(getElevation) {
  const group = new THREE.Group();
  group.name = 'FortDenison';

  const cx = 1209.0, cz = -484.0;
  const gY = Math.max(WATER_LEVEL + 2.2, getElevation(cx, cz));
  group.position.set(cx, 0, cz);
  addPedestrianObstacle(cx, cz, 48);

  const sandstoneTex = getSandstoneTexture();
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xc9a670,
    map: sandstoneTex,
    roughness: 0.88,
    emissive: new THREE.Color(0xffd084),
    emissiveIntensity: 0.0,
  });
  const stoneUplight = applyUplightShader(stoneMat, { height: 22, span: 65, baseBoost: 1.2, topKeep: 0.35 });
  const darkStoneMat = new THREE.MeshStandardMaterial({ color: 0x8f744c, roughness: 0.92 });
  const slateMat = new THREE.MeshStandardMaterial({ name: 'LandmarkRoof', color: 0x3b4147, roughness: 0.82 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x2a2e33, roughness: 0.55, metalness: 0.7 });
  const foliageMat = new THREE.MeshStandardMaterial({ color: 0x3a6e38, roughness: 0.86 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b5642, roughness: 0.94 });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xffd86b });

  const staticGroup = new THREE.Group();

  // Sandstone island breakwater rampart grounded solidly down to -2.5 m seabed
  const deckY = WATER_LEVEL + 2.8;
  const island = new THREE.Mesh(new THREE.CylinderGeometry(35, 39, deckY + 2.5, 16), darkStoneMat);
  island.scale.set(1.25, 1.0, 0.80);
  island.rotation.y = 0.65;
  island.position.set(0, (deckY - 2.5) * 0.5, 0);
  island.receiveShadow = true;
  island.castShadow = true;
  staticGroup.add(island);

  // Inner courtyard sandstone fortification wall
  const fortWall = new THREE.Mesh(new THREE.CylinderGeometry(33, 34, 4.2, 16), stoneMat);
  fortWall.scale.set(1.20, 1.0, 0.76);
  fortWall.rotation.y = 0.65;
  fortWall.position.set(0, deckY + 1.8, 0);
  staticGroup.add(fortWall);

  // Iconic 1857 Round Sandstone Martello Tower at exact OSM b[384] offset (1239.5, -501.5) -> local (+30.5, -17.5)
  const towerX = 30.5, towerZ = -17.5;
  const martello = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 8.2, 13.5, 18), stoneMat);
  martello.position.set(towerX, deckY + 6.75, towerZ);
  martello.castShadow = true;
  martello.receiveShadow = true;
  staticGroup.add(martello);

  const parapet = new THREE.Mesh(new THREE.CylinderGeometry(7.3, 6.8, 1.6, 18), stoneMat);
  parapet.position.set(towerX, deckY + 14.0, towerZ);
  staticGroup.add(parapet);

  // 1913 navigation beacon lantern house replacing the top cannon
  const lanternFrame = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.6, 3.2, 8), ironMat);
  lanternFrame.position.set(towerX, deckY + 16.4, towerZ);
  staticGroup.add(lanternFrame);

  // Stone barracks & tide-gauge house (gauge operating since 1857) seated flush on fortWall top (deckY + 3.9)
  const yardY = deckY + 3.9;
  const barracks = new THREE.Mesh(new THREE.BoxGeometry(19, 6.5, 10.5), stoneMat);
  barracks.position.set(-10, yardY + 3.25, 4);
  barracks.castShadow = true;
  const bRoof = new THREE.Mesh(new THREE.BoxGeometry(20, 1.6, 11.5), slateMat);
  bRoof.position.set(-10, yardY + 7.0, 4);
  const gaugeHouse = new THREE.Mesh(new THREE.BoxGeometry(5.5, 4.2, 5.5), stoneMat);
  gaugeHouse.position.set(-23, yardY + 2.1, -6);
  staticGroup.add(barracks, bRoof, gaugeHouse);

  // Eastern gun battery cannons seated solidly on sandstone rampart wall
  for (let i = 0; i < 3; i++) {
    const cxp = 15 + i * 2.2;
    const czp = 9 + i * 2.8;
    const mount = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.9, 1.2), darkStoneMat);
    mount.position.set(cxp, yardY + 0.45, czp);
    const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.45, 3.6, 6), ironMat);
    cannon.rotation.z = Math.PI / 2;
    cannon.position.set(cxp + 0.9, yardY + 1.0, czp);
    staticGroup.add(mount, cannon);
  }

  // Solitary Moreton Bay fig & coastal palm beside barracks
  const figTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.7, 3.6, 5), trunkMat);
  figTrunk.position.set(-14, yardY + 1.8, -8);
  const figCrown = new THREE.Mesh(new THREE.SphereGeometry(3.8, 7, 5), foliageMat);
  figCrown.scale.set(1.2, 0.7, 1.15);
  figCrown.position.set(-14, yardY + 4.4, -8);
  staticGroup.add(figTrunk, figCrown);

  const palmTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.35, 7.6, 5), trunkMat);
  palmTrunk.position.set(-20, yardY + 3.8, 12);
  staticGroup.add(palmTrunk);
  for (let f = 0; f < 5; f++) {
    const frond = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.15, 4.0), foliageMat);
    frond.position.set(-20 + Math.cos(f * 1.25) * 1.8, yardY + 7.4, 12 + Math.sin(f * 1.25) * 1.8);
    frond.rotation.y = -f * 1.25 + Math.PI / 2;
    frond.rotation.x = 0.18;
    staticGroup.add(frond);
  }

  mergeStatic(staticGroup);
  group.add(staticGroup);

  const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.1, 8, 6), beaconMat);
  beacon.position.set(towerX, deckY + 18.2, towerZ);
  group.add(beacon);

  const halos = [
    { position: [towerX, deckY + 18.2, towerZ], radius: 26, color: 0xffd86b, strength: 0.42, pulse: 0.38 },
  ];

  const isCalm = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let activeTheme = 'normal';
  function setAppearance(id) {
    activeTheme = id || 'normal';
    stoneUplight.uUplightMode.value = id === 'vivid' ? 1 : id === 'nye' ? 2 : 0;
  }

  function update(elapsed, nightFactor) {
    stoneUplight.uUplightTime.value = elapsed;
    stoneMat.emissiveIntensity = nightFactor * (activeTheme === 'vivid' ? 0.55 : 0.28);
    beacon.visible = isCalm() ? nightFactor > 0.08 : (nightFactor > 0.08 || Math.sin(elapsed * 2.5) > 0);
    void gY;
  }

  return { group, halos, update, setAppearance };
}
