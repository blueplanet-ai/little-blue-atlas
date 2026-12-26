import * as THREE from 'three';
import { WORLD_WIDTH, WORLD_DEPTH, getRoadWidth } from './config.js';
import { isLite } from './device.js';

/**
 * Parisian street-level details:
 * - Instanced European white zebra crosswalk bars (passages piétons) at major boulevard intersections
 * - Instanced dark-green cast-iron Parisian streetlamps (réverbères) with warm evening lantern globes
 * - Clean Parisian street furniture without overhead traffic gantries or palm trees
 */
export function buildStreetDetails(roadsData, getElevation, buildingIndex = null) {
  const group = new THREE.Group();
  group.name = 'ParisStreetDetailsGroup';

  const maxX = WORLD_WIDTH / 2 - 14.0;
  const maxZ = WORLD_DEPTH / 2 - 14.0;
  const inBounds = (x, z) => Math.abs(x) <= maxX && Math.abs(z) <= maxZ;

  const roads = roadsData?.roads || [];
  const lampSpots = [];
  const crosswalkSpots = [];

  for (let rIdx = 0; rIdx < roads.length; rIdx++) {
    const r = roads[rIdx];
    if (r.b || r.t > 2) continue;
    const pts = r.p;
    if (!pts || pts.length < 2) continue;
    const roadW = getRoadWidth(r);

    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, z1] = pts[i];
      const [x2, z2] = pts[i + 1];
      if (!inBounds(x1, z1) || !inBounds(x2, z2)) continue;
      const dx = x2 - x1, dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 16) continue;
      const ux = dx / len, uz = dz / len;
      const nx = -uz, nz = ux;
      const ang = Math.atan2(dx, dz);

      // Crosswalk near major arterial start nodes
      if (r.t === 1 && crosswalkSpots.length < (isLite ? 90 : 190)) {
        const cx = x1 + ux * 7.5;
        const cz = z1 + uz * 7.5;
        const cy = getElevation(cx, cz);
        if (cy >= 1.8 && !crosswalkSpots.some((p) => Math.hypot(p.x - cx, p.z - cz) < 55)) {
          crosswalkSpots.push({ x: cx, y: cy + 0.42, z: cz, ang, w: roadW });
        }
      }

      // Parisian streetlamps along boulevards & quays
      if (lampSpots.length < (isLite ? 260 : 620) && len >= 22) {
        const mx = (x1 + x2) * 0.5;
        const mz = (z1 + z2) * 0.5;
        const side = (rIdx + i) % 2 === 0 ? 1 : -1;
        const lx = mx + nx * (roadW * 0.5 + 1.4) * side;
        const lz = mz + nz * (roadW * 0.5 + 1.4) * side;
        const ly = getElevation(lx, lz);
        if (
          ly >= 1.8 &&
          (!buildingIndex || !buildingIndex.isInsideBuilding(lx, lz, 1.4)) &&
          !lampSpots.some((p) => Math.hypot(p[0] - lx, p[2] - lz) < 42)
        ) {
          lampSpots.push([lx, ly + 0.25, lz]);
        }
      }
    }
  }

  // Instanced Parisian white zebra crosswalk stripes (1 draw call)
  if (crosswalkSpots.length > 0) {
    const stripeGeo = new THREE.BoxGeometry(0.65, 0.06, 3.0);
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xefede6, roughness: 0.85 });
    const totalStripes = crosswalkSpots.length * 6;
    const cwInst = new THREE.InstancedMesh(stripeGeo, stripeMat, totalStripes);
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (const cw of crosswalkSpots) {
      const cos = Math.cos(cw.ang), sin = Math.sin(cw.ang);
      for (let s = 0; s < 6; s++) {
        const off = ((s - 2.5) / 5.5) * (cw.w * 0.82);
        dummy.position.set(cw.x + cos * off, cw.y, cw.z - sin * off);
        dummy.rotation.set(0, cw.ang, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        cwInst.setMatrixAt(idx++, dummy.matrix);
      }
    }
    cwInst.name = 'ParisCrosswalks';
    group.add(cwInst);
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

  return { group, updateStreetDetails, intersectionCount: crosswalkSpots.length };
}
