import * as THREE from 'three';
import { WATER_LEVEL } from './config.js';
import {
  BRIDGE_DECK_Y,
  BRIDGE_MAIN_HALF_LEN,
  worldToBridgeLocalXZ,
} from './landmarks/harbour_bridge.js';

export { worldToBridgeLocalXZ };

// Shared road+rail approach spans in bridge-local Z (rail shares the unified box viaduct with the road)
export const SHARED_NORTH_MIN_LZ = -626.0;
export const SHARED_SOUTH_MAX_LZ = 836.0;

// Exact mapped north heavy rail centerline from lz = -316 through Milsons Point to North Sydney
const NORTH_RAIL_SPINE = [
  [-39.1, -1063.9], // exact bridgeLocalToWorld(-17.9, -316)
  [-28.0, -1086.0],
  [-13.8, -1126.6],
  [-7.5, -1159.0],
  [-0.9, -1195.3],
  [1.3, -1234.1],
  [-0.1, -1272.7],
  [-5.0, -1310.1],
  [-11.8, -1332.7],
  [-22.7, -1367.9],
  [-37.1, -1401.3],
  [-50.6, -1432.5],
  [-70.2, -1489.8],
  [-86.2, -1542.4],
  [-93.4, -1575.5],
  [-106.5, -1630.4],
  [-133.5, -1696.6],
];

const buildArcLengths = (pts) => {
  const s = [0];
  for (let i = 1; i < pts.length; i++) {
    s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  return s;
};
const NORTH_RAIL_S = buildArcLengths(NORTH_RAIL_SPINE);

function projectAlongSpine(x, z, spine, sArr) {
  let bestD2 = Infinity;
  let bestS = 0;
  for (let i = 0; i < spine.length - 1; i++) {
    const [ax, az] = spine[i];
    const [bx, bz] = spine[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    const px = ax + dx * t;
    const pz = az + dz * t;
    const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (d2 < bestD2) {
      bestD2 = d2;
      bestS = sArr[i] + Math.sqrt(l2) * t;
    }
  }
  return bestS;
}

/**
 * Shared elevation helper for the Harbour Bridge heavy rail corridor approach viaducts:
 * connects smoothly from BRIDGE_DECK_Y + 0.35 (53.20 m) at |lz| = 316 down to North Sydney
 * (north, ~1 in 36 grade) and the Wynyard tunnel portal (south, ~1 in 37 grade).
 * No segment exceeds 1 in 25 (0.04).
 */
export function bridgeRailElevationAt(x, z, getLandElevation) {
  const { lx, lz } = worldToBridgeLocalXZ(x, z);
  const deckRailY = BRIDGE_DECK_Y + 0.35;
  if (Math.abs(lx) < 55 && Math.abs(lz) <= BRIDGE_MAIN_HALF_LEN) {
    return deckRailY;
  }
  const ground = getLandElevation(x, z);
  if (lz < -BRIDGE_MAIN_HALF_LEN) {
    // Smooth monotonic descent along the mapped north rail curve:
    // s = 0 (lz=-316, y=53.20) -> s = 515 (North Sydney crest, y=43.60, grade = -0.0186, 1 in 53.6)
    // Beyond s = 515, ease gently down to 39.20 at s=680 (grade = -0.0267, 1 in 37.5).
    const s = projectAlongSpine(x, z, NORTH_RAIL_SPINE, NORTH_RAIL_S);
    if (s <= 515) {
      return deckRailY - (deckRailY - 43.6) * (s / 515);
    }
    const extra = Math.min(1, (s - 515) / 165);
    return 43.6 - 4.4 * extra;
  }
  if (lz > BRIDGE_MAIN_HALF_LEN && z < -25 && x > -610) {
    // Smooth monotonic descent along the southern shared approach viaduct:
    // lz = 316 (y=53.20) -> lz = 845 (y=38.85, grade = -0.0271, 1 in 36.9)
    const t = THREE.MathUtils.clamp((lz - BRIDGE_MAIN_HALF_LEN) / (845.0 - BRIDGE_MAIN_HALF_LEN), 0, 1);
    const y = THREE.MathUtils.lerp(deckRailY, 38.85, t);
    return Math.max(y, ground + 0.42);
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

  const clipOutsideMainBridge = (pts) => {
    const out = [];
    for (let j = 0; j < pts.length - 1; j++) {
      const [x1, z1] = pts[j];
      const [x2, z2] = pts[j + 1];
      const l1 = worldToBridgeLocalXZ(x1, z1);
      const l2 = worldToBridgeLocalXZ(x2, z2);
      const in1 = Math.abs(l1.lz) < BRIDGE_MAIN_HALF_LEN && Math.abs(l1.lx) < 35;
      const in2 = Math.abs(l2.lz) < BRIDGE_MAIN_HALF_LEN && Math.abs(l2.lx) < 35;
      if (in1 && in2) continue;
      if (!in1 && !in2 && ((l1.lz > BRIDGE_MAIN_HALF_LEN && l2.lz < -BRIDGE_MAIN_HALF_LEN) || (l1.lz < -BRIDGE_MAIN_HALF_LEN && l2.lz > BRIDGE_MAIN_HALF_LEN))) {
        // Split spanning segment cleanly into north and south outer pieces ending at ±BRIDGE_MAIN_HALF_LEN
        const fN = (-BRIDGE_MAIN_HALF_LEN - l1.lz) / (l2.lz - l1.lz);
        const fS = (BRIDGE_MAIN_HALF_LEN - l1.lz) / (l2.lz - l1.lz);
        if (l1.lz < l2.lz) {
          out.push([[x1, z1], [x1 + (x2 - x1) * fN, z1 + (z2 - z1) * fN]]);
          out.push([[x1 + (x2 - x1) * fS, z1 + (z2 - z1) * fS], [x2, z2]]);
        } else {
          out.push([[x1, z1], [x1 + (x2 - x1) * fS, z1 + (z2 - z1) * fS]]);
          out.push([[x1 + (x2 - x1) * fN, z1 + (z2 - z1) * fN], [x2, z2]]);
        }
        continue;
      }
      if (in1 !== in2) {
        const edgeLz = in1 ? (l2.lz < 0 ? -BRIDGE_MAIN_HALF_LEN : BRIDGE_MAIN_HALF_LEN) : (l1.lz < 0 ? -BRIDGE_MAIN_HALF_LEN : BRIDGE_MAIN_HALF_LEN);
        const f = Math.max(0, Math.min(1, (edgeLz - l1.lz) / ((l2.lz - l1.lz) || 1)));
        const ex = x1 + (x2 - x1) * f;
        const ez = z1 + (z2 - z1) * f;
        if (in1) out.push([[ex, ez], [x2, z2]]);
        else out.push([[x1, z1], [ex, ez]]);
        continue;
      }
      out.push([[x1, z1], [x2, z2]]);
    }
    return out;
  };

  for (let i = 0; i < railSegs.length; i++) {
    const rl = railSegs[i];
    if (!rl.p || rl.p.length < 2) continue;
    const isLight = rl.r === 'light_rail';
    // Skip Circular Quay station viaduct (handled precisely by circular_quay.js)
    const isCQStation = !isLight && rl.p.some(([x, z]) => x > -340 && x < 20 && z > 205 && z < 265);
    if (isCQStation) continue;
    if (!isLight && rl.p.every(([x, z]) => x < -560 && x > -580 && z > -43 && z < -30)) continue; // past the Wynyard portal

    // Identify segments in the Harbour Bridge corridor so approaches connect seamlessly
    const isBridgeCorridor = !isLight && rl.p.some(([x, z]) => {
      const { lx, lz } = worldToBridgeLocalXZ(x, z);
      return lx > -395 && lx < 45 && lz > -860 && lz < 860;
    });

    const segs = isLight ? rl.p.slice(0, -1).map((p, j) => [p, rl.p[j + 1]]) : clipOutsideMainBridge(rl.p);

    for (let j = 0; j < segs.length; j++) {
      const [[x1, z1], [x2, z2]] = segs[j];
      const mx = (x1 + x2) * 0.5;
      const mz = (z1 + z2) * 0.5;

      if (!isLight && !isBridgeCorridor && (isWater(x1, z1) || isWater(x2, z2))) continue;

      const localMid = worldToBridgeLocalXZ(mx, mz);
      const onSharedViaduct = !isLight && isBridgeCorridor && (
        (localMid.lz >= SHARED_NORTH_MIN_LZ && localMid.lz <= -BRIDGE_MAIN_HALF_LEN) ||
        (localMid.lz >= BRIDGE_MAIN_HALF_LEN && localMid.lz <= SHARED_SOUTH_MAX_LZ)
      );

      const baseY1 = isBridgeCorridor
        ? bridgeRailElevationAt(x1, z1, getLandElevation)
        : (rl.b ? Math.max(getLandElevation(x1, z1) + 9.0, WATER_LEVEL + 12.0) : getLandElevation(x1, z1) + 0.42);
      const baseY2 = isBridgeCorridor
        ? bridgeRailElevationAt(x2, z2, getLandElevation)
        : (rl.b ? Math.max(getLandElevation(x2, z2) + 9.0, WATER_LEVEL + 12.0) : getLandElevation(x2, z2) + 0.42);

      // Subdivide long segments in the bridge corridor so ballast & rails hug the curved viaduct grade
      const segLen = Math.hypot(x2 - x1, z2 - z1);
      const subN = isBridgeCorridor ? Math.max(1, Math.ceil(segLen / 18)) : 1;

      for (let s = 0; s < subN; s++) {
        const f0 = s / subN;
        const f1 = (s + 1) / subN;
        const sx1 = x1 + (x2 - x1) * f0;
        const sz1 = z1 + (z2 - z1) * f0;
        const sx2 = x1 + (x2 - x1) * f1;
        const sz2 = z1 + (z2 - z1) * f1;
        const sy1 = isBridgeCorridor ? bridgeRailElevationAt(sx1, sz1, getLandElevation) : baseY1 + (baseY2 - baseY1) * f0;
        const sy2 = isBridgeCorridor ? bridgeRailElevationAt(sx2, sz2, getLandElevation) : baseY1 + (baseY2 - baseY1) * f1;

        const isElevated = !onSharedViaduct && (rl.b || (isBridgeCorridor && Math.max(sy1 - getLandElevation(sx1, sz1), sy2 - getLandElevation(sx2, sz2)) > 2.2));
        // Thin crisp ballast on the shared viaduct deck; full box girder when rail diverges north of Milsons Point
        pushStrip(ballastPos, sx1, sy1, sz1, sx2, sy2, sz2, isLight ? 1.55 : 2.15, onSharedViaduct ? 0.28 : (isElevated ? 1.5 : 0.14));

        // Pair of steel running rails (1.435 m standard gauge)
        const dx = sx2 - sx1, dz = sz2 - sz1, len = Math.hypot(dx, dz) || 1;
        const nx = -dz / len, nz = dx / len;
        for (const off of [-0.72, 0.72]) {
          pushStrip(
            railPos,
            sx1 + nx * off, sy1 + 0.08, sz1 + nz * off,
            sx2 + nx * off, sy2 + 0.08, sz2 + nz * off,
            0.11, 0.04
          );
        }
      }

      // Standalone piers ONLY outside the shared road+rail approach viaduct (e.g. rail diverging north toward North Sydney)
      const isElevatedOutside = !onSharedViaduct && (rl.b || (isBridgeCorridor && Math.max(baseY1 - getLandElevation(x1, z1), baseY2 - getLandElevation(x2, z2)) > 2.2));
      if (isElevatedOutside && !isLight && !isWater(mx, mz)) {
        const steps = Math.max(1, Math.floor(segLen / 46));
        for (let k = 0; k < steps; k++) {
          const f = (k + 0.5) / steps;
          const px = x1 + (x2 - x1) * f;
          const pz = z1 + (z2 - z1) * f;
          const pyTop = (isBridgeCorridor ? bridgeRailElevationAt(px, pz, getLandElevation) : baseY1 + (baseY2 - baseY1) * f) - 1.3;
          const pyBot = Math.max(-1.0, getLandElevation(px, pz)) - 0.5;
          if (!isWater(px, pz)) addColumn(px, pz, pyTop, pyBot, 1.15);
        }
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
