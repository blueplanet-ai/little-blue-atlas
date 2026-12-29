import * as THREE from 'three';
import { createNightHalos } from './night_halos.js';
import { buildOperaHouse } from './landmarks/opera_house.js';
import { buildHarbourBridge } from './landmarks/harbour_bridge.js';
import { buildCircularQuay } from './landmarks/circular_quay.js';
import { buildTheRocks } from './landmarks/the_rocks.js';
import { buildLunaPark } from './landmarks/luna_park.js';
import { buildBarangaroo } from './landmarks/barangaroo.js';
import { buildSydneyTower } from './landmarks/sydney_tower.js';
import { buildQVB } from './landmarks/qvb.js';
import { buildStMarys } from './landmarks/st_marys.js';
import { buildBotanicGarden } from './landmarks/botanic_garden.js';
import { buildFortDenison } from './landmarks/fort_denison.js';

/**
 * Hero landmarks coordinator for Sydney Harbour.
 * Individual landmarks are added one at a time in Phase 3 under js/landmarks/.
 */
export function buildLandmarks(getElevation, _roadsData = null, _buildingIndex = null) {
  const group = new THREE.Group();
  group.name = 'SydneyLandmarksGroup';

  const updaters = [];
  const appearanceHooks = [];
  const haloSpots = [];

  function register(lm) {
    if (!lm) return;
    group.add(lm.group);
    if (lm.update) updaters.push(lm.update);
    if (lm.setAppearance) appearanceHooks.push(lm.setAppearance);
    if (lm.halos && lm.halos.length) {
      lm.group.updateMatrixWorld(true);
      for (const h of lm.halos) {
        const pos = h.world
          ? new THREE.Vector3(...h.position)
          : new THREE.Vector3(...h.position).applyMatrix4(lm.group.matrixWorld);
        haloSpots.push({ ...h, position: pos });
      }
    }
  }

  register(buildOperaHouse(getElevation));
  register(buildHarbourBridge(getElevation));
  register(buildCircularQuay(getElevation));
  register(buildTheRocks(getElevation));
  register(buildLunaPark(getElevation));
  register(buildBarangaroo(getElevation));
  register(buildSydneyTower(getElevation));
  register(buildQVB(getElevation));
  register(buildStMarys(getElevation));
  register(buildBotanicGarden(getElevation));
  register(buildFortDenison(getElevation));

  const nightHalos = createNightHalos(haloSpots.length ? haloSpots : [{ position: [0, -200, 0], radius: 1, color: 0x000000, strength: 0 }]);
  group.add(nightHalos.points);

  function updateLandmarks(elapsed, nightFactor) {
    for (let i = 0; i < updaters.length; i++) {
      updaters[i](elapsed, nightFactor);
    }
    nightHalos.update(elapsed, nightFactor);
  }

  function setAppearance(id) {
    for (let i = 0; i < appearanceHooks.length; i++) {
      appearanceHooks[i](id);
    }
    nightHalos.setAppearance(id);
  }

  return { group, updateLandmarks, setAppearance };
}
