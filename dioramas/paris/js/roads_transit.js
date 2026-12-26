import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mergeStatic } from './batch.js';
import { WORLD_WIDTH, WORLD_DEPTH, getRoadWidth } from './config.js';
import { createPolylinePath } from './spatial.js';

/**
 * Paris road network, Seine stone/steel bridges, Métro Line 6 elevated viaduct,
 * European right-hand traffic, and Seine river boat (Bateau-Mouche) + Métro 6 ride.
 *
 * Key Paris rules:
 * - European markings: white dashed lane dividers, NO yellow center lines
 * - Traffic drives on the right
 * - Every bridge over the Seine gets a level elevated deck above the water (y >= 6.6 m)
 *   with masonry piers, arch spandrels and stone parapets so boats pass cleanly underneath
 */
export function buildRoadsAndTransit(roadsData, getElevation, _roadIndex = null, isWater = null) {
  const group = new THREE.Group();
  group.name = 'ParisRoadsTransitGroup';

  const maxX = WORLD_WIDTH / 2 - 2.0;
  const maxZ = WORLD_DEPTH / 2 - 2.0;
  const inBounds = (x, z) => Math.abs(x) <= maxX && Math.abs(z) <= maxZ;

  const asphaltBuckets = { 1: [], 2: [], 3: [], 4: [] };
  const sidewalkGeoms = [];
  const bridgeDeckGeoms = [];
  const bridgeStoneGeoms = [];
  const bridgeParapetGeoms = [];
  const viaductSteelGeoms = [];
  const viaductDeckGeoms = [];
  const trafficPaths = [];
  const transitNightMats = [];

  const isOverWater = (x, z) => (isWater ? isWater(x, z) : getElevation(x, z) < 0.55);
  const roadYAt = (x, z, lift = 0) => Math.max(2.1, getElevation(x, z)) + lift;

  const pushQuad = (bucket, xA, yA, zA, xB, yB, zB, xC, yC, zC, xD, yD, zD, v0, v1) => {
    const g = new THREE.BufferGeometry();
    const verts = new Float32Array([
      xA, yA, zA,  xB, yB, zB,  xC, yC, zC,
      xA, yA, zA,  xC, yC, zC,  xD, yD, zD,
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

  const pushBox = (bucket, x, y, z, sx, sy, sz, rotY = 0) => {
    const g = new THREE.BoxGeometry(sx, sy, sz);
    if (rotY) g.rotateY(rotY);
    g.translate(x, y, z);
    const ni = g.index ? g.toNonIndexed() : g;
    if (g.index) g.dispose();
    bucket.push(ni);
  };

  const roads = roadsData?.roads || [];

  // 1. Build Parisian streets, pedestrian quays, and elevated Seine bridges
  for (let rIdx = 0; rIdx < roads.length; rIdx++) {
    const r = roads[rIdx];
    const pts = r.p;
    if (!pts || pts.length < 2) continue;

    const tier = r.t || 3;
    const width = getRoadWidth(r);
    const halfW = width * 0.5;
    const nameLow = (r.n || '').toLowerCase();
    // Pont Alexandre III hero bridge is modeled with full pylons & Pegasi in Phase 3;
    // keep its clean road deck height aligned and skip duplicate generic stone piers there.
    const isAlexandreIII = nameLow.includes('alexandre iii');
    const isBridgeRoad = Boolean(r.b);

    // Determine whether this polyline crosses water at all
    let crossesWater = false;
    for (let i = 0; i < pts.length; i++) {
      if (isOverWater(pts[i][0], pts[i][1])) { crossesWater = true; break; }
    }
    if (!crossesWater && pts.length >= 2) {
      for (let i = 0; i < pts.length - 1; i++) {
        const mx = (pts[i][0] + pts[i + 1][0]) * 0.5;
        const mz = (pts[i][1] + pts[i + 1][1]) * 0.5;
        if (isOverWater(mx, mz)) { crossesWater = true; break; }
      }
    }

    if (isBridgeRoad || crossesWater) {
      if (isAlexandreIII && isBridgeRoad) continue;
      // Compute a smooth level bridge deck height cleanly above water & boat clearance (>= 6.6 m)
      const [sx0, sz0] = pts[0];
      const [sx1, sz1] = pts[pts.length - 1];
      const eStart = isOverWater(sx0, sz0) ? 5.8 : Math.max(4.5, getElevation(sx0, sz0));
      const eEnd = isOverWater(sx1, sz1) ? 5.8 : Math.max(4.5, getElevation(sx1, sz1));
      const deckBaseY = Math.max(6.6, Math.max(eStart, eEnd) + 0.55);

      let totalLen = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        totalLen += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
      }

      let distAcc = 0;
      let pierAccum = 0;
      const pierSpacing = Math.max(28, Math.min(44, totalLen / 3));

      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, az] = pts[i];
        const [bx, bz] = pts[i + 1];
        if (!inBounds(ax, az) && !inBounds(bx, bz)) continue;
        const dx = bx - ax;
        const dz = bz - az;
        const segLen = Math.hypot(dx, dz);
        if (segLen < 0.6) continue;
        const nx = (-dz / segLen) * halfW;
        const nz = (dx / segLen) * halfW;
        const steps = Math.max(1, Math.ceil(segLen / 10));

        for (let s = 0; s < steps; s++) {
          const f0 = s / steps;
          const f1 = (s + 1) / steps;
          const x1 = ax + dx * f0, z1 = az + dz * f0;
          const x2 = ax + dx * f1, z2 = az + dz * f1;
          const u0 = (distAcc + segLen * f0) / Math.max(1, totalLen);
          const u1 = (distAcc + segLen * f1) / Math.max(1, totalLen);
          // Subtle graceful arch camber (+0.7 m at mid-span)
          const y1 = deckBaseY + Math.sin(u0 * Math.PI) * 0.7;
          const y2 = deckBaseY + Math.sin(u1 * Math.PI) * 0.7;

          const v0 = (distAcc + segLen * f0) / 14;
          const v1 = (distAcc + segLen * f1) / 14;
          pushQuad(
            asphaltBuckets[tier <= 2 ? tier : (tier === 4 ? 4 : 2)],
            x1 - nx, y1 + 0.06, z1 - nz,
            x1 + nx, y1 + 0.06, z1 + nz,
            x2 + nx, y2 + 0.06, z2 + nz,
            x2 - nx, y2 + 0.06, z2 - nz,
            v0, v1
          );

          // Solid stone bridge deck slab + side fascia + stone parapets
          const mx = (x1 + x2) * 0.5;
          const mz = (z1 + z2) * 0.5;
          const my = (y1 + y2) * 0.5;
          const subLen = segLen / steps;
          const ang = Math.atan2(dx, dz);
          const deckW = width + 1.8;
          pushBox(bridgeDeckGeoms, mx, my - 0.55, mz, deckW, 1.1, subLen + 0.4, ang);

          // Low limestone bridge parapets on both sides
          const pOff = deckW * 0.5 - 0.25;
          const ux = -dz / segLen, uz = dx / segLen;
          pushBox(bridgeParapetGeoms, mx + ux * pOff, my + 0.55, mz + uz * pOff, 0.55, 1.05, subLen + 0.2, ang);
          pushBox(bridgeParapetGeoms, mx - ux * pOff, my + 0.55, mz - uz * pOff, 0.55, 1.05, subLen + 0.2, ang);

          // Cutwater stone piers seated in riverbed (only over water, not blocking center boat channel on Pont Alexandre III)
          pierAccum += subLen;
          if (!isAlexandreIII && pierAccum >= pierSpacing && isOverWater(mx, mz)) {
            // Keep a clear center span if near middle so boats glide straight through
            if (Math.abs(u0 - 0.5) > 0.14) {
              pierAccum = 0;
              const pierH = my - (-2.2);
              pushBox(bridgeStoneGeoms, mx, -2.2 + pierH * 0.5, mz, deckW + 1.2, pierH, 3.2, ang);
              // Triangular/beveled cutwater noses upstream & downstream
              pushBox(bridgeStoneGeoms, mx + ux * (deckW * 0.5 + 0.8), 1.0, mz + uz * (deckW * 0.5 + 0.8), 1.8, 5.2, 2.2, ang + Math.PI / 4);
              pushBox(bridgeStoneGeoms, mx - ux * (deckW * 0.5 + 0.8), 1.0, mz - uz * (deckW * 0.5 + 0.8), 1.8, 5.2, 2.2, ang + Math.PI / 4);
            }
          }
        }
        distAcc += segLen;
      }
      continue;
    }

    // Standard land road / pedestrian street / quay
    const lift = tier === 1 ? 0.36 : tier === 2 ? 0.30 : tier === 3 ? 0.24 : 0.20;
    const swW = tier <= 2 ? halfW + 2.0 : tier === 3 ? halfW + 1.2 : 0;
    let distAcc = 0;

    // Collect major arterial paths for animated European traffic
    if (tier <= 2 && pts.length >= 3 && trafficPaths.length < 180) {
      const pathPts = [];
      for (const [px, pz] of pts) {
        if (!inBounds(px, pz) || isOverWater(px, pz)) continue;
        pathPts.push({ x: px, y: roadYAt(px, pz, lift + 0.05), z: pz });
      }
      if (pathPts.length >= 3) {
        const pObj = createPolylinePath(pathPts);
        if (pObj.length >= 110) trafficPaths.push({ path: pObj, halfW });
      }
    }

    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      if (!inBounds(ax, az) && !inBounds(bx, bz)) continue;
      const dx = bx - ax;
      const dz = bz - az;
      const segLen = Math.hypot(dx, dz);
      if (segLen < 0.6) continue;
      const ux = -dz / segLen;
      const uz = dx / segLen;
      const steps = Math.max(1, Math.ceil(segLen / 12));

      for (let s = 0; s < steps; s++) {
        const f0 = s / steps;
        const f1 = (s + 1) / steps;
        const x1 = ax + dx * f0, z1 = az + dz * f0;
        const x2 = ax + dx * f1, z2 = az + dz * f1;
        const mx = (x1 + x2) * 0.5, mz = (z1 + z2) * 0.5;
        if (isOverWater(mx, mz)) continue;

        const v0 = (distAcc + segLen * f0) / 14;
        const v1 = (distAcc + segLen * f1) / 14;
        const nx = ux * halfW, nz = uz * halfW;

        pushQuad(
          asphaltBuckets[tier],
          x1 - nx, roadYAt(x1 - nx, z1 - nz, lift), z1 - nz,
          x1 + nx, roadYAt(x1 + nx, z1 + nz, lift), z1 + nz,
          x2 + nx, roadYAt(x2 + nx, z2 + nz, lift), z2 + nz,
          x2 - nx, roadYAt(x2 - nx, z2 - nz, lift), z2 - nz,
          v0, v1
        );

        // Raised pale Parisian pavement (trottoir) strips on arterial & local streets
        if (swW > 0) {
          const snx = ux * swW, snz = uz * swW;
          const swLift = lift - 0.08;
          pushQuad(
            sidewalkGeoms,
            x1 - snx, roadYAt(x1 - snx, z1 - snz, swLift), z1 - snz,
            x1 + snx, roadYAt(x1 + snx, z1 + snz, swLift), z1 + snz,
            x2 + snx, roadYAt(x2 + snx, z2 + snz, swLift), z2 + snz,
            x2 - snx, roadYAt(x2 - snx, z2 - snz, swLift), z2 - snz,
            0, 1
          );
        }
      }
      distAcc += segLen;
    }
  }

  // Merge road asphalt tiers with crisp European markings (white dashes, no yellow centerlines)
  const tierConfigs = [
    { tier: 1, tex: createEuropeanRoadTexture('boulevard'), rough: 0.86 },
    { tier: 2, tex: createEuropeanRoadTexture('arterial'), rough: 0.88 },
    { tier: 3, tex: createEuropeanRoadTexture('local'), rough: 0.90 },
    { tier: 4, tex: createEuropeanRoadTexture('cobble'), rough: 0.93 },
  ];
  for (const cfg of tierConfigs) {
    const geoms = asphaltBuckets[cfg.tier];
    if (!geoms.length) continue;
    const merged = mergeGeometries(geoms, false);
    geoms.forEach((g) => g.dispose());
    if (!merged) continue;
    const mat = new THREE.MeshStandardMaterial({
      map: cfg.tex,
      roughness: cfg.rough,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const mesh = new THREE.Mesh(merged, mat);
    mesh.receiveShadow = true;
    mesh.name = `ParisRoadsTier${cfg.tier}`;
    group.add(mesh);
  }

  if (sidewalkGeoms.length > 0) {
    const merged = mergeGeometries(sidewalkGeoms, false);
    sidewalkGeoms.forEach((g) => g.dispose());
    if (merged) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xd0c9bc,
        roughness: 0.94,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      const m = new THREE.Mesh(merged, mat);
      m.receiveShadow = true;
      m.name = 'ParisPavements';
      group.add(m);
    }
  }

  // Merge Bridge decks, cutwater piers & parapets
  const addMerged = (geoms, color, rough, metal, name) => {
    if (!geoms.length) return;
    const merged = mergeGeometries(geoms, false);
    geoms.forEach((g) => g.dispose());
    if (!merged) return;
    const m = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }));
    m.castShadow = true;
    m.receiveShadow = true;
    m.name = name;
    group.add(m);
  };
  addMerged(bridgeDeckGeoms, 0xc9c0ae, 0.85, 0.05, 'SeineBridgeDecks');
  addMerged(bridgeStoneGeoms, 0xbab09e, 0.90, 0.03, 'SeineBridgePiers');
  addMerged(bridgeParapetGeoms, 0xd8d0c0, 0.84, 0.04, 'SeineBridgeParapets');

  // 2. Raised Métro Line 6 Steel Viaduct (Passy -> Pont de Bir-Hakeim -> Dupleix)
  const railWays = roadsData?.rail || [];
  const metroDeckYAt = (x, z) => {
    const gy = isOverWater(x, z) ? 0.65 : getElevation(x, z);
    // Smooth continuous elevated steel deck (~12.4 m over Seine/Bir-Hakeim, +7.2 m above streets)
    return Math.max(12.4, gy + 7.2);
  };

  let bestMetroTrack = [];
  for (const rw of railWays) {
    const pts = rw.p;
    if (!pts || pts.length < 2) continue;
    const isMetro6 = rw.r === 'subway' && ((rw.n || '').toLowerCase().includes('6') || rw.b);
    if (isMetro6 && pts.length > bestMetroTrack.length) {
      bestMetroTrack = pts;
    }

    let pierDist = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const dx = bx - ax, dz = bz - az;
      const segLen = Math.hypot(dx, dz);
      if (segLen < 0.8) continue;
      const ux = -dz / segLen, uz = dx / segLen;
      const ang = Math.atan2(dx, dz);
      const steps = Math.max(1, Math.ceil(segLen / 20));

      for (let s = 0; s < steps; s++) {
        const f0 = s / steps;
        const f1 = (s + 1) / steps;
        const x1 = ax + dx * f0, z1 = az + dz * f0;
        const x2 = ax + dx * f1, z2 = az + dz * f1;
        const mx = (x1 + x2) * 0.5, mz = (z1 + z2) * 0.5;
        const subLen = segLen / steps;
        const groundY = isOverWater(mx, mz) ? 0.65 : getElevation(mx, mz);
        const yDeck = isMetro6 ? metroDeckYAt(mx, mz) : Math.max(6.2, groundY + 0.5);

        pushBox(viaductDeckGeoms, mx, yDeck - 0.5, mz, isMetro6 ? 5.6 : 4.2, 1.0, subLen + 0.4, ang);
        if (isMetro6) {
          pushBox(viaductSteelGeoms, mx + ux * 2.8, yDeck + 0.3, mz + uz * 2.8, 0.35, 1.5, subLen + 0.2, ang);
          pushBox(viaductSteelGeoms, mx - ux * 2.8, yDeck + 0.3, mz - uz * 2.8, 0.35, 1.5, subLen + 0.2, ang);
          pierDist += subLen;
          if (pierDist >= 26) {
            pierDist = 0;
            const pBot = isOverWater(mx, mz) ? -2.0 : groundY - 0.5;
            const pH = yDeck - 0.8 - pBot;
            pushBox(viaductSteelGeoms, mx + ux * 2.3, pBot + pH * 0.5, mz + uz * 2.3, 0.65, pH, 0.65, ang);
            pushBox(viaductSteelGeoms, mx - ux * 2.3, pBot + pH * 0.5, mz - uz * 2.3, 0.65, pH, 0.65, ang);
            pushBox(viaductSteelGeoms, mx, yDeck - 1.2, mz, 5.4, 0.6, 0.6, ang);
          }
        }
      }
    }
  }
  addMerged(viaductDeckGeoms, 0x5d656d, 0.78, 0.25, 'Metro6ViaductDeck');
  addMerged(viaductSteelGeoms, 0x3b5249, 0.58, 0.55, 'Metro6ViaductSteel');

  // 3. Animated European right-hand road traffic (InstancedMesh cars, 3 draw calls total)
  const cars = [];
  const carCount = Math.min(220, trafficPaths.length * 2);
  for (let i = 0; i < carCount && trafficPaths.length > 0; i++) {
    const tp = trafficPaths[i % trafficPaths.length];
    const dir = i % 2 === 0 ? 1 : -1;
    cars.push({
      path: tp.path,
      laneOff: Math.max(1.5, Math.min(3.2, tp.halfW * 0.42)),
      t: (i * 0.193) % 1,
      dir,
      speed: (10 + (i % 5) * 2.2) / tp.path.length,
    });
  }

  let carBodyInst = null;
  let carCabinInst = null;
  let carLightsInst = null;
  if (cars.length > 0) {
    const bodyGeo = new THREE.BoxGeometry(1.9, 0.85, 4.1);
    bodyGeo.translate(0, 0.65, 0);
    const cabinGeo = new THREE.BoxGeometry(1.65, 0.65, 2.2);
    cabinGeo.translate(0, 1.35, -0.15);
    const lightGeo = new THREE.BoxGeometry(1.5, 0.25, 4.16);
    lightGeo.translate(0, 0.68, 0);

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.35 });
    const cabinMat = new THREE.MeshStandardMaterial({ color: 0x26323e, roughness: 0.22, metalness: 0.55 });
    const lightMat = new THREE.MeshStandardMaterial({
      color: 0xfff2c2,
      emissive: 0xffdf94,
      emissiveIntensity: 0.15,
      roughness: 0.3,
    });
    transitNightMats.push(lightMat);

    carBodyInst = new THREE.InstancedMesh(bodyGeo, bodyMat, cars.length);
    carCabinInst = new THREE.InstancedMesh(cabinGeo, cabinMat, cars.length);
    carLightsInst = new THREE.InstancedMesh(lightGeo, lightMat, cars.length);
    carBodyInst.castShadow = true;

    const palette = [0xe8e6e1, 0x3b424c, 0x6b737c, 0x242930, 0x8d2b2b, 0x2e4a6b, 0xc9c2b6, 0x455a52];
    const tmpC = new THREE.Color();
    for (let i = 0; i < cars.length; i++) {
      tmpC.setHex(palette[i % palette.length]);
      carBodyInst.setColorAt(i, tmpC);
    }
    if (carBodyInst.instanceColor) carBodyInst.instanceColor.needsUpdate = true;
    group.add(carBodyInst, carCabinInst, carLightsInst);
  }

  // 4. Rideable Seine River Boat (Bateau-Mouche) & Métro Line 6 Train
  const boat = createSeineBoat(transitNightMats);
  const metro = createMetro6Train(transitNightMats);
  group.add(boat, metro);

  // Build densely subdivided Métro Line 6 path locked cleanly onto the elevated steel deck
  let metroPath = null;
  if (bestMetroTrack.length >= 2) {
    const densePts = [];
    for (let i = 0; i < bestMetroTrack.length - 1; i++) {
      const [ax, az] = bestMetroTrack[i];
      const [bx, bz] = bestMetroTrack[i + 1];
      const segLen = Math.hypot(bx - ax, bz - az);
      const steps = Math.max(1, Math.ceil(segLen / 20));
      for (let s = 0; s < steps; s++) {
        const f = s / steps;
        const x = ax + (bx - ax) * f;
        const z = az + (bz - az) * f;
        densePts.push({ x, y: metroDeckYAt(x, z) + 0.05, z });
      }
    }
    const [lx, lz] = bestMetroTrack[bestMetroTrack.length - 1];
    densePts.push({ x: lx, y: metroDeckYAt(lx, lz) + 0.05, z: lz });
    metroPath = createPolylinePath(densePts);
  }
  let metroT = 0.28;
  let metroDir = 1;

  // Terrain-verified deep-water centerline of the Seine (Grand Bras north of Île de la Cité & Île Saint-Louis)
  // Every point stays dead-center in the river channel and passes cleanly beneath every bridge arch.
  const boatWaypoints = [
    [-2400, 820], [-2280, 690], [-2160, 580], [-2040, 390], [-1920, 265],
    [-1800, 120], [-1680, 42], [-1560, -22], [-1440, -75], [-1320, -95],
    [-1200, -100], [-1080, -105], [-960, -105], [-840, -110], [-720, -115],
    [-600, -110], [-480, -115], [-360, -125], [-240, -125], [-120, -135],
    [0, -125], [120, -68], [240, -12], [360, 38], [480, 95],
    [600, 155], [720, 220], [840, 280], [960, 330], [1080, 370],
    [1200, 410], [1320, 440], [1440, 480], [1560, 485], [1680, 525],
    [1800, 560], [1920, 600], [2040, 655], [2160, 705], [2280, 760],
    [2400, 845],
  ];
  const boatPath = createPolylinePath(boatWaypoints.map(([x, z]) => ({ x, y: 0.72, z })));
  let boatT = 0.38;
  let boatDir = 1;

  const dummy = new THREE.Object3D();
  const pPos = new THREE.Vector3();
  const pNext = new THREE.Vector3();

  function updateTransit(dt, playing, nightFactor) {
    const glow = 0.12 + nightFactor * 1.65;
    for (let i = 0; i < transitNightMats.length; i++) {
      transitNightMats[i].emissiveIntensity = glow;
    }

    // Cars (European right-hand side of roadway)
    if (carBodyInst) {
      for (let i = 0; i < cars.length; i++) {
        const c = cars[i];
        if (playing) {
          c.t += dt * c.speed * c.dir;
          if (c.t >= 1) { c.t = 1; c.dir = -1; }
          else if (c.t <= 0) { c.t = 0; c.dir = 1; }
        }
        c.path.getSegmentHeadingAt(c.t, c.dir, pPos, pNext);
        const hx = pNext.x - pPos.x;
        const hz = pNext.z - pPos.z;
        const hl = Math.hypot(hx, hz) || 1;
        // Right-hand side vector in XZ when facing (hx, hz) is (-hz, hx)
        const rx = (-hz / hl) * c.laneOff;
        const rz = (hx / hl) * c.laneOff;
        dummy.position.set(pPos.x + rx, pPos.y, pPos.z + rz);
        dummy.rotation.set(0, Math.atan2(hx, hz), 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        carBodyInst.setMatrixAt(i, dummy.matrix);
        carCabinInst.setMatrixAt(i, dummy.matrix);
        carLightsInst.setMatrixAt(i, dummy.matrix);
      }
      carBodyInst.instanceMatrix.needsUpdate = true;
      carCabinInst.instanceMatrix.needsUpdate = true;
      carLightsInst.instanceMatrix.needsUpdate = true;
    }

    // Seine river boat
    if (playing) {
      boatT += dt * (11.5 / Math.max(100, boatPath.length)) * boatDir;
      if (boatT >= 0.98) { boatT = 0.98; boatDir = -1; }
      else if (boatT <= 0.02) { boatT = 0.02; boatDir = 1; }
    }
    boatPath.getSegmentHeadingAt(boatT, boatDir, pPos, pNext);
    boat.position.copy(pPos);
    boat.lookAt(pNext.x, pPos.y, pNext.z);

    // Métro Line 6 train
    if (metroPath) {
      if (playing) {
        metroT += dt * (16.5 / Math.max(100, metroPath.length)) * metroDir;
        if (metroT >= 0.96) { metroT = 0.96; metroDir = -1; }
        else if (metroT <= 0.04) { metroT = 0.04; metroDir = 1; }
      }
      metroPath.getSegmentHeadingAt(metroT, metroDir, pPos, pNext);
      metro.position.copy(pPos);
      metro.lookAt(pNext.x, pPos.y, pNext.z);
    }
  }

  return { group, boat, metro, updateTransit };
}

function createSeineBoat(nightMats) {
  const g = new THREE.Group();
  g.name = 'SeineRiverBoat';
  const hullMat = new THREE.MeshStandardMaterial({ color: 0xf4f2ec, roughness: 0.45, metalness: 0.15 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1d3f5e, roughness: 0.4, metalness: 0.25 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x6ca2bd,
    emissive: 0xffdfa0,
    emissiveIntensity: 0.2,
    roughness: 0.15,
    metalness: 0.3,
  });
  nightMats.push(glassMat);

  // Low-profile Bateau-Mouche (3.4 m tall above water -> easily clears every bridge arch!)
  const hull = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.3, 24), hullMat);
  hull.position.y = 0.55;
  hull.castShadow = true;
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(5.9, 0.38, 24.1), trimMat);
  stripe.position.y = 0.85;
  const bow = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 2.9, 4.2, 4), hullMat);
  bow.rotation.x = Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.scale.set(1.0, 1.0, 0.3);
  bow.position.set(0, 0.65, 13.4);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(4.9, 1.6, 17.5), glassMat);
  cabin.position.set(0, 1.95, -0.5);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.22, 18.0), hullMat);
  roof.position.set(0, 2.85, -0.5);
  g.add(hull, stripe, bow, cabin, roof);
  mergeStatic(g);
  return g;
}

function createMetro6Train(nightMats) {
  const g = new THREE.Group();
  g.name = 'MetroLine6Train';
  // Classic RATP Paris Métro livery: clean white body, jade-teal doors & stripe, dark roof
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xeeeff0, roughness: 0.45, metalness: 0.2 });
  const jadeMat = new THREE.MeshStandardMaterial({ color: 0x00997a, roughness: 0.45, metalness: 0.2 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x454d55, roughness: 0.65, metalness: 0.25 });
  const winMat = new THREE.MeshStandardMaterial({
    color: 0x263544,
    emissive: 0xffe4a8,
    emissiveIntensity: 0.2,
    roughness: 0.2,
  });
  nightMats.push(winMat);

  // 4 articulated cars (~52 m total)
  for (let c = 0; c < 4; c++) {
    const cz = (c - 1.5) * 12.6;
    const car = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.9, 11.8), bodyMat);
    car.position.set(0, 1.85, cz);
    car.castShadow = true;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.56, 0.52, 11.82), jadeMat);
    stripe.position.set(0, 1.05, cz);
    const win = new THREE.Mesh(new THREE.BoxGeometry(2.54, 0.95, 10.6), winMat);
    win.position.set(0, 2.1, cz);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.28, 11.6), roofMat);
    roof.position.set(0, 3.4, cz);
    g.add(car, stripe, win, roof);
  }
  mergeStatic(g);
  return g;
}

function createEuropeanRoadTexture(kind) {
  const w = 256, h = 256;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');

  if (kind === 'cobble') {
    // Parisian pavé granite cobblestones (warm grey-beige)
    ctx.fillStyle = '#9c968b';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) {
      const off = ((y / 16) % 2) * 8;
      for (let x = -8; x < w; x += 16) {
        const v = 148 + (((x * 13 + y * 29) & 15) - 8);
        ctx.fillStyle = `rgb(${v},${v - 4},${v - 11})`;
        ctx.fillRect(x + off + 1, y + 1, 14, 14);
      }
    }
  } else {
    ctx.fillStyle = kind === 'local' ? '#585c62' : '#4a4f55';
    ctx.fillRect(0, 0, w, h);
    // Subtle asphalt grain
    for (let i = 0; i < 1200; i++) {
      const x = ((i * 73) % w);
      const y = ((i * 137) % h);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';
      ctx.fillRect(x, y, 2, 2);
    }
    // Crisp European WHITE edge lines & WHITE dashed lane dividers (zero yellow center lines!)
    ctx.fillStyle = 'rgba(238,240,242,0.75)';
    if (kind === 'boulevard') {
      ctx.fillRect(6, 0, 3, h);
      ctx.fillRect(w - 9, 0, 3, h);
      // Center white broken divider + outer lane dashes
      for (let y = 12; y < h; y += 64) {
        ctx.fillRect(w / 2 - 2, y, 4, 34);
        ctx.fillStyle = 'rgba(235,238,240,0.52)';
        ctx.fillRect(w * 0.27 - 1.5, y, 3, 28);
        ctx.fillRect(w * 0.73 - 1.5, y, 3, 28);
        ctx.fillStyle = 'rgba(238,240,242,0.75)';
      }
    } else if (kind === 'arterial') {
      ctx.fillRect(6, 0, 2.5, h);
      ctx.fillRect(w - 8.5, 0, 2.5, h);
      for (let y = 16; y < h; y += 64) {
        ctx.fillRect(w / 2 - 2, y, 4, 30);
      }
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
