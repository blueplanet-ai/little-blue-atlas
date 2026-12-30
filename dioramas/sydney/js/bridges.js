import * as THREE from 'three';
import { getRoadWidth, WATER_LEVEL } from './config.js';
import { mergeStatic } from './batch.js';
import {
  BRIDGE_DECK_Y,
  BRIDGE_MAIN_HALF_LEN,
  bridgeLocalToWorld,
  worldToBridgeLocalXZ,
} from './landmarks/harbour_bridge.js';
import { SHARED_NORTH_MIN_LZ, SHARED_SOUTH_MAX_LZ } from './rail.js';

// Mapped north Bradfield Highway road centerline (from lz=-316 through Milsons Point to Warringah Freeway)
const NORTH_ROAD_SPINE = [
  [-24.2, -1060.0], // lz ≈ -316
  [-4.4, -1123.2],
  [7.1, -1174.7],
  [11.5, -1223.8],
  [10.5, -1266.6],
  [11.2, -1301.9],
  [2.5, -1346.9],
  [-10.6, -1395.0],
  [-18.8, -1424.2],
  [-27.8, -1454.0],
  [-48.0, -1521.8],
  [-53.0, -1535.5], // Warringah Freeway join
];

// Cahill Northbound/Southbound offshoot north of Warringah Fwy split
const CAHILL_NORTH_JOIN = [
  [-14.6, -1456.1],
  [-55.0, -1629.8],
];

const buildArcLengths = (pts) => {
  const s = [0];
  for (let i = 1; i < pts.length; i++) {
    s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  return s;
};
const NORTH_ROAD_S = buildArcLengths(NORTH_ROAD_SPINE);
const NORTH_TOTAL_S = NORTH_ROAD_S[NORTH_ROAD_S.length - 1]; // ~502 m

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
 * Exact elevation of the Harbour Bridge main deck and unified northern/southern approach viaducts.
 * - Main span (|lz| <= 316): BRIDGE_DECK_Y (52.85 m)
 * - North approach (lz < -316): smooth monotonic descent along the mapped curve to Warringah Fwy (~39.6 m, ~1 in 38)
 * - South approach (lz > 316): smooth monotonic descent to Bradfield/Western Distributor join (~38.6 m, ~1 in 37)
 */
export function bridgeApproachHeight(x, z, getLandElevation) {
  const { lx, lz } = worldToBridgeLocalXZ(x, z);
  if (Math.abs(lx) < 55 && Math.abs(lz) <= BRIDGE_MAIN_HALF_LEN) {
    return BRIDGE_DECK_Y;
  }
  const ground = getLandElevation(x, z);
  if (lz < -BRIDGE_MAIN_HALF_LEN) {
    const s = projectAlongSpine(x, z, NORTH_ROAD_SPINE, NORTH_ROAD_S);
    // For Cahill Expressway continuation further north than Warringah Fwy (-1535), blend down to ground
    if (z < -1530) {
      const f = THREE.MathUtils.clamp((-1530 - z) / 100, 0, 1);
      return THREE.MathUtils.lerp(39.6, ground + 0.12, f);
    }
    const t = THREE.MathUtils.clamp(s / NORTH_TOTAL_S, 0, 1);
    const yEnd = Math.max(39.2, getLandElevation(-53.0, -1535.5) + 0.12);
    const y = THREE.MathUtils.lerp(BRIDGE_DECK_Y, yEnd, t);
    return Math.max(y, ground + 0.18);
  }
  if (lz > BRIDGE_MAIN_HALF_LEN) {
    const southEndZ = 845.5;
    const t = THREE.MathUtils.clamp((lz - BRIDGE_MAIN_HALF_LEN) / (southEndZ - BRIDGE_MAIN_HALF_LEN), 0, 1);
    const yEnd = Math.max(38.2, getLandElevation(-551.6, -21.7) + 0.12);
    const y = THREE.MathUtils.lerp(BRIDGE_DECK_Y, yEnd, t);
    return Math.max(y, ground + 0.18);
  }
  return Math.max(ground + 0.18, WATER_LEVEL + 0.5);
}

/**
 * Sample a polyline smoothly so curved bridge decks and lane lines follow every bend cleanly.
 */
function sampleSmoothPolyline(pts, step = 18) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, z1] = pts[i];
    const [x2, z2] = pts[i + 1];
    const len = Math.hypot(x2 - x1, z2 - z1);
    const n = Math.max(1, Math.ceil(len / step));
    for (let k = 0; k < n; k++) {
      const f = k / n;
      out.push([x1 + (x2 - x1) * f, z1 + (z2 - z1) * f]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/**
 * Build a ribbon mesh between explicit left (west) and right (east) edge polylines.
 * Each entry in leftPts/rightPts is [x, y, z].
 */
function pushQuadStrip(arr, leftPts, rightPts, topOnly = false, depthFn = () => 3.0) {
  const n = Math.min(leftPts.length, rightPts.length);
  for (let i = 0; i < n - 1; i++) {
    const aL = leftPts[i];
    const aR = rightPts[i];
    const bL = leftPts[i + 1];
    const bR = rightPts[i + 1];
    // Top face (winding up +Y)
    arr.push(...aL, ...bL, ...bR, ...aL, ...bR, ...aR);
    if (!topOnly) {
      const da = depthFn(i);
      const db = depthFn(i + 1);
      // Side L
      arr.push(
        aL[0], aL[1], aL[2], aL[0], aL[1] - da, aL[2], bL[0], bL[1] - db, bL[2],
        aL[0], aL[1], aL[2], bL[0], bL[1] - db, bL[2], bL[0], bL[1], bL[2],
        // Side R
        bR[0], bR[1], bR[2], bR[0], bR[1] - db, bR[2], aR[0], aR[1] - da, aR[2],
        bR[0], bR[1], bR[2], aR[0], aR[1] - da, aR[2], aR[0], aR[1], aR[2],
        // Underside
        aR[0], aR[1] - da, aR[2], bR[0], bR[1] - db, bR[2], bL[0], bL[1] - db, bL[2],
        aR[0], aR[1] - da, aR[2], bL[0], bL[1] - db, bL[2], aL[0], aL[1] - da, aL[2]
      );
    }
  }
}

function pushBoxSeg(arr, x1, y1, z1, x2, y2, z2, halfW, thick) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  if (len < 0.35) return;
  const nx = -dz / len;
  const nz = dx / len;
  const aL = [x1 + nx * halfW, y1, z1 + nz * halfW];
  const aR = [x1 - nx * halfW, y1, z1 - nz * halfW];
  const bL = [x2 + nx * halfW, y2, z2 + nz * halfW];
  const bR = [x2 - nx * halfW, y2, z2 - nz * halfW];
  arr.push(...aL, ...bL, ...bR, ...aL, ...bR, ...aR);
  arr.push(
    aL[0], aL[1], aL[2], aL[0], aL[1] - thick, aL[2], bL[0], bL[1] - thick, bL[2],
    aL[0], aL[1], aL[2], bL[0], bL[1] - thick, bL[2], bL[0], bL[1], bL[2],
    bR[0], bR[1], bR[2], bR[0], bR[1] - thick, bR[2], aR[0], aR[1] - thick, aR[2],
    bR[0], bR[1], bR[2], aR[0], aR[1] - thick, aR[2], aR[0], aR[1], aR[2],
    aR[0], aR[1] - thick, aR[2], bR[0], bR[1] - thick, bR[2], bL[0], bL[1] - thick, bL[2],
    aR[0], aR[1] - thick, aR[2], bL[0], bL[1] - thick, bL[2], aL[0], aL[1] - thick, aL[2]
  );
}

/**
 * Linear interpolation of a 2D point along a polyline parameter u in [0, 1].
 */
function evalPolyline2D(pts, u) {
  const s = buildArcLengths(pts);
  const target = u * s[s.length - 1];
  for (let i = 0; i < pts.length - 1; i++) {
    if (target <= s[i + 1] || i === pts.length - 2) {
      const seg = (s[i + 1] - s[i]) || 1;
      const f = Math.max(0, Math.min(1, (target - s[i]) / seg));
      return [
        pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f,
        pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f,
      ];
    }
  }
  return pts[pts.length - 1];
}

/**
 * Exported continuous Harbour Bridge carriageway paths (left-hand traffic!) running all the way
 * from the southern Bradfield/Cahill joins across the main span to Warringah Freeway & Cahill North.
 */
export function getHarbourBridgeTrafficPaths(getLandElevation) {
  const makePath = (pts2d, yFn = (x, z) => bridgeApproachHeight(x, z, getLandElevation)) => {
    const smooth = sampleSmoothPolyline(pts2d, 22);
    return smooth.map(([x, z]) => [x, yFn(x, z), z]);
  };

  // Main deck join points in world XZ at lz = -316 (north) and lz = +316 (south)
  const lanePts = (laneLx, northTail, southTail) => {
    const nEnd = bridgeLocalToWorld(laneLx, 0, -BRIDGE_MAIN_HALF_LEN);
    const sEnd = bridgeLocalToWorld(laneLx, 0, BRIDGE_MAIN_HALF_LEN);
    return [...southTail, [sEnd.x, sEnd.z], [nEnd.x, nEnd.z], ...northTail];
  };

  // Offset helper for curving north/south approaches, optionally tapering to 0 at mapped junction nodes
  const offsetCurve = (pts, off, taperStart = false, taperEnd = false) => pts.map(([x, z], idx) => {
    const a = pts[Math.max(0, idx - 1)];
    const b = pts[Math.min(pts.length - 1, idx + 1)];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const len = Math.hypot(dx, dz) || 1;
    let factor = 1.0;
    if (taperStart && idx < 2) factor = Math.min(factor, idx / 2);
    if (taperEnd && idx >= pts.length - 2) factor = Math.min(factor, (pts.length - 1 - idx) / 2);
    // Perpendicular pointing right/east when heading north (tz < 0): (-tz, +tx)
    return [x + (-dz / len) * off * factor, z + (dx / len) * off * factor];
  });

  const nbTail = [
    [-55.8, -1096.0], // replaced below with exact curve
  ];
  void nbTail;

  // Northbound mapped spine from lz=-316 to Warringah Fwy (-60.7, -1533.7)
  const northNBBase = [
    [-4.4, -1123.2],
    [7.1, -1174.7],
    [11.5, -1223.8],
    [10.5, -1266.6],
    [6.9, -1301.4],
    [-1.4, -1346.2],
    [-6.8, -1367.5],
    [-18.2, -1408.5],
    [-23.0, -1423.4],
    [-32.7, -1453.1],
    [-54.6, -1520.4],
    [-60.7, -1533.7],
  ];
  // Southbound mapped spine from Warringah Fwy (-45.2, -1537.4) to lz=-316 (reversed order for NB helper, then reversed)
  const northSBBase = [
    [-45.2, -1537.4],
    [-41.4, -1523.2],
    [-22.8, -1454.8],
    [-14.5, -1425.0],
    [6.3, -1347.6],
    [15.5, -1302.4],
    [19.3, -1267.0],
    [20.0, -1220.7],
    [14.2, -1165.8],
    [3.9, -1118.2],
  ];
  // Southbound Cahill Express lane (easternmost 2 lanes)
  const northCahillSB = [
    [-55.0, -1629.8],
    [-14.6, -1456.1],
    [-7.4, -1426.5],
    [14.2, -1349.4],
    [22.6, -1303.6],
    [23.5, -1220.0],
    [17.5, -1160.0],
    [7.5, -1110.0],
  ];

  // South approach NB / SB tails
  const southNBTail = [
    [-561.0, -24.8],
    [-535.8, -77.4],
    [-484.4, -176.9],
    [-442.1, -258.1],
  ];
  const southSBTail = [
    [-434.5, -254.0],
    [-476.3, -173.6],
    [-527.6, -74.0],
    [-551.6, -21.7],
  ];
  const southCahillSBTail = [
    [-427.0, -250.0],
    [-467.9, -170.1],
    [-519.6, -69.7],
    [-542.3, -17.8],
  ];

  // Four NB west lanes (lx = -12.0, -8.2, -4.4, -0.6): south -> north
  const nbOffsets = [-5.7, -1.9, 1.9, 5.7];
  const sbOffsets = [-3.8, 0.0, 3.8];

  const paths = [];
  [-12.0, -8.2, -4.4, -0.6].forEach((lx, i) => {
    const off = nbOffsets[i];
    const pts = lanePts(
      lx,
      offsetCurve(northNBBase, off, false, true),
      offsetCurve(southNBTail, off, true, false)
    );
    paths.push({ dir: 'nb', laneIdx: i, pts: makePath(pts) });
  });

  // Three SB Bradfield lanes (lx = 3.2, 7.0, 10.8): north -> south
  [3.2, 7.0, 10.8].forEach((lx, i) => {
    const off = sbOffsets[i];
    const nStart = bridgeLocalToWorld(lx, 0, -BRIDGE_MAIN_HALF_LEN);
    const sStart = bridgeLocalToWorld(lx, 0, BRIDGE_MAIN_HALF_LEN);
    const pts = [
      ...offsetCurve(northSBBase, -off, true, false),
      [nStart.x, nStart.z],
      [sStart.x, sStart.z],
      ...offsetCurve(southSBTail, -off, false, true),
    ];
    paths.push({ dir: 'sb', laneIdx: 4 + i, pts: makePath(pts) });
  });

  // Easternmost SB lane (lx = 14.6): Cahill Expressway north -> south
  {
    const nStart = bridgeLocalToWorld(14.6, 0, -BRIDGE_MAIN_HALF_LEN);
    const sStart = bridgeLocalToWorld(14.6, 0, BRIDGE_MAIN_HALF_LEN);
    const pts = [
      ...northCahillSB,
      [nStart.x, nStart.z],
      [sStart.x, sStart.z],
      ...southCahillSBTail,
    ];
    paths.push({ dir: 'sb', laneIdx: 7, pts: makePath(pts) });
  }

  return paths;
}

/**
 * Clip a road polyline against the Harbour Bridge main steel deck box (|lz| < 316, |lx| < 38)
 * WITHOUT discarding segments outside the bridge deck.
 */
function clipPolylineOutsideMainBridge(pts) {
  const segs = [];
  for (let j = 0; j < pts.length - 1; j++) {
    const [x1, z1] = pts[j];
    const [x2, z2] = pts[j + 1];
    const l1 = worldToBridgeLocalXZ(x1, z1);
    const l2 = worldToBridgeLocalXZ(x2, z2);
    const in1 = Math.abs(l1.lz) < BRIDGE_MAIN_HALF_LEN && Math.abs(l1.lx) < 38;
    const in2 = Math.abs(l2.lz) < BRIDGE_MAIN_HALF_LEN && Math.abs(l2.lx) < 38;
    if (in1 && in2) continue;
    if (!in1 && !in2 && ((l1.lz > BRIDGE_MAIN_HALF_LEN && l2.lz < -BRIDGE_MAIN_HALF_LEN) || (l1.lz < -BRIDGE_MAIN_HALF_LEN && l2.lz > BRIDGE_MAIN_HALF_LEN))) {
      // Split long spanning segment at both bridge portal ends
      const fN = (-BRIDGE_MAIN_HALF_LEN - l1.lz) / (l2.lz - l1.lz);
      const fS = (BRIDGE_MAIN_HALF_LEN - l1.lz) / (l2.lz - l1.lz);
      const pN = [x1 + (x2 - x1) * fN, z1 + (z2 - z1) * fN];
      const pS = [x1 + (x2 - x1) * fS, z1 + (z2 - z1) * fS];
      if (l1.lz < l2.lz) {
        segs.push([[x1, z1], pN], [pS, [x2, z2]]);
      } else {
        segs.push([[x1, z1], pS], [pN, [x2, z2]]);
      }
      continue;
    }
    if (in1 !== in2) {
      const edgeLz = in1
        ? (l2.lz < 0 ? -BRIDGE_MAIN_HALF_LEN : BRIDGE_MAIN_HALF_LEN)
        : (l1.lz < 0 ? -BRIDGE_MAIN_HALF_LEN : BRIDGE_MAIN_HALF_LEN);
      const f = Math.max(0, Math.min(1, (edgeLz - l1.lz) / ((l2.lz - l1.lz) || 1)));
      const edgePt = [x1 + (x2 - x1) * f, z1 + (z2 - z1) * f];
      if (in1) segs.push([edgePt, [x2, z2]]);
      else segs.push([[x1, z1], edgePt]);
      continue;
    }
    segs.push([[x1, z1], [x2, z2]]);
  }
  return segs;
}

/**
 * Sydney Harbour piers/wharves (Walsh Bay timber finger wharves on hardwood piles,
 * concrete wharf aprons at Circular Quay & Darling Harbour), the unified Harbour Bridge
 * road+rail approach viaducts (north & south), and non-landmark road bridges (Pyrmont Bridge, ramps).
 */
export function buildBridgesAndPiers(roadsData, getLandElevation, isWater) {
  const group = new THREE.Group();
  group.name = 'SydneyBridgesAndPiers';

  const piers = roadsData?.piers || [];
  const timberDeckMat = new THREE.MeshStandardMaterial({ color: 0x8b6848, roughness: 0.88, metalness: 0.04 });
  const pileMat = new THREE.MeshStandardMaterial({ color: 0x3f3023, roughness: 0.94, metalness: 0.05 });
  const concreteDeckMat = new THREE.MeshStandardMaterial({ color: 0xbcb7ad, roughness: 0.85, metalness: 0.04 });

  const timberGroup = new THREE.Group();
  const concreteGroup = new THREE.Group();
  const pileTransforms = [];
  const dummy = new THREE.Object3D();

  for (let i = 0; i < piers.length; i++) {
    const pier = piers[i];
    const pts = pier.p;
    if (!pts || pts.length < 3) continue;
    const pcx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const pcz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    // Skip mapped concrete piers overlapping Circular Quay Wharves 2-6 canopies built in circular_quay.js
    if (pcx >= -256 && pcx <= -28 && pcz >= 115 && pcz <= 205) continue;
    const isTimber = pier.k === 'timber';
    const deckY = isTimber ? WATER_LEVEL + 2.3 : WATER_LEVEL + 2.1;
    const thickness = isTimber ? 0.65 : 1.05;

    const shape = new THREE.Shape();
    shape.moveTo(pts[0][0], -pts[0][1]);
    for (let j = 1; j < pts.length; j++) shape.lineTo(pts[j][0], -pts[j][1]);
    shape.closePath();

    let geo;
    try {
      geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, deckY - thickness, 0);
    } catch {
      continue;
    }
    const mesh = new THREE.Mesh(geo, isTimber ? timberDeckMat : concreteDeckMat);
    mesh.name = isTimber ? 'TimberWharves' : 'ConcreteWharves';
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    if (isTimber) timberGroup.add(mesh);
    else concreteGroup.add(mesh);

    if (pileTransforms.length < 900) {
      for (let j = 0; j < pts.length; j += Math.max(1, Math.floor(pts.length / 8))) {
        const [px, pz] = pts[j];
        if (!isWater(px, pz)) continue;
        dummy.position.set(px, WATER_LEVEL - 0.8, pz);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        pileTransforms.push(dummy.matrix.clone());
      }
    }
  }

  mergeStatic(timberGroup);
  mergeStatic(concreteGroup);
  group.add(timberGroup, concreteGroup);

  if (pileTransforms.length > 0) {
    const pileGeo = new THREE.CylinderGeometry(0.32, 0.36, 4.8, 5);
    const pileInst = new THREE.InstancedMesh(pileGeo, pileMat, pileTransforms.length);
    for (let i = 0; i < pileTransforms.length; i++) pileInst.setMatrixAt(i, pileTransforms[i]);
    pileInst.instanceMatrix.needsUpdate = true;
    pileInst.name = 'PierPiles';
    group.add(pileInst);
  }

  // --- UNIFIED HARBOUR BRIDGE SHARED ROAD+RAIL APPROACH VIADUCTS ---
  const viaductBodyPos = [];
  const viaductAsphaltPos = [];
  const viaductWallPos = [];
  const viaductStripePos = [];
  const pierBentPos = [];

  const addPierBent = (leftPt, rightPt, yTop, minStep = 2.5) => {
    const dx = rightPt[0] - leftPt[0];
    const dz = rightPt[1] - leftPt[1];
    const width = Math.hypot(dx, dz);
    if (width < 4) return;
    // Crosshead cap beam spanning full viaduct width
    pushBoxSeg(viaductWallPos, leftPt[0], yTop - 1.6, leftPt[1], rightPt[0], yTop - 1.6, rightPt[1], 1.45, 2.1);
    const cols = width > 34 ? [0.10, 0.50, 0.90] : [0.16, 0.84];
    for (const f of cols) {
      const cx = leftPt[0] + dx * f;
      const cz = leftPt[1] + dz * f;
      const gy = Math.max(-1.5, getLandElevation(cx, cz)) - 0.8;
      const h = yTop - 3.2 - gy;
      if (h < minStep) continue;
      pierBentPos.push([cx, gy + h * 0.5, cz, h, Math.atan2(dx, dz)]);
    }
  };

  // 1) North shared road+rail viaduct (lz = -316 out to -626, where rail curves west toward North Sydney)
  // Exact edge polylines matching Harbour Bridge main deck join (rail west -22.5 -> Cahill east +22.5)
  const nWestStart = bridgeLocalToWorld(-22.5, 0, -BRIDGE_MAIN_HALF_LEN);
  const nRoadWStart = bridgeLocalToWorld(-14.2, 0, -BRIDGE_MAIN_HALF_LEN);
  const nMidStart = bridgeLocalToWorld(1.3, 0, -BRIDGE_MAIN_HALF_LEN);
  const nEastStart = bridgeLocalToWorld(21.2, 0, -BRIDGE_MAIN_HALF_LEN);

  const northWestEdge = [
    [nWestStart.x, nWestStart.z],
    [-33.5, -1088.0],
    [-19.2, -1128.0],
    [-13.0, -1159.0],
    [-6.6, -1196.0],
    [-4.2, -1234.0],
    [-5.8, -1273.0],
    [-10.4, -1309.0],
    [-15.8, -1334.0],
    [-26.2, -1370.0],
    [-36.2, -1398.0], // lz ≈ -626
  ];
  const northRailDivider = [
    [nRoadWStart.x, nRoadWStart.z],
    [-20.5, -1092.0],
    [-12.2, -1125.0],
    [-6.0, -1156.0],
    [0.5, -1193.0],
    [3.8, -1231.0],
    [2.6, -1269.0],
    [-1.4, -1304.0],
    [-7.8, -1346.0],
    [-21.8, -1399.0],
  ];
  const northCentreLine = [
    [nMidStart.x, nMidStart.z],
    [-7.5, -1104.0],
    [0.0, -1123.0],
    [6.5, -1170.0],
    [13.5, -1222.0],
    [14.2, -1267.0],
    [11.2, -1302.0],
    [2.5, -1347.0],
    [-13.2, -1404.0],
  ];
  const northEastEdge = [
    [nEastStart.x, nEastStart.z],
    [1.8, -1077.4],
    [11.2, -1118.0],
    [21.0, -1166.0],
    [26.8, -1220.0],
    [26.5, -1267.0],
    [26.2, -1304.0],
    [18.2, -1350.0],
    [1.5, -1410.0],
  ];

  const nSamples = 18;
  const nWL = [], nDiv = [], nCtr = [], nER = [];
  const nBoxL = [], nBoxR = [];
  for (let i = 0; i <= nSamples; i++) {
    const u = i / nSamples;
    const pw = evalPolyline2D(northWestEdge, u);
    const pd = evalPolyline2D(northRailDivider, u);
    const pc = evalPolyline2D(northCentreLine, u);
    const pe = evalPolyline2D(northEastEdge, u);
    const y = bridgeApproachHeight(pc[0], pc[1], getLandElevation);
    nWL.push([pw[0], y, pw[1]]);
    nDiv.push([pd[0], y, pd[1]]);
    nCtr.push([pc[0], y, pc[1]]);
    nER.push([pe[0], y, pe[1]]);
    nBoxL.push([pw[0], y - 0.12, pw[1]]);
    nBoxR.push([pe[0], y - 0.12, pe[1]]);
    if (i > 0 && i < nSamples && i % 2 === 0) {
      addPierBent(pw, pe, y - 0.2);
    }
  }
  const nDepth = (i) => THREE.MathUtils.lerp(2.8, 1.8, i / nSamples);
  // Full shared box girder (under both rail & road!)
  pushQuadStrip(viaductBodyPos, nBoxL, nBoxR, false, nDepth);
  // Asphalt road carriageway (east of rail divider)
  pushQuadStrip(viaductAsphaltPos, nDiv.map(([x, y, z]) => [x, y + 0.05, z]), nER.map(([x, y, z]) => [x, y + 0.05, z]), true);
  // Concrete outer parapets + rail/road divider wall
  for (let i = 0; i < nSamples; i++) {
    pushBoxSeg(viaductWallPos, nWL[i][0], nWL[i][1] + 1.45, nWL[i][2], nWL[i + 1][0], nWL[i + 1][1] + 1.45, nWL[i + 1][2], 0.45, 1.65);
    pushBoxSeg(viaductWallPos, nER[i][0], nER[i][1] + 1.45, nER[i][2], nER[i + 1][0], nER[i + 1][1] + 1.45, nER[i + 1][2], 0.45, 1.65);
    pushBoxSeg(viaductWallPos, nDiv[i][0], nDiv[i][1] + 1.15, nDiv[i][2], nDiv[i + 1][0], nDiv[i + 1][1] + 1.15, nDiv[i + 1][2], 0.42, 1.30);

    // Double WHITE centre line (Australian standard, never yellow)
    const dx = nCtr[i + 1][0] - nCtr[i][0];
    const dz = nCtr[i + 1][2] - nCtr[i][2];
    const l = Math.hypot(dx, dz) || 1;
    const nx = -dz / l, nz = dx / l;
    for (const off of [-0.22, 0.22]) {
      pushBoxSeg(
        viaductStripePos,
        nCtr[i][0] + nx * off, nCtr[i][1] + 0.12, nCtr[i][2] + nz * off,
        nCtr[i + 1][0] + nx * off, nCtr[i + 1][1] + 0.12, nCtr[i + 1][2] + nz * off,
        0.09, 0.05
      );
    }
    // White dashed lane lines across NB and SB carriageways
    if (i % 2 === 0) {
      for (const frac of [0.25, 0.50, 0.75]) {
        const a0x = THREE.MathUtils.lerp(nDiv[i][0], nCtr[i][0], frac);
        const a0z = THREE.MathUtils.lerp(nDiv[i][2], nCtr[i][2], frac);
        const a1x = THREE.MathUtils.lerp(nDiv[i + 1][0], nCtr[i + 1][0], frac);
        const a1z = THREE.MathUtils.lerp(nDiv[i + 1][2], nCtr[i + 1][2], frac);
        pushBoxSeg(viaductStripePos, a0x, nCtr[i][1] + 0.12, a0z, (a0x + a1x) * 0.5, (nCtr[i][1] + nCtr[i + 1][1]) * 0.5 + 0.12, (a0z + a1z) * 0.5, 0.08, 0.04);

        const b0x = THREE.MathUtils.lerp(nCtr[i][0], nER[i][0], frac);
        const b0z = THREE.MathUtils.lerp(nCtr[i][2], nER[i][2], frac);
        const b1x = THREE.MathUtils.lerp(nCtr[i + 1][0], nER[i + 1][0], frac);
        const b1z = THREE.MathUtils.lerp(nCtr[i + 1][2], nER[i + 1][2], frac);
        pushBoxSeg(viaductStripePos, b0x, nCtr[i][1] + 0.12, b0z, (b0x + b1x) * 0.5, (nCtr[i][1] + nCtr[i + 1][1]) * 0.5 + 0.12, (b0z + b1z) * 0.5, 0.08, 0.04);
      }
    }
  }

  // 2) North road continuation beyond lz = -626 out to Warringah Freeway & Cahill North
  // ONE unified Bradfield carriageway (ZERO interior walls between NB and SB!)
  const nContWest = [
    [-21.8, -1399.0],
    [-30.0, -1425.0],
    [-39.5, -1454.5],
    [-61.5, -1521.5],
    [-67.8, -1533.0],
  ];
  const nContCtr = [
    [-13.2, -1404.0],
    [-18.8, -1424.2],
    [-27.8, -1454.0],
    [-48.0, -1521.8],
    [-53.0, -1535.5],
  ];
  const nContEast = [
    [1.5, -1410.0],
    [-8.0, -1425.5],
    [-16.5, -1455.5],
    [-34.8, -1524.0],
    [-38.5, -1538.0],
  ];
  const nContSamples = 10;
  const ncWL = [], ncCtr = [], ncER = [];
  for (let i = 0; i <= nContSamples; i++) {
    const u = i / nContSamples;
    const pw = evalPolyline2D(nContWest, u);
    const pc = evalPolyline2D(nContCtr, u);
    const pe = evalPolyline2D(nContEast, u);
    const yEndGround = getLandElevation(-53.0, -1535.5) + 0.14;
    const y = i === nContSamples ? yEndGround : bridgeApproachHeight(pc[0], pc[1], getLandElevation);
    ncWL.push([pw[0], y, pw[1]]);
    ncCtr.push([pc[0], y, pc[1]]);
    ncER.push([pe[0], y, pe[1]]);
    if (i > 0 && i < nContSamples && i % 3 === 0) {
      addPierBent(pw, pe, y - 0.15, 2.0);
    }
  }
  const ncDepth = (i) => THREE.MathUtils.lerp(1.8, 0.9, i / nContSamples);
  pushQuadStrip(viaductBodyPos, ncWL.map(([x, y, z]) => [x, y - 0.12, z]), ncER.map(([x, y, z]) => [x, y - 0.12, z]), false, ncDepth);
  pushQuadStrip(viaductAsphaltPos, ncWL.map(([x, y, z]) => [x, y + 0.05, z]), ncER.map(([x, y, z]) => [x, y + 0.05, z]), true);
  for (let i = 0; i < nContSamples; i++) {
    const pH = THREE.MathUtils.lerp(1.45, 0.55, i / nContSamples);
    // West outer parapet runs continuously to Warringah Fwy
    pushBoxSeg(viaductWallPos, ncWL[i][0], ncWL[i][1] + pH, ncWL[i][2], ncWL[i + 1][0], ncWL[i + 1][1] + pH, ncWL[i + 1][2], 0.42, pH + 0.25);
    // East outer parapet stops cleanly at the Cahill split (between u = 0.2 and 0.45) to stay clear of the branch throat
    if (i === 0 || i >= 3) {
      pushBoxSeg(viaductWallPos, ncER[i][0], ncER[i][1] + pH, ncER[i][2], ncER[i + 1][0], ncER[i + 1][1] + pH, ncER[i + 1][2], 0.42, pH + 0.25);
    }
    // Double WHITE centre line
    const dx = ncCtr[i + 1][0] - ncCtr[i][0];
    const dz = ncCtr[i + 1][2] - ncCtr[i][2];
    const l = Math.hypot(dx, dz) || 1;
    const nx = -dz / l, nz = dx / l;
    for (const off of [-0.22, 0.22]) {
      pushBoxSeg(
        viaductStripePos,
        ncCtr[i][0] + nx * off, ncCtr[i][1] + 0.12, ncCtr[i][2] + nz * off,
        ncCtr[i + 1][0] + nx * off, ncCtr[i + 1][1] + 0.12, ncCtr[i + 1][2] + nz * off,
        0.09, 0.05
      );
    }
    if (i % 2 === 0) {
      for (const frac of [0.33, 0.67]) {
        const a0x = THREE.MathUtils.lerp(ncWL[i][0], ncCtr[i][0], frac);
        const a0z = THREE.MathUtils.lerp(ncWL[i][2], ncCtr[i][2], frac);
        const a1x = THREE.MathUtils.lerp(ncWL[i + 1][0], ncCtr[i + 1][0], frac);
        const a1z = THREE.MathUtils.lerp(ncWL[i + 1][2], ncCtr[i + 1][2], frac);
        pushBoxSeg(viaductStripePos, a0x, ncCtr[i][1] + 0.12, a0z, (a0x + a1x) * 0.5, (ncCtr[i][1] + ncCtr[i + 1][1]) * 0.5 + 0.12, (a0z + a1z) * 0.5, 0.08, 0.04);

        const b0x = THREE.MathUtils.lerp(ncCtr[i][0], ncER[i][0], frac);
        const b0z = THREE.MathUtils.lerp(ncCtr[i][2], ncER[i][2], frac);
        const b1x = THREE.MathUtils.lerp(ncCtr[i + 1][0], ncER[i + 1][0], frac);
        const b1z = THREE.MathUtils.lerp(ncCtr[i + 1][2], ncER[i + 1][2], frac);
        pushBoxSeg(viaductStripePos, b0x, ncCtr[i][1] + 0.12, b0z, (b0x + b1x) * 0.5, (ncCtr[i][1] + ncCtr[i + 1][1]) * 0.5 + 0.12, (b0z + b1z) * 0.5, 0.08, 0.04);
      }
    }
  }

  // Clean Cahill North branch splitting off east (no parapet crossing Bradfield carriageway!)
  const cahillBranch = sampleSmoothPolyline([[-2.0, -1426.0], [-9.2, -1457.0], CAHILL_NORTH_JOIN[1]], 20);
  const cahillHalfW = 5.4;
  for (let i = 0; i < cahillBranch.length - 1; i++) {
    const [x1, z1] = cahillBranch[i];
    const [x2, z2] = cahillBranch[i + 1];
    const y1 = bridgeApproachHeight(x1, z1, getLandElevation);
    const y2 = i === cahillBranch.length - 2
      ? getLandElevation(x2, z2) + 0.14
      : bridgeApproachHeight(x2, z2, getLandElevation);
    pushBoxSeg(viaductAsphaltPos, x1, y1 + 0.05, z1, x2, y2 + 0.05, z2, cahillHalfW, 0.15);
    pushBoxSeg(viaductBodyPos, x1, y1 - 0.10, z1, x2, y2 - 0.10, z2, cahillHalfW + 0.65, THREE.MathUtils.lerp(1.6, 0.8, i / cahillBranch.length));
    const dx = x2 - x1, dz = z2 - z1, l = Math.hypot(dx, dz) || 1;
    const nx = -dz / l, nz = dx / l;
    const pH = THREE.MathUtils.lerp(1.25, 0.55, i / cahillBranch.length);
    // East outer parapet runs entire branch; west parapet starts only after clearing Bradfield east edge (i >= 2)
    pushBoxSeg(viaductWallPos, x1 + nx * (cahillHalfW + 0.38), y1 + pH, z1 + nz * (cahillHalfW + 0.38), x2 + nx * (cahillHalfW + 0.38), y2 + pH, z2 + nz * (cahillHalfW + 0.38), 0.38, pH + 0.25);
    if (i >= 2) {
      pushBoxSeg(viaductWallPos, x1 - nx * (cahillHalfW + 0.38), y1 + pH, z1 - nz * (cahillHalfW + 0.38), x2 - nx * (cahillHalfW + 0.38), y2 + pH, z2 - nz * (cahillHalfW + 0.38), 0.38, pH + 0.25);
    }
    if (i % 2 === 0) {
      pushBoxSeg(viaductStripePos, x1, y1 + 0.12, z1, (x1 + x2) * 0.5, (y1 + y2) * 0.5 + 0.12, (z1 + z2) * 0.5, 0.08, 0.04);
    }
    if (i > 0 && i % 3 === 0) {
      addPierBent([x1 + nx * cahillHalfW, z1 + nz * cahillHalfW], [x1 - nx * cahillHalfW, z1 - nz * cahillHalfW], y1 - 0.15, 2.0);
    }
  }

  // 3) South shared road+rail approach viaduct (lz = +316 out to +845 at Dawes Point / Wynyard / Western Distributor)
  const sWestStart = bridgeLocalToWorld(-22.5, 0, BRIDGE_MAIN_HALF_LEN);
  const sRoadWStart = bridgeLocalToWorld(-14.2, 0, BRIDGE_MAIN_HALF_LEN);
  const sMidStart = bridgeLocalToWorld(1.3, 0, BRIDGE_MAIN_HALF_LEN);
  const sEastStart = bridgeLocalToWorld(21.2, 0, BRIDGE_MAIN_HALF_LEN);

  const southWestEdge = [
    [sWestStart.x, sWestStart.z],
    [-496.2, -191.0],
    [-563.0, -65.0],
    [-573.8, -44.0], // Wynyard rail portal edge
  ];
  const southRailDivider = [
    [sRoadWStart.x, sRoadWStart.z],
    [-489.0, -180.0],
    [-540.5, -80.0],
    [-565.5, -27.0],
  ];
  const southCentreLine = [
    [sMidStart.x, sMidStart.z],
    [-438.3, -256.0],
    [-480.4, -175.3],
    [-531.7, -75.7],
    [-556.3, -23.2],
  ];
  const southEastEdge = [
    [sEastStart.x, sEastStart.z],
    [-423.5, -248.2],
    [-464.5, -168.4],
    [-516.0, -68.0],
    [-538.5, -16.0],
  ];

  const sSamples = 20;
  const sWL = [], sDiv = [], sCtr = [], sER = [];
  const sBoxL = [], sBoxR = [];
  for (let i = 0; i <= sSamples; i++) {
    const u = i / sSamples;
    const pw = evalPolyline2D(southWestEdge, u);
    const pd = evalPolyline2D(southRailDivider, u);
    const pc = evalPolyline2D(southCentreLine, u);
    const pe = evalPolyline2D(southEastEdge, u);
    const y = bridgeApproachHeight(pc[0], pc[1], getLandElevation);
    sWL.push([pw[0], y, pw[1]]);
    sDiv.push([pd[0], y, pd[1]]);
    sCtr.push([pc[0], y, pc[1]]);
    sER.push([pe[0], y, pe[1]]);
    sBoxL.push([pw[0], y - 0.12, pw[1]]);
    sBoxR.push([pe[0], y - 0.12, pe[1]]);
    if (i > 0 && i < sSamples && i % 2 === 0) {
      addPierBent(pw, pe, y - 0.2);
    }
  }
  const sDepth = (i) => THREE.MathUtils.lerp(2.8, 1.6, i / sSamples);
  pushQuadStrip(viaductBodyPos, sBoxR, sBoxL, false, sDepth);
  pushQuadStrip(viaductAsphaltPos, sER.map(([x, y, z]) => [x, y + 0.05, z]), sDiv.map(([x, y, z]) => [x, y + 0.05, z]), true);
  for (let i = 0; i < sSamples; i++) {
    pushBoxSeg(viaductWallPos, sWL[i][0], sWL[i][1] + 1.45, sWL[i][2], sWL[i + 1][0], sWL[i + 1][1] + 1.45, sWL[i + 1][2], 0.45, 1.65);
    pushBoxSeg(viaductWallPos, sER[i][0], sER[i][1] + 1.45, sER[i][2], sER[i + 1][0], sER[i + 1][1] + 1.45, sER[i + 1][2], 0.45, 1.65);
    pushBoxSeg(viaductWallPos, sDiv[i][0], sDiv[i][1] + 1.15, sDiv[i][2], sDiv[i + 1][0], sDiv[i + 1][1] + 1.15, sDiv[i + 1][2], 0.42, 1.30);

    // Double WHITE centre line
    const dx = sCtr[i + 1][0] - sCtr[i][0];
    const dz = sCtr[i + 1][2] - sCtr[i][2];
    const l = Math.hypot(dx, dz) || 1;
    const nx = -dz / l, nz = dx / l;
    for (const off of [-0.22, 0.22]) {
      pushBoxSeg(
        viaductStripePos,
        sCtr[i][0] + nx * off, sCtr[i][1] + 0.12, sCtr[i][2] + nz * off,
        sCtr[i + 1][0] + nx * off, sCtr[i + 1][1] + 0.12, sCtr[i + 1][2] + nz * off,
        0.09, 0.05
      );
    }
    if (i % 2 === 0) {
      for (const frac of [0.25, 0.50, 0.75]) {
        const a0x = THREE.MathUtils.lerp(sDiv[i][0], sCtr[i][0], frac);
        const a0z = THREE.MathUtils.lerp(sDiv[i][2], sCtr[i][2], frac);
        const a1x = THREE.MathUtils.lerp(sDiv[i + 1][0], sCtr[i + 1][0], frac);
        const a1z = THREE.MathUtils.lerp(sDiv[i + 1][2], sCtr[i + 1][2], frac);
        pushBoxSeg(viaductStripePos, a0x, sCtr[i][1] + 0.12, a0z, (a0x + a1x) * 0.5, (sCtr[i][1] + sCtr[i + 1][1]) * 0.5 + 0.12, (a0z + a1z) * 0.5, 0.08, 0.04);

        const b0x = THREE.MathUtils.lerp(sCtr[i][0], sER[i][0], frac);
        const b0z = THREE.MathUtils.lerp(sCtr[i][2], sER[i][2], frac);
        const b1x = THREE.MathUtils.lerp(sCtr[i + 1][0], sER[i + 1][0], frac);
        const b1z = THREE.MathUtils.lerp(sCtr[i + 1][2], sER[i + 1][2], frac);
        pushBoxSeg(viaductStripePos, b0x, sCtr[i][1] + 0.12, b0z, (b0x + b1x) * 0.5, (sCtr[i][1] + sCtr[i + 1][1]) * 0.5 + 0.12, (b0z + b1z) * 0.5, 0.08, 0.04);
      }
    }
  }

  // Push viaduct geometry meshes
  const addGeoMesh = (arr, color, roughness, name, cast = false) => {
    if (!arr.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness, side: THREE.DoubleSide }));
    m.receiveShadow = true;
    m.castShadow = cast;
    m.name = name;
    group.add(m);
  };
  addGeoMesh(viaductBodyPos, 0x9c988f, 0.88, 'HarbourBridgeApproachViaduct', true);
  addGeoMesh(viaductAsphaltPos, 0x3b4046, 0.88, 'HarbourBridgeApproachAsphalt', false);
  addGeoMesh(viaductWallPos, 0xb8b2a6, 0.84, 'HarbourBridgeApproachWalls', true);
  if (viaductStripePos.length) {
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(viaductStripePos, 3));
    const sm = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0xeaecef, side: THREE.DoubleSide }));
    sm.name = 'HarbourBridgeApproachLines';
    group.add(sm);
  }
  if (pierBentPos.length) {
    const colGeo = new THREE.BoxGeometry(2.6, 1.0, 2.8);
    const colMat = new THREE.MeshStandardMaterial({ color: 0xaba599, roughness: 0.88 });
    const inst = new THREE.InstancedMesh(colGeo, colMat, pierBentPos.length);
    for (let i = 0; i < pierBentPos.length; i++) {
      const [cx, cy, cz, h, rotY] = pierBentPos[i];
      dummy.position.set(cx, cy, cz);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(1, h, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.castShadow = true;
    inst.receiveShadow = true;
    inst.name = 'HarbourBridgeApproachPiers';
    group.add(inst);
  }

  // --- NON-LANDMARK ROAD BRIDGES (Pyrmont Bridge & ramps, clipping only inside Harbour Bridge main deck) ---
  const deckPos = [];
  const railPos = [];
  const pierColPos = [];
  const roads = roadsData?.roads || [];

  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    if (!r.b || !r.p || r.p.length < 2) continue;

    const nameLow = (r.n || '').toLowerCase();
    const isPyrmont = nameLow.includes('pyrmont bridge');
    const isCQViaduct = r.p.some(([x, z]) => x > -390 && x < 50 && z > 190 && z < 285);
    if (isCQViaduct) continue;

    // Skip Harbour Bridge approach motorways that are drawn by the unified viaduct above
    const isHarbourApproachMotorway = r.t === 1 && (nameLow.includes('bradfield') || nameLow.includes('cahill')) &&
      r.p.some(([x, z]) => {
        const l = worldToBridgeLocalXZ(x, z);
        return Math.abs(l.lx) < 300 && l.lz > -820 && l.lz < 860;
      });
    if (isHarbourApproachMotorway) continue;

    // Skip Harbour Bridge deck footways/cycleways/unnamed steps inside bridge corridor
    if (!isPyrmont && r.t >= 4 && (nameLow.includes('cahill walk') || nameLow.includes('harbour bridge cycleway') ||
      r.p.some(([x, z]) => { const l = worldToBridgeLocalXZ(x, z); return Math.abs(l.lx) < 32 && Math.abs(l.lz) < 340; }))) {
      continue;
    }

    // Skip unnamed Circular Quay wharf boarding gangways sticking through Wharves 2–6 barrel canopies
    if (!isPyrmont && r.t >= 4 && r.p.some(([x, z]) => x > -256 && x < -24 && z > 115 && z < 200)) {
      continue;
    }

    // Skip unnamed Luna Park waterfront boardwalk/gangways hoisted to 9.15 m across the gateway
    if (!isPyrmont && r.t >= 4 && r.p.some(([x, z]) => x > -310 && x < -180 && z > -1410 && z < -1125)) {
      continue;
    }

    const halfW = getRoadWidth(r) * 0.5;
    const deckElevOffset = isPyrmont ? 7.5 : 8.5;

    const segs = clipPolylineOutsideMainBridge(r.p);
    for (let s = 0; s < segs.length; s++) {
      const [[x1, z1], [x2, z2]] = segs[s];
      const lMid = worldToBridgeLocalXZ((x1 + x2) * 0.5, (z1 + z2) * 0.5);
      // Do not emit stray bridge slabs inside the shared road+rail viaduct footprint
      if (!isPyrmont && Math.abs(lMid.lx) < 35 && lMid.lz >= SHARED_NORTH_MIN_LZ && lMid.lz <= SHARED_SOUTH_MAX_LZ) continue;

      const sy1 = isPyrmont ? WATER_LEVEL + 9.0 : Math.max(WATER_LEVEL + deckElevOffset, getLandElevation(x1, z1) + 0.35);
      const sy2 = isPyrmont ? WATER_LEVEL + 9.0 : Math.max(WATER_LEVEL + deckElevOffset, getLandElevation(x2, z2) + 0.35);
      pushBoxSeg(deckPos, x1, sy1, z1, x2, sy2, z2, halfW + 0.5, 1.4);

      const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len, nz = dx / len;
      pushBoxSeg(railPos, x1 + nx * (halfW + 0.35), sy1 + 0.9, z1 + nz * (halfW + 0.35), x2 + nx * (halfW + 0.35), sy2 + 0.9, z2 + nz * (halfW + 0.35), 0.25, 0.9);
      pushBoxSeg(railPos, x1 - nx * (halfW + 0.35), sy1 + 0.9, z1 - nz * (halfW + 0.35), x2 - nx * (halfW + 0.35), sy2 + 0.9, z2 - nz * (halfW + 0.35), 0.25, 0.9);

      if (s === Math.floor(segs.length / 2) && (isWater(x1, z1) || len > 35)) {
        pierColPos.push(x1, sy1 - 1.2, z1);
      }
    }
  }

  if (deckPos.length > 0) {
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.Float32BufferAttribute(deckPos, 3));
    dg.computeVertexNormals();
    const dm = new THREE.Mesh(dg, new THREE.MeshStandardMaterial({ color: 0x52575e, roughness: 0.85, side: THREE.DoubleSide }));
    dm.castShadow = true;
    dm.receiveShadow = true;
    dm.name = 'SydneyRoadBridges';
    group.add(dm);
  }
  if (railPos.length > 0) {
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(railPos, 3));
    rg.computeVertexNormals();
    const rm = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ color: 0xb5afa3, roughness: 0.82, side: THREE.DoubleSide }));
    group.add(rm);
  }
  if (pierColPos.length > 0) {
    const colGeo = new THREE.BoxGeometry(2.6, 22, 2.6);
    const colMat = new THREE.MeshStandardMaterial({ color: 0x99958c, roughness: 0.88 });
    const count = pierColPos.length / 3;
    const inst = new THREE.InstancedMesh(colGeo, colMat, count);
    for (let i = 0; i < count; i++) {
      dummy.position.set(pierColPos[i * 3], pierColPos[i * 3 + 1] - 11, pierColPos[i * 3 + 2]);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    group.add(inst);
  }

  return { group };
}
