import * as THREE from 'three';

/**
 * Hero landmarks coordinator for Paris.
 * Individual landmarks live under js/landmarks/ and are added one by one in Phase 3.
 */
export function buildLandmarks(_getElevation, _roadsData = null, _buildingIndex = null) {
  const group = new THREE.Group();
  group.name = 'ParisLandmarksGroup';

  const updaters = [];
  const appearanceHooks = [];

  function updateLandmarks(elapsed, nightFactor) {
    for (let i = 0; i < updaters.length; i++) {
      updaters[i](elapsed, nightFactor);
    }
  }

  function setAppearance(id) {
    for (let i = 0; i < appearanceHooks.length; i++) {
      appearanceHooks[i](id);
    }
  }

  return { group, updateLandmarks, setAppearance };
}
