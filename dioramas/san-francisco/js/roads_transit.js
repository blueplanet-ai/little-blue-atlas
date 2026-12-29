import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createBridgeTraffic } from './living.js';
import { buildFreeway } from './freeway.js';
import { createTraffic, trafficDemand } from './traffic.js';
import { mergeStatic } from './batch.js';
import { prefersCalm } from './device.js';
import { CABLE_CAR_TERMINALS, FERRY_WAYPOINTS, clampX, clampZ, inMap, getRoadWidth, latLonToXZ } from './config.js';
import { clipToSlab, createPolylinePath } from './spatial.js';

/**
 * High-detail OpenStreetMap road network + multi-mode SF transit:
 * - Subdivided (<=12 m) terrain-hugging OSM roads with zero underground clipping
 * - Procedural lane-marked asphalt textures (red Muni transit lanes on Market St & Embarcadero,
 *   double-yellow centerlines & white dashed lanes on arterials, clean local streets)
 * - Raised light-stone sidewalk aprons & rounded intersection hubs (zero corner gaps)
 * - Real OSM tram/cable-car rails, 2 Cable Cars, F-Market Streetcar, 4 Muni Buses, Bay Ferry & Sailboats
 */
export function buildRoadsAndTransit(roadsData, getElevation, roadIndex = null, { freewayData, buildingIndex } = {}) {
  const group = new THREE.Group();
  group.name = 'RoadsTransitGroup';

  const inBounds = (x, z) => inMap(x, z, 2);

  // Buckets: 0 = Muni Transit Boulevards (Embarcadero, Market St), 1 = Primary/Secondary Arterials, 2 = Local Streets, 3 = Unified Van Ness BRT, 4 = Unified Split Mid-Market, 5 = Unified Split Arterial Half
  const asphaltBuckets = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [] };
  const sidewalkGeoms = [];
  const hubAsphaltGeoms = [];
  const hubSidewalkGeoms = [];
  const cwBuckets = { twoway: [], oneway: [], exit: [], standard: [] };
  const adaRampGeoms = [];
  const redCurbGeoms = [];
  const signalPlacements = [];
  const traffic = createTraffic();
  const transitNightMats = [];

  // Pass 1: Junction graph quantized to 2.5 m grid (distinguishes true intersections vs bends)
  const nodeMap = new Map();
  const nodeKey = (x, z) => `${Math.round(x / 2.5)},${Math.round(z / 2.5)}`;
  const registerNode = (x, z, width, tier, streetName, ux, uz, isVanNess = false, isOneWayApproach = false, segLen = 0) => {
    const key = nodeKey(x, z);
    let node = nodeMap.get(key);
    if (!node) {
      node = {
        x,
        z,
        maxWidth: width,
        minTier: tier,
        streets: new Set(),
        legs: [],
        isIntersection: false,
      };
      nodeMap.set(key, node);
    } else {
      if (width > node.maxWidth) node.maxWidth = width;
      if (tier < node.minTier) node.minTier = tier;
    }
    node.streets.add(streetName);
    node.legs.push({ ux, uz, width, tier, streetName, isVanNess, isOneWayApproach, segLen });
    return node;
  };

  const roadYAt = (x, z, lift = 0) => Math.max(0.85, getElevation(x, z)) + lift;

  const pushDrapedQuad = (bucket, x1, z1, x2, z2, nx, nz, lift, v0, v1) => {
    const xA = x1 - nx, zA = z1 - nz, yA = roadYAt(xA, zA, lift);
    const xB = x1 + nx, zB = z1 + nz, yB = roadYAt(xB, zB, lift);
    const xC = x2 + nx, zC = z2 + nz, yC = roadYAt(xC, zC, lift);
    const xD = x2 - nx, zD = z2 - nz, yD = roadYAt(xD, zD, lift);
    const g = new THREE.BufferGeometry();
    const verts = new Float32Array([
      xA, yA, zA,
      xB, yB, zB,
      xC, yC, zC,
      xA, yA, zA,
      xC, yC, zC,
      xD, yD, zD,
    ]);
    const uvs = new Float32Array([
      0, v0,  1, v0,  1, v1,
      0, v0,  1, v1,  0, v1,
    ]);
    g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.computeVertexNormals();
    bucket.push(g);
  };

  // Asymmetric draped quad: u=0 sits leftW (-ux,-uz, e.g. boulevard midline), u=1 sits rightW (+ux,+uz, outer curb)
  const pushDrapedAsymQuad = (bucket, x1, z1, x2, z2, ux, uz, leftW, rightW, lift, v0, v1) => {
    const xA = x1 - ux * leftW, zA = z1 - uz * leftW, yA = roadYAt(xA, zA, lift);
    const xB = x1 + ux * rightW, zB = z1 + uz * rightW, yB = roadYAt(xB, zB, lift);
    const xC = x2 + ux * rightW, zC = z2 + uz * rightW, yC = roadYAt(xC, zC, lift);
    const xD = x2 - ux * leftW, zD = z2 - uz * leftW, yD = roadYAt(xD, zD, lift);
    const g = new THREE.BufferGeometry();
    const verts = new Float32Array([
      xA, yA, zA,
      xB, yB, zB,
      xC, yC, zC,
      xA, yA, zA,
      xC, yC, zC,
      xD, yD, zD,
    ]);
    const uvs = new Float32Array([
      0, v0,  1, v0,  1, v1,
      0, v0,  1, v1,  0, v1,
    ]);
    g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.computeVertexNormals();
    bucket.push(g);
  };

  // Single outer-side sidewalk slab + curb skirt (used on divided Van Ness Ave so there are no center sidewalks)
  const pushDrapedSingleSidewalk = (bucket, x1, z1, x2, z2, ux, uz, innerR, outerR, lift, drop = 1.25) => {
    const xA = x1 + ux * innerR, zA = z1 + uz * innerR, yA = roadYAt(xA, zA, lift);
    const xB = x1 + ux * outerR, zB = z1 + uz * outerR, yB = roadYAt(xB, zB, lift);
    const xC = x2 + ux * outerR, zC = z2 + uz * outerR, yC = roadYAt(xC, zC, lift);
    const xD = x2 + ux * innerR, zD = z2 + uz * innerR, yD = roadYAt(xD, zD, lift);
    const g = new THREE.BufferGeometry();
    const verts = new Float32Array([
      xA, yA, zA, xB, yB, zB, xC, yC, zC,
      xA, yA, zA, xC, yC, zC, xD, yD, zD,
      // Outer curb skirt
      xB, yB, zB, xB, yB - drop, zB, xC, yC - drop, zC,
      xB, yB, zB, xC, yC - drop, zC, xC, yC, zC,
    ]);
    const uvs = new Float32Array(24);
    g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.computeVertexNormals();
    bucket.push(g);
  };

  const pushDrapedCurbSkirts = (bucket, x1, z1, x2, z2, nx, nz, lift, drop = 1.25) => {
    const xA = x1 - nx, zA = z1 - nz, yA = roadYAt(xA, zA, lift);
    const xB = x1 + nx, zB = z1 + nz, yB = roadYAt(xB, zB, lift);
    const xC = x2 + nx, zC = z2 + nz, yC = roadYAt(xC, zC, lift);
    const xD = x2 - nx, zD = z2 - nz, yD = roadYAt(xD, zD, lift);
    const g = new THREE.BufferGeometry();
    const verts = new Float32Array([
      // Left edge skirt (outward normal -nx, -nz)
      xA, yA, zA,
      xD, yD, zD,
      xD, yD - drop, zD,
      xA, yA, zA,
      xD, yD - drop, zD,
      xA, yA - drop, zA,
      // Right edge skirt (outward normal +nx, +nz)
      xB, yB, zB,
      xB, yB - drop, zB,
      xC, yC - drop, zC,
      xB, yB, zB,
      xC, yC - drop, zC,
      xC, yC, zC,
    ]);
    const uvs = new Float32Array(24);
    g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.computeVertexNormals();
    bucket.push(g);
  };

  // Mitered ribbon helpers so consecutive segments along curved streets share welded edges
  const pushMiteredQuad = (bucket, x1, z1, x2, z2, n1x, n1z, n2x, n2z, lift, v0, v1) => {
    const xA = x1 - n1x, zA = z1 - n1z, yA = roadYAt(xA, zA, lift);
    const xB = x1 + n1x, zB = z1 + n1z, yB = roadYAt(xB, zB, lift);
    const xC = x2 + n2x, zC = z2 + n2z, yC = roadYAt(xC, zC, lift);
    const xD = x2 - n2x, zD = z2 - n2z, yD = roadYAt(xD, zD, lift);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
      xA, yA, zA, xB, yB, zB, xC, yC, zC,
      xA, yA, zA, xC, yC, zC, xD, yD, zD,
    ]), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([
      0, v0, 1, v0, 1, v1,
      0, v0, 1, v1, 0, v1,
    ]), 2));
    g.computeVertexNormals();
    bucket.push(g);
  };

  const pushMiteredAsymQuad = (bucket, x1, z1, x2, z2, u1x, u1z, u2x, u2z, leftW, rightW, lift, v0, v1, leftW2 = leftW) => {
    const xA = x1 - u1x * leftW, zA = z1 - u1z * leftW, yA = roadYAt(xA, zA, lift);
    const xB = x1 + u1x * rightW, zB = z1 + u1z * rightW, yB = roadYAt(xB, zB, lift);
    const xC = x2 + u2x * rightW, zC = z2 + u2z * rightW, yC = roadYAt(xC, zC, lift);
    const xD = x2 - u2x * leftW2, zD = z2 - u2z * leftW2, yD = roadYAt(xD, zD, lift);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
      xA, yA, zA, xB, yB, zB, xC, yC, zC,
      xA, yA, zA, xC, yC, zC, xD, yD, zD,
    ]), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([
      0, v0, 1, v0, 1, v1,
      0, v0, 1, v1, 0, v1,
    ]), 2));
    g.computeVertexNormals();
    bucket.push(g);
  };

  const pushMiteredSingleSidewalk = (bucket, x1, z1, x2, z2, u1x, u1z, u2x, u2z, innerR, outerR, lift, drop = 1.25) => {
    const xA = x1 + u1x * innerR, zA = z1 + u1z * innerR, yA = roadYAt(xA, zA, lift);
    const xB = x1 + u1x * outerR, zB = z1 + u1z * outerR, yB = roadYAt(xB, zB, lift);
    const xC = x2 + u2x * outerR, zC = z2 + u2z * outerR, yC = roadYAt(xC, zC, lift);
    const xD = x2 + u2x * innerR, zD = z2 + u2z * innerR, yD = roadYAt(xD, zD, lift);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
      xA, yA, zA, xB, yB, zB, xC, yC, zC,
      xA, yA, zA, xC, yC, zC, xD, yD, zD,
      xB, yB, zB, xB, yB - drop, zB, xC, yC - drop, zC,
      xB, yB, zB, xC, yC - drop, zC, xC, yC, zC,
    ]), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(24), 2));
    g.computeVertexNormals();
    bucket.push(g);
  };

  const pushMiteredCurbSkirts = (bucket, x1, z1, x2, z2, n1x, n1z, n2x, n2z, lift, drop = 1.25) => {
    const xA = x1 - n1x, zA = z1 - n1z, yA = roadYAt(xA, zA, lift);
    const xB = x1 + n1x, zB = z1 + n1z, yB = roadYAt(xB, zB, lift);
    const xC = x2 + n2x, zC = z2 + n2z, yC = roadYAt(xC, zC, lift);
    const xD = x2 - n2x, zD = z2 - n2z, yD = roadYAt(xD, zD, lift);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
      xA, yA, zA, xD, yD, zD, xD, yD - drop, zD,
      xA, yA, zA, xD, yD - drop, zD, xA, yA - drop, zA,
      xB, yB, zB, xB, yB - drop, zB, xC, yC - drop, zC,
      xB, yB, zB, xC, yC - drop, zC, xC, yC, zC,
    ]), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(24), 2));
    g.computeVertexNormals();
    bucket.push(g);
  };

  const computeMiterUnit = (prevUx, prevUz, currUx, currUz) => {
    let mx = prevUx + currUx;
    let mz = prevUz + currUz;
    const ml = Math.hypot(mx, mz);
    if (ml < 1e-4) return { x: currUx, z: currUz };
    mx /= ml;
    mz /= ml;
    const cosHalf = mx * currUx + mz * currUz;
    const scale = Math.min(1.6, 1.0 / Math.max(0.62, cosHalf));
    return { x: mx * scale, z: mz * scale };
  };

  const pushDrapedDisk = (bucket, cx, cz, radius, segs, lift) => {
    const cy = roadYAt(cx, cz, lift);
    const verts = new Float32Array(segs * 9);
    const uvs = new Float32Array(segs * 6);
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      const px0 = cx + c0 * radius, pz0 = cz + s0 * radius, py0 = roadYAt(px0, pz0, lift);
      const px1 = cx + c1 * radius, pz1 = cz + s1 * radius, py1 = roadYAt(px1, pz1, lift);
      const vi = i * 9;
      verts[vi] = cx;      verts[vi + 1] = cy;  verts[vi + 2] = cz;
      verts[vi + 3] = px1; verts[vi + 4] = py1; verts[vi + 5] = pz1;
      verts[vi + 6] = px0; verts[vi + 7] = py0; verts[vi + 8] = pz0;
      const ui = i * 6;
      uvs[ui] = 0.5;                uvs[ui + 1] = 0.5;
      uvs[ui + 2] = 0.5 + 0.5 * c1; uvs[ui + 3] = 0.5 + 0.5 * s1;
      uvs[ui + 4] = 0.5 + 0.5 * c0; uvs[ui + 5] = 0.5 + 0.5 * s0;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.computeVertexNormals();
    bucket.push(g);
  };

  const roads = roadsData?.roads || [];
  const skipRoadIndices = new Set();

  // Deduplicate short parallel boarding-island slip ways (e.g., Powell St curved bypasses)
  const wayLen = (pts) => {
    let total = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      total += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    }
    return total;
  };
  const maxLatOffset = (pts, ax, az, bx, bz) => {
    const dx = bx - ax, dz = bz - az;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len, nz = dx / len;
    let m = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      m = Math.max(m, Math.abs((pts[i][0] - ax) * nx + (pts[i][1] - az) * nz));
    }
    return m;
  };
  const waysByName = new Map();
  for (let ri = 0; ri < roads.length; ri++) {
    const r = roads[ri];
    const pts = r.p;
    if (!pts || pts.length < 2) continue;
    const nm = (r.n || '').toLowerCase();
    if (!nm || nm === 'van ness avenue' || nm === 'the embarcadero' || nm === 'market street') continue;
    if (!waysByName.has(nm)) waysByName.set(nm, []);
    waysByName.get(nm).push({ ri, pts, len: wayLen(pts) });
  }
  for (const list of waysByName.values()) {
    if (list.length < 2) continue;
    for (const cand of list) {
      if (skipRoadIndices.has(cand.ri)) continue;
      if (cand.pts.length < 4 || cand.len >= 90) continue;
      const c0 = cand.pts[0];
      const c1 = cand.pts[cand.pts.length - 1];
      const candLat = maxLatOffset(cand.pts, c0[0], c0[1], c1[0], c1[1]);
      if (candLat <= 2.2) continue;
      for (const other of list) {
        if (other.ri === cand.ri || skipRoadIndices.has(other.ri)) continue;
        const o0 = other.pts[0];
        const o1 = other.pts[other.pts.length - 1];
        const matchFwd = Math.hypot(c0[0] - o0[0], c0[1] - o0[1]) < 4.0 && Math.hypot(c1[0] - o1[0], c1[1] - o1[1]) < 4.0;
        const matchRev = Math.hypot(c0[0] - o1[0], c0[1] - o1[1]) < 4.0 && Math.hypot(c1[0] - o0[0], c1[1] - o0[1]) < 4.0;
        if (!matchFwd && !matchRev) continue;
        const otherLat = maxLatOffset(other.pts, o0[0], o0[1], o1[0], o1[1]);
        // Strict total order: never mutually delete both Post St / Folsom St siblings!
        const strictlyBetter = other.len < cand.len - 0.1 || (Math.abs(other.len - cand.len) <= 0.1 && other.ri < cand.ri);
        if (candLat < 12.0 && candLat > otherLat + 1.2 && strictlyBetter) {
          skipRoadIndices.add(cand.ri);
          break;
        }
      }
    }
  }

  // Skip awkward unnamed Union Square Garage entrance curb-cut stub hugging Stockton & Geary St
  for (let ri = 0; ri < roads.length; ri++) {
    const r = roads[ri];
    if (r.n || r.t !== 3 || !r.p || r.p.length < 2 || r.p.length > 5) continue;
    const p0 = r.p[0];
    const p1 = r.p[r.p.length - 1];
    const hitA = Math.hypot(p0[0] - 2.6, p0[1] - 659.2) < 6.0 && Math.hypot(p1[0] - 3.5, p1[1] - 727.5) < 6.0;
    const hitB = Math.hypot(p1[0] - 2.6, p1[1] - 659.2) < 6.0 && Math.hypot(p0[0] - 3.5, p0[1] - 727.5) < 6.0;
    if (hitA || hitB) skipRoadIndices.add(ri);
  }

  // Exact per-vertex Van Ness NB/SB perpendicular half-gap lookup so inner edges meet at exact centerline (0.00 m drift!)
  const vnNBSegs = [];
  const vnSBSegs = [];
  for (const r of roads) {
    if ((r.n || '').toLowerCase() !== 'van ness avenue' || !r.p || r.p.length < 2) continue;
    const isNB = r.p[r.p.length - 1][1] < r.p[0][1];
    const target = isNB ? vnNBSegs : vnSBSegs;
    for (let i = 0; i < r.p.length - 1; i++) {
      target.push([r.p[i][0], r.p[i][1], r.p[i + 1][0], r.p[i + 1][1]]);
    }
  }
  const getVanNessHalfGapAt = (x, z, isNB) => {
    const opp = isNB ? vnSBSegs : vnNBSegs;
    let bestD = Infinity;
    for (let i = 0; i < opp.length; i++) {
      const [ax, az, bx, bz] = opp[i];
      const dx = bx - ax;
      const dz = bz - az;
      const l2 = dx * dx + dz * dz;
      if (l2 < 1e-4) continue;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
      if (d < bestD) bestD = d;
    }
    return bestD >= 11.0 && bestD <= 24.0 ? bestD * 0.5 : 8.5;
  };

  // Market Street Corridor Classifier:
  // 1) Skip 13 downtown bowed F-Market boarding-island bypass ways (double-paint root cause)
  // 2) Record real F-Market island anchors at each skipped bypass stop
  // 3) Flag parallel split Mid-Market carriageways (Van Ness -> 6th St, t < 1100 m) for unified half-boulevard rendering
  const splitMarketIndices = new Set();
  const fMarketIslandAnchors = [];
  {
    const mktWays = [];
    let allMktPts = [];
    for (let ri = 0; ri < roads.length; ri++) {
      const r = roads[ri];
      if ((r.n || '').toLowerCase() === 'market street' && r.p?.length >= 2) {
        mktWays.push({ ri, pts: r.p });
        allMktPts = allMktPts.concat(r.p);
      }
    }
    if (allMktPts.length >= 2) {
      const pSW = allMktPts.reduce((a, b) => ((b[0] - b[1]) < (a[0] - a[1]) ? b : a));
      const pNE = allMktPts.reduce((a, b) => ((b[0] - b[1]) > (a[0] - a[1]) ? b : a));
      const mdx = pNE[0] - pSW[0];
      const mdz = pNE[1] - pSW[1];
      const mL = Math.hypot(mdx, mdz) || 1;
      const mux = mdx / mL;
      const muz = mdz / mL;
      const mnx = -muz;
      const mnz = mux;
      // Straight downtown main centerline approximation (-4.5 m at t=1100 -> -2.5 m at t=2850)
      const offMain = (t) => -4.5 + ((t - 1100.0) / 1750.0) * 2.0;

      const meta = mktWays.map(({ ri, pts }) => {
        const ts = pts.map(([x, z]) => (x - pSW[0]) * mux + (z - pSW[1]) * muz);
        const os = pts.map(([x, z]) => (x - pSW[0]) * mnx + (z - pSW[1]) * mnz);
        const tMin = Math.min(...ts);
        const tMax = Math.max(...ts);
        const avgOff = os.reduce((s, v) => s + v, 0) / os.length;
        let maxDev = 0;
        for (let k = 0; k < pts.length; k++) {
          maxDev = Math.max(maxDev, Math.abs(os[k] - offMain(ts[k])));
        }
        return { ri, pts, ts, os, tMin, tMax, avgOff, maxDev };
      });

      const straightIntervals = meta
        .filter((m) => m.tMax > 1090 && m.maxDev <= 1.85)
        .map((m) => [m.tMin, m.tMax]);
      const coveredFraction = (a, b) => {
        const span = Math.max(1e-3, b - a);
        const samples = 12;
        let hit = 0;
        for (let i = 0; i <= samples; i++) {
          const t = a + (i / samples) * span;
          if (straightIntervals.some(([s0, s1]) => t >= s0 - 1.5 && t <= s1 + 1.5)) hit++;
        }
        return hit / (samples + 1);
      };

      const rawAnchors = [];
      for (const m of meta) {
        if (m.tMin >= 1090 && m.maxDev > 2.2 && coveredFraction(m.tMin, m.tMax) >= 0.78) {
          skipRoadIndices.add(m.ri);
          const tMid = (m.tMin + m.tMax) * 0.5;
          const side = m.avgOff > offMain(tMid) ? 1 : -1;
          rawAnchors.push({
            tMid,
            side,
            x: pSW[0] + mux * tMid + mnx * offMain(tMid),
            z: pSW[1] + muz * tMid + mnz * offMain(tMid),
          });
        }
      }
      // Deduplicate stops within 65 m on the same side (e.g. adjacent split bypass ways)
      rawAnchors.sort((a, b) => a.tMid - b.tMid);
      for (const a of rawAnchors) {
        if (!fMarketIslandAnchors.some((ex) => ex.side === a.side && Math.abs(ex.tMid - a.tMid) < 65.0)) {
          fMarketIslandAnchors.push(a);
        }
      }

      // Flag parallel split Mid-Market carriageways (Van Ness -> 6th St, t < 1105 m)
      for (const m of meta) {
        if (skipRoadIndices.has(m.ri)) continue;
        if (m.tMin >= 1095) continue;
        const hasParallel = meta.some((o) => {
          if (o.ri === m.ri || skipRoadIndices.has(o.ri)) return false;
          const overlap = Math.min(m.tMax, o.tMax) - Math.max(m.tMin, o.tMin);
          const sep = Math.abs(m.avgOff - o.avgOff);
          return overlap > 4.0 && sep >= 5.5 && sep <= 19.0;
        });
        if (hasParallel) splitMarketIndices.add(m.ri);
      }
    }
  }

  // Auto-detect opposite-direction split dual-carriageway arterials citywide
  // (e.g., Columbus Ave, Drumm St, California St, Broadway, 3rd St, 4th St, Lombard St)
  const splitArterialIndices = new Set();
  const splitArterialSegsByName = new Map();
  {
    const segsByName = new Map();
    for (let ri = 0; ri < roads.length; ri++) {
      if (skipRoadIndices.has(ri)) continue;
      const r = roads[ri];
      const pts = r.p;
      if (!pts || pts.length < 2) continue;
      const nm = (r.n || '').toLowerCase();
      if (!nm || nm === 'van ness avenue' || nm === 'market street' || nm === 'the embarcadero') continue;
      if (nm === 'lombard street' && pts.length >= 15) continue;
      if (getRoadWidth(r) < 7.5) continue;
      if (!segsByName.has(nm)) segsByName.set(nm, []);
      const list = segsByName.get(nm);
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, az] = pts[i];
        const [bx, bz] = pts[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 2.0) continue;
        list.push({ ri, ax, az, bx, bz, ux: (bx - ax) / len, uz: (bz - az) / len, len });
      }
    }
    for (const [nm, segs] of segsByName.entries()) {
      if (segs.length < 2) continue;
      const wayTotalLen = new Map();
      const wayMatchedLen = new Map();
      for (const s of segs) {
        wayTotalLen.set(s.ri, (wayTotalLen.get(s.ri) || 0) + s.len);
      }
      for (let i = 0; i < segs.length; i++) {
        const a = segs[i];
        const mx = (a.ax + a.bx) * 0.5;
        const mz = (a.az + a.bz) * 0.5;
        // US right-hand traffic: opposing carriageway sits on our LEFT (lx = uz, lz = -ux)
        const lx = a.uz;
        const lz = -a.ux;
        for (let j = 0; j < segs.length; j++) {
          const b = segs[j];
          if (b.ri === a.ri) continue;
          if (a.ux * b.ux + a.uz * b.uz > -0.88) continue;
          const t = (mx - b.ax) * b.ux + (mz - b.az) * b.uz;
          if (t < -2.0 || t > b.len + 2.0) continue;
          const px = b.ax + b.ux * t;
          const pz = b.az + b.uz * t;
          const dLeft = (px - mx) * lx + (pz - mz) * lz;
          if (dLeft >= 2.5 && dLeft <= 15.0) {
            wayMatchedLen.set(a.ri, (wayMatchedLen.get(a.ri) || 0) + a.len);
            break;
          }
        }
      }
      let anySplit = false;
      for (const [ri, mLen] of wayMatchedLen.entries()) {
        const tLen = wayTotalLen.get(ri) || 1;
        if (mLen >= 6.0 && mLen / tLen >= 0.40) {
          splitArterialIndices.add(ri);
          anySplit = true;
        }
      }
      if (anySplit) {
        splitArterialSegsByName.set(nm, segs.filter((s) => splitArterialIndices.has(s.ri)));
      }
    }
  }
  const getSplitArterialHalfGapAt = (nm, x, z, fwdX, fwdZ) => {
    const segs = splitArterialSegsByName.get(nm);
    if (!segs || !segs.length) return 2.4;
    const lx = fwdZ;
    const lz = -fwdX;
    let bestD = Infinity;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      if (fwdX * s.ux + fwdZ * s.uz > -0.82) continue;
      const t = Math.max(0, Math.min(s.len, (x - s.ax) * s.ux + (z - s.az) * s.uz));
      const px = s.ax + s.ux * t;
      const pz = s.az + s.uz * t;
      const dLeft = (px - x) * lx + (pz - z) * lz;
      const d = Math.hypot(px - x, pz - z);
      if (dLeft >= -0.2 && dLeft <= 15.5 && d < bestD && d <= dLeft + 3.5) {
        bestD = dLeft;
      }
    }
    return bestD < Infinity ? Math.max(0.0, Math.min(6.2, bestD * 0.5)) : 2.4;
  };

  const validSegs = [];

  // Pass 1: Gather all valid road segments and register junction topology
  for (let roadIdx = 0; roadIdx < roads.length; roadIdx++) {
    if (skipRoadIndices.has(roadIdx)) continue;
    const r = roads[roadIdx];
    const rawPts = r.p;
    if (!rawPts || rawPts.length < 2) continue;
    // Collapse tiny interior OSM polyline slivers (< 2.6 m) to prevent self-quantized fake intersections
    const pts = [rawPts[0]];
    for (let k = 1; k < rawPts.length - 1; k++) {
      const prev = pts[pts.length - 1];
      if (Math.hypot(rawPts[k][0] - prev[0], rawPts[k][1] - prev[1]) >= 2.6) {
        pts.push(rawPts[k]);
      }
    }
    pts.push(rawPts[rawPts.length - 1]);
    if (pts.length < 2) continue;
    const name = (r.n || '').toLowerCase();
    // Custom LombardBrickRoad in landmarks.js owns the crooked 51-vertex Lombard St block
    if (name === 'lombard street' && pts.length >= 15) continue;
    const isVanNess = name === 'van ness avenue';
    const isSplitMarket = splitMarketIndices.has(roadIdx);
    const isSplitArterial = !isVanNess && !isSplitMarket && splitArterialIndices.has(roadIdx);
    const isMuniCorridor =
      name === 'the embarcadero' ||
      name === 'market street';
    const isCivicArterial =
      name === 'columbus avenue' ||
      name === 'grove street' ||
      name === 'dr. carlton b. goodlett place';
    const bucketIdx = isVanNess ? 3 : isSplitMarket ? 4 : isSplitArterial ? 5 : isMuniCorridor ? 0 : (r.t === 1 || r.t === 2 || isCivicArterial ? 1 : 2);
    const streetKey = name || `anon_${bucketIdx}_${r.t}`;
    const width = getRoadWidth(r);

    let vCursor = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      if (!inBounds(ax, az) || !inBounds(bx, bz)) continue;

      const totalDx = bx - ax;
      const totalDz = bz - az;
      const totalLen = Math.hypot(totalDx, totalDz);
      if (totalLen < 0.8) continue;
      if (nodeKey(ax, az) === nodeKey(bx, bz)) continue;

      const eA = getElevation(ax, az);
      const eB = getElevation(bx, bz);
      if (eA < 0.25 && eB < 0.25) continue;

      const fwdX = totalDx / totalLen;
      const fwdZ = totalDz / totalLen;
      const nodeA = registerNode(ax, az, width, bucketIdx, streetKey, fwdX, fwdZ, isVanNess, false, totalLen);
      const nodeB = registerNode(bx, bz, width, bucketIdx, streetKey, -fwdX, -fwdZ, isVanNess, true, totalLen);
      const legA = nodeA.legs[nodeA.legs.length - 1];
      const legB = nodeB.legs[nodeB.legs.length - 1];
      legA.isSplitMarket = isSplitMarket;
      legB.isSplitMarket = isSplitMarket;
      legA.isSplitArterial = isSplitArterial;
      legB.isSplitArterial = isSplitArterial;
      const hgA = isSplitArterial ? getSplitArterialHalfGapAt(name, ax, az, fwdX, fwdZ) : 0;
      const hgB = isSplitArterial ? getSplitArterialHalfGapAt(name, bx, bz, fwdX, fwdZ) : 0;
      legA.halfGap = hgA;
      legB.halfGap = hgB;
      legA.otherNode = nodeB;
      legB.otherNode = nodeA;
      if (isVanNess) {
        nodeA.hasVanNess = true;
        nodeB.hasVanNess = true;
        if (!nodeA.vnDir) nodeA.vnDir = { x: fwdX, z: fwdZ };
        if (!nodeB.vnDir) nodeB.vnDir = { x: fwdX, z: fwdZ };
      }
      if (isSplitMarket) {
        nodeA.hasSplitMarket = true;
        nodeB.hasSplitMarket = true;
        if (!nodeA.mktDir) nodeA.mktDir = { x: fwdX, z: fwdZ };
        if (!nodeB.mktDir) nodeB.mktDir = { x: fwdX, z: fwdZ };
      }
      if (isSplitArterial) {
        nodeA.hasSplitArterial = true;
        nodeB.hasSplitArterial = true;
        if (!nodeA.saDir) nodeA.saDir = { x: fwdX, z: fwdZ, halfGap: hgA };
        if (!nodeB.saDir) nodeB.saDir = { x: fwdX, z: fwdZ, halfGap: hgB };
      }

      validSegs.push({
        roadIdx, segIdx: i, name,
        ax, az, bx, bz, totalDx, totalDz, totalLen, fwdX, fwdZ,
        width, bucketIdx, nodeA, nodeB, vBase: vCursor, isVanNess, isSplitMarket, isSplitArterial,
      });
      vCursor += totalLen / (isVanNess ? 34.0 : 24.0);
    }
  }

  const VAN_NESS_ALLEYS = new Set([
    'dr. tom waddell place', 'redwood street', 'elm street', 'larch street',
    'willow street', 'birch street', 'ivy street', 'olive street', 'fern street',
    'austin street', 'hemlock street', 'cedar street', 'myrtle street',
    'locust street', 'hickory street', 'lily street', 'oak street',
    'alder street', 'cleary court', 'alice b. toklas place', 'beech street',
    'mcdowell road southwest',
  ]);

  for (const node of nodeMap.values()) {
    // Require >= 2 street names OR >= 3 angularly distinct legs so 2-way straight roads never become fake intersections
    let distinctDirs = 0;
    if (node.streets.size < 2) {
      const seen = [];
      for (const leg of node.legs) {
        if (!seen.some((s) => leg.ux * s.ux + leg.uz * s.uz > 0.85)) {
          seen.push(leg);
        }
      }
      distinctDirs = seen.length;
    }
    node.isIntersection = node.streets.size >= 2 || distinctDirs >= 3;
    if (node.hasVanNess) {
      let hasMajorCross = false;
      for (const st of node.streets) {
        if (st === 'van ness avenue') continue;
        if (VAN_NESS_ALLEYS.has(st)) continue;
        if (st.startsWith('anon_')) continue;
        hasMajorCross = true;
        break;
      }
      node.isVanNessMajorX = hasMajorCross;
    }
    if (node.hasSplitMarket) {
      let hasMajorCross = false;
      for (const st of node.streets) {
        if (st === 'market street') continue;
        if (st.startsWith('anon_')) continue;
        hasMajorCross = true;
        break;
      }
      node.isSplitMarketMajorX = hasMajorCross;
    }
    if (node.hasSplitArterial) {
      // Suppress phantom Y-split/merge fork intersections where 1-way splits into 2-way on the same street
      if (node.streets.size === 1) {
        node.isIntersection = false;
        node.isSplitArterialMajorX = false;
      } else {
        node.isSplitArterialMajorX = true;
      }
    }
  }

  // Pass 2: Unified deck elevation + mitered curved ribbons + Van Ness, Split Market & Split Arterial flush trimming
  for (let si = 0; si < validSegs.length; si++) {
    const seg = validSegs[si];
    const { roadIdx, segIdx, name, ax, az, totalLen, fwdX, fwdZ, width, bucketIdx, nodeA, nodeB, vBase, isVanNess, isSplitMarket, isSplitArterial } = seg;
    // Skip short interior cross-street connector segments lying strictly between split carriageways
    if (!isVanNess && nodeA.hasVanNess && nodeB.hasVanNess && totalLen < 28.0) continue;
    if (!isSplitMarket && !isVanNess && nodeA.hasSplitMarket && nodeB.hasSplitMarket && totalLen < 22.0) continue;
    if (!isSplitArterial && !isSplitMarket && !isVanNess && nodeA.hasSplitArterial && nodeB.hasSplitArterial && totalLen < 16.0) continue;

    const swHalf = width / 2 + 1.85;
    // Unified flush deck heights so major roads never stair-step over or slice off smaller roads
    const asphaltLift = bucketIdx === 0 || bucketIdx === 3 || bucketIdx === 4 ? 0.54 : bucketIdx === 1 || bucketIdx === 5 ? 0.53 : 0.52;
    const swLift = 0.34 + (Math.abs(fwdX) > Math.abs(fwdZ) ? 0.015 : 0.0);
    const ux = -fwdZ;
    const uz = fwdX;
    const saRightW = isSplitArterial ? Math.max(3.6, Math.min(6.0, width * 0.48)) : 0;

    // On Van Ness Ave, split Mid-Market & split arterials, only trim ribbons at TRUE through cross-streets
    const intA = isVanNess ? Boolean(nodeA.isVanNessMajorX) : isSplitMarket ? Boolean(nodeA.isSplitMarketMajorX) : isSplitArterial ? Boolean(nodeA.isSplitArterialMajorX) : nodeA.isIntersection;
    const intB = isVanNess ? Boolean(nodeB.isVanNessMajorX) : isSplitMarket ? Boolean(nodeB.isSplitMarketMajorX) : isSplitArterial ? Boolean(nodeB.isSplitArterialMajorX) : nodeB.isIntersection;
    const trimA = intA
      ? Math.min(totalLen * 0.45, isVanNess ? 9.0 : isSplitMarket ? 7.2 : isSplitArterial ? 5.6 : (nodeA.hasVanNess ? (nodeA.isVanNessMajorX ? 7.55 : 9.85) : nodeA.hasSplitMarket ? 6.8 : nodeA.hasSplitArterial ? Math.max(4.5, (nodeA.saDir?.halfGap || 3.5) + 1.5) : nodeA.maxWidth * 0.50))
      : 0;
    const trimB = intB
      ? Math.min(totalLen * 0.45, isVanNess ? 9.0 : isSplitMarket ? 7.2 : isSplitArterial ? 5.6 : (nodeB.hasVanNess ? (nodeB.isVanNessMajorX ? 7.55 : 9.85) : nodeB.hasSplitMarket ? 6.8 : nodeB.hasSplitArterial ? Math.max(4.5, (nodeB.saDir?.halfGap || 3.5) + 1.5) : nodeB.maxWidth * 0.50))
      : 0;

    // Compute smooth miter unit vectors at non-intersection bends shared with same road
    let uStartX = ux, uStartZ = uz;
    let uEndX = ux, uEndZ = uz;
    if (!intA && si > 0) {
      const prev = validSegs[si - 1];
      if (prev.roadIdx === roadIdx && prev.segIdx === segIdx - 1) {
        const m = computeMiterUnit(-prev.fwdZ, prev.fwdX, ux, uz);
        uStartX = m.x;
        uStartZ = m.z;
      }
    }
    if (!intB && si < validSegs.length - 1) {
      const next = validSegs[si + 1];
      if (next.roadIdx === roadIdx && next.segIdx === segIdx + 1) {
        const m = computeMiterUnit(ux, uz, -next.fwdZ, next.fwdX);
        uEndX = m.x;
        uEndZ = m.z;
      }
    }

    const usableLen = totalLen - trimA - trimB;
    if (usableLen > 0.5) {
      const startX = ax + fwdX * trimA;
      const startZ = az + fwdZ * trimA;
      const steps = Math.max(1, Math.ceil(usableLen / 6.0));
      const subDx = fwdX * usableLen;
      const subDz = fwdZ * usableLen;
      const uvScale = isVanNess ? 34.0 : 24.0;
      const halfW = width / 2;

      let vCursor = vBase + trimA / uvScale;
      for (let s = 0; s < steps; s++) {
        const t0 = s / steps;
        const t1 = (s + 1) / steps;
        const x1 = startX + subDx * t0;
        const z1 = startZ + subDz * t0;
        const x2 = startX + subDx * t1;
        const z2 = startZ + subDz * t1;
        const u1x = uStartX + (uEndX - uStartX) * t0;
        const u1z = uStartZ + (uEndZ - uStartZ) * t0;
        const u2x = uStartX + (uEndX - uStartX) * t1;
        const u2z = uStartZ + (uEndZ - uStartZ) * t1;
        const segLen = usableLen / steps;

        const vNext = vCursor + segLen / uvScale;
        if (isVanNess) {
          // Exact per-vertex half-gap so NB & SB meet at the true mathematical centerline everywhere (even around City Hall station bend!)
          const isNB = fwdZ < 0;
          const vnLift = isNB ? 0.542 : 0.538;
          const lw1 = getVanNessHalfGapAt(x1, z1, isNB) + 0.12;
          const lw2 = getVanNessHalfGapAt(x2, z2, isNB) + 0.12;
          pushMiteredAsymQuad(asphaltBuckets[3], x1, z1, x2, z2, u1x, u1z, u2x, u2z, lw1, 7.4, vnLift, vCursor, vNext, lw2);
        } else if (isSplitMarket) {
          // Unified split Mid-Market carriageway: leftW=6.8 seals center gap (12.9 m apart), NE/SW lift separation stops z-fighting
          const mLift = fwdX > 0 ? 0.542 : 0.538;
          pushMiteredAsymQuad(asphaltBuckets[4], x1, z1, x2, z2, u1x, u1z, u2x, u2z, 6.8, 6.6, mLift, vCursor, vNext);
        } else if (isSplitArterial) {
          // Unified split dual-carriageway arterial (e.g. Columbus Ave): exact per-vertex half-gap seals center into ONE double-yellow line!
          const saLift = (fwdX + fwdZ * 0.37) >= 0 ? 0.534 : 0.530;
          const lw1 = getSplitArterialHalfGapAt(name, x1, z1, fwdX, fwdZ) + 0.14;
          const lw2 = getSplitArterialHalfGapAt(name, x2, z2, fwdX, fwdZ) + 0.14;
          pushMiteredAsymQuad(asphaltBuckets[5], x1, z1, x2, z2, u1x, u1z, u2x, u2z, lw1, saRightW, saLift, vCursor, vNext, lw2);
        } else {
          pushMiteredQuad(asphaltBuckets[bucketIdx], x1, z1, x2, z2, u1x * halfW, u1z * halfW, u2x * halfW, u2z * halfW, asphaltLift, vCursor, vNext);
        }
        vCursor = vNext;
      }
    }

    // Trim sidewalks cleanly to the perpendicular cross-street curb line (0.48 * crossW)
    // so crossing sidewalks meet squarely as crisp continuous corners with zero circular bulges
    const getCrossWidth = (node, fx, fz) => {
      let cw = 0;
      for (let li = 0; li < node.legs.length; li++) {
        const l = node.legs[li];
        if (Math.abs(l.ux * fx + l.uz * fz) < 0.72 && l.width > cw) cw = l.width;
      }
      return cw > 0 ? cw : node.maxWidth;
    };
    const swTrimA = intA
      ? Math.min(totalLen * 0.48, (!isVanNess && nodeA.hasVanNess) ? 9.85 : (!isSplitMarket && nodeA.hasSplitMarket) ? 8.7 : getCrossWidth(nodeA, fwdX, fwdZ) * 0.48)
      : 0;
    const swTrimB = intB
      ? Math.min(totalLen * 0.48, (!isVanNess && nodeB.hasVanNess) ? 9.85 : (!isSplitMarket && nodeB.hasSplitMarket) ? 8.7 : getCrossWidth(nodeB, fwdX, fwdZ) * 0.48)
      : 0;
    const swUsable = totalLen - swTrimA - swTrimB;
    if (swUsable > 0.5) {
      const startX = ax + fwdX * swTrimA;
      const startZ = az + fwdZ * swTrimA;
      const steps = Math.max(1, Math.ceil(swUsable / 6.0));
      const subDx = fwdX * swUsable;
      const subDz = fwdZ * swUsable;
      for (let s = 0; s < steps; s++) {
        const t0 = s / steps;
        const t1 = (s + 1) / steps;
        const x1 = startX + subDx * t0;
        const z1 = startZ + subDz * t0;
        const x2 = startX + subDx * t1;
        const z2 = startZ + subDz * t1;
        const u1x = uStartX + (uEndX - uStartX) * t0;
        const u1z = uStartZ + (uEndZ - uStartZ) * t0;
        const u2x = uStartX + (uEndX - uStartX) * t1;
        const u2z = uStartZ + (uEndZ - uStartZ) * t1;
        if (isVanNess) {
          // Outer-only sidewalk on Van Ness Ave (no center median sidewalks!)
          pushMiteredSingleSidewalk(sidewalkGeoms, x1, z1, x2, z2, u1x, u1z, u2x, u2z, 7.4, 9.8, swLift, 1.25);
        } else if (isSplitMarket) {
          // Outer-only sidewalk on split Mid-Market (no center colliding sidewalks!)
          pushMiteredSingleSidewalk(sidewalkGeoms, x1, z1, x2, z2, u1x, u1z, u2x, u2z, 6.6, 8.6, swLift, 1.25);
        } else if (isSplitArterial) {
          // Outer-only sidewalk on split dual-carriageway arterials (e.g. Columbus Ave)
          pushMiteredSingleSidewalk(sidewalkGeoms, x1, z1, x2, z2, u1x, u1z, u2x, u2z, saRightW, saRightW + 1.85, swLift, 1.25);
        } else {
          pushMiteredQuad(sidewalkGeoms, x1, z1, x2, z2, u1x * swHalf, u1z * swHalf, u2x * swHalf, u2z * swHalf, swLift, 0, 1);
          pushMiteredCurbSkirts(sidewalkGeoms, x1, z1, x2, z2, u1x * swHalf, u1z * swHalf, u2x * swHalf, u2z * swHalf, swLift, 1.25);
        }
      }
    }
  }

  // Seamless terrain-draped intersection boxes + leg connector flares + rounded corner aprons
  // Only TRUE multi-street intersections get top-priority asphalt boxes; smooth same-street bends
  // keep their lane markings / red Muni transit lanes completely crisp and unobstructed!
  const bendAsphaltGeoms = [];
  const trueHubs = [];
  for (const node of nodeMap.values()) {
    if (node.legs.length < 2) continue;
    const hubR = node.maxWidth * 0.55;
    const diskSegs = hubR >= 9 ? 16 : 12;

    if (node.isIntersection && (!node.hasVanNess || node.isVanNessMajorX) && (!node.hasSplitMarket || node.isSplitMarketMajorX)) {
      trueHubs.push(node);
      pushDrapedDisk(hubAsphaltGeoms, node.x, node.z, hubR, diskSegs, 0.56);

      // Bridge NB & SB Van Ness major cross-street hubs into ONE seamless dark-asphalt intersection box
      if (node.hasVanNess && node.isVanNessMajorX && node.vnDir) {
        const vx = node.vnDir.x;
        const vz = node.vnDir.z;
        const uvnX = -vz;
        const uvnZ = vx;
        const span = 9.0;
        pushDrapedAsymQuad(
          hubAsphaltGeoms,
          node.x - vx * span, node.z - vz * span,
          node.x + vx * span, node.z + vz * span,
          uvnX, uvnZ,
          10.8, 7.55,
          0.56, 0, 1
        );
      }

      // Bridge NE & SW split Mid-Market major cross-street hubs into ONE unified intersection box
      if (node.hasSplitMarket && node.isSplitMarketMajorX && node.mktDir) {
        const mx = node.mktDir.x;
        const mz = node.mktDir.z;
        const umX = -mz;
        const umZ = mx;
        const span = 7.4;
        pushDrapedAsymQuad(
          hubAsphaltGeoms,
          node.x - mx * span, node.z - mz * span,
          node.x + mx * span, node.z + mz * span,
          umX, umZ,
          7.5, 6.8,
          0.56, 0, 1
        );
      }

      // Bridge split dual-carriageway arterial cross-street hubs (e.g. Broadway & Columbus) into ONE flush intersection box
      if (node.hasSplitArterial && node.isSplitArterialMajorX && node.saDir) {
        const sx = node.saDir.x;
        const sz = node.saDir.z;
        const usaX = -sz;
        const usaZ = sx;
        const span = 6.2;
        const bridgeLeft = Math.min(6.4, (node.saDir.halfGap || 4.0) + 0.35);
        pushDrapedAsymQuad(
          hubAsphaltGeoms,
          node.x - sx * span, node.z - sz * span,
          node.x + sx * span, node.z + sz * span,
          usaX, usaZ,
          bridgeLeft, 5.8,
          0.56, 0, 1
        );
      }

      for (const leg of node.legs) {
        const reach = node.maxWidth * 0.50 + 0.9;
        const lx = -leg.uz * (leg.width * 0.5);
        const lz = leg.ux * (leg.width * 0.5);
        const flareSteps = Math.max(1, Math.ceil(reach / 5.0));
        for (let fs = 0; fs < flareSteps; fs++) {
          const d0 = (fs / flareSteps) * reach;
          const d1 = ((fs + 1) / flareSteps) * reach;
          const fx1 = node.x + leg.ux * d0, fz1 = node.z + leg.uz * d0;
          const fx2 = node.x + leg.ux * d1, fz2 = node.z + leg.uz * d1;
          pushDrapedQuad(hubAsphaltGeoms, fx1, fz1, fx2, fz2, lx, lz, 0.56, (d0 / reach) * 0.5, (d1 / reach) * 0.5);
        }
      }
    } else if (!node.hasVanNess && !node.hasSplitMarket && !node.hasSplitArterial) {
      // Only add bend fill & matching-width sidewalk cap at genuine bends (> ~16 deg); skip straight mid-block nodes
      const l0 = node.legs[0];
      const l1 = node.legs[1];
      if (l0 && l1 && l0.ux * l1.ux + l0.uz * l1.uz > -0.96) {
        pushDrapedDisk(bendAsphaltGeoms, node.x, node.z, node.maxWidth * 0.50, 10, 0.515);
        pushDrapedDisk(hubSidewalkGeoms, node.x, node.z, node.maxWidth * 0.50 + 1.85, diskSegs, 0.32);
      }
    }

    if (node.isIntersection && !node.hasVanNess && !node.hasSplitMarket && !node.hasSplitArterial) {
      // Small inner under-asphalt fill strictly inside swHalf so it never bulges past straight corner sidewalks
      pushDrapedDisk(hubSidewalkGeoms, node.x, node.z, node.maxWidth * 0.50 + 0.4, diskSegs, 0.32);
    }
  }

  // Merge subtle under-ribbon bend pads (1 draw call)
  if (bendAsphaltGeoms.length) {
    const mergedBends = mergeGeometries(bendAsphaltGeoms, false);
    bendAsphaltGeoms.forEach((g) => g.dispose());
    const bendMat = new THREE.MeshStandardMaterial({
      color: 0x4b535c,
      roughness: 0.9,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: 0,
      polygonOffsetUnits: 0,
    });
    const bendMesh = new THREE.Mesh(mergedBends, bendMat);
    bendMesh.receiveShadow = true;
    bendMesh.name = 'OSMBendPads';
    group.add(bendMesh);
  }

  // Merge Sidewalks (1 draw call)
  const allSidewalks = sidewalkGeoms.concat(hubSidewalkGeoms);
  if (allSidewalks.length) {
    const mergedSW = mergeGeometries(allSidewalks, false);
    allSidewalks.forEach((g) => g.dispose());
    const swMat = new THREE.MeshStandardMaterial({
      color: 0xd0c9bd,
      roughness: 0.92,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 2,
    });
    const swMesh = new THREE.Mesh(mergedSW, swMat);
    swMesh.receiveShadow = true;
    swMesh.name = 'OSMSidewalks';
    group.add(swMesh);
  }

  // Merge Intersection Asphalt Hubs (1 draw call, top priority flush worn asphalt!)
  if (hubAsphaltGeoms.length) {
    const mergedHubs = mergeGeometries(hubAsphaltGeoms, false);
    hubAsphaltGeoms.forEach((g) => g.dispose());
    const hubTex = createJunctionAsphaltTexture();
    const hubMat = new THREE.MeshStandardMaterial({
      map: hubTex,
      roughness: 0.89,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -5,
    });
    const hubMesh = new THREE.Mesh(mergedHubs, hubMat);
    hubMesh.receiveShadow = true;
    hubMesh.name = 'OSMJunctionHubs';
    group.add(hubMesh);
  }

  // Node-centric SFMTA crosswalks (continental zebra + approach stop lines), yellow ADA ramps,
  // AB 413 daylighting red curbs & major-intersection mast-arm traffic signals!
  const placedCW = new Map();
  const cwCell = 6.0;
  const markAndCheckCW = (mx, mz) => {
    const gx = Math.round(mx / cwCell);
    const gz = Math.round(mz / cwCell);
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const list = placedCW.get(`${gx + dx},${gz + dz}`);
        if (list) {
          for (const [px, pz] of list) {
            if (Math.hypot(mx - px, mz - pz) < 8.2) return false;
          }
        }
      }
    }
    const key = `${gx},${gz}`;
    if (!placedCW.has(key)) placedCW.set(key, []);
    placedCW.get(key).push([mx, mz]);
    return true;
  };

  const placedSignals = new Map();
  const sigCell = 40.0;
  const canPlaceSignal = (nx, nz) => {
    const gx = Math.round(nx / sigCell);
    const gz = Math.round(nz / sigCell);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = placedSignals.get(`${gx + dx},${gz + dz}`);
        if (list) {
          for (const [px, pz] of list) {
            if (Math.hypot(nx - px, nz - pz) < 38.0) return false;
          }
        }
      }
    }
    const key = `${gx},${gz}`;
    if (!placedSignals.has(key)) placedSignals.set(key, []);
    placedSignals.get(key).push([nx, nz]);
    return true;
  };

  for (const node of nodeMap.values()) {
    if (!node.isIntersection) continue;
    if (node.hasVanNess && !node.isVanNessMajorX) continue;
    if (!inBounds(node.x, node.z)) continue;

    // Deduplicate angularly aligned legs (keep widest / highest-tier leg per sector)
    const uniqueLegs = [];
    for (const leg of node.legs) {
      let merged = false;
      for (let i = 0; i < uniqueLegs.length; i++) {
        const ex = uniqueLegs[i];
        if (leg.ux * ex.ux + leg.uz * ex.uz > 0.85) {
          if (leg.width > ex.width || (leg.width === ex.width && leg.isVanNess)) {
            uniqueLegs[i] = leg;
          }
          merged = true;
          break;
        }
      }
      if (!merged) uniqueLegs.push(leg);
    }

    const wantSignals = node.maxWidth >= 9.6 && canPlaceSignal(node.x, node.z);
    let signalCountForNode = 0;

    const getBlockLength = (startNode, startLeg) => {
      let total = startLeg.segLen || 0;
      let prev = startNode;
      let curr = startLeg.otherNode;
      let dirX = startLeg.ux;
      let dirZ = startLeg.uz;
      for (let hop = 0; hop < 6 && curr && !curr.isIntersection; hop++) {
        let nextLeg = null;
        let bestDot = 0.75;
        for (const cand of curr.legs) {
          if (cand.otherNode === prev) continue;
          const dot = cand.ux * dirX + cand.uz * dirZ;
          if (dot > bestDot) {
            bestDot = dot;
            nextLeg = cand;
          }
        }
        if (!nextLeg) break;
        total += nextLeg.segLen || 0;
        dirX = nextLeg.ux;
        dirZ = nextLeg.uz;
        prev = curr;
        curr = nextLeg.otherNode;
      }
      return total;
    };

    for (const leg of uniqueLegs) {
      // Skip short internal splitter/triangle connectors between two adjacent REAL intersections
      // (walk collinear mid-block OSM splits so stop-bar vertices never suppress crosswalks!)
      const blockLen = getBlockLength(node, leg);
      if (!leg.isVanNess && !leg.isSplitMarket && blockLen > 0 && blockLen < 17.0) continue;
      // Skip inward cross-street connector legs lying inside the unified Van Ness or Split Market intersection box
      if (!leg.isVanNess && node.hasVanNess && node.isVanNessMajorX && node.vnDir) {
        const outX = -node.vnDir.z;
        const outZ = node.vnDir.x;
        const legDotOut = leg.ux * outX + leg.uz * outZ;
        if (legDotOut < 0.15) continue;
      }
      if (!leg.isSplitMarket && node.hasSplitMarket && node.isSplitMarketMajorX && node.mktDir) {
        const outX = -node.mktDir.z;
        const outZ = node.mktDir.x;
        const legDotOut = leg.ux * outX + leg.uz * outZ;
        if (legDotOut < 0.15) continue;
      }
      if (!leg.isSplitArterial && node.hasSplitArterial && node.isSplitArterialMajorX && node.saDir) {
        const outX = -node.saDir.z;
        const outZ = node.saDir.x;
        const legDotOut = leg.ux * outX + leg.uz * outZ;
        if (legDotOut < 0.15) continue;
      }

      const rx = -leg.uz;
      const rz = leg.ux;
      let crossW = node.maxWidth;
      let foundPerp = false;
      for (const other of uniqueLegs) {
        if (other === leg) continue;
        if (Math.abs(leg.ux * other.ux + leg.uz * other.uz) < 0.72) {
          if (!foundPerp || other.width > crossW) {
            crossW = other.width;
            foundPerp = true;
          }
        }
      }

      let setback;
      let cwLen;
      let leftW;
      let rightW;
      let bucketKey;
      let rampSides;
      let redCurbSide = null;

      if (leg.isVanNess) {
        setback = 9.1;
        cwLen = 4.2;
        leftW = leg.isOneWayApproach ? 7.0 : 8.8;
        rightW = leg.isOneWayApproach ? 8.8 : 7.0;
        bucketKey = leg.isOneWayApproach ? 'oneway' : 'exit';
        const outerSide = leg.isOneWayApproach ? -1 : 1;
        rampSides = [outerSide];
        if (leg.isOneWayApproach) redCurbSide = outerSide;
      } else if (leg.isSplitMarket) {
        setback = 7.5;
        cwLen = 4.0;
        leftW = leg.isOneWayApproach ? 6.2 : 6.5;
        rightW = leg.isOneWayApproach ? 6.5 : 6.2;
        bucketKey = leg.isOneWayApproach ? 'oneway' : 'exit';
        const outerSide = leg.isOneWayApproach ? -1 : 1;
        rampSides = [outerSide];
      } else if (leg.isSplitArterial) {
        setback = Math.max(5.2, crossW * 0.50 + 0.4);
        cwLen = 4.0;
        const medW = Math.max(2.2, Math.min(5.2, (leg.halfGap || 3.8) - 0.1));
        const outW = Math.max(3.2, Math.min(5.6, leg.width * 0.48 - 0.35));
        leftW = leg.isOneWayApproach ? outW : medW;
        rightW = leg.isOneWayApproach ? medW : outW;
        bucketKey = leg.isOneWayApproach ? 'oneway' : 'exit';
        rampSides = [leg.isOneWayApproach ? -1 : 1];
      } else if (node.hasVanNess && node.isVanNessMajorX) {
        setback = 7.8;
        cwLen = 4.2;
        const hw = Math.max(1.8, leg.width * 0.5 - 0.35);
        leftW = hw;
        rightW = hw;
        bucketKey = leg.width >= 7.5 ? 'twoway' : 'standard';
        rampSides = leg.width >= 7.5 ? [-1, 1] : [];
        if (leg.width >= 7.5) redCurbSide = -1;
      } else {
        setback = Math.max(4.4, crossW * 0.50 + 0.35);
        const isCont = leg.width >= 7.5;
        cwLen = isCont ? 4.2 : 3.2;
        const hw = Math.max(1.8, leg.width * 0.5 - 0.35);
        leftW = hw;
        rightW = hw;
        bucketKey = isCont ? 'twoway' : 'standard';
        rampSides = isCont ? [-1, 1] : [];
        if (isCont) redCurbSide = -1;
      }

      const d0 = setback;
      const d1 = setback + cwLen;
      const dMid = (d0 + d1) * 0.5;
      const midX = node.x + leg.ux * dMid;
      const midZ = node.z + leg.uz * dMid;
      if (!inBounds(midX, midZ)) continue;
      if (getElevation(midX, midZ) < 0.35) continue;
      // Skip crosswalks landing inside a DIFFERENT intersection's asphalt hub disk
      let hitsOtherHub = false;
      for (const other of trueHubs) {
        if (other === node) continue;
        if (Math.hypot(midX - other.x, midZ - other.z) < other.maxWidth * 0.52 + 1.0) {
          hitsOtherHub = true;
          break;
        }
      }
      if (hitsOtherHub) continue;
      if (!markAndCheckCW(midX, midZ)) continue;

      const cx1 = node.x + leg.ux * d0, cz1 = node.z + leg.uz * d0;
      const cx2 = node.x + leg.ux * d1, cz2 = node.z + leg.uz * d1;
      pushDrapedAsymQuad(cwBuckets[bucketKey], cx1, cz1, cx2, cz2, rx, rz, leftW, rightW, 0.58, 0, 1);
      traffic.addStopLine({ x: cx2, z: cz2, ux: leg.ux, uz: leg.uz });

      // Yellow ADA Tactile Curb Ramp Pads on sidewalk corners flanking continental crosswalks
      for (const side of rampSides) {
        const edgeDist = side > 0 ? rightW : leftW;
        const padCenterOff = side * (edgeDist + 0.95);
        const rpx = node.x + leg.ux * (setback + cwLen * 0.55) + rx * padCenterOff;
        const rpz = node.z + leg.uz * (setback + cwLen * 0.55) + rz * padCenterOff;
        if (getElevation(rpx, rpz) > 0.35) {
          pushDrapedQuad(
            adaRampGeoms,
            rpx - leg.ux * 0.95, rpz - leg.uz * 0.95,
            rpx + leg.ux * 0.95, rpz + leg.uz * 0.95,
            rx * 0.55, rz * 0.55,
            0.39, 0, 1
          );
        }
      }

      // SFMTA AB 413 Daylighting Red Curbs approaching continental crosswalks
      if (redCurbSide !== null) {
        const edgeDist = redCurbSide > 0 ? rightW : leftW;
        const curbOff = redCurbSide * (edgeDist + 0.42);
        const rc0 = d1 + 0.4;
        const rc1 = d1 + 5.6;
        const rcx1 = node.x + leg.ux * rc0 + rx * curbOff;
        const rcz1 = node.z + leg.uz * rc0 + rz * curbOff;
        const rcx2 = node.x + leg.ux * rc1 + rx * curbOff;
        const rcz2 = node.z + leg.uz * rc1 + rz * curbOff;
        if (getElevation(rcx1, rcz1) > 0.35 && getElevation(rcx2, rcz2) > 0.35) {
          pushDrapedQuad(redCurbGeoms, rcx1, rcz1, rcx2, rcz2, rx * 0.24, rz * 0.24, 0.40, 0, 1);
        }
      }

      // Dark-slate Mast-Arm Traffic Signals at major arterial intersections (max 2 opposing per node)
      if (wantSignals && signalCountForNode < 2 && leg.width >= 8.0) {
        const side = leg.isVanNess ? (leg.isOneWayApproach ? -1 : 1) : -1;
        const edgeDist = side > 0 ? rightW : leftW;
        const sDist = setback + cwLen * 0.45;
        const sx = node.x + leg.ux * sDist + rx * side * (edgeDist + 1.45);
        const sz = node.z + leg.uz * sDist + rz * side * (edgeDist + 1.45);
        if (
          inBounds(sx, sz) &&
          getElevation(sx, sz) > 0.4 &&
          (!roadIndex || !roadIndex.isOnRoadAsphalt(sx, sz, 0.2))
        ) {
          const inX = -side * rx;
          const inZ = -side * rz;
          signalPlacements.push({
            x: sx,
            y: roadYAt(sx, sz, 0.34),
            z: sz,
            yaw: Math.atan2(-inZ, inX),
            node,
            ux: leg.ux,
            uz: leg.uz,
          });
          signalCountForNode++;
        }
      }
    }
  }

  // Merge 4 Crosswalk Texture Variants (continental two-way, one-way, exit-only, standard local)
  const cwVariantNames = {
    twoway: 'continental_twoway',
    oneway: 'continental_oneway',
    exit: 'continental_exit',
    standard: 'standard',
  };
  for (const key of ['twoway', 'oneway', 'exit', 'standard']) {
    const geoms = cwBuckets[key];
    if (!geoms.length) continue;
    const mergedCW = mergeGeometries(geoms, false);
    geoms.forEach((g) => g.dispose());
    const cwTex = createStopCrosswalkTexture(cwVariantNames[key]);
    const cwMat = new THREE.MeshStandardMaterial({
      map: cwTex,
      transparent: true,
      roughness: 0.84,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -6,
      polygonOffsetUnits: -6,
    });
    const cwMesh = new THREE.Mesh(mergedCW, cwMat);
    cwMesh.receiveShadow = true;
    cwMesh.name = `OSMCrosswalks_${key}`;
    group.add(cwMesh);
  }

  // Merge Yellow ADA Tactile Curb Ramps (1 draw call)
  if (adaRampGeoms.length) {
    const mergedADA = mergeGeometries(adaRampGeoms, false);
    adaRampGeoms.forEach((g) => g.dispose());
    const adaMat = new THREE.MeshStandardMaterial({
      color: 0xeab82e,
      roughness: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const adaMesh = new THREE.Mesh(mergedADA, adaMat);
    adaMesh.name = 'OSMADACurbRamps';
    group.add(adaMesh);
  }

  // Merge SFMTA AB 413 Daylighting Red Curbs (1 draw call)
  if (redCurbGeoms.length) {
    const mergedRC = mergeGeometries(redCurbGeoms, false);
    redCurbGeoms.forEach((g) => g.dispose());
    const rcMat = new THREE.MeshStandardMaterial({
      color: 0xc8362e,
      roughness: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const rcMesh = new THREE.Mesh(mergedRC, rcMat);
    rcMesh.name = 'OSMDaylightingRedCurbs';
    group.add(rcMesh);
  }

  // Instanced Dark-Slate SF Mast-Arm Traffic Signals (3 draw calls total!)
  if (signalPlacements.length > 0) {
    const poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 6.8, 6);
    poleGeo.translate(0, 3.4, 0);
    const armGeo = new THREE.BoxGeometry(4.6, 0.14, 0.14);
    armGeo.translate(2.3, 6.45, 0);
    const headGeo = new THREE.BoxGeometry(0.72, 1.95, 0.4);
    headGeo.translate(2.9, 5.9, 0);
    const sigFrameParts = [poleGeo, armGeo, headGeo].map((g) => (g.index ? g.toNonIndexed() : g));
    const sigFrameGeo = mergeGeometries(sigFrameParts, false);
    sigFrameParts.forEach((g) => g.dispose());

    const sigFrameMat = new THREE.MeshStandardMaterial({ color: 0x2e363e, roughness: 0.5, metalness: 0.55 });
    const sigFrameInst = new THREE.InstancedMesh(sigFrameGeo, sigFrameMat, signalPlacements.length);
    const sigDummy = new THREE.Object3D();
    signalPlacements.forEach((s, i) => {
      sigDummy.position.set(s.x, s.y, s.z);
      sigDummy.rotation.set(0, s.yaw, 0);
      sigDummy.scale.set(1, 1, 1);
      sigDummy.updateMatrix();
      sigFrameInst.setMatrixAt(i, sigDummy.matrix);
    });
    group.add(sigFrameInst);

    // Red, yellow and green on both faces; traffic.js lights them
    signalPlacements.forEach((s) => {
      sigDummy.position.set(s.x, s.y, s.z);
      sigDummy.rotation.set(0, s.yaw, 0);
      sigDummy.updateMatrix();
      const lens = (y) => [-0.2, 0.2].map((z) => new THREE.Vector3(2.9, y, z).applyMatrix4(sigDummy.matrix));
      traffic.addHead({ x: s.node.x, z: s.node.z, ux: s.ux, uz: s.uz, lamps: { red: lens(6.5), yellow: lens(5.9), green: lens(5.3) } });
    });
  }

  // Merge 5 Asphalt Road Tiers with crisp procedural lane-marked textures (3 = Van Ness BRT, 4 = Split Mid-Market)
  const roadTex0 = createRoadTexture('muni');
  const roadTex1 = createRoadTexture('arterial');
  const roadTex2 = createRoadTexture('local');
  const roadTex3 = createRoadTexture('vanness');
  const roadTex4 = createRoadTexture('muni_half');
  const roadTex5 = createRoadTexture('arterial_half');
  const roadTextures = [roadTex0, roadTex1, roadTex2, roadTex3, roadTex4, roadTex5];

  for (let t = 0; t <= 5; t++) {
    const geoms = asphaltBuckets[t];
    if (!geoms.length) continue;
    const merged = mergeGeometries(geoms, false);
    geoms.forEach((g) => g.dispose());
    const mat = new THREE.MeshStandardMaterial({
      map: roadTextures[t],
      roughness: 0.88,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -2 - (t >= 3 ? 0 : t),
      polygonOffsetUnits: -2,
    });
    const mesh = new THREE.Mesh(merged, mat);
    mesh.receiveShadow = true;
    mesh.name = `OSMRoadsTier${t}`;
    group.add(mesh);
  }

  // 1b. Grounded Terrain-Draped F-Market Boarding Islands with Sloped Boarding Steps & Heritage Shelters
  if (fMarketIslandAnchors.length > 0) {
    const dtMktSegs = validSegs.filter((s) => s.name === 'market street' && !s.isSplitMarket);
    const islandDeckGeoms = [];
    const islandYellowGeoms = [];
    const islGroup = new THREE.Group();
    islGroup.name = 'FMarketBoardingIslands';

    const pushDrapedIslandBlock = (bucket, cx, cz, fx, fz, rx, rz, t0, t1, wLeft, wRight, topLift, botLift) => {
      const p0x = cx + fx * t0, p0z = cz + fz * t0;
      const p1x = cx + fx * t1, p1z = cz + fz * t1;
      const l0x = p0x - rx * wLeft, l0z = p0z - rz * wLeft;
      const r0x = p0x + rx * wRight, r0z = p0z + rz * wRight;
      const l1x = p1x - rx * wLeft, l1z = p1z - rz * wLeft;
      const r1x = p1x + rx * wRight, r1z = p1z + rz * wRight;
      const lt0 = roadYAt(l0x, l0z, topLift), rt0 = roadYAt(r0x, r0z, topLift);
      const lt1 = roadYAt(l1x, l1z, topLift), rt1 = roadYAt(r1x, r1z, topLift);
      const lb0 = roadYAt(l0x, l0z, botLift), rb0 = roadYAt(r0x, r0z, botLift);
      const lb1 = roadYAt(l1x, l1z, botLift), rb1 = roadYAt(r1x, r1z, botLift);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([
        // Top cap
        l0x, lt0, l0z, r0x, rt0, r0z, r1x, rt1, r1z,
        l0x, lt0, l0z, r1x, rt1, r1z, l1x, lt1, l1z,
        // Left skirt
        l0x, lt0, l0z, l1x, lt1, l1z, l1x, lb1, l1z,
        l0x, lt0, l0z, l1x, lb1, l1z, l0x, lb0, l0z,
        // Right skirt
        r0x, rt0, r0z, r0x, rb0, r0z, r1x, rb1, r1z,
        r0x, rt0, r0z, r1x, rb1, r1z, r1x, rt1, r1z,
        // Front & back risers
        l0x, lt0, l0z, l0x, lb0, l0z, r0x, rb0, r0z,
        l0x, lt0, l0z, r0x, rb0, r0z, r0x, rt0, r0z,
        l1x, lt1, l1z, r1x, rt1, r1z, r1x, rb1, r1z,
        l1x, lt1, l1z, r1x, rb1, r1z, l1x, lb1, l1z,
      ], 3));
      g.computeVertexNormals();
      bucket.push(g);
    };

    const islPostMat = new THREE.MeshStandardMaterial({ color: 0x262d34, roughness: 0.48, metalness: 0.62 });
    const islGlassMat = new THREE.MeshStandardMaterial({
      color: 0xaad4e6,
      roughness: 0.14,
      metalness: 0.32,
      transparent: true,
      opacity: 0.52,
    });
    const islBenchMat = new THREE.MeshStandardMaterial({ color: 0x7c5434, roughness: 0.72 });
    const islGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfff5db,
      emissive: 0xffd888,
      emissiveIntensity: 0.4,
    });
    const islSignMat = new THREE.MeshStandardMaterial({ color: 0x1d6a50, roughness: 0.45 });
    transitNightMats.push({ mat: islGlowMat, max: 1.9 });

    for (const anchor of fMarketIslandAnchors) {
      let bestSeg = null;
      let bestDist = Infinity;
      let bestProj = null;
      for (const s of dtMktSegs) {
        const t = Math.max(0, Math.min(s.totalLen, (anchor.x - s.ax) * s.fwdX + (anchor.z - s.az) * s.fwdZ));
        const px = s.ax + s.fwdX * t;
        const pz = s.az + s.fwdZ * t;
        const d = Math.hypot(anchor.x - px, anchor.z - pz);
        if (d < bestDist) {
          bestDist = d;
          bestSeg = s;
          bestProj = { x: px, z: pz };
        }
      }
      if (!bestSeg || bestDist > 18.0) continue;

      const fx = bestSeg.fwdX;
      const fz = bestSeg.fwdZ;
      const rx = -fz;
      const rz = fx;
      let cx = bestProj.x;
      let cz = bestProj.z;

      // Ensure strict mid-block clearance from all intersection hubs (never overlaps crosswalks!)
      const isClear = (px, pz) => trueHubs.every((h) => Math.hypot(px - h.x, pz - h.z) >= 22.0);
      if (!isClear(cx, cz)) {
        let nudged = false;
        for (const shift of [5, -5, 10, -10, 15, -15]) {
          const tx = cx + fx * shift;
          const tz = cz + fz * shift;
          if (isClear(tx, tz)) {
            cx = tx;
            cz = tz;
            nudged = true;
            break;
          }
        }
        if (!nudged) continue;
      }

      // Position strictly on the outer edge of the red Muni transit lane
      const ix = cx + rx * (anchor.side * 2.55);
      const iz = cz + rz * (anchor.side * 2.55);
      if (!inBounds(ix, iz) || getElevation(ix, iz) < 0.35) continue;

      const hw = 0.68; // 1.36 m wide slim F-Market boarding island
      const platHalfLen = 8.4; // 16.8 m main deck
      const stepsN = 6;
      for (let i = 0; i < stepsN; i++) {
        const t0 = -platHalfLen + (i / stepsN) * (platHalfLen * 2);
        const t1 = -platHalfLen + ((i + 1) / stepsN) * (platHalfLen * 2);
        pushDrapedIslandBlock(islandDeckGeoms, ix, iz, fx, fz, rx, rz, t0, t1, hw, hw, 0.88, 0.10);
      }

      // 3 crisp grounded boarding steps tapering flush into asphalt (0.88 -> 0.76 -> 0.64 -> 0.52 m) at BOTH ends
      for (const endDir of [-1, 1]) {
        const stepDefs = [
          [platHalfLen, platHalfLen + 0.85, 0.76],
          [platHalfLen + 0.85, platHalfLen + 1.70, 0.64],
          [platHalfLen + 1.70, platHalfLen + 2.55, 0.52],
        ];
        for (const [d0, d1, topL] of stepDefs) {
          const a = endDir > 0 ? d0 : -d1;
          const b = endDir > 0 ? d1 : -d0;
          pushDrapedIslandBlock(islandDeckGeoms, ix, iz, fx, fz, rx, rz, a, b, hw, hw, topL, 0.10);
        }
      }

      // Yellow ADA tactile safety strip along the track-facing edge (-anchor.side)
      const trackSide = -anchor.side;
      const yLeft = trackSide < 0 ? hw : -hw + 0.24;
      const yRight = trackSide < 0 ? -hw + 0.24 : hw;
      pushDrapedIslandBlock(islandYellowGeoms, ix, iz, fx, fz, rx, rz, -platHalfLen + 0.1, platHalfLen - 0.1, yLeft, yRight, 0.90, 0.86);

      // Heritage F-Market shelter seated flush on exact platform elevation
      const shY = roadYAt(ix, iz, 0.88);
      const sg = new THREE.Group();
      sg.position.set(ix, shY, iz);
      sg.rotation.y = Math.atan2(fx, fz);
      for (const pz of [-2.4, 2.4]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.9, 6), islPostMat);
        p.position.set(anchor.side * 0.42, 1.45, pz);
        sg.add(p);
      }
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.12, 5.6), islGlassMat);
      canopy.position.set(0, 2.92, 0);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.1, 5.7), islPostMat);
      frame.position.set(0, 2.86, 0);
      const lightBar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 4.6), islGlowMat);
      lightBar.position.set(0, 2.78, 0);
      const bench = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.48, 2.8), islBenchMat);
      bench.position.set(anchor.side * 0.16, 0.24, 0);
      const sPole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 3.0, 6), islPostMat);
      sPole.position.set(0, 1.5, -5.8);
      const sDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 12), islSignMat);
      sDisc.rotation.z = Math.PI / 2;
      sDisc.position.set(0, 2.95, -5.8);
      sg.add(canopy, frame, lightBar, bench, sPole, sDisc);
      islGroup.add(sg);
    }

    if (islandDeckGeoms.length) {
      const mDeck = mergeGeometries(islandDeckGeoms, false);
      islandDeckGeoms.forEach((g) => g.dispose());
      const deckMesh = new THREE.Mesh(mDeck, new THREE.MeshStandardMaterial({ color: 0xc8c2b4, roughness: 0.88 }));
      deckMesh.receiveShadow = true;
      deckMesh.name = 'FMarketIslandDecks';
      islGroup.add(deckMesh);
    }
    if (islandYellowGeoms.length) {
      const mYel = mergeGeometries(islandYellowGeoms, false);
      islandYellowGeoms.forEach((g) => g.dispose());
      const yelMesh = new THREE.Mesh(mYel, new THREE.MeshStandardMaterial({
        color: 0xebb82e,
        roughness: 0.72,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      }));
      yelMesh.name = 'FMarketIslandTactile';
      islGroup.add(yelMesh);
    }
    group.add(islGroup);
  }

  // 2. Real OSM Surface Tram / Cable-Car Steel Rails (skip underground subways & drape flush <= 6 m)
  const tramGeoms = [];
  for (const tr of roadsData?.trams || []) {
    const tName = (tr.n || '').toLowerCase();
    if (tName.includes('metro') || tName.includes('central subway')) continue;
    const pts = tr.p;
    if (!pts || pts.length < 2) continue;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, z1] = pts[i];
      const [x2, z2] = pts[i + 1];
      if (!inBounds(x1, z1) || !inBounds(x2, z2)) continue;
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 0.8) continue;
      const ux = -dz / len;
      const uz = dx / len;
      const steps = Math.max(1, Math.ceil(len / 6.0));
      for (let s = 0; s < steps; s++) {
        const t0 = s / steps;
        const t1 = (s + 1) / steps;
        const sx1 = x1 + dx * t0, sz1 = z1 + dz * t0;
        const sx2 = x1 + dx * t1, sz2 = z1 + dz * t1;
        for (const railOff of [-0.7, 0.7]) {
          const rx = ux * railOff;
          const rz = uz * railOff;
          pushDrapedQuad(tramGeoms, sx1 + rx, sz1 + rz, sx2 + rx, sz2 + rz, ux * 0.06, uz * 0.06, 0.555, 0, 1);
        }
      }
    }
  }
  if (tramGeoms.length) {
    const mergedTrams = mergeGeometries(tramGeoms, false);
    tramGeoms.forEach((g) => g.dispose());
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x3f4750,
      roughness: 0.62,
      metalness: 0.38,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const railMesh = new THREE.Mesh(mergedTrams, railMat);
    railMesh.name = 'OSMTramRails';
    group.add(railMesh);
  }

  // 3. OSM Piers (clamped inside slab, sliver-filtered) + Timber Pier Pilings + Embarcadero Seawall
  const pierGeoms = [];
  const pilingCoords = [];
  for (const pier of roadsData?.piers || []) {
    const pts = pier.p;
    if (!pts || pts.length < 3) continue;
    let sa = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x1, z1] = pts[i];
      const [x2, z2] = pts[(i + 1) % pts.length];
      sa += x1 * z2 - x2 * z1;
    }
    const pArea = Math.abs(sa) * 0.5;
    if (pArea < 12.0 && !(pier.n && pArea >= 4.0)) continue;

    const clamped = clipToSlab(pts, 2);
    if (clamped.length < 3) continue;
    const shape = new THREE.Shape();
    shape.moveTo(clamped[0][0], -clamped[0][1]);
    for (let i = 1; i < clamped.length; i++) {
      shape.lineTo(clamped[i][0], -clamped[i][1]);
    }
    shape.closePath();
    try {
      const g = new THREE.ExtrudeGeometry(shape, { depth: 2.2, bevelEnabled: false });
      g.rotateX(-Math.PI / 2);
      g.translate(0, 0.2, 0);
      const nonIdx = g.index ? g.toNonIndexed() : g;
      if (g.index) g.dispose();
      pierGeoms.push(nonIdx);
    } catch {
      // skip degenerate polygons
    }

    // Collect timber piling spots along over-water perimeter edges every ~14 m
    for (let i = 0; i < clamped.length && pilingCoords.length < 2400; i++) {
      const [ax, az] = clamped[i];
      const [bx, bz] = clamped[(i + 1) % clamped.length];
      const edgeLen = Math.hypot(bx - ax, bz - az);
      if (edgeLen < 5.0) continue;
      const steps = Math.max(1, Math.floor(edgeLen / 14.0));
      for (let s = 0; s < steps && pilingCoords.length < 2400; s++) {
        const t = s / steps;
        const px = ax + (bx - ax) * t;
        const pz = az + (bz - az) * t;
        if (getElevation(px, pz) < 0.85) {
          pilingCoords.push([px, pz]);
        }
      }
    }
  }
  if (pierGeoms.length) {
    const mergedPiers = mergeGeometries(pierGeoms, false);
    pierGeoms.forEach((g) => g.dispose());
    const pierTex = createPierDeckTexture();
    const pierMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: pierTex,
      roughness: 0.9,
      metalness: 0.04,
    });
    const pierMesh = new THREE.Mesh(mergedPiers, pierMat);
    pierMesh.receiveShadow = true;
    pierMesh.name = 'OSMPiers';
    group.add(pierMesh);
  }
  if (pilingCoords.length > 0) {
    const pilingGeo = new THREE.CylinderGeometry(0.32, 0.36, 4.5, 5);
    pilingGeo.translate(0, 0.05, 0); // spans y = -2.2 to +2.3
    const pilingMat = new THREE.MeshStandardMaterial({ color: 0x3b322b, roughness: 0.94, metalness: 0.05 });
    const pilingInst = new THREE.InstancedMesh(pilingGeo, pilingMat, pilingCoords.length);
    const pDummy = new THREE.Object3D();
    for (let i = 0; i < pilingCoords.length; i++) {
      pDummy.position.set(pilingCoords[i][0], 0, pilingCoords[i][1]);
      pDummy.rotation.set(0, 0, 0);
      pDummy.scale.set(1, 1, 1);
      pDummy.updateMatrix();
      pilingInst.setMatrixAt(i, pDummy.matrix);
    }
    pilingInst.instanceMatrix.needsUpdate = true;
    pilingInst.name = 'PierPilings';
    group.add(pilingInst);
  }

  // 3b. Continuous Embarcadero Concrete Seawall & Stone Promenade Apron (textured, closes SRTM shoreline notches)
  const ferryCenter = latLonToXZ(37.7955, -122.3937);
  const seawallGeoms = [];
  const seawallBollards = [];
  const seawallBenches = [];
  const swTopY = 2.32;
  const swBotY = -2.2;
  const inlandPt = latLonToXZ(37.795356, -122.407979);
  let swSegDist = 0;
  let lastFurnDist = -999;
  for (const r of roads) {
    if ((r.n || '').toLowerCase() !== 'the embarcadero' || !r.p || r.p.length < 2) continue;
    const roadW = getRoadWidth(r);
    const d0 = roadW * 0.5 + 1.2;
    const d1 = roadW * 0.5 + 15.2;
    for (let i = 0; i < r.p.length - 1; i++) {
      const [ax, az] = r.p[i];
      const [bx, bz] = r.p[i + 1];
      if (!inBounds(ax, az) || !inBounds(bx, bz)) continue;
      const segDx = bx - ax;
      const segDz = bz - az;
      const segLen = Math.hypot(segDx, segDz);
      if (segLen < 1.0) continue;
      const fwdX = segDx / segLen;
      const fwdZ = segDz / segLen;
      const steps = Math.max(1, Math.ceil(segLen / 14.0));
      const subLen = segLen / steps;
      for (let s = 0; s < steps; s++) {
        const t0 = s / steps;
        const t1 = (s + 1) / steps;
        const x1 = ax + segDx * t0, z1 = az + segDz * t0;
        const x2 = ax + segDx * t1, z2 = az + segDz * t1;
        const mx = (x1 + x2) * 0.5;
        const mz = (z1 + z2) * 0.5;
        if (Math.hypot(mx - ferryCenter.x, mz - ferryCenter.z) < 92) continue;

        let nx = -fwdZ;
        let nz = fwdX;
        if (nx * (mx - inlandPt.x) + nz * (mz - inlandPt.z) < 0) {
          nx = -nx;
          nz = -nz;
        }
        const seaX = mx + nx * 16;
        const seaZ = mz + nz * 16;
        if (roadIndex && roadIndex.isOnRoadAsphalt(seaX, seaZ, 1.0)) continue;
        const e30 = getElevation(mx + nx * 30, mz + nz * 30);
        const e55 = getElevation(mx + nx * 55, mz + nz * 55);
        if (e30 >= 1.8 && e55 >= 0.85) continue;

        const pAx = x1 + nx * d0, pAz = z1 + nz * d0;
        const pBx = x1 + nx * d1, pBz = z1 + nz * d1;
        const pCx = x2 + nx * d1, pCz = z2 + nz * d1;
        const pDx = x2 + nx * d0, pDz = z2 + nz * d0;
        const u0 = swSegDist / 10.0;
        const u1 = (swSegDist + subLen) / 10.0;
        swSegDist += subLen;
        const crossY = nz * fwdX - nx * fwdZ;
        const topVerts = crossY >= 0
          ? [
              pAx, swTopY, pAz, pBx, swTopY, pBz, pCx, swTopY, pCz,
              pAx, swTopY, pAz, pCx, swTopY, pCz, pDx, swTopY, pDz,
            ]
          : [
              pAx, swTopY, pAz, pCx, swTopY, pCz, pBx, swTopY, pBz,
              pAx, swTopY, pAz, pDx, swTopY, pDz, pCx, swTopY, pCz,
            ];
        const topUvs = crossY >= 0
          ? [u0, 0, u0, 1, u1, 1, u0, 0, u1, 1, u1, 0]
          : [u0, 0, u1, 1, u0, 1, u0, 0, u1, 0, u1, 1];
        const wallVerts = [
          pBx, swTopY, pBz, pBx, swBotY, pBz, pCx, swBotY, pCz,
          pBx, swTopY, pBz, pCx, swBotY, pCz, pCx, swTopY, pCz,
        ];
        const wallUvs = [u0, 1, u0, 0, u1, 0, u0, 1, u1, 0, u1, 1];
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(topVerts.concat(wallVerts), 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(topUvs.concat(wallUvs), 2));
        g.computeVertexNormals();
        seawallGeoms.push(g);

        if (swSegDist - lastFurnDist >= 28.0) {
          lastFurnDist = swSegDist;
          const yaw = Math.atan2(fwdX, fwdZ);
          seawallBollards.push({ x: pBx - nx * 1.1, z: pBz - nz * 1.1 });
          seawallBenches.push({ x: pAx + nx * 2.2, z: pAz + nz * 2.2, yaw });
        }
      }
    }
  }
  if (seawallGeoms.length > 0) {
    const mergedSeawall = mergeGeometries(seawallGeoms, false);
    seawallGeoms.forEach((g) => g.dispose());
    const seawallTex = createSeawallTexture();
    const seawallMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: seawallTex,
      roughness: 0.88,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    const seawallMesh = new THREE.Mesh(mergedSeawall, seawallMat);
    seawallMesh.receiveShadow = true;
    seawallMesh.name = 'EmbarcaderoSeawall';
    group.add(seawallMesh);

    if (seawallBollards.length > 0) {
      const fDummy = new THREE.Object3D();
      const bolMat = new THREE.MeshStandardMaterial({ color: 0x262c32, roughness: 0.55, metalness: 0.6 });
      const bolPost = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.24, 0.30, 0.95, 7), bolMat, seawallBollards.length);
      const bolCap = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.36, 0.34, 0.22, 7), bolMat, seawallBollards.length);
      seawallBollards.forEach(({ x, z }, i) => {
        fDummy.rotation.set(0, 0, 0);
        fDummy.scale.set(1, 1, 1);
        fDummy.position.set(x, swTopY + 0.48, z);
        fDummy.updateMatrix();
        bolPost.setMatrixAt(i, fDummy.matrix);
        fDummy.position.set(x, swTopY + 0.98, z);
        fDummy.updateMatrix();
        bolCap.setMatrixAt(i, fDummy.matrix);
      });
      group.add(bolPost, bolCap);
    }

    if (seawallBenches.length > 0) {
      const fDummy = new THREE.Object3D();
      const benchMat = new THREE.MeshStandardMaterial({ color: 0x7c5334, roughness: 0.82 });
      const benchInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.75, 0.65, 2.8), benchMat, seawallBenches.length);
      seawallBenches.forEach(({ x, z, yaw }, i) => {
        fDummy.position.set(x, swTopY + 0.32, z);
        fDummy.rotation.set(0, yaw, 0);
        fDummy.scale.set(1, 1, 1);
        fDummy.updateMatrix();
        benchInst.setMatrixAt(i, fDummy.matrix);
      });
      group.add(benchInst);
    }
  }

  /** Drapes a 2D street line over the terrain. */
  const buildPathFromChain = (rawChain2D, liftY) => {
    const pts3 = [];
    for (let i = 0; i < rawChain2D.length - 1; i++) {
      const [x1, z1] = rawChain2D[i];
      const [x2, z2] = rawChain2D[i + 1];
      const segLen = Math.hypot(x2 - x1, z2 - z1);
      const steps = Math.max(1, Math.ceil(segLen / 6.0));
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const px = x1 + (x2 - x1) * t;
        const pz = z1 + (z2 - z1) * t;
        pts3.push({ x: px, y: roadYAt(px, pz, liftY), z: pz });
      }
    }
    if (rawChain2D.length > 0) {
      const [lx, lz] = rawChain2D[rawChain2D.length - 1];
      pts3.push({ x: lx, y: roadYAt(lx, lz, liftY), z: lz });
    }

    const path = createPolylinePath(pts3);
    return { curve: path, length: Math.max(100, path.length) };
  };

  // 4. Graph-chained real OSM corridor helper (returns fast arc-length polyline path)
  const buildChainedFromSegments = (rawSegs, fallbackPts, liftY = 0.7, allowCornerTurn = false) => {
    let bestChain = [];
    let bestLen = 0;

    for (let startIdx = 0; startIdx < rawSegs.length; startIdx++) {
      for (const rev of [false, true]) {
        const used = new Set([startIdx]);
        const chain = rev ? rawSegs[startIdx].slice().reverse() : rawSegs[startIdx].slice();

        while (true) {
          const end = chain[chain.length - 1];
          const prev = chain[chain.length - 2];
          const fdx = end[0] - prev[0];
          const fdz = end[1] - prev[1];
          const flen = Math.hypot(fdx, fdz) || 1;

          let bestNext = null;
          let bestDist = 9999;
          for (let j = 0; j < rawSegs.length; j++) {
            if (used.has(j)) continue;
            const s = rawSegs[j];
            const cands = [
              { r: false, p0: s[0], p1: s[1] },
              { r: true, p0: s[s.length - 1], p1: s[s.length - 2] },
            ];
            for (const c of cands) {
              const dist = Math.hypot(c.p0[0] - end[0], c.p0[1] - end[1]);
              const maxGap = allowCornerTurn ? 14.0 : 8.0;
              if (dist <= maxGap && dist < bestDist) {
                const cdx = c.p1[0] - c.p0[0];
                const cdz = c.p1[1] - c.p0[1];
                const clen = Math.hypot(cdx, cdz) || 1;
                const dot = (fdx * cdx + fdz * cdz) / (flen * clen);
                const minDot = allowCornerTurn ? -0.35 : 0.15;
                if (dot > minDot) {
                  bestDist = dist;
                  bestNext = { j, r: c.r };
                }
              }
            }
          }
          if (!bestNext) break;
          used.add(bestNext.j);
          const nextPts = bestNext.r ? rawSegs[bestNext.j].slice().reverse() : rawSegs[bestNext.j];
          for (let k = 1; k < nextPts.length; k++) chain.push(nextPts[k]);
        }

        let len = 0;
        for (let k = 0; k < chain.length - 1; k++) {
          len += Math.hypot(chain[k + 1][0] - chain[k][0], chain[k + 1][1] - chain[k][1]);
        }
        if (len > bestLen) {
          bestLen = len;
          bestChain = chain;
        }
      }
    }

    const rawChain2D = bestChain.length >= 2 && bestLen >= 100
      ? bestChain
      : fallbackPts.map(([lat, lon]) => {
          const { x, z } = latLonToXZ(lat, lon);
          return [x, z];
        });

    return buildPathFromChain(rawChain2D, liftY);
  };

  const buildChainedCorridorPath = (targetName, fallbackPts, liftY = 0.54) => {
    const rawSegs = roads
      .filter((r, ri) => !skipRoadIndices.has(ri) && (r.n || '').toLowerCase() === targetName && r.p?.length >= 2)
      .map((r) => r.p.filter(([x, z]) => inBounds(x, z) && getElevation(x, z) > 0.3))
      .filter((pts) => pts.length >= 2);
    return buildChainedFromSegments(rawSegs, fallbackPts, liftY, false);
  };

  // 5. Powell-Hyde Cable Car: up Powell, west on Jackson and down Hyde, then home by Washington
  // Shortest way along the named streets, keeping to the mapped direction where a street has two sides
  const routeAlong = (names, from, to) => {
    const nodes = [];
    const nodeAt = ([x, z]) => {
      let i = nodes.findIndex((n) => Math.hypot(n.x - x, n.z - z) < 1);
      if (i < 0) i = nodes.push({ x, z, links: [], cost: Infinity, prev: null, done: false }) - 1;
      return nodes[i];
    };
    const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    for (const r of roads) {
      if (!names.includes((r.n || '').toLowerCase()) || !r.p) continue;
      for (let i = 1; i < r.p.length; i++) {
        if (!inBounds(...r.p[i - 1]) || !inBounds(...r.p[i])) continue;
        const a = nodeAt(r.p[i - 1]);
        const b = nodeAt(r.p[i]);
        a.links.push([b, gap(a, b)]);
        b.links.push([a, gap(a, b) * 1.4]);
      }
    }
    // Bridge small breaks in the data, such as across a junction
    for (const a of nodes) {
      for (const b of nodes) if (a !== b && gap(a, b) < 14) a.links.push([b, gap(a, b) * 2]);
    }
    const nearest = (p) => nodes.reduce((best, n) => (gap(n, p) < gap(best, p) ? n : best));
    const goal = nearest(to);
    nearest(from).cost = 0;
    while (!goal.done) {
      const open = nodes.filter((n) => !n.done && n.cost < Infinity);
      if (!open.length) return [[from.x, from.z], [to.x, to.z]];
      const n = open.reduce((best, m) => (m.cost < best.cost ? m : best));
      n.done = true;
      for (const [m, d] of n.links) {
        if (n.cost + d < m.cost) {
          m.cost = n.cost + d;
          m.prev = n;
        }
      }
    }
    const route = [];
    for (let n = goal; n; n = n.prev) route.unshift([n.x, n.z]);
    return route;
  };
  const powellEnd = latLonToXZ(...CABLE_CAR_TERMINALS.powell);
  const hydeEnd = latLonToXZ(...CABLE_CAR_TERMINALS.hyde);
  const cableOutbound = buildPathFromChain(routeAlong(['powell street', 'jackson street', 'hyde street'], powellEnd, hydeEnd), 0.55);
  const cableInbound = buildPathFromChain(routeAlong(['hyde street', 'washington street', 'powell street'], hydeEnd, powellEnd), 0.55);
  const cableCar = createCableCarMesh(0x8f2424, transitNightMats);
  group.add(cableCar);

  // California Street Cable Car (snapped to real OSM California Street)
  const caliFallback = [
    [37.7933, -122.3965],
    [37.7929, -122.4010],
    [37.7924, -122.4060],
    [37.7919, -122.4115],
    [37.7912, -122.4175],
    [37.7908, -122.4205],
  ];
  const caliPath = buildChainedCorridorPath('california street', caliFallback, 0.55);
  const caliCar = createCableCarMesh(0x23527c, transitNightMats);
  group.add(caliCar);

  // 6. Two Historic F-Market PCC Streetcars & 60-ft Articulated SF Muni Buses
  const embarcaderoPath = buildChainedCorridorPath('the embarcadero', [
    [37.7885, -122.3886], [37.7955, -122.3939], [37.8058, -122.4024],
  ], 0.54);
  const marketPath = buildChainedCorridorPath('market street', [
    [37.7872, -122.4045], [37.7912, -122.3994], [37.7953, -122.3941],
  ], 0.54);

  const streetcar = createStreetcarMesh(0xe2722e, 0xf7f2e4, transitNightMats);
  const streetcar2 = createStreetcarMesh(0xb8343a, 0xf6ebd4, transitNightMats);
  group.add(streetcar, streetcar2);

  const muniBuses = [];
  for (let i = 0; i < 4; i++) {
    const bus = createMuniBusMesh(i % 2 === 0 ? 0x2665a8 : 0xc94236, transitNightMats);
    group.add(bus);
    const routeObj = i < 2 ? embarcaderoPath : marketPath;
    muniBuses.push({
      mesh: bus,
      curve: routeObj.curve,
      length: routeObj.length,
      speedMps: 14.0,
      t: i % 2 === 0 ? 0.22 : 0.74,
      dir: i % 2 === 0 ? 1 : -1,
      laneOffset: 2.6,
      isMarket: routeObj === marketPath,
    });
  }

  // 7. Two Animated SF Bay Catamaran Ferries, 4 Pointed-Bow Sailboats & High-Altitude Bay Airliner
  const ferryPts = FERRY_WAYPOINTS.map(([lat, lon]) => {
    const { x, z } = latLonToXZ(lat, lon);
    return new THREE.Vector3(x, 1.35, z);
  });
  const ferryCurve = new THREE.CatmullRomCurve3(ferryPts, true, 'catmullrom', 0.35);
  const ferry = createFerryMesh(transitNightMats);
  group.add(ferry);

  const ferry2Pts = [
    [37.79724, -122.38899],
    [37.80012, -122.38797],
    [37.80533, -122.38797],
    [37.80964, -122.38968],
    [37.80964, -122.39536],
    [37.80587, -122.39309],
    [37.80066, -122.39081],
  ].map(([lat, lon]) => {
    const { x, z } = latLonToXZ(lat, lon);
    return new THREE.Vector3(clampX(x, 37), 1.35, clampZ(z, 37));
  });
  const ferryCurve2 = new THREE.CatmullRomCurve3(ferry2Pts, true, 'catmullrom', 0.35);
  const ferry2 = createFerryMesh(transitNightMats);
  group.add(ferry2);

  // Dedicated verified open-water loop for cruising sailboats (0 pier/land collisions)
  const sailboatPts = [
    [37.79958, -122.39059],
    [37.80227, -122.38831],
    [37.80820, -122.38831],
    [37.80973, -122.39695],
    [37.80946, -122.39991],
    [37.80712, -122.39422],
    [37.80317, -122.39172],
  ].map(([lat, lon]) => {
    const { x, z } = latLonToXZ(lat, lon);
    return new THREE.Vector3(clampX(x, 37), 1.1, clampZ(z, 37));
  });
  const sailboatCurve = new THREE.CatmullRomCurve3(sailboatPts, true, 'catmullrom', 0.35);
  // A wider loop over the open bay, north of the piers and short of the Bay Bridge
  const baySailCurve = new THREE.CatmullRomCurve3([
    [-1300, -2480], [-300, -2740], [900, -2690], [2000, -2300], [2350, -1350],
    [1920, -930], [1520, -1700], [300, -2260], [-900, -2180],
  ].map(([x, z]) => new THREE.Vector3(x, 1.1, z)), true, 'catmullrom', 0.35);

  const sailAccents = [0xfffaf0, 0xeb8060, 0x4b9aa6, 0xf2e4c4];
  const sailWakeMat = new THREE.MeshBasicMaterial({ map: createFerryWakeTexture(), transparent: true, opacity: 0.6, depthWrite: false });
  const sailboats = [];
  for (let i = 0; i < 7; i++) {
    const sb = createCruisingSailboat(sailAccents[i % sailAccents.length], sailWakeMat);
    group.add(sb);
    if (i < 4) sailboats.push({ mesh: sb, curve: sailboatCurve, pace: 1, t: (i * 0.25 + 0.08) % 1 });
    else sailboats.push({ mesh: sb, curve: baySailCurve, pace: sailboatCurve.getLength() / baySailCurve.getLength(), t: ((i - 4) * 0.3 + 0.12) % 1 });
  }

  // 7b. Four Custom Miniature Moored Historic Ships at their Real SF Piers (waterY = 0.65)
  const shipsGroup = new THREE.Group();
  shipsGroup.name = 'HistoricMooredShips';

  const bellePt = latLonToXZ(37.798907, -122.394357);
  const sfBelle = createMooredPaddlewheeler(transitNightMats);
  sfBelle.name = 'Ship_SanFranciscoBelle';
  sfBelle.position.set(bellePt.x, 0.65, bellePt.z);
  sfBelle.rotation.y = 2.218;
  shipsGroup.add(sfBelle);

  const rosaPt = latLonToXZ(37.798218, -122.395389);
  const santaRosa = createMooredHistoricFerry(transitNightMats);
  santaRosa.name = 'Ship_SantaRosa';
  santaRosa.position.set(rosaPt.x, 0.65, rosaPt.z);
  santaRosa.rotation.y = 2.213;
  shipsGroup.add(santaRosa);

  const obrienPt = latLonToXZ(37.808660, -122.406990);
  const jeremiahOBrien = createMooredLibertyShip(transitNightMats);
  jeremiahOBrien.name = 'Ship_SSJeremiahOBrien';
  jeremiahOBrien.position.set(obrienPt.x, 0.65, obrienPt.z);
  jeremiahOBrien.rotation.y = 0.059;
  shipsGroup.add(jeremiahOBrien);

  const pampPt = latLonToXZ(37.810012, -122.416272);
  const ussPampanito = createMooredSubmarine();
  ussPampanito.name = 'Ship_USSPampanito';
  ussPampanito.position.set(pampPt.x, 0.65, pampPt.z);
  ussPampanito.rotation.y = 0.895;
  shipsGroup.add(ussPampanito);

  const mooredShips = [
    { mesh: sfBelle, baseY: 0.65, phase: 0.0 },
    { mesh: santaRosa, baseY: 0.65, phase: 1.7 },
    { mesh: jeremiahOBrien, baseY: 0.65, phase: 3.1 },
    { mesh: ussPampanito, baseY: 0.65, phase: 4.5 },
  ];

  group.add(shipsGroup);

  // High-altitude commercial airliner with blinking wingtip strobes & soft twin contrails
  const { jet, strobeMat } = createBayAirlinerMesh();
  group.add(jet);
  const airlinerCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1950, 505, -900),
    new THREE.Vector3(-250, 515, -350),
    new THREE.Vector3(1200, 510, 280),
    new THREE.Vector3(2100, 495, 920),
  ]);

  // 8. Long Graph-Chained SF Traffic Corridors (~50 corridors, subdivided <= 6 m flush to draped deck)
  function buildSmoothCorridorPoints(chain2D, asphaltLift) {
    const pts3 = [];
    for (let i = 0; i < chain2D.length - 1; i++) {
      const [x1, z1] = chain2D[i];
      const [x2, z2] = chain2D[i + 1];
      const segLen = Math.hypot(x2 - x1, z2 - z1);
      const steps = Math.max(1, Math.ceil(segLen / 6.0));
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const px = x1 + (x2 - x1) * t;
        const pz = z1 + (z2 - z1) * t;
        pts3.push({ x: px, y: roadYAt(px, pz, asphaltLift), z: pz });
      }
    }
    if (chain2D.length > 0) {
      const [lx, lz] = chain2D[chain2D.length - 1];
      pts3.push({ x: lx, y: roadYAt(lx, lz, asphaltLift), z: lz });
    }
    return pts3;
  }

  function buildOffsetCorridorPath(rawSegs, streetName, isMuni, laneSlot, asphaltLift) {
    const samples = [];
    for (let sIdx = 0; sIdx < rawSegs.length; sIdx++) {
      const seg = rawSegs[sIdx];
      const { pts, isSplitArt, isSplitMkt, width } = seg;
      for (let i = 0; i < pts.length - 1; i++) {
        const [x1, z1] = pts[i];
        const [x2, z2] = pts[i + 1];
        const segLen = Math.hypot(x2 - x1, z2 - z1);
        if (segLen < 0.2) continue;
        const fwdX = (x2 - x1) / segLen;
        const fwdZ = (z2 - z1) / segLen;
        const steps = Math.max(1, Math.ceil(segLen / 6.0));
        const endStep = sIdx === rawSegs.length - 1 && i === pts.length - 2 ? steps : steps - 1;
        for (let s = 0; s <= endStep; s++) {
          const t = s / steps;
          const px = x1 + (x2 - x1) * t;
          const pz = z1 + (z2 - z1) * t;
          let off;
          if (isSplitArt) {
            const lw = getSplitArterialHalfGapAt(streetName, px, pz, fwdX, fwdZ) + 0.14;
            const saRightW = Math.max(3.6, Math.min(6.0, width * 0.48));
            const uLane = laneSlot === 0 ? 0.27 : 0.72;
            off = -lw + uLane * (lw + saRightW);
          } else if (isSplitMkt) {
            off = laneSlot === 0 ? 0.98 : 4.32;
          } else if (isMuni) {
            off = laneSlot === 0 ? 3.25 : 5.00;
          } else if (width >= 10.5) {
            off = laneSlot === 0 ? width * 0.13 : width * 0.37;
          } else {
            off = Math.max(1.95, width * 0.24);
          }
          samples.push({ x: px, z: pz, fwdX, fwdZ, off });
        }
      }
    }
    if (samples.length < 2) return null;
    // Smooth lane offsets across unsplit <-> split transitions (2 quick 3-tap box passes)
    let offs = samples.map((s) => s.off);
    for (let pass = 0; pass < 2; pass++) {
      const next = offs.slice();
      for (let i = 1; i < offs.length - 1; i++) {
        next[i] = 0.25 * offs[i - 1] + 0.5 * offs[i] + 0.25 * offs[i + 1];
      }
      offs = next;
    }
    const pts3 = samples.map((s, i) => {
      const rx = -s.fwdZ;
      const rz = s.fwdX;
      const ox = s.x + rx * offs[i];
      const oz = s.z + rz * offs[i];
      return { x: ox, y: roadYAt(ox, oz, asphaltLift), z: oz };
    });
    return createPolylinePath(pts3);
  }

  function buildAllTrafficCorridors() {
    const groups = new Map();
    for (let ri = 0; ri < roads.length; ri++) {
      if (skipRoadIndices.has(ri)) continue;
      const r = roads[ri];
      if (!r.n || !r.p || r.p.length < 2) continue;
      const name = r.n.toLowerCase();
      // Alleys and the crooked block of Lombard Street are left to the people on foot
      if (/ (alley|lane|place|court|terrace|steps)$/.test(name) || (name === 'lombard street' && r.p.length >= 15)) continue;
      if (name === 'van ness avenue' && r.t === 3) continue; // the path down to the pier
      const pts = r.p.filter(([x, z]) => inBounds(x, z) && getElevation(x, z) > 0.3);
      if (pts.length < 2) continue;
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push({
        ri,
        pts,
        isSplitArt: splitArterialIndices.has(ri),
        isSplitMkt: splitMarketIndices.has(ri),
        width: getRoadWidth(r),
        tier: r.t,
        title: r.n,
      });
    }

    const corridors = [];
    for (const [name, segs] of groups.entries()) {
      const isVanNess = name === 'van ness avenue';
      const isMuni = name === 'the embarcadero' || name === 'market street';
      const hasAnySplit = !isVanNess && segs.some((s) => s.isSplitArt || s.isSplitMkt);
      const roadW = getRoadWidth({ n: name, t: 1 });
      const asphaltLift = isMuni || isVanNess ? 0.54 : 0.53;
      const used = new Set();
      const usedDir = new Set();

      while (true) {
        let bestChainEntries = [];
        let bestUsedKeys = null;
        let bestLen = 0;

        for (let startIdx = 0; startIdx < segs.length; startIdx++) {
          const s0 = segs[startIdx];
          if (!hasAnySplit && used.has(startIdx)) continue;
          const strictOneWay = isVanNess || s0.isSplitArt || s0.isSplitMkt;
          const revChoices = strictOneWay ? [false] : [false, true];
          for (const rev of revChoices) {
            const startKey = `${startIdx}_${rev ? 1 : 0}`;
            if (hasAnySplit && usedDir.has(startKey)) continue;
            const curUsed = new Set([hasAnySplit ? startKey : startIdx]);
            const startPts = rev ? s0.pts.slice().reverse() : s0.pts.slice();
            const entries = [{
              pts: startPts,
              isSplitArt: s0.isSplitArt,
              isSplitMkt: s0.isSplitMkt,
              width: s0.width,
              tier: s0.tier,
            }];
            const chain = startPts.slice();

            while (true) {
              const end = chain[chain.length - 1];
              const prev = chain[chain.length - 2];
              const fdx = end[0] - prev[0];
              const fdz = end[1] - prev[1];
              const flen = Math.hypot(fdx, fdz) || 1;

              let bestNext = null;
              let bestDist = 9999;
              for (let j = 0; j < segs.length; j++) {
                if (!hasAnySplit && (used.has(j) || curUsed.has(j))) continue;
                const s = segs[j];
                const jStrict = isVanNess || s.isSplitArt || s.isSplitMkt;
                const cands = jStrict
                  ? [{ r: false, p0: s.pts[0], p1: s.pts[1] }]
                  : [
                      { r: false, p0: s.pts[0], p1: s.pts[1] },
                      { r: true, p0: s.pts[s.pts.length - 1], p1: s.pts[s.pts.length - 2] },
                    ];
                for (const c of cands) {
                  const jKey = `${j}_${c.r ? 1 : 0}`;
                  const jOppKey = `${j}_${c.r ? 0 : 1}`;
                  if (hasAnySplit && (usedDir.has(jKey) || curUsed.has(jKey) || curUsed.has(jOppKey))) continue;
                  const dist = Math.hypot(c.p0[0] - end[0], c.p0[1] - end[1]);
                  if (dist <= 12.0 && dist < bestDist) {
                    const cdx = c.p1[0] - c.p0[0];
                    const cdz = c.p1[1] - c.p0[1];
                    const clen = Math.hypot(cdx, cdz) || 1;
                    if ((fdx * cdx + fdz * cdz) / (flen * clen) > 0.2) {
                      bestDist = dist;
                      bestNext = { j, r: c.r, key: hasAnySplit ? jKey : j };
                    }
                  }
                }
              }
              if (!bestNext) break;
              curUsed.add(bestNext.key);
              const nSeg = segs[bestNext.j];
              const npts = bestNext.r ? nSeg.pts.slice().reverse() : nSeg.pts.slice();
              entries.push({
                pts: npts,
                isSplitArt: nSeg.isSplitArt,
                isSplitMkt: nSeg.isSplitMkt,
                width: nSeg.width,
                tier: nSeg.tier,
              });
              for (let k = 1; k < npts.length; k++) chain.push(npts[k]);
            }

            let L = 0;
            for (let k = 0; k < chain.length - 1; k++) {
              L += Math.hypot(chain[k + 1][0] - chain[k][0], chain[k + 1][1] - chain[k][1]);
            }
            if (L > bestLen) {
              bestLen = L;
              bestChainEntries = entries;
              bestUsedKeys = curUsed;
            }
          }
        }

        if (bestLen < 40 || !bestUsedKeys) break;
        // The busiest part of a street sets its share of the cars
        const tier = Math.min(...bestChainEntries.map((e) => e.tier));
        const chainWidth = Math.max(...bestChainEntries.map((e) => e.width));
        if (hasAnySplit) {
          bestUsedKeys.forEach((k) => usedDir.add(k));
          const laneSlots = roadW >= 10.5 || isMuni || name === 'columbus avenue' ? [0, 1] : [1];
          for (const slot of laneSlots) {
            const path = buildOffsetCorridorPath(bestChainEntries, name, isMuni, slot, asphaltLift);
            if (path && path.length >= 40) {
              corridors.push({
                name,
                title: segs[0].title,
                curve: path,
                length: path.length,
                roadWidth: roadW,
                tier,
                slot: laneSlots.length > 1 ? slot : -1,
                asphaltLift,
                isMuni,
                isVanNess: false,
                laneBaked: true,
                oneWayOnly: true,
              });
            }
          }
        } else {
          bestUsedKeys.forEach((idx) => used.add(idx));
          const flatChain = bestChainEntries[0].pts.slice();
          for (let ei = 1; ei < bestChainEntries.length; ei++) {
            const np = bestChainEntries[ei].pts;
            for (let k = 1; k < np.length; k++) flatChain.push(np[k]);
          }
          const pts3 = buildSmoothCorridorPoints(flatChain, asphaltLift);
          const path = createPolylinePath(pts3);
          if (path.length >= 40) {
            corridors.push({
              name,
              title: segs[0].title,
              curve: path,
              length: path.length,
              roadWidth: Math.min(roadW, chainWidth),
              tier,
              asphaltLift,
              isMuni,
              isVanNess,
              laneBaked: false,
              oneWayOnly: name === 'the embarcadero' || isVanNess,
            });
          }
        }
      }
    }

    corridors.sort((a, b) => b.length - a.length);
    return corridors;
  }

  const trafficRoutes = buildAllTrafficCorridors();

  // Add 10 Animated Van Ness BRT Coaches (7 SF Muni 49 silver/red + 3 Golden Gate Transit white/emerald!)
  // 5 NB + 5 SB running strictly forward inside the terracotta-red inner BRT lane (-5.38 m left of carriageway center)
  const vanNessCorridors = trafficRoutes.filter((c) => c.isVanNess).slice(0, 2);
  vanNessCorridors.forEach((vnRoute, rIdx) => {
    const count = 5;
    for (let bi = 0; bi < count; bi++) {
      const isGGT = bi === 2 || bi === 4;
      const accent = isGGT ? 0x1e8a52 : 0xcf3830;
      const bus = createMuniBusMesh(accent, transitNightMats);
      bus.scale.set(1.04, 1.04, 1.38);
      group.add(bus);
      muniBuses.push({
        mesh: bus,
        curve: vnRoute.curve,
        length: vnRoute.length,
        speedMps: isGGT ? 14.5 : 13.0,
        // Stagger start phases so both NB (near z=+1800) and SB (near z=+1800) buses appear immediately in Civic Center
        t: (bi / count + (rIdx === 0 ? 0.14 : 0.06)) % 1.0,
        dir: 1,
        laneOffset: -5.38,
      });
    }
  });

  // Assign evenly spaced vehicles per corridor-direction with matching platoon speeds
  const carMeta = [];
  const roofAccIndices = [];
  const domeCars = [];
  const sedanColors = [0xf2f4f7, 0xcad2da, 0x3b444f, 0x264b73, 0xb83c35, 0x5c736b, 0x8a939e, 0xe8e2d5];
  const vanColors = [0xf4f6f8, 0x2a5482, 0x5e422f];
  const carSpecs = [];

  for (let rIdx = 0; rIdx < trafficRoutes.length; rIdx++) {
    const rObj = trafficRoutes[rIdx];
    const dirs = rObj.oneWayOnly ? [1] : [1, -1];
    // Baked split corridors carry exact per-vertex right-hand lane centerlines;
    // Van Ness keeps outer general lanes at -0.86 m & +3.22 m (clear of red BRT lane at -5.38 m!)
    const laneOffsets = rObj.laneBaked
      ? [0]
      : rObj.isVanNess
      ? [-0.86, 3.22]
      : rObj.isMuni
      ? [3.25]
      : rObj.roadWidth >= 10.5
      ? [rObj.roadWidth * 0.13, rObj.roadWidth * 0.37]
      : [Math.max(rObj.roadWidth < 7 ? 1.35 : 1.95, rObj.roadWidth * 0.24)];
    for (const dir of dirs) {
      laneOffsets.forEach((offset, lIdx) => traffic.addLane({
        curve: rObj.curve,
        length: rObj.length,
        dir,
        offset,
        slot: rObj.slot ?? (laneOffsets.length > 1 ? lIdx : -1),
        share: rObj.length * { 1: 1, 2: 0.6, 3: 0.12 }[rObj.tier],
        speed: rObj.tier === 3 ? 9 : 13.5 + ((rIdx * 3 + (dir > 0 ? 0 : 1) + lIdx * 2) % 5) * 0.8,
        lift: rObj.asphaltLift,
        isMarket: rObj.name === 'market street',
        name: rObj.title,
      }));
    }
  }
  const carLane = traffic.anyLane();
  for (let c = 0; c < 560; c++) carSpecs.push({ lane: carLane, at: 0, speed: 14 });

  const carCount = carSpecs.length;
  const { bodyGeo, cabinGeo, wheelGeo, headlightGeo, taillightGeo, shadowGeo, roofAccGeo } = createVehicleKitGeometries();

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.26, metalness: 0.42 });
  const cabinMat = new THREE.MeshStandardMaterial({ color: 0x1d2b38, roughness: 0.14, metalness: 0.72 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1c2024, roughness: 0.88, metalness: 0.1 });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff6dc,
    emissive: 0xfff0c2,
    emissiveIntensity: 0.4,
    roughness: 0.2,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xd92620,
    emissive: 0xff241c,
    emissiveIntensity: 0.45,
    roughness: 0.25,
  });
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x101820,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const roofAccMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.32, metalness: 0.25 });

  const bodyInst = new THREE.InstancedMesh(bodyGeo, bodyMat, Math.max(1, carCount));
  const cabinInst = new THREE.InstancedMesh(cabinGeo, cabinMat, Math.max(1, carCount));
  const wheelInst = new THREE.InstancedMesh(wheelGeo, wheelMat, Math.max(1, carCount));
  const headlightInst = new THREE.InstancedMesh(headlightGeo, headlightMat, Math.max(1, carCount));
  const taillightInst = new THREE.InstancedMesh(taillightGeo, taillightMat, Math.max(1, carCount));
  const shadowInst = new THREE.InstancedMesh(shadowGeo, shadowMat, Math.max(1, carCount));
  bodyInst.castShadow = true;
  cabinInst.castShadow = true;

  for (let i = 0; i < carCount; i++) {
    const spec = carSpecs[i];
    const mod = i % 20;
    let sx = 1.0, sy = 0.94, sz = 1.0;
    let hex = sedanColors[(i * 5 + (i >> 3) * 3) % sedanColors.length];
    let roofHex = null;
    let kind = 'car';

    if (i % 14 === 6) {
      sx = 1.06; sy = 1.12; sz = 1.04;
      hex = 0xf7f9fc;
      roofHex = 0x1b2228; // the sensors on top
      kind = 'robotaxi';
    } else if (mod >= 10 && mod < 15) {
      sx = 1.08; sy = 1.16; sz = 1.06;
      kind = 'suv';
    } else if (mod >= 15 && mod < 17) {
      sx = 1.0; sy = 0.96; sz = 1.02;
      hex = 0xf2bc2e; // SF Yellow Cab
      roofHex = 0xffe066;
      kind = 'taxi';
    } else if (mod >= 17) {
      sx = 1.10; sy = 1.38; sz = 1.24;
      kind = 'van';
      hex = vanColors[i % vanColors.length];
    }

    bodyInst.setColorAt(i, new THREE.Color(hex));
    carMeta.push({
      ...spec,
      vehicle: traffic.addVehicle(spec.lane, spec.at, { speed: spec.speed, half: 2.36 * sz, car: true }),
      sx, sy, sz, kind,
      object: { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() }, // what a rider's camera follows
      roofSlot: roofHex !== null && kind !== 'robotaxi' ? roofAccIndices.length : -1,
      domeSlot: kind === 'robotaxi' ? domeCars.push(i) - 1 : -1,
    });
    if (roofHex !== null && kind !== 'robotaxi') {
      roofAccIndices.push({ carIdx: i, hex: roofHex });
    }
  }

  let roofAccInst = null;
  if (roofAccIndices.length > 0) {
    roofAccInst = new THREE.InstancedMesh(roofAccGeo, roofAccMat, roofAccIndices.length);
    roofAccIndices.forEach((item, idx) => {
      roofAccInst.setColorAt(idx, new THREE.Color(item.hex));
    });
  }

  // Robotaxis carry their sensors on the roof and over the front wheels
  const domeInst = new THREE.InstancedMesh(createSensorGeometry(), new THREE.MeshStandardMaterial({ color: 0x1b2228, roughness: 0.3, metalness: 0.4 }), Math.max(1, domeCars.length));

  if (carCount > 0) {
    group.add(domeInst);
    group.add(shadowInst, bodyInst, cabinInst, wheelInst, headlightInst, taillightInst);
    if (roofAccInst) group.add(roofAccInst);
  }

  // Interstate 80, raised, from the Bay Bridge to the slab edge
  const freeway = buildFreeway(freewayData, getElevation, { roadsData, buildingIndex });
  group.add(freeway.group);
  transitNightMats.push(...freeway.nightMats);
  const bridgeTraffic = createBridgeTraffic(
    { bodyGeo, cabinGeo, wheelGeo, headlightGeo, taillightGeo },
    { body: bodyMat, cabin: cabinMat, wheel: wheelMat, headlight: headlightMat, taillight: taillightMat },
    freeway.routes
  );
  group.add(bridgeTraffic.group);

  const dummy = new THREE.Object3D();
  const tmpPos = new THREE.Vector3();
  const tmpNext = new THREE.Vector3();
  const tmpFwd = new THREE.Vector3();
  // Cable cars, streetcars and buses keep to the lights as well
  const railLane = (path, dir = 1, offset = 0) => traffic.addLane({ curve: path.curve, length: path.length, dir, offset });
  // Powell–Hyde turns round at each end and heads back along the other leg
  const cableLanes = [railLane(cableOutbound), railLane(cableInbound)];
  const cableRide = traffic.addVehicle(cableLanes[0], cableOutbound.length * 0.15, {
    speed: 10,
    half: 6.5,
    onEnd: (v) => traffic.moveTo(v, cableLanes[v.lane === cableLanes[0] ? 1 : 0], 6),
  });
  // California Street cars change direction at the end of the line
  const caliLanes = [railLane(caliPath), railLane(caliPath, -1)];
  const caliRide = traffic.addVehicle(caliLanes[0], caliPath.length * 0.45, {
    speed: 10,
    half: 6.5,
    onEnd: (v) => traffic.moveTo(v, caliLanes[v.lane === caliLanes[0] ? 1 : 0], 6),
  });
  const streetcarLanes = [railLane(embarcaderoPath, 1, 2.4), railLane(embarcaderoPath, -1, 2.4)];
  traffic.turnBack(streetcarLanes[0], streetcarLanes[1]);
  traffic.turnBack(streetcarLanes[1], streetcarLanes[0]);
  const streetcarRide = traffic.addVehicle(streetcarLanes[0], embarcaderoPath.length * 0.35, { speed: 12, half: 7.5 });
  const streetcar2Ride = traffic.addVehicle(streetcarLanes[1], embarcaderoPath.length * 0.18, { speed: 12, half: 7.5 });
  const busLanes = new Map();
  for (const bus of muniBuses) {
    const key = `${bus.length},${bus.dir},${bus.laneOffset}`;
    if (!busLanes.has(key)) busLanes.set(key, railLane(bus, bus.dir, bus.laneOffset));
    const lane = busLanes.get(key);
    bus.ride = traffic.addVehicle(lane, (bus.dir > 0 ? bus.t : 1 - bus.t) * bus.length, { speed: bus.speedMps, half: 8.4 * bus.mesh.scale.z });
  }
  for (const from of busLanes.values()) for (const to of busLanes.values()) if (from !== to) traffic.turnBack(from, to);
  let ferryT = 0.05;
  let ferry2T = 0.42;
  let jetT = 0.22;
  let strobeClock = 0;
  let hasInitialized = false;
  let shownDemand = -1;
  let paradeClosed = false;
  let closureDirty = false;
  // Market Street parade axis from Beale (866, 146) to 8th (-699, 1705)
  const paradeStartX = 866;
  const paradeStartZ = 146;
  const paradeLen = Math.hypot(-699 - paradeStartX, 1705 - paradeStartZ);
  const paradeUx = (-699 - paradeStartX) / paradeLen;
  const paradeUz = (1705 - paradeStartZ) / paradeLen;
  const paradeNx = -paradeUz;
  const paradeNz = paradeUx;

  function setAppearance(themeId) {
    // Fleet Week's ship parade needs the wide sailing loop's water
    for (const sb of sailboats) sb.mesh.visible = themeId !== 'fleetweek' || sb.curve !== baySailCurve;
    const next = themeId === 'pride';
    if (next === paradeClosed) return;
    paradeClosed = next;
    closureDirty = true;
    traffic.setMarketClosed(paradeClosed);
    for (const b of muniBuses) {
      if (b.isMarket) b.mesh.visible = !paradeClosed;
    }
  }

  function stepAlong(path, mesh, t, dir, liftY = 0.55, laneRightOffset = 0) {
    path.getSegmentHeadingAt(t, dir, tmpPos, tmpNext);
    tmpFwd.subVectors(tmpNext, tmpPos);
    tmpFwd.y = 0;
    const fLen = tmpFwd.length();
    if (fLen > 0.001) {
      tmpFwd.divideScalar(fLen);
    } else {
      tmpFwd.set(0, 0, 1);
    }
    if (laneRightOffset !== 0) {
      const rx = -tmpFwd.z * laneRightOffset;
      const rz = tmpFwd.x * laneRightOffset;
      tmpPos.x += rx;
      tmpPos.z += rz;
    }
    const bx = tmpPos.x - tmpFwd.x * 2.6;
    const bz = tmpPos.z - tmpFwd.z * 2.6;
    const fx = tmpPos.x + tmpFwd.x * 2.6;
    const fz = tmpPos.z + tmpFwd.z * 2.6;
    const yBack = roadYAt(bx, bz, liftY);
    const yFront = roadYAt(fx, fz, liftY);
    tmpPos.y = (yBack + yFront) * 0.5;
    tmpNext.set(fx, yFront, fz);
    mesh.position.copy(tmpPos);
    mesh.lookAt(tmpNext);
  }

  function updateTransit(dt, playing, nightFactor = 0, hour = 14.5) {
    // Dynamic automotive headlights, taillights & transit cabin illumination at dusk/night
    headlightMat.emissiveIntensity = 0.35 + nightFactor * 2.4;
    taillightMat.emissiveIntensity = 0.45 + nightFactor * 2.1;
    for (const item of transitNightMats) {
      item.mat.emissiveIntensity = item.base + nightFactor * item.max;
    }
    strobeClock += dt;
    const strobeOn = Math.sin(strobeClock * 9.0) > 0.72;
    strobeMat.emissiveIntensity = strobeOn ? 2.6 : 0.25;

    // With traffic paused, a new hour still changes how many cars are out
    const demand = Math.round(trafficDemand(hour) * 20);
    if (!playing && hasInitialized && !closureDirty && demand === shownDemand) return;
    traffic.update(dt, playing, hour);
    shownDemand = demand;
    hasInitialized = true;
    closureDirty = false;

    if (playing) {
      ferryT = (ferryT + dt * 0.011) % 1;
      ferry2T = (ferry2T + dt * 0.0085) % 1;
      jetT = (jetT + dt * 0.018) % 1;
    }

    const follow = (ride, mesh, lift, fades = true) => {
      const { lane } = ride;
      stepAlong(lane.curve, mesh, traffic.tOf(lane, ride.s), lane.dir, lift, lane.offset);
      if (fades) mesh.scale.setScalar(traffic.sizeAt(ride));
    };
    follow(cableRide, cableCar, 0.55, false);
    follow(caliRide, caliCar, 0.55, false);
    // Keep F-Market PCC streetcars & Muni buses strictly inside the red Muni transit lanes
    follow(streetcarRide, streetcar, 0.55);
    follow(streetcar2Ride, streetcar2, 0.55);
    for (const b of muniBuses) follow(b.ride, b.mesh, 0.54);

    ferryCurve.getPointAt(ferryT, tmpPos);
    ferryCurve.getPointAt((ferryT + 0.01) % 1, tmpNext);
    ferry.position.copy(tmpPos);
    ferry.lookAt(tmpNext);

    ferryCurve2.getPointAt(ferry2T, tmpPos);
    ferryCurve2.getPointAt((ferry2T + 0.01) % 1, tmpNext);
    ferry2.position.copy(tmpPos);
    ferry2.lookAt(tmpNext);

    airlinerCurve.getPointAt(jetT, tmpPos);
    airlinerCurve.getPointAt(Math.min(0.999, jetT + 0.01), tmpNext);
    jet.position.copy(tmpPos);
    jet.lookAt(tmpNext);
    const jetFade = THREE.MathUtils.smoothstep(Math.min(jetT, 1 - jetT), 0, 0.08);
    jet.scale.setScalar(jetFade);

    for (const sb of sailboats) {
      if (playing) sb.t = (sb.t + dt * 0.0065 * sb.pace) % 1;
      sb.curve.getPointAt(sb.t, tmpPos);
      sb.curve.getPointAt((sb.t + 0.01) % 1, tmpNext);
      sb.mesh.position.set(tmpPos.x, 1.1, tmpPos.z);
      sb.mesh.lookAt(tmpNext.x, 1.1, tmpNext.z);
    }

    if (playing) {
      bridgeTraffic.update(dt, trafficDemand(hour));
      for (const s of prefersCalm ? [] : mooredShips) {
        s.mesh.position.y = s.baseY + Math.sin(strobeClock * 0.85 + s.phase) * 0.075;
        s.mesh.rotation.z = Math.sin(strobeClock * 0.68 + s.phase * 1.7) * 0.015;
      }
    }

    // Update realistic multi-part instanced SF vehicles: constant direction, exact road deck, smooth edge fade
    for (let i = 0; i < carCount; i++) {
      const m = carMeta[i];
      const { vehicle } = m;
      const { lane } = vehicle;
      const cx = vehicle.x;
      const cz = vehicle.z;
      tmpFwd.set(vehicle.ux, 0, vehicle.uz);
      const fx = cx + tmpFwd.x * 2.1;
      const fz = cz + tmpFwd.z * 2.1;
      const bx = cx - tmpFwd.x * 2.1;
      const bz = cz - tmpFwd.z * 2.1;

      // Lock wheels strictly flush onto the draped road asphalt right beneath each axle
      const yFront = roadYAt(fx, fz, lane.lift);
      const yBack = roadYAt(bx, bz, lane.lift);
      const yMid = (yFront + yBack) * 0.5;

      let edgeScale = traffic.sizeAt(vehicle);

      if (paradeClosed) {
        const along = (cx - paradeStartX) * paradeUx + (cz - paradeStartZ) * paradeUz;
        const perp = Math.abs((cx - paradeStartX) * paradeNx + (cz - paradeStartZ) * paradeNz);
        if (lane.isMarket) {
          edgeScale *= (along >= -55 && along <= 2270)
            ? 0
            : THREE.MathUtils.smoothstep(Math.min(Math.abs(along + 55), Math.abs(along - 2270)), 0, 28);
        } else if (along >= -35 && along <= 2255 && perp < 38) {
          edgeScale *= THREE.MathUtils.smoothstep(perp, 24, 38);
        }
      }

      m.hidden = edgeScale < 0.5;
      dummy.position.set(cx, yMid, cz);
      dummy.scale.set(m.sx * edgeScale, m.sy * edgeScale, m.sz * edgeScale);
      dummy.lookAt(fx, yFront, fz);
      dummy.updateMatrix();
      m.object.position.copy(dummy.position);
      m.object.quaternion.copy(dummy.quaternion);
      if (m.domeSlot >= 0) domeInst.setMatrixAt(m.domeSlot, dummy.matrix);

      bodyInst.setMatrixAt(i, dummy.matrix);
      cabinInst.setMatrixAt(i, dummy.matrix);
      wheelInst.setMatrixAt(i, dummy.matrix);
      headlightInst.setMatrixAt(i, dummy.matrix);
      taillightInst.setMatrixAt(i, dummy.matrix);
      shadowInst.setMatrixAt(i, dummy.matrix);
      if (m.roofSlot >= 0 && roofAccInst) {
        roofAccInst.setMatrixAt(m.roofSlot, dummy.matrix);
      }
    }

    if (carCount > 0) {
      bodyInst.instanceMatrix.needsUpdate = true;
      cabinInst.instanceMatrix.needsUpdate = true;
      wheelInst.instanceMatrix.needsUpdate = true;
      headlightInst.instanceMatrix.needsUpdate = true;
      taillightInst.instanceMatrix.needsUpdate = true;
      shadowInst.instanceMatrix.needsUpdate = true;
      if (roofAccInst) roofAccInst.instanceMatrix.needsUpdate = true;
      domeInst.instanceMatrix.needsUpdate = true;
    }
  }

  // Roadside pieces become a few big meshes; each vehicle is merged within itself so it can still move
  const movers = new Set([
    cableCar, caliCar, streetcar, streetcar2, ferry, ferry2, jet,
    ...muniBuses.map((b) => b.mesh),
    ...sailboats.map((s) => s.mesh),
    ...mooredShips.map((s) => s.mesh),
  ]);
  mergeStatic(group, movers);
  movers.forEach((mover) => mergeStatic(mover));
  group.add(traffic.group);

  // Everything a visitor can click and ride along with
  const KINDS = {
    car: ['Car', 'Following the car'],
    suv: ['SUV', 'Following the SUV'],
    van: ['Delivery van', 'Following the van'],
    taxi: ['Taxi', 'Riding the taxi'],
    robotaxi: ['Robotaxi', 'Riding the robotaxi'],
  };
  const compass = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
  const vehicles = carMeta.map((m) => {
    const { vehicle } = m;
    return {
      label: KINDS[m.kind][0],
      banner: KINDS[m.kind][1],
      get note() {
        const lane = vehicle.lane.isLink ? vehicle.turn.to : vehicle.lane;
        const heading = compass[Math.round(Math.atan2(vehicle.ux, -vehicle.uz) / (Math.PI / 4) + 8) % 8];
        return `${m.kind === 'robotaxi' ? 'Nobody at the wheel. ' : ''}Heading ${heading} on ${lane.name}.`;
      },
      object: m.object,
      middle: 0.8,
      offset: [0, 8, -18],
      isOut: () => vehicle.on && !vehicle.leaving && traffic.sizeAt(vehicle) > 0.5 && !(paradeClosed && m.hidden),
      keep: (on) => traffic.keep(vehicle, on),
    };
  });
  const addRide = (object, label, note, banner, middle, offset, ride) => vehicles.push({
    label, note, banner, object, middle, offset, isOut: () => object.visible && (!ride || traffic.sizeAt(ride) > 0.5),
  });
  addRide(cableCar, 'Cable car', 'Powell–Hyde line, between Powell Street and the waterfront.', 'Riding the Powell–Hyde cable car', 2, [0, 14, -30]);
  addRide(caliCar, 'Cable car', 'California Street line, over Nob Hill.', 'Riding the California Street cable car', 2, [0, 14, -30]);
  for (const [car, ride] of [[streetcar, streetcarRide], [streetcar2, streetcar2Ride]]) {
    addRide(car, 'Historic streetcar', 'F line, along the waterfront.', 'Riding the F line streetcar', 2, [0, 13, -30], ride);
  }
  for (const b of muniBuses) addRide(b.mesh, 'Bus', 'One of the city buses.', 'Riding the bus', 2, [0, 13, -32], b.ride);
  for (const boat of [ferry, ferry2]) addRide(boat, 'Bay ferry', 'On its way across the bay.', 'Following the bay ferry', 5, [18, 22, -56]);

  return { group, cableCar, ferry, vehicles, updateTransit, setAppearance, traffic, signals: signalPlacements, islandAnchors: fMarketIslandAnchors };
}

/**
 * Builds sculpted multi-part vehicle geometries centered at road contact (y = 0),
 * oriented with front along +Z so lookAt() aligns naturally.
 */
function createVehicleKitGeometries() {
  // 1. Sculpted Lower Body (sloped hood & trunk profile extruded along X)
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-2.30, 0.36);
  bodyShape.lineTo(2.30, 0.36);
  bodyShape.lineTo(2.36, 0.72);
  bodyShape.lineTo(2.24, 1.02);
  bodyShape.lineTo(1.22, 1.12);
  bodyShape.lineTo(-1.38, 1.12);
  bodyShape.lineTo(-2.28, 1.02);
  bodyShape.lineTo(-2.36, 0.70);
  bodyShape.closePath();

  const bodyW = 2.02;
  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, { depth: bodyW, bevelEnabled: false });
  bodyGeo.translate(0, 0, -bodyW / 2);
  bodyGeo.rotateY(-Math.PI / 2);

  // 2. Tapered Tinted Greenhouse / Windshield Cabin
  const cabShape = new THREE.Shape();
  cabShape.moveTo(-1.42, 1.08);
  cabShape.lineTo(1.22, 1.08);
  cabShape.lineTo(0.62, 1.68);
  cabShape.lineTo(-0.96, 1.68);
  cabShape.closePath();

  const cabW = 1.72;
  const cabinGeo = new THREE.ExtrudeGeometry(cabShape, { depth: cabW, bevelEnabled: false });
  cabinGeo.translate(0, 0, -cabW / 2);
  cabinGeo.rotateY(-Math.PI / 2);

  // 3. Four Recessed Wheels merged into 1 geometry
  const wheelParts = [];
  for (const wx of [-0.94, 0.94]) {
    for (const wz of [-1.42, 1.42]) {
      const w = new THREE.CylinderGeometry(0.40, 0.40, 0.30, 10);
      w.rotateZ(Math.PI / 2);
      w.translate(wx, 0.40, wz);
      wheelParts.push(w.index ? w.toNonIndexed() : w);
    }
  }
  const wheelGeo = mergeGeometries(wheelParts, false);
  wheelParts.forEach((g) => g.dispose());

  // 4. Twin Front Headlights (+Z)
  const hlParts = [-0.66, 0.66].map((hx) => {
    const b = new THREE.BoxGeometry(0.42, 0.20, 0.14);
    b.translate(hx, 0.84, 2.33);
    return b.index ? b.toNonIndexed() : b;
  });
  const headlightGeo = mergeGeometries(hlParts, false);
  hlParts.forEach((g) => g.dispose());

  // 5. Twin Rear Taillights (-Z)
  const tlParts = [-0.65, 0.65].map((tx) => {
    const b = new THREE.BoxGeometry(0.48, 0.19, 0.14);
    b.translate(tx, 0.86, -2.33);
    return b.index ? b.toNonIndexed() : b;
  });
  const taillightGeo = mergeGeometries(tlParts, false);
  tlParts.forEach((g) => g.dispose());

  // 6. Soft Ground Contact Shadow
  const shadowGeo = new THREE.CircleGeometry(1.0, 12);
  shadowGeo.rotateX(-Math.PI / 2);
  shadowGeo.scale(1.24, 1, 2.52);
  shadowGeo.translate(0, 0.08, 0);

  // 7. Roof Accessory (Taxi Sign / Autonomous Lidar Pod)
  const roofAccGeo = new THREE.BoxGeometry(0.72, 0.26, 0.46);
  roofAccGeo.translate(0, 1.80, -0.05);

  return { bodyGeo, cabinGeo, wheelGeo, headlightGeo, taillightGeo, shadowGeo, roofAccGeo };
}

/** A robotaxi's sensors: a dome on the roof and a small one over each front wheel. */
function createSensorGeometry() {
  const dome = new THREE.CylinderGeometry(0.24, 0.4, 0.2, 14).translate(0, 1.76, 0.1);
  const cap = new THREE.SphereGeometry(0.24, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.86, 0.1);
  const sides = [-1, 1].map((side) => new THREE.CylinderGeometry(0.1, 0.1, 0.24, 8).translate(side * 0.98, 1.1, 1.5));
  return mergeGeometries([dome, cap, ...sides]);
}

function createRoadTexture(kind) {
  const w = 256;
  const h = kind === 'vanness' ? 512 : 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  // Slate-asphalt base with subtle grain
  ctx.fillStyle = kind === 'muni' || kind === 'vanness' ? '#464e56' : kind === 'arterial' ? '#4d555e' : '#5b636c';
  ctx.fillRect(0, 0, w, h);

  if (kind === 'vanness') {
    // Photo-accurate asymmetric half-boulevard (u=0 center median -> u=1 outer curb)
    // 0.00..0.08: light concrete median curb + warm sandy/planted bed
    ctx.fillStyle = '#c4baa4';
    ctx.fillRect(0, 0, w * 0.08, h);
    ctx.fillStyle = '#9f9682';
    ctx.fillRect(0, 0, w * 0.06, h);
    // 0.08..0.105: golden-yellow inner BRT curb stripe
    ctx.fillStyle = '#ebb838';
    ctx.fillRect(w * 0.08, 0, w * 0.025, h);
    // 0.105..0.355: vibrant terracotta-red BRT bus-only lane
    ctx.fillStyle = '#cf4e3f';
    ctx.fillRect(w * 0.105, 0, w * 0.25, h);
    // Bold crisp white pavement lettering reading forward along travel direction
    ctx.fillStyle = 'rgba(248, 248, 245, 0.92)';
    ctx.font = 'bold 20px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.save();
    ctx.translate(w * 0.23, 0);
    ctx.scale(0.88, 1.45);
    ctx.fillText('MUNI', 0, 298);
    ctx.fillText('GGT', 0, 198);
    ctx.fillText('ONLY', 0, 98);
    ctx.restore();
    // 0.355..0.38: solid crisp white divider separating BRT from general traffic
    ctx.fillStyle = '#eef2f6';
    ctx.fillRect(w * 0.355, 0, w * 0.024, h);
    // 0.38..0.87: two outer general-purpose slate asphalt lanes with crisp dashed divider
    ctx.fillStyle = '#dce2e8';
    for (let y = 18; y < h; y += 64) {
      ctx.fillRect(w * 0.625 - 2, y, 4, 28);
    }
    // 0.87..1.00: subtle outer parking lane + crisp white curb edge stripe
    ctx.fillStyle = '#3f474f';
    ctx.fillRect(w * 0.87, 0, w * 0.13, h);
    ctx.fillStyle = 'rgba(225, 232, 238, 0.65)';
    ctx.fillRect(w * 0.87, 0, 2.5, h);
    ctx.fillStyle = '#eef2f6';
    ctx.fillRect(w * 0.955, 0, 4, h);
  } else if (kind === 'muni_half') {
    // Unified one-way half-boulevard for split Mid-Market (Van Ness -> 6th St)
    // u=0..0.05 yellow center edge, u=0.05..0.44 red Muni transit lane, u=0.44..0.94 general lane, u=0.94..1.0 white curb line
    ctx.fillStyle = '#e6ba4c';
    ctx.fillRect(0, 0, w * 0.055, h);
    ctx.fillStyle = '#994844';
    ctx.fillRect(w * 0.055, 0, w * 0.385, h);
    ctx.fillStyle = '#dce2e8';
    for (let y = 12; y < h; y += 44) {
      ctx.fillRect(w * 0.44 - 2, y, 4, 24);
      ctx.fillRect(w * 0.72 - 1.5, y, 3, 22);
    }
    ctx.fillStyle = '#eef2f6';
    ctx.fillRect(w * 0.94, 0, w * 0.06, h);
  } else if (kind === 'arterial_half') {
    // Unified one-way half-arterial (e.g. Columbus Ave split sections)
    // u=0..0.055 single golden-yellow inner median edge (pairs with opposite half into ONE double-yellow line)
    // u=0.50 white dashed lane divider, u=0.94..1.00 white outer curb edge
    ctx.fillStyle = '#4d555e';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#e6ba4c';
    ctx.fillRect(0, 0, w * 0.055, h);
    ctx.fillStyle = '#dce2e8';
    for (let y = 12; y < h; y += 44) {
      ctx.fillRect(w * 0.50 - 2, y, 4, 24);
    }
    ctx.fillStyle = '#eef2f6';
    ctx.fillRect(w * 0.94, 0, w * 0.06, h);
  } else if (kind === 'muni') {
    // Red Muni Transit-Only inner lanes (100% snapped to real Market St & Embarcadero OSM geometry)
    ctx.fillStyle = '#994844';
    ctx.fillRect(w * 0.34, 0, w * 0.13, h);
    ctx.fillRect(w * 0.53, 0, w * 0.13, h);

    // Crisp white edge lines
    ctx.fillStyle = '#e5eaef';
    ctx.fillRect(10, 0, 5, h);
    ctx.fillRect(w - 15, 0, 5, h);

    // White dashed lane dividers
    ctx.fillStyle = '#dce2e8';
    for (const lx of [w * 0.19, w * 0.34, w * 0.66, w * 0.81]) {
      for (let y = 10; y < h; y += 44) {
        ctx.fillRect(lx - 2, y, 4, 22);
      }
    }

    // Double yellow centerline
    ctx.fillStyle = '#e6ba4c';
    ctx.fillRect(w * 0.485, 0, 3, h);
    ctx.fillRect(w * 0.505, 0, 3, h);
  } else if (kind === 'arterial') {
    // Crisp white edge lines
    ctx.fillStyle = '#dce2e8';
    ctx.fillRect(12, 0, 4, h);
    ctx.fillRect(w - 16, 0, 4, h);

    // White dashed lane lines
    ctx.fillStyle = 'rgba(225, 232, 238, 0.78)';
    for (const lx of [w * 0.26, w * 0.74]) {
      for (let y = 14; y < h; y += 48) {
        ctx.fillRect(lx - 1.5, y, 3, 22);
      }
    }

    // Double yellow centerline
    ctx.fillStyle = '#dfb548';
    ctx.fillRect(w * 0.485, 0, 2.5, h);
    ctx.fillRect(w * 0.505, 0, 2.5, h);
  } else {
    // Local street: subtle curb edge lines + faint center dash
    ctx.fillStyle = 'rgba(220, 226, 232, 0.55)';
    ctx.fillRect(14, 0, 3, h);
    ctx.fillRect(w - 17, 0, 3, h);
    ctx.fillStyle = 'rgba(220, 226, 232, 0.32)';
    for (let y = 16; y < h; y += 56) {
      ctx.fillRect(w * 0.5 - 1.5, y, 3, 22);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createCableCarMesh(bodyHex, nightMats = []) {
  const g = new THREE.Group();
  const mainMat = new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.38, metalness: 0.12 });
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xf6eedb, roughness: 0.48 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b3e24, roughness: 0.65 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a648, roughness: 0.25, metalness: 0.85 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x5c3c28, roughness: 0.62 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x22272e, roughness: 0.72 });
  const winMat = new THREE.MeshStandardMaterial({
    color: 0x384e60,
    roughness: 0.18,
    metalness: 0.55,
    emissive: 0xffd27a,
    emissiveIntensity: 0.25,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xfff6dc,
    emissive: 0xffdc88,
    emissiveIntensity: 0.9,
  });
  nightMats.push({ mat: winMat, base: 0.15, max: 1.45 }, { mat: glowMat, base: 0.65, max: 2.0 });

  // Lower steel chassis & dual rail wheel bogies
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.7, 12.6), darkMat);
  chassis.position.y = 0.72;
  g.add(chassis);
  for (const wz of [-3.6, -2.4, 2.4, 3.6]) {
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 2.2, 8), darkMat);
    axle.rotation.z = Math.PI / 2;
    axle.position.set(0, 0.36, wz);
    g.add(axle);
  }

  // Open-air wooden running boards along front & rear boarding decks
  for (const sx of [-1.85, 1.85]) {
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.18, 12.2), woodMat);
    board.position.set(sx, 0.88, 0);
    g.add(board);
  }

  // Enclosed center mahogany/cream cabin with warm-glowing recessed windows
  const cabinBase = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.7, 6.2), mainMat);
  cabinBase.position.y = 1.9;
  cabinBase.castShadow = true;
  const cabinUpper = new THREE.Mesh(new THREE.BoxGeometry(3.3, 1.9, 6.0), creamMat);
  cabinUpper.position.y = 3.5;
  const sideWin = new THREE.Mesh(new THREE.BoxGeometry(3.38, 1.25, 5.2), winMat);
  sideWin.position.y = 3.45;
  g.add(cabinBase, cabinUpper, sideWin);

  // Open front/rear passenger decks with outward wooden benches & brass corner stanchions
  for (const end of [-1, 1]) {
    const apron = new THREE.Mesh(new THREE.BoxGeometry(3.3, 1.25, 0.35), mainMat);
    apron.position.set(0, 1.7, end * 6.05);
    const bench = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.65, 2.4), woodMat);
    bench.position.set(0, 1.45, end * 4.4);
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.38, 8, 8), glowMat);
    hl.position.set(0, 1.85, end * 6.32);
    const destBoard = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.45, 0.16), creamMat);
    destBoard.position.set(0, 4.95, end * 6.18);
    g.add(apron, bench, hl, destBoard);

    for (const sx of [-1.52, 1.52]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.6, 6), brassMat);
      pole.position.set(sx, 2.9, end * 5.8);
      const midPole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.6, 6), brassMat);
      midPole.position.set(sx, 2.9, end * 4.2);
      g.add(pole, midPole);
    }
  }

  // Curved clerestory monitor roof with amber transom windows + brass roof bell
  const mainRoof = new THREE.Mesh(new THREE.BoxGeometry(3.85, 0.55, 12.8), roofMat);
  mainRoof.position.y = 4.68;
  mainRoof.castShadow = true;
  const clerestory = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.72, 10.6), creamMat);
  clerestory.position.y = 5.25;
  const transoms = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.34, 9.8), winMat);
  transoms.position.y = 5.22;
  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.25, 11.0), roofMat);
  roofCap.position.y = 5.68;
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.32, 0.45, 8), brassMat);
  bell.position.set(0, 5.2, 5.6);
  g.add(mainRoof, clerestory, transoms, roofCap, bell);

  return g;
}

function createStreetcarMesh(bodyHex = 0xe2722e, trimHex = 0xf7f2e4, nightMats = []) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.34, metalness: 0.22 });
  const trimMat = new THREE.MeshStandardMaterial({ color: trimHex, roughness: 0.42 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x222a32, roughness: 0.7 });
  const winMat = new THREE.MeshStandardMaterial({
    color: 0x2c4254,
    roughness: 0.16,
    metalness: 0.65,
    emissive: 0xffd788,
    emissiveIntensity: 0.22,
  });
  const hlMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e2,
    emissive: 0xffdfa0,
    emissiveIntensity: 0.8,
  });
  nightMats.push({ mat: winMat, base: 0.12, max: 1.35 }, { mat: hlMat, base: 0.6, max: 1.9 });

  // Streamlined PCC body with rounded Art Deco front & rear noses
  const hull = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.0, 12.6), bodyMat);
  hull.position.y = 2.05;
  hull.castShadow = true;
  const noseGeo = new THREE.CylinderGeometry(1.7, 1.7, 3.0, 12);
  const noseF = new THREE.Mesh(noseGeo, bodyMat);
  noseF.position.set(0, 2.05, 6.3);
  const noseR = new THREE.Mesh(noseGeo, bodyMat);
  noseR.position.set(0, 2.05, -6.3);
  g.add(hull, noseF, noseR);

  // Classic cream PCC window band & glowing wrap-around windows
  const band = new THREE.Mesh(new THREE.BoxGeometry(3.48, 1.32, 12.8), trimMat);
  band.position.y = 2.75;
  const winBand = new THREE.Mesh(new THREE.BoxGeometry(3.52, 0.92, 12.2), winMat);
  winBand.position.y = 2.75;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.55, 13.8), trimMat);
  roof.position.y = 3.78;
  g.add(band, winBand, roof);

  // Bogie skirts/wheels, headlight & angled rooftop trolley pole
  for (const wz of [-4.2, 4.2]) {
    const bogie = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.65, 2.4), darkMat);
    bogie.position.set(0, 0.42, wz);
    g.add(bogie);
  }
  const hl = new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 8), hlMat);
  hl.position.set(0, 1.75, 8.02);
  const poleBase = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.35, 1.4), darkMat);
  poleBase.position.set(0, 4.18, -0.5);
  const trolleyPole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 6.5, 5), darkMat);
  trolleyPole.position.set(0, 5.2, -3.4);
  trolleyPole.rotation.x = -1.18;
  g.add(hl, poleBase, trolleyPole);

  return g;
}

function createMuniBusMesh(accentHex, nightMats = []) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xecf0f4, roughness: 0.36, metalness: 0.16 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.38 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e242b, roughness: 0.78 });
  const winMat = new THREE.MeshStandardMaterial({
    color: 0x263746,
    roughness: 0.14,
    metalness: 0.68,
    emissive: 0xffe4b8,
    emissiveIntensity: 0.15,
  });
  const ledMat = new THREE.MeshStandardMaterial({
    color: 0xffba42,
    emissive: 0xffaa24,
    emissiveIntensity: 1.0,
  });
  const hlMat = new THREE.MeshStandardMaterial({ color: 0xfff8e2, emissive: 0xffefbe, emissiveIntensity: 0.7 });
  const tlMat = new THREE.MeshStandardMaterial({ color: 0xd92620, emissive: 0xff241c, emissiveIntensity: 0.7 });
  nightMats.push(
    { mat: winMat, base: 0.08, max: 1.05 },
    { mat: ledMat, base: 0.75, max: 1.75 },
    { mat: hlMat, base: 0.4, max: 2.1 },
    { mat: tlMat, base: 0.45, max: 2.0 }
  );

  // 60-ft Articulated Coach: Front section + Accordion Bellows + Rear section
  const front = new THREE.Mesh(new THREE.BoxGeometry(3.25, 3.05, 8.8), bodyMat);
  front.position.set(0, 2.05, 4.4);
  front.castShadow = true;
  const bellows = new THREE.Mesh(new THREE.BoxGeometry(3.02, 2.88, 1.5), darkMat);
  bellows.position.set(0, 2.02, -0.75);
  const rear = new THREE.Mesh(new THREE.BoxGeometry(3.25, 3.05, 6.2), bodyMat);
  rear.position.set(0, 2.05, -4.6);
  rear.castShadow = true;
  g.add(front, bellows, rear);

  // Signature SF Muni stripe & panoramic tinted windows
  const stripeF = new THREE.Mesh(new THREE.BoxGeometry(3.32, 0.85, 8.85), stripeMat);
  stripeF.position.set(0, 1.25, 4.4);
  const stripeR = new THREE.Mesh(new THREE.BoxGeometry(3.32, 0.85, 6.25), stripeMat);
  stripeR.position.set(0, 1.25, -4.6);
  const winF = new THREE.Mesh(new THREE.BoxGeometry(3.3, 1.05, 8.4), winMat);
  winF.position.set(0, 2.55, 4.55);
  const winR = new THREE.Mesh(new THREE.BoxGeometry(3.3, 1.05, 5.7), winMat);
  winR.position.set(0, 2.55, -4.6);
  g.add(stripeF, stripeR, winF, winR);

  // Roof HVAC/battery pods, amber LED route sign, headlights/taillights & 6 wheels
  const hvacF = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.42, 3.4), darkMat);
  hvacF.position.set(0, 3.76, 4.0);
  const hvacR = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.42, 2.6), darkMat);
  hvacR.position.set(0, 3.76, -4.8);
  const headsign = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.36, 0.14), ledMat);
  headsign.position.set(0, 3.22, 8.84);
  g.add(hvacF, hvacR, headsign);

  for (const sx of [-1.05, 1.05]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.24, 0.14), hlMat);
    hl.position.set(sx, 0.95, 8.84);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.28, 0.14), tlMat);
    tl.position.set(sx, 1.05, -7.74);
    g.add(hl, tl);
  }
  for (const wz of [-5.2, -0.75, 5.8]) {
    for (const sx of [-1.58, 1.58]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.36, 8), darkMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(sx, 0.48, wz);
      g.add(wheel);
    }
  }
  return g;
}

export function createFerryMesh(nightMats = [], underWay = true) {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x1a456e, roughness: 0.34, metalness: 0.24 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x8e2e26, roughness: 0.55 });
  const cabinMat = new THREE.MeshStandardMaterial({ color: 0xf6f8fb, roughness: 0.42 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0xeef2f6, roughness: 0.38, metalness: 0.2 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0xe86238, roughness: 0.4 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x2c3640, roughness: 0.62 });
  const winTex = createFerryWindowTexture();
  const winMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: winTex.map,
    emissive: 0xffd98f,
    emissiveMap: winTex.emissiveMap,
    emissiveIntensity: 0.18,
    roughness: 0.16,
    metalness: 0.65,
  });
  const navRed = new THREE.MeshStandardMaterial({ color: 0xff3b30, emissive: 0xff261b, emissiveIntensity: 1.0 });
  const navGreen = new THREE.MeshStandardMaterial({ color: 0x34c759, emissive: 0x28cd41, emissiveIntensity: 1.0 });
  const navWhite = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6dc, emissiveIntensity: 1.0 });
  nightMats.push({ mat: winMat, base: 0.14, max: 1.5 });

  // Sculpted pointed twin-hull catamaran profile extruded cleanly along Y, bow facing +Z
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-2.1, -15);
  hullShape.lineTo(2.1, -15);
  hullShape.lineTo(2.1, 8.5);
  hullShape.quadraticCurveTo(1.8, 13.8, 0, 16.5);
  hullShape.quadraticCurveTo(-1.8, 13.8, -2.1, 8.5);
  hullShape.closePath();
  const sponsonGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 2.9, bevelEnabled: false });
  sponsonGeo.rotateX(-Math.PI / 2);
  sponsonGeo.rotateY(Math.PI);

  const bootGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 0.55, bevelEnabled: false });
  bootGeo.rotateX(-Math.PI / 2);
  bootGeo.rotateY(Math.PI);

  for (const sx of [-4.2, 4.2]) {
    const hull = new THREE.Mesh(sponsonGeo, hullMat);
    hull.position.set(sx, 0.35, 0);
    hull.castShadow = true;
    const boot = new THREE.Mesh(bootGeo, bootMat);
    boot.position.set(sx, 0.0, 0);
    g.add(hull, boot);
  }
  const deckBridge = new THREE.Mesh(new THREE.BoxGeometry(11.4, 1.25, 28.0), cabinMat);
  deckBridge.position.set(0, 3.1, -0.5);
  g.add(deckBridge);

  // Foredeck & aft sun-deck perimeter white railings
  for (const side of [-5.5, 5.5]) {
    const railSide = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.85, 27.6), railMat);
    railSide.position.set(side, 4.05, -0.5);
    g.add(railSide);
  }
  const sternRail = new THREE.Mesh(new THREE.BoxGeometry(11.2, 0.85, 0.18), railMat);
  sternRail.position.set(0, 4.05, -14.3);
  g.add(sternRail);

  // Two-tier white passenger superstructure + Golden Gate vermilion stripe + mullioned panoramic windows
  const deck1 = new THREE.Mesh(new THREE.BoxGeometry(10.0, 3.0, 21.0), cabinMat);
  deck1.position.set(0, 5.15, -0.2);
  deck1.castShadow = true;
  const win1 = new THREE.Mesh(new THREE.BoxGeometry(10.16, 1.35, 19.2), winMat);
  win1.position.set(0, 5.35, -0.2);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(10.3, 0.8, 21.6), accentMat);
  stripe.position.set(0, 3.9, -0.2);

  const deck2 = new THREE.Mesh(new THREE.BoxGeometry(8.6, 2.45, 14.8), cabinMat);
  deck2.position.set(0, 7.8, 0.8);
  const win2 = new THREE.Mesh(new THREE.BoxGeometry(8.76, 1.12, 13.4), winMat);
  win2.position.set(0, 7.98, 0.8);
  // Upper deck aft sun-deck railing
  for (const side of [-4.2, 4.2]) {
    const uRail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.72, 6.2), railMat);
    uRail.position.set(side, 7.0, -7.8);
    g.add(uRail);
  }

  // Orange life-ring buoys on both cabin sides
  const ringGeo = new THREE.TorusGeometry(0.55, 0.14, 6, 12);
  for (const side of [-5.12, 5.12]) {
    for (const rz of [-6.0, 4.2]) {
      const ring = new THREE.Mesh(ringGeo, accentMat);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(side, 5.4, rz);
      g.add(ring);
    }
  }

  // Elevated Captain's Pilothouse with sloped forward windshield + radar dome + twin exhaust stacks
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(6.2, 1.95, 5.0), cabinMat);
  bridge.position.set(0, 9.95, 4.0);
  const bridgeWin = new THREE.Mesh(new THREE.BoxGeometry(6.35, 0.92, 4.2), winMat);
  bridgeWin.position.set(0, 10.12, 4.35);
  bridgeWin.rotation.x = 0.18;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 4.6, 6), darkMat);
  mast.position.set(0, 12.6, 3.6);
  const radarDome = new THREE.Mesh(new THREE.SphereGeometry(0.65, 10, 8), cabinMat);
  radarDome.scale.set(1.0, 0.65, 1.0);
  radarDome.position.set(0, 12.2, 3.6);
  const mastLight = new THREE.Mesh(new THREE.SphereGeometry(0.28, 6, 6), navWhite);
  mastLight.position.set(0, 15.0, 3.6);

  for (const sx of [-2.4, 2.4]) {
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 2.1, 8), accentMat);
    stack.position.set(sx, 9.6, -5.0);
    const stackCap = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.45, 8), darkMat);
    stackCap.position.set(sx, 10.75, -5.0);
    g.add(stack, stackCap);
  }

  const portLight = new THREE.Mesh(new THREE.SphereGeometry(0.3, 6, 6), navRed);
  portLight.position.set(4.5, 9.6, 4.8);
  const stbdLight = new THREE.Mesh(new THREE.SphereGeometry(0.3, 6, 6), navGreen);
  stbdLight.position.set(-4.5, 9.6, 4.8);
  g.add(deck1, win1, stripe, deck2, win2, bridge, bridgeWin, mast, radarDome, mastLight, portLight, stbdLight);

  if (!underWay) return g;

  // Soft feathered procedural Kelvin V-wake & twin stern foam wash (ZERO blocky triangles!)
  const wakeTex = createFerryWakeTexture();
  const wakeMat = new THREE.MeshBasicMaterial({
    map: wakeTex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const wakeGeo = new THREE.PlaneGeometry(26, 46);
  wakeGeo.rotateX(-Math.PI / 2);
  wakeGeo.rotateY(Math.PI); // the V opens behind the boat
  const wakePlane = new THREE.Mesh(wakeGeo, wakeMat);
  wakePlane.position.set(0, 0.14, -23);
  g.add(wakePlane);

  return g;
}

function createFerryWindowTexture() {
  const w = 256;
  const h = 64;
  const dC = document.createElement('canvas'); dC.width = w; dC.height = h;
  const d = dC.getContext('2d');
  const eC = document.createElement('canvas'); eC.width = w; eC.height = h;
  const e = eC.getContext('2d');
  d.fillStyle = '#f4f7fa'; d.fillRect(0, 0, w, h);
  e.fillStyle = '#000000'; e.fillRect(0, 0, w, h);
  const panes = 10;
  const pw = w / panes;
  for (let i = 0; i < panes; i++) {
    d.fillStyle = '#1f3448'; d.fillRect(i * pw + 3, 6, pw - 6, h - 12);
    e.fillStyle = '#ffd992'; e.fillRect(i * pw + 4, 8, pw - 8, h - 16);
  }
  const wrap = (cv) => {
    const t = new THREE.CanvasTexture(cv);
    t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: wrap(dC), emissiveMap: wrap(eC) };
}

function createFerryWakeTexture() {
  const w = 256;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  // Soft Gaussian-feathered Kelvin V-wake lines radiating from the twin hulls (top y=0 is stern/bow)
  const cx = w / 2;
  for (let y = 0; y < h; y += 2) {
    const t = y / h; // 0 = right behind hulls, 1 = far astern
    const fade = Math.pow(1 - t, 1.55) * Math.min(1, t * 7.5 + 0.18);
    const spread = 24 + t * 88;
    const width = 10 + t * 34;

    // Left & right feathered foam crests
    for (const side of [-1, 1]) {
      const gx = cx + side * spread;
      const g = ctx.createRadialGradient(gx, y, 0, gx, y, width);
      g.addColorStop(0, `rgba(242, 250, 255, ${(fade * 0.58).toFixed(3)})`);
      g.addColorStop(0.55, `rgba(220, 242, 255, ${(fade * 0.24).toFixed(3)})`);
      g.addColorStop(1, 'rgba(220, 242, 255, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(gx, y, width, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle frothy twin propeller wash trails near center
    const washAlpha = Math.pow(1 - t, 1.9) * 0.34;
    for (const off of [-20, 20]) {
      const wg = ctx.createRadialGradient(cx + off, y, 0, cx + off, y, 14 + t * 18);
      wg.addColorStop(0, `rgba(235, 247, 255, ${washAlpha.toFixed(3)})`);
      wg.addColorStop(1, 'rgba(235, 247, 255, 0)');
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.arc(cx + off, y, 14 + t * 18, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCruisingSailboat(sailAccentHex, wakeMat) {
  const g = new THREE.Group();
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-1.45, -5.2);
  hullShape.lineTo(1.45, -5.2);
  hullShape.lineTo(1.55, 1.2);
  hullShape.quadraticCurveTo(1.1, 4.8, 0, 6.2);
  hullShape.quadraticCurveTo(-1.1, 4.8, -1.55, 1.2);
  hullShape.closePath();
  const hullGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 1.4, bevelEnabled: false });
  hullGeo.rotateX(-Math.PI / 2);
  hullGeo.rotateY(Math.PI);
  const hull = new THREE.Mesh(
    hullGeo,
    new THREE.MeshStandardMaterial({ color: 0xf8fbfe, roughness: 0.3 })
  );
  hull.castShadow = true;

  const cockpit = new THREE.Mesh(
    new THREE.BoxGeometry(1.9, 0.35, 3.8),
    new THREE.MeshStandardMaterial({ color: 0x8d6342, roughness: 0.78 })
  );
  cockpit.position.set(0, 1.32, -2.0);
  const mast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.12, 13.5, 6),
    new THREE.MeshStandardMaterial({ color: 0xd0d8e0, roughness: 0.35, metalness: 0.65 })
  );
  mast.position.set(0, 7.2, 0.5);
  const boom = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.06, 5.2, 5),
    new THREE.MeshStandardMaterial({ color: 0xd0d8e0, roughness: 0.35 })
  );
  boom.rotation.x = Math.PI / 2;
  boom.position.set(0, 2.8, -2.1);

  const mainSail = new THREE.Mesh(
    new THREE.ConeGeometry(2.6, 10.6, 3),
    new THREE.MeshStandardMaterial({ color: 0xfffaf0, roughness: 0.65, side: THREE.DoubleSide })
  );
  mainSail.position.set(0.15, 8.1, -1.6);
  mainSail.scale.set(0.1, 1, 1);

  const jib = new THREE.Mesh(
    new THREE.ConeGeometry(1.8, 8.2, 3),
    new THREE.MeshStandardMaterial({ color: sailAccentHex, roughness: 0.6, side: THREE.DoubleSide })
  );
  jib.position.set(-0.2, 6.8, 2.8);
  jib.scale.set(0.1, 1, 1);
  jib.rotation.x = -0.22;

  // Narrow foam trail behind the stern
  const wakeGeo = new THREE.PlaneGeometry(9, 24);
  wakeGeo.rotateX(-Math.PI / 2);
  wakeGeo.rotateY(Math.PI); // the V opens behind the boat
  const wake = new THREE.Mesh(wakeGeo, wakeMat);
  wake.position.set(0, 0.35, -13);

  g.add(hull, cockpit, mast, boom, mainSail, jib, wake);
  return g;
}

function createBayAirlinerMesh() {
  const jet = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf4f7fa, roughness: 0.28, metalness: 0.45 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x205b99, roughness: 0.35 });
  const strobeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xff3b30, emissiveIntensity: 1.5 });
  const trailMat = new THREE.MeshBasicMaterial({ color: 0xf4f8fc, transparent: true, opacity: 0.24, depthWrite: false });

  const fuse = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 26, 10), bodyMat);
  fuse.rotation.x = Math.PI / 2;
  const nose = new THREE.Mesh(new THREE.SphereGeometry(1.8, 10, 8), bodyMat);
  nose.scale.set(1, 1, 2.0);
  nose.position.z = 13.0;

  const wingGeo = new THREE.BoxGeometry(28, 0.35, 5.2);
  const wings = new THREE.Mesh(wingGeo, bodyMat);
  wings.position.set(0, -0.4, 0.5);

  const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.4, 6.2, 5.5), tailMat);
  tailFin.position.set(0, 3.2, -11.5);
  const hStab = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.28, 2.8), bodyMat);
  hStab.position.set(0, 0.2, -11.8);

  const engL = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.9, 4.2, 8), bodyMat);
  engL.rotation.x = Math.PI / 2;
  engL.position.set(-5.8, -1.2, 1.2);
  const engR = engL.clone();
  engR.position.x = 5.8;

  const strobeL = new THREE.Mesh(new THREE.SphereGeometry(0.65, 6, 6), strobeMat);
  strobeL.position.set(-14.2, -0.2, 0.2);
  const strobeR = strobeL.clone();
  strobeR.position.x = 14.2;

  const trailGeo = new THREE.PlaneGeometry(1.8, 220);
  trailGeo.rotateX(-Math.PI / 2);
  const trailL = new THREE.Mesh(trailGeo, trailMat);
  trailL.position.set(-5.8, -1.2, -112);
  const trailR = new THREE.Mesh(trailGeo, trailMat);
  trailR.position.set(5.8, -1.2, -112);

  jet.add(fuse, nose, wings, tailFin, hStab, engL, engR, strobeL, strobeR, trailL, trailR);
  return { jet, strobeMat };
}

function createPierDeckTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  // Weathered timber / concrete dock deck base
  ctx.fillStyle = '#8e7e6c';
  ctx.fillRect(0, 0, size, size);

  const plankH = 16;
  for (let row = 0; row < size / plankH; row++) {
    const y = row * plankH;
    const h = Math.sin(row * 43.17) * 43758.5453;
    const t = h - Math.floor(h);
    const r = Math.round(134 + (t - 0.5) * 24);
    const g = Math.round(118 + (t - 0.5) * 22);
    const b = Math.round(100 + (t - 0.5) * 18);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, y + 1, size, plankH - 2);

    // Subtle longitudinal grain streaks
    for (let s = 0; s < 5; s++) {
      const gh = Math.sin(row * 17.3 + s * 91.7) * 43758.5453;
      const gt = gh - Math.floor(gh);
      ctx.fillStyle = gt > 0.5 ? 'rgba(255,245,230,0.06)' : 'rgba(60,48,38,0.09)';
      ctx.fillRect(0, y + 2 + gt * (plankH - 4), size, 1.5);
    }

    // Plank seam
    ctx.fillStyle = '#6b5d4e';
    ctx.fillRect(0, y, size, 1.5);
  }

  // Cross-timber expansion joints
  ctx.fillStyle = '#5c4f42';
  for (let x = 0; x < size; x += 64) {
    ctx.fillRect(x, 0, 2, size);
    // Faint tie bolts along deck beams
    ctx.fillStyle = 'rgba(52,44,36,0.45)';
    for (let y = 8; y < size; y += 32) {
      ctx.fillRect(x + 4, y, 2, 2);
      ctx.fillRect(x - 6, y, 2, 2);
    }
    ctx.fillStyle = '#5c4f42';
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  // ExtrudeGeometry UVs are in world meters
  tex.repeat.set(0.08, 0.08);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createJunctionAsphaltTexture() {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#4b535c';
  ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 1600; i++) {
    const h1 = Math.sin(i * 19.7 + 1.1) * 43758.5453;
    const h2 = Math.sin(i * 71.3 + 4.9) * 23421.631;
    const x = (h1 - Math.floor(h1)) * s;
    const y = (h2 - Math.floor(h2)) * s;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(18,22,26,0.08)';
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStopCrosswalkTexture(variant = 'continental_twoway') {
  const w = 256;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(246, 248, 250, 0.94)';
  if (variant === 'standard') {
    // Minor local street: clean double-parallel white crosswalk lines + subtle approach stop bar
    ctx.fillRect(10, 12, w * 0.45 - 10, 10);
    ctx.fillRect(6, 40, w - 12, 10);
    ctx.fillRect(6, 108, w - 12, 10);
  } else {
    // Continental SFMTA high-visibility white zebra bars (v=0 junction edge -> v=1 approach edge)
    // In CanvasTexture (flipY=true), y=0 maps to v=1 (approach edge)
    if (variant === 'continental_twoway') {
      // Stop/limit line strictly on approaching right-hand side (left half looking outward!)
      ctx.fillRect(10, 8, w * 0.46 - 8, 13);
    } else if (variant === 'continental_oneway') {
      // Full-width stop/limit line for one-way approaching carriageways (Van Ness BRT)
      ctx.fillRect(10, 8, w - 20, 13);
    }
    const stripes = 8;
    const gap = w / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillRect(i * gap + gap * 0.19, 36, gap * 0.56, 84);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Historic sternwheel riverboat "San Francisco Belle" moored at Pier 3 (~76 m x 20 m).
 */
function createMooredPaddlewheeler(nightMats = []) {
  const g = new THREE.Group();
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xf7f2e8, roughness: 0.48 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0x9e2c26, roughness: 0.44, metalness: 0.08 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x22272e, roughness: 0.55, metalness: 0.45 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a648, roughness: 0.28, metalness: 0.82 });
  const deckWoodMat = new THREE.MeshStandardMaterial({ color: 0x8a6d4f, roughness: 0.85 });
  const winMat = new THREE.MeshStandardMaterial({
    color: 0x283e52,
    roughness: 0.2,
    metalness: 0.5,
    emissive: 0xffd284,
    emissiveIntensity: 0.22,
  });
  nightMats.push({ mat: winMat, base: 0.14, max: 1.4 });

  // Tapered hull pointing +Z, wide rounded stern at -Z for paddlewheel
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-9.5, -34);
  hullShape.lineTo(9.5, -34);
  hullShape.lineTo(10.0, 14);
  hullShape.quadraticCurveTo(9.2, 32, 0, 38);
  hullShape.quadraticCurveTo(-9.2, 32, -10.0, 14);
  hullShape.closePath();

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 3.4, bevelEnabled: false });
  hullGeo.rotateX(-Math.PI / 2);
  hullGeo.rotateY(Math.PI); // bow +Z, stern -Z
  const hull = new THREE.Mesh(hullGeo, creamMat);
  hull.castShadow = true;
  hull.receiveShadow = true;
  g.add(hull);

  // Burgundy waterline stripe
  const stripeGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 0.9, bevelEnabled: false });
  stripeGeo.rotateX(-Math.PI / 2);
  stripeGeo.rotateY(Math.PI);
  stripeGeo.scale(1.015, 1, 1.01);
  const stripe = new THREE.Mesh(stripeGeo, redMat);
  stripe.position.y = 0.05;
  g.add(stripe);

  // 3 tiered promenade decks with warm glass strips & white railings
  const tiers = [
    { w: 17.8, l: 58, h: 3.2, y: 5.0, z: -2.0 },
    { w: 15.6, l: 50, h: 3.0, y: 8.1, z: -1.5 },
    { w: 13.0, l: 38, h: 2.8, y: 11.0, z: 0.5 },
  ];
  for (const t of tiers) {
    const body = new THREE.Mesh(new THREE.BoxGeometry(t.w, t.h, t.l), creamMat);
    body.position.set(0, t.y, t.z);
    body.castShadow = true;
    const glass = new THREE.Mesh(new THREE.BoxGeometry(t.w + 0.25, t.h * 0.48, t.l - 1.5), winMat);
    glass.position.set(0, t.y + 0.2, t.z);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(t.w + 1.8, 0.35, t.l + 3.2), deckWoodMat);
    roof.position.set(0, t.y + t.h * 0.5 + 0.12, t.z);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(t.w + 1.9, 0.75, t.l + 3.3), creamMat);
    rail.position.set(0, t.y + t.h * 0.5 + 0.55, t.z);
    g.add(body, glass, roof, rail);
  }

  // Forward pilothouse
  const pilot = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.0, 8.2), creamMat);
  pilot.position.set(0, 14.0, 10.5);
  const pilotWin = new THREE.Mesh(new THREE.BoxGeometry(7.45, 1.3, 7.6), winMat);
  pilotWin.position.set(0, 14.3, 10.5);
  const pilotRoof = new THREE.Mesh(new THREE.BoxGeometry(8.0, 0.4, 9.0), redMat);
  pilotRoof.position.set(0, 15.65, 10.5);
  g.add(pilot, pilotWin, pilotRoof);

  // Twin tall black fluted smokestacks with brass crowns forward
  for (const sx of [-4.2, 4.2]) {
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 13.5, 10), darkMat);
    stack.position.set(sx, 17.5, 18.5);
    stack.castShadow = true;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.0, 1.2, 10), brassMat);
    crown.position.set(sx, 24.4, 18.5);
    g.add(stack, crown);
  }

  // Bright crimson stern paddlewheel (-Z) with radial paddles
  const wheelGroup = new THREE.Group();
  wheelGroup.position.set(0, 4.8, -35.8);
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 14.2, 8), darkMat);
  axle.rotation.z = Math.PI / 2;
  wheelGroup.add(axle);
  for (const rx of [-5.8, 0, 5.8]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(5.6, 0.32, 6, 16), redMat);
    rim.rotation.y = Math.PI / 2;
    rim.position.x = rx;
    wheelGroup.add(rim);
  }
  for (let p = 0; p < 12; p++) {
    const ang = (p / 12) * Math.PI * 2;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.25, 1.35), redMat);
    blade.position.set(0, Math.sin(ang) * 5.6, Math.cos(ang) * 5.6);
    blade.rotation.x = -ang;
    wheelGroup.add(blade);
  }
  g.add(wheelGroup);

  // Gold bow trim
  const bowTrim = new THREE.Mesh(new THREE.BoxGeometry(0.8, 2.2, 1.2), brassMat);
  bowTrim.position.set(0, 2.8, 37.8);
  g.add(bowTrim);

  return g;
}

/**
 * Historic double-ended 1927 ferryboat "Santa Rosa" moored at Pier 3 (~74 m x 17 m).
 */
function createMooredHistoricFerry(nightMats = []) {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x263847, roughness: 0.45, metalness: 0.35 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0x9b302a, roughness: 0.5 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f2ec, roughness: 0.48 });
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xebe4d4, roughness: 0.52 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x454f57, roughness: 0.65 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x22272c, roughness: 0.55 });
  const ochreMat = new THREE.MeshStandardMaterial({ color: 0xd49b3c, roughness: 0.45 });
  const winMat = new THREE.MeshStandardMaterial({
    color: 0x2a455a,
    roughness: 0.2,
    metalness: 0.5,
    emissive: 0xffd284,
    emissiveIntensity: 0.22,
  });
  nightMats.push({ mat: winMat, base: 0.14, max: 1.4 });

  // Symmetrical double-ended pointed hull
  const hullShape = new THREE.Shape();
  hullShape.moveTo(0, -37);
  hullShape.quadraticCurveTo(8.5, -24, 8.6, 0);
  hullShape.quadraticCurveTo(8.5, 24, 0, 37);
  hullShape.quadraticCurveTo(-8.5, 24, -8.6, 0);
  hullShape.quadraticCurveTo(-8.5, -24, 0, -37);

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 3.1, bevelEnabled: false });
  hullGeo.rotateX(-Math.PI / 2);
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.castShadow = true;
  hull.receiveShadow = true;
  g.add(hull);

  const bootGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 0.8, bevelEnabled: false });
  bootGeo.rotateX(-Math.PI / 2);
  bootGeo.scale(1.015, 1, 1.01);
  const boot = new THREE.Mesh(bootGeo, redMat);
  boot.position.y = 0.05;
  g.add(boot);

  // White lower car/passenger deck
  const lower = new THREE.Mesh(new THREE.BoxGeometry(15.6, 3.8, 56), whiteMat);
  lower.position.y = 4.9;
  lower.castShadow = true;
  const lowerOpen = new THREE.Mesh(new THREE.BoxGeometry(15.85, 1.9, 48), darkMat);
  lowerOpen.position.y = 4.8;
  g.add(lower, lowerOpen);

  // Cream upper saloon deck with continuous glass window band
  const upper = new THREE.Mesh(new THREE.BoxGeometry(14.8, 3.5, 50), creamMat);
  upper.position.y = 8.4;
  upper.castShadow = true;
  const upperWin = new THREE.Mesh(new THREE.BoxGeometry(15.05, 1.65, 45), winMat);
  upperWin.position.y = 8.6;
  const deckRoof = new THREE.Mesh(new THREE.BoxGeometry(15.8, 0.45, 54), roofMat);
  deckRoof.position.y = 10.35;
  g.add(upper, upperWin, deckRoof);

  // Twin symmetrical rounded pilothouses at +/- Z
  for (const end of [-1, 1]) {
    const ph = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.8, 2.8, 12), whiteMat);
    ph.position.set(0, 11.8, end * 18.5);
    const phWin = new THREE.Mesh(new THREE.CylinderGeometry(2.68, 2.68, 1.0, 12), winMat);
    phWin.position.set(0, 12.1, end * 18.5);
    const phCap = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 2.9, 0.4, 12), roofMat);
    phCap.position.set(0, 13.35, end * 18.5);
    g.add(ph, phWin, phCap);
  }

  // Central ochre/black smokestack
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.0, 6.8, 10), ochreMat);
  funnel.position.set(0, 13.6, 0);
  funnel.castShadow = true;
  const funnelBand = new THREE.Mesh(new THREE.CylinderGeometry(1.76, 1.82, 1.6, 10), darkMat);
  funnelBand.position.set(0, 16.3, 0);
  g.add(funnel, funnelBand);

  return g;
}

/**
 * WWII Liberty ship "SS Jeremiah O'Brien" moored at Pier 45 (~128 m x 17 m).
 */
function createMooredLibertyShip(nightMats = []) {
  const g = new THREE.Group();
  const greyMat = new THREE.MeshStandardMaterial({ color: 0x66727c, roughness: 0.62, metalness: 0.35 });
  const darkGreyMat = new THREE.MeshStandardMaterial({ color: 0x434c54, roughness: 0.68, metalness: 0.3 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0x8f2e28, roughness: 0.6 });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x566068, roughness: 0.85 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xeaeef2, roughness: 0.5 });
  const winMat = new THREE.MeshStandardMaterial({
    color: 0x263848,
    roughness: 0.2,
    metalness: 0.5,
    emissive: 0xffd284,
    emissiveIntensity: 0.2,
  });
  nightMats.push({ mat: winMat, base: 0.12, max: 1.2 });

  // Pointed naval-grey Liberty hull (bow +Z, stern -Z)
  const hullShape = new THREE.Shape();
  hullShape.moveTo(0, -64);
  hullShape.quadraticCurveTo(8.2, -52, 8.6, -24);
  hullShape.lineTo(8.6, 30);
  hullShape.quadraticCurveTo(7.8, 52, 0, 64);
  hullShape.quadraticCurveTo(-7.8, 52, -8.6, 30);
  hullShape.lineTo(-8.6, -24);
  hullShape.quadraticCurveTo(-8.2, -52, 0, -64);

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 7.4, bevelEnabled: false });
  hullGeo.rotateX(-Math.PI / 2);
  const hull = new THREE.Mesh(hullGeo, greyMat);
  hull.castShadow = true;
  hull.receiveShadow = true;
  g.add(hull);

  const bootGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 1.7, bevelEnabled: false });
  bootGeo.rotateX(-Math.PI / 2);
  bootGeo.scale(1.015, 1, 1.008);
  const boot = new THREE.Mesh(bootGeo, redMat);
  boot.position.y = 0.05;
  g.add(boot);

  // Raised forecastle bow (+Z) & poop stern (-Z)
  const bow = new THREE.Mesh(new THREE.BoxGeometry(13.5, 2.2, 22), greyMat);
  bow.position.set(0, 8.4, 42);
  const stern = new THREE.Mesh(new THREE.BoxGeometry(13.2, 1.8, 16), greyMat);
  stern.position.set(0, 8.2, -45);
  g.add(bow, stern);

  // 5 cargo hatch coamings along main deck
  for (const hz of [30, 17, -14, -26, -37]) {
    const hatch = new THREE.Mesh(new THREE.BoxGeometry(8.8, 1.3, 8.2), deckMat);
    hatch.position.set(0, 8.0, hz);
    g.add(hatch);
  }

  // 3 steel cargo masts with twin angled derrick booms
  for (const mz of [24, 11, -20]) {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.65, 18.5, 7), greyMat);
    mast.position.set(0, 16.5, mz);
    mast.castShadow = true;
    const crossTree = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.45, 0.8), darkGreyMat);
    crossTree.position.set(0, 22.8, mz);
    g.add(mast, crossTree);

    for (const side of [-1, 1]) {
      const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 12.5, 5), darkGreyMat);
      boom.position.set(side * 2.2, 14.2, mz - 3.6);
      boom.rotation.x = 0.85;
      boom.rotation.z = side * -0.18;
      g.add(boom);
    }
  }

  // Central 3-tier bridge superstructure + bridge wings + white lifeboats
  const mid1 = new THREE.Mesh(new THREE.BoxGeometry(14.8, 3.8, 20), greyMat);
  mid1.position.set(0, 9.2, -1.5);
  const mid2 = new THREE.Mesh(new THREE.BoxGeometry(13.2, 3.2, 14.5), greyMat);
  mid2.position.set(0, 12.6, 0.5);
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(16.6, 2.8, 6.2), greyMat);
  bridge.position.set(0, 15.5, 3.2);
  const bridgeWin = new THREE.Mesh(new THREE.BoxGeometry(10.8, 1.0, 6.45), winMat);
  bridgeWin.position.set(0, 15.8, 3.2);
  g.add(mid1, mid2, bridge, bridgeWin);

  for (const sx of [-7.6, 7.6]) {
    const boat = new THREE.Mesh(new THREE.CapsuleGeometry(0.95, 5.2, 4, 8), whiteMat);
    boat.rotation.x = Math.PI / 2;
    boat.position.set(sx, 11.8, -1.5);
    g.add(boat);
  }

  // Raked naval funnel with dark cap band
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 2.1, 8.2, 10), greyMat);
  funnel.position.set(0, 16.5, -5.2);
  funnel.rotation.x = -0.12;
  funnel.castShadow = true;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.82, 1.9, 1.8, 10), darkGreyMat);
  cap.position.set(0, 20.1, -5.65);
  cap.rotation.x = -0.12;
  g.add(funnel, cap);

  return g;
}

/**
 * WWII Balao-class submarine "USS Pampanito" moored at Pier 45 (~90 m x 7.8 m).
 */
function createMooredSubmarine() {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x2e363e, roughness: 0.58, metalness: 0.45 });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x5c5348, roughness: 0.88, metalness: 0.08 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x454f58, roughness: 0.42, metalness: 0.62 });

  // Sleek tapered outer hull (bow +Z, stern -Z)
  const hullGeo = new THREE.CapsuleGeometry(3.8, 80, 6, 14);
  hullGeo.rotateX(Math.PI / 2);
  hullGeo.scale(1.0, 0.78, 1.0);
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.position.y = 0.6;
  hull.castShadow = true;
  g.add(hull);

  // Dark weathered wood main deck casing
  const deck = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.85, 76), deckMat);
  deck.position.y = 3.2;
  g.add(deck);

  // Streamlined central conning tower sail
  const sail = new THREE.Mesh(new THREE.BoxGeometry(2.8, 4.6, 15.5), hullMat);
  sail.position.set(0, 5.4, 3.0);
  sail.castShadow = true;
  const sailCap = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 4.6, 10), hullMat);
  sailCap.position.set(0, 5.4, 10.6);
  const sailBack = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 4.6, 10), hullMat);
  sailBack.position.set(0, 5.4, -4.6);
  g.add(sail, sailCap, sailBack);

  // Twin slender periscopes + radar mast
  for (const [pz, h] of [[5.8, 5.4], [3.0, 6.2], [-0.5, 4.8]]) {
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, h, 6), metalMat);
    scope.position.set(0, 7.6 + h * 0.5, pz);
    g.add(scope);
  }

  // Forward & aft deck guns + bow diving planes
  for (const gz of [16.5, -13.0]) {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.8, 1.4, 8), hullMat);
    base.position.set(0, 4.1, gz);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 4.2, 6), metalMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 4.7, gz + (gz > 0 ? 1.8 : -1.8));
    g.add(base, barrel);
  }
  const planes = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.3, 2.2), hullMat);
  planes.position.set(0, 1.3, 34.0);
  g.add(planes);

  return g;
}

function createSeawallTexture() {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  // Light granite concrete slab base
  ctx.fillStyle = '#c2bcb0';
  ctx.fillRect(0, 0, s, s);
  for (let y = 0; y < s; y += 32) {
    const off = ((y / 32) % 2) * 32;
    for (let x = -32; x < s + 32; x += 64) {
      const h = Math.sin(x * 17.3 + y * 43.1) * 43758.5453;
      const t = h - Math.floor(h);
      const tone = Math.round(182 + t * 24);
      ctx.fillStyle = `rgb(${tone},${tone - 5},${tone - 12})`;
      ctx.fillRect(x + off + 1, y + 1, 62, 30);
    }
    ctx.fillStyle = 'rgba(72,68,60,0.28)';
    ctx.fillRect(0, y, s, 2);
  }
  // Vertical expansion joints
  for (let x = 0; x < s; x += 64) {
    ctx.fillStyle = 'rgba(72,68,60,0.22)';
    ctx.fillRect(x, 0, 2, s);
  }
  // Subtle shoreline darkening near v = 0 (canvas bottom y = s)
  const g = ctx.createLinearGradient(0, s * 0.55, 0, s);
  g.addColorStop(0, 'rgba(38,44,46,0.0)');
  g.addColorStop(1, 'rgba(38,44,46,0.38)');
  ctx.fillStyle = g;
  ctx.fillRect(0, s * 0.55, s, s * 0.45);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
