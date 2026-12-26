import * as THREE from 'three';
import { WORLD_WIDTH, WORLD_DEPTH, getRoadWidth } from './config.js';
import { isLite } from './device.js';

/**
 * Parisian street-level details:
 * - Instanced dark-green cast-iron Parisian streetlamps (réverbères) with warm evening lantern globes
 * - Clean Parisian street furniture without overhead traffic gantries or palm trees
 */
export function buildStreetDetails(roadsData, getElevation, buildingIndex = null, roadIndex = null) {
  const group = new THREE.Group();
  group.name = 'ParisStreetDetailsGroup';

  const maxX = WORLD_WIDTH / 2 - 14.0;
  const maxZ = WORLD_DEPTH / 2 - 14.0;
  const inBounds = (x, z) => Math.abs(x) <= maxX && Math.abs(z) <= maxZ;

  const roads = roadsData?.roads || [];
  const lampSpots = [];

  // Parisian streetlamps along boulevards & quays, alternating sides
  const lampLimit = isLite ? 260 : 620;
  for (const r of roads) {
    if (r.b || r.t > 2 || !r.p) continue;
    const offset = getRoadWidth(r) * 0.5 + 1.4;
    let due = 12;
    let side = 1;
    for (let i = 0; i < r.p.length - 1; i++) {
      const [x1, z1] = r.p[i];
      const [x2, z2] = r.p[i + 1];
      const len = Math.hypot(x2 - x1, z2 - z1) || 1;
      const [ux, uz] = [(x2 - x1) / len, (z2 - z1) / len];
      for (; due < len; due += 46) {
        side = -side;
        const lx = x1 + ux * due - uz * offset * side;
        const lz = z1 + uz * due + ux * offset * side;
        if (lampSpots.length >= lampLimit || !inBounds(lx, lz)) continue;
        const ly = getElevation(lx, lz);
        if (
          ly >= 1.8 &&
          (!roadIndex || !roadIndex.isOnRoadAsphalt(lx, lz, 0.8)) &&
          (!buildingIndex || !buildingIndex.isInsideBuilding(lx, lz, 1.4)) &&
          !lampSpots.some((p) => Math.hypot(p[0] - lx, p[2] - lz) < 34)
        ) {
          lampSpots.push([lx, ly + 0.2, lz]);
        }
      }
      due -= len;
    }
  }

  // Instanced Parisian wrought-iron réverbères (2 draw calls: cast-iron posts + warm globes)
  const globeMat = new THREE.MeshStandardMaterial({
    color: 0xfff0c8,
    emissive: 0xffc864,
    emissiveIntensity: 0.2,
    roughness: 0.3,
  });
  if (lampSpots.length > 0) {
    const postGeo = new THREE.CylinderGeometry(0.11, 0.20, 5.2, 6);
    postGeo.translate(0, 2.6, 0);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x26342c, roughness: 0.55, metalness: 0.45 });
    const postInst = new THREE.InstancedMesh(postGeo, postMat, lampSpots.length);

    const globeGeo = new THREE.SphereGeometry(0.36, 6, 5);
    const globeInst = new THREE.InstancedMesh(globeGeo, globeMat, lampSpots.length);

    const dummy = new THREE.Object3D();
    for (let i = 0; i < lampSpots.length; i++) {
      const [x, y, z] = lampSpots[i];
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(x, y + 5.35, z);
      dummy.updateMatrix();
      globeInst.setMatrixAt(i, dummy.matrix);
    }
    postInst.name = 'ParisStreetlampPosts';
    globeInst.name = 'ParisStreetlampGlobes';
    group.add(postInst, globeInst);
  }

  function updateStreetDetails(_elapsed, nightFactor = 0) {
    globeMat.emissiveIntensity = 0.12 + nightFactor * 2.1;
  }

  return { group, updateStreetDetails };
}
