import * as THREE from 'three';
import { WATER_LEVEL } from './config.js';
import { BRIDGE_CENTER, BRIDGE_ROT_Y, BRIDGE_DECK_Y } from './landmarks/harbour_bridge.js';

/**
 * Shared elevation helper for the Harbour Bridge heavy rail corridor approach viaducts:
 * connects smoothly from BRIDGE_DECK_Y (52.85 m) at |lz| = 320 down to Milsons Point station
 * (north, lz < -320) and south tunnel portal near Observatory Hill / Wynyard (south, lz > 320).
 */
export function worldToBridgeLocalXZ(x, z) {
  const c = Math.cos(BRIDGE_ROT_Y);
  const s = Math.sin(BRIDGE_ROT_Y);
  const dx = x - BRIDGE_CENTER.x;
  const dz = z - BRIDGE_CENTER.z;
  return {
    lx: dx * c - dz * s,
    lz: dx * s + dz * c,
  };
}

export function bridgeRailElevationAt(x, z, getLandElevation) {
  const { lx, lz } = worldToBridgeLocalXZ(x, z);
  if (Math.abs(lx) < 60 && Math.abs(lz) <= 322) {
    return BRIDGE_DECK_Y + 0.35;
  }
  const ground = getLandElevation(x, z);
  if (lz < -322) {
    // Northern Milsons Point viaduct curving from bridge deck (52.85) to station (~42.5)
    const t = THREE.MathUtils.clamp((-lz - 322) / 310, 0, 1);
    return THREE.MathUtils.lerp(BRIDGE_DECK_Y + 0.35, Math.max(ground + 9.2, 42.5), t);
  }
  if (lz > 322 && z < -45 && x > -585) {
    // Southern Dawes Point approach descending from bridge deck (52.85) to Wynyard portal ground
    const t = THREE.MathUtils.clamp((lz - 322) / 485, 0, 1);
    return THREE.MathUtils.lerp(BRIDGE_DECK_Y + 0.35, Math.max(ground + 0.65, 27.6), t);
  }
  return Math.max(ground + 0.42, WATER_LEVEL + 0.5);
}

/**
 * Surface heavy rail corridors (Harbour Bridge approach viaducts & Eastern Suburbs stub)
 * plus George Street & Inner West light rail tracks.
 * George Street CBD section is explicitly wire-free (APS ground power supply between Circular Quay and Town Hall).
 */
export function buildRailTracks(roadsData, getLandElevation, isWater) {
  const group = new THREE.Group();
  group.name = 'SydneyRailTracks';

  const railSegs = roadsData?.rail || [];
  const ballastPos = [];
  const railPos = [];
  const pierPos = [];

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

  const addColumn = (cx, cz, yTop, yBot, halfW = 1.15) => {
    if (yTop - yBot < 2.8) return;
    const c = [[-halfW, -halfW], [halfW, -halfW], [halfW, halfW], [-halfW, halfW]];
    for (let k = 0; k < 4; k++) {
      const [ax, az] = c[k];
      const [bx, bz] = c[(k + 1) % 4];
      pierPos.push(
        cx + ax, yBot, cz + az,
        cx + bx, yBot, cz + bz,
        cx + bx, yTop, cz + bz,
        cx + ax, yBot, cz + az,
        cx + bx, yTop, cz + bz,
        cx + ax, yTop, cz + az
      );
    }
  };

  for (let i = 0; i < railSegs.length; i++) {
    const rl = railSegs[i];
    if (!rl.p || rl.p.length < 2) continue;
    const isLight = rl.r === 'light_rail';
    // Skip Circular Quay station viaduct (handled precisely by circular_quay.js)
    const isCQStation = !isLight && rl.p.some(([x, z]) => x > -340 && x < 20 && z > 205 && z < 265);
    if (isCQStation) continue;

    // Identify segments in the Harbour Bridge corridor so approaches connect seamlessly
    const isBridgeCorridor = !isLight && rl.p.some(([x, z]) => {
      const { lx, lz } = worldToBridgeLocalXZ(x, z);
      return lx > -320 && lx < 45 && lz > -780 && lz < 830;
    });

    for (let j = 0; j < rl.p.length - 1; j++) {
      const [x1, z1] = rl.p[j];
      const [x2, z2] = rl.p[j + 1];
      const mx = (x1 + x2) * 0.5;
      const mz = (z1 + z2) * 0.5;

      // Skip ONLY individual segments whose midpoint lies inside the main Harbour Bridge steel deck
      if (!isLight) {
        const localMid = worldToBridgeLocalXZ(mx, mz);
        if (Math.abs(localMid.lz) < 325 && Math.abs(localMid.lx) < 35) continue;
        // Also clip long bridge-spanning segment to end cleanly at local |lz| = 320
        const l1 = worldToBridgeLocalXZ(x1, z1);
        const l2 = worldToBridgeLocalXZ(x2, z2);
        if ((l1.lz > 325 && l2.lz < -325) || (l1.lz < -325 && l2.lz > 325)) continue;
      }

      if (!isLight && !isBridgeCorridor && (isWater(x1, z1) || isWater(x2, z2))) continue;

      const baseY1 = isBridgeCorridor
        ? bridgeRailElevationAt(x1, z1, getLandElevation)
        : (rl.b ? Math.max(getLandElevation(x1, z1) + 9.0, WATER_LEVEL + 12.0) : getLandElevation(x1, z1) + 0.42);
      const baseY2 = isBridgeCorridor
        ? bridgeRailElevationAt(x2, z2, getLandElevation)
        : (rl.b ? Math.max(getLandElevation(x2, z2) + 9.0, WATER_LEVEL + 12.0) : getLandElevation(x2, z2) + 0.42);

      const isElevated = rl.b || (isBridgeCorridor && Math.max(baseY1 - getLandElevation(x1, z1), baseY2 - getLandElevation(x2, z2)) > 2.2);
      pushStrip(ballastPos, x1, baseY1, z1, x2, baseY2, z2, isLight ? 1.55 : 2.15, isElevated ? 1.4 : 0.14);

      if (isElevated && !isLight && !isWater(mx, mz)) {
        const segLen = Math.hypot(x2 - x1, z2 - z1);
        const steps = Math.max(1, Math.floor(segLen / 46));
        for (let k = 0; k < steps; k++) {
          const f = (k + 0.5) / steps;
          const px = x1 + (x2 - x1) * f;
          const pz = z1 + (z2 - z1) * f;
          const pyTop = baseY1 + (baseY2 - baseY1) * f - 1.2;
          const pyBot = Math.max(-1.0, getLandElevation(px, pz)) - 0.5;
          if (!isWater(px, pz)) addColumn(px, pz, pyTop, pyBot, 1.05);
        }
      }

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
  if (pierPos.length > 0) {
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.Float32BufferAttribute(pierPos, 3));
    pg.computeVertexNormals();
    const pm = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ color: 0xaba79f, roughness: 0.92, side: THREE.DoubleSide }));
    pm.castShadow = true;
    pm.receiveShadow = true;
    pm.name = 'RailViaductPiers';
    group.add(pm);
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
