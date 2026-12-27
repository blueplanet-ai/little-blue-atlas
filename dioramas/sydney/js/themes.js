import * as THREE from 'three';

/**
 * Sydney Harbour seasonal/event theme props (lazy-built in Phase 4):
 * - vivid: Winter lights projections & Circular Quay illuminations
 * - boxingday: Sydney to Hobart maxi yachts & spectator flotilla (26 Dec)
 * - nye: Harbour Bridge & barge fireworks with water reflection pulse (31 Dec)
 */
export function buildThemes() {
  const group = new THREE.Group();
  group.name = 'SydneyThemesGroup';
  let active = 'normal';

  function set(id) {
    active = id || 'normal';
  }

  function update(_elapsed, _nightFactor, _dt = 0.016) {
    return active === 'nye' ? { intensity: 0, color: 0xffb858, cx: -150, cz: -680 } : null;
  }

  return { group, set, update };
}
