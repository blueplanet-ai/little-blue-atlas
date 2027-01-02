import * as THREE from 'three';
import { WORLD_WIDTH, WORLD_DEPTH, getRoadWidth } from './config.js';
import { isLite } from './device.js';

/**
 * Sydney streetlamps placed along major CBD, waterfront and north shore streets.
 * Keeps pools low and subtle so distant night views do not wash into glare.
 */
export function buildStreetDetails(roadsData, getElevation, buildingIndex, roadIndex) {
  const group = new THREE.Group();
  group.name = 'SydneyStreetDetails';

  const hw = WORLD_WIDTH * 0.5 - 12;
  const hd = WORLD_DEPTH * 0.5 - 12;
  const spots = [];
  const seen = new Set();
  const maxLamps = isLite ? 380 : 680;

  for (const r of roadsData?.roads || []) {
    if (r.b || r.t > 2 || !r.p || r.p.length < 2) continue;
    const halfW = getRoadWidth(r) * 0.5 + 1.6;
    let dist = 12;
    for (let i = 0; i < r.p.length - 1 && spots.length < maxLamps; i++) {
      const [x1, z1] = r.p[i];
      const [x2, z2] = r.p[i + 1];
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 1) continue;
      const nx = -dz / len;
      const nz = dx / len;
      for (; dist < len && spots.length < maxLamps; dist += 42) {
        const f = dist / len;
        const side = spots.length % 2 === 0 ? 1 : -1;
        const px = x1 + dx * f + nx * halfW * side;
        const pz = z1 + dz * f + nz * halfW * side;
        if (Math.abs(px) > hw || Math.abs(pz) > hd) continue;
        if (roadIndex?.isOnRoadAsphalt(px, pz, 0.4)) continue; // never in the middle of the next roadway
        const py = getElevation(px, pz);
        if (py < 1.8) continue;
        if (buildingIndex && buildingIndex.isInsideBuilding(px, pz, 0.8)) continue;
        const key = `${Math.round(px / 14)},${Math.round(pz / 14)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        spots.push([px, py, pz]);
      }
      dist -= len;
    }
  }

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3b4248, roughness: 0.65, metalness: 0.55 });
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xeae5d5,
    emissive: 0xffcf7e,
    emissiveIntensity: 0.0,
    roughness: 0.25,
  });

  if (spots.length > 0) {
    const poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 6.2, 4);
    poleGeo.translate(0, 3.1, 0);
    const bulbGeo = new THREE.BoxGeometry(0.55, 0.25, 0.55);
    bulbGeo.translate(0, 6.3, 0);
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, spots.length);
    const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, spots.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < spots.length; i++) {
      dummy.position.set(spots[i][0], spots[i][1] - 0.1, spots[i][2]);
      dummy.updateMatrix();
      poles.setMatrixAt(i, dummy.matrix);
      bulbs.setMatrixAt(i, dummy.matrix);
    }
    poles.instanceMatrix.needsUpdate = true;
    bulbs.instanceMatrix.needsUpdate = true;
    group.add(poles, bulbs);
  }

  function updateStreetDetails(_elapsed, nightFactor) {
    bulbMat.emissiveIntensity = nightFactor * 0.95;
  }

  return { group, updateStreetDetails };
}
