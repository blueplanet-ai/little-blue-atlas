import * as THREE from 'three';
import { WATER_LEVEL } from './config.js';

/**
 * Surface heavy rail corridors (North Shore / Harbour Bridge approach stubs & Eastern Suburbs viaduct)
 * plus George Street & Inner West light rail tracks.
 * George Street CBD section is explicitly wire-free (APS ground power supply between Circular Quay and Town Hall).
 */
export function buildRailTracks(roadsData, getLandElevation, isWater) {
  const group = new THREE.Group();
  group.name = 'SydneyRailTracks';

  const railSegs = roadsData?.rail || [];
  const ballastPos = [];
  const railPos = [];

  const pushStrip = (arr, x1, y1, z1, x2, y2, z2, halfW, thick = 0.25) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.3) return;
    const nx = -dz / len;
    const nz = dx / len;
    const aL = [x1 + nx * halfW, y1, z1 + nz * halfW];
    const aR = [x1 - nx * halfW, y1, z1 - nz * halfW];
    const bL = [x2 + nx * halfW, y2, z2 + nz * halfW];
    const bR = [x2 - nx * halfW, y2, z2 - nz * halfW];
    arr.push(...aL, ...bL, ...bR, ...aL, ...bR, ...aR);
    if (thick > 0.05) {
      arr.push(
        aL[0], aL[1], aL[2], aL[0], aL[1] - thick, aL[2], bL[0], bL[1] - thick, bL[2],
        aL[0], aL[1], aL[2], bL[0], bL[1] - thick, bL[2], bL[0], bL[1], bL[2],
        bR[0], bR[1], bR[2], bR[0], bR[1] - thick, bR[2], aR[0], aR[1] - thick, aR[2],
        bR[0], bR[1], bR[2], aR[0], aR[1] - thick, aR[2], aR[0], aR[1], aR[2]
      );
    }
  };

  for (let i = 0; i < railSegs.length; i++) {
    const rl = railSegs[i];
    if (!rl.p || rl.p.length < 2) continue;
    const isLight = rl.r === 'light_rail';
    // Skip central Harbour Bridge arch span (handled precisely by harbour_bridge.js in Phase 3)
    const isBridgeSpan = !isLight && rl.b && rl.p.some(([, z]) => z > -1080 && z < -420);
    // Skip Circular Quay station viaduct (handled precisely by circular_quay.js in Phase 3)
    const isCQStation = !isLight && rl.p.some(([x, z]) => x > -340 && x < 20 && z > 205 && z < 265);
    if (isBridgeSpan || isCQStation) continue;

    for (let j = 0; j < rl.p.length - 1; j++) {
      const [x1, z1] = rl.p[j];
      const [x2, z2] = rl.p[j + 1];
      if (!isLight && (isWater(x1, z1) || isWater(x2, z2))) continue;

      const baseY1 = rl.b ? Math.max(getLandElevation(x1, z1) + 9.0, WATER_LEVEL + 12.0) : getLandElevation(x1, z1) + 0.42;
      const baseY2 = rl.b ? Math.max(getLandElevation(x2, z2) + 9.0, WATER_LEVEL + 12.0) : getLandElevation(x2, z2) + 0.42;
      pushStrip(ballastPos, x1, baseY1, z1, x2, baseY2, z2, isLight ? 1.55 : 2.15, rl.b ? 1.2 : 0.14);

      // Pair of steel running rails (1.435 m standard gauge)
      const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len, nz = dx / len;
      for (const s of [-0.72, 0.72]) {
        pushStrip(
          railPos,
          x1 + nx * s, baseY1 + 0.08, z1 + nz * s,
          x2 + nx * s, baseY2 + 0.08, z2 + nz * s,
          0.11, 0.04
        );
      }
    }
  }

  if (ballastPos.length > 0) {
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute(ballastPos, 3));
    bg.computeVertexNormals();
    const bm = new THREE.Mesh(bg, new THREE.MeshStandardMaterial({ color: 0x625f5a, roughness: 0.94, side: THREE.DoubleSide }));
    bm.receiveShadow = true;
    bm.name = 'RailBed';
    group.add(bm);
  }
  if (railPos.length > 0) {
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(railPos, 3));
    rg.computeVertexNormals();
    const rm = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ color: 0x9fa6ac, roughness: 0.42, metalness: 0.72, side: THREE.DoubleSide }));
    rm.name = 'SteelRails';
    group.add(rm);
  }

  return { group };
}
