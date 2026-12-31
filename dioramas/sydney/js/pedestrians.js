import * as THREE from 'three';
import { WORLD_WIDTH, WORLD_DEPTH, getRoadWidth, isMotorway, latLonToXZ } from './config.js';
import { createRoadIndex } from './spatial.js';
import { createPeople } from './people.js';

// Bright coastal Sydney summer wardrobe (no winter coats — December is summer)
const WARDROBE = {
  hat: 'sun',
  mix: ['summer', 'casual', 'dress', 'hat', 'summer', 'backpacker', 'casual', 'summer', 'dogWalker', 'dress', 'casual', 'pram', 'summer', 'hat', 'backpacker', 'casual'],
  tops: [0xf4f1ea, 0x2578a8, 0xe85a4a, 0x2ea08c, 0xf2b949, 0xd86b92, 0x3b6380, 0x5ca46a, 0xc97044, 0x76b0c8, 0x364452, 0x6f5ea0],
  bottoms: [0x3d5c7c, 0xb8a382, 0x2f3b4a, 0x68839c, 0xe2d8c5, 0x56616c, 0x4b5d56],
  accents: [0xe86c2f, 0x1e6b4a, 0xf0d696, 0x254e7c, 0xd13d3f, 0xf2ede4],
};

// Landmark / kiosk / flower-bed obstacles kept clear of walkers
const OBSTACLES = [];
export function addPedestrianObstacle(x, z, r) {
  OBSTACLES.push({ x, z, r });
}

function isBlocked(x, z) {
  for (let i = 0; i < OBSTACLES.length; i++) {
    const o = OBSTACLES[i];
    if (Math.hypot(x - o.x, z - o.z) < o.r) return true;
  }
  return false;
}

/**
 * Animated Sydney pedestrians built with the shared people.js renderer:
 * - Detailed multi-part figures close up, light silhouettes from afar
 * - Confined to promenades, foreshores, Royal Botanic Garden, pedestrian ways (t===4),
 *   and street pavements (t<=2), strictly avoiding road asphalt, ponds (basins), and obstacles.
 */
export function buildPedestrians(roadsData, getElevation, _parksData = null, sharedRoadIndex = null, _pierIndex = null, basins = []) {
  const group = new THREE.Group();
  group.name = 'SydneyPedestrians';

  const maxX = WORLD_WIDTH / 2 - 12;
  const maxZ = WORLD_DEPTH / 2 - 12;
  const inBounds = (x, z) => Math.abs(x) <= maxX && Math.abs(z) <= maxZ;

  const roads = roadsData?.roads || [];
  const roadIndex = sharedRoadIndex || createRoadIndex(roadsData, inBounds);
  const isOnRoadAsphalt = (x, z) => roadIndex.isOnRoadAsphalt(x, z, 0.55);

  function isInBasin(x, z) {
    return basins.some(({ o }) => {
      if (!o || o.length < 3) return false;
      let inside = false;
      for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
        const [ax, az] = o[i];
        const [bx, bz] = o[j];
        if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az || 1e-9) + ax) inside = !inside;
      }
      return inside;
    });
  }

  function crossesBasinOrObstacle(x1, z1, x2, z2) {
    const steps = Math.max(2, Math.ceil(Math.hypot(x2 - x1, z2 - z1) / 2.5));
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const px = x1 + (x2 - x1) * f;
      const pz = z1 + (z2 - z1) * f;
      if (isInBasin(px, pz) || isBlocked(px, pz)) return true;
    }
    return false;
  }

  function isWalkableSegment(x1, z1, x2, z2) {
    if (!inBounds(x1, z1) || !inBounds(x2, z2)) return false;
    const mx = (x1 + x2) * 0.5, mz = (z1 + z2) * 0.5;
    if (getElevation(x1, z1) < 1.8 || getElevation(x2, z2) < 1.8 || getElevation(mx, mz) < 1.8) return false;
    if (isOnRoadAsphalt(x1, z1) || isOnRoadAsphalt(x2, z2) || isOnRoadAsphalt(mx, mz)) return false;
    const q1x = x1 + (x2 - x1) * 0.25, q1z = z1 + (z2 - z1) * 0.25;
    const q3x = x1 + (x2 - x1) * 0.75, q3z = z1 + (z2 - z1) * 0.75;
    if (isOnRoadAsphalt(q1x, q1z) || isOnRoadAsphalt(q3x, q3z)) return false;
    if (crossesBasinOrObstacle(x1, z1, x2, z2)) return false;
    return true;
  }

  const walkers = [];

  // 1. Key Sydney pedestrian foreshores, parks & plazas
  const squares = [
    { lat: -33.8612, lon: 151.2108, radius: 48, count: 48 }, // Circular Quay forecourt
    { lat: -33.8582, lon: 151.2148, radius: 34, count: 38 }, // Opera House forecourt approach
    { lat: -33.8586, lon: 151.2088, radius: 34, count: 40 }, // The Rocks / Campbell's Cove
    { lat: -33.8648, lon: 151.2166, radius: 68, count: 55 }, // Royal Botanic Garden lawns
    { lat: -33.8602, lon: 151.2010, radius: 42, count: 36 }, // Barangaroo foreshore
    { lat: -33.8708, lon: 151.2008, radius: 44, count: 36 }, // Darling Harbour promenade
    { lat: -33.8482, lon: 151.2100, radius: 30, count: 28 }, // Milsons Point / Luna Park boardwalk
  ];

  for (const sq of squares) {
    const c = latLonToXZ(sq.lat, sq.lon);
    let placed = 0;
    for (let i = 0; i < sq.count * 4 && placed < sq.count; i++) {
      const a1 = (i * 2.39996) % (Math.PI * 2);
      const r1 = 6 + (((i * 37) % 100) / 100) * sq.radius;
      const a2 = a1 + 0.52 + ((i * 13) % 10) * 0.08;
      const r2 = 6 + (((i * 53) % 100) / 100) * sq.radius;
      const x1 = c.x + Math.cos(a1) * r1, z1 = c.z + Math.sin(a1) * r1;
      const x2 = c.x + Math.cos(a2) * r2, z2 = c.z + Math.sin(a2) * r2;
      const d = Math.hypot(x2 - x1, z2 - z1);
      if (d < 8 || !isWalkableSegment(x1, z1, x2, z2)) continue;
      walkers.push({
        x1, z1, x2, z2,
        t: (i * 0.173) % 1,
        dir: i % 2 === 0 ? 1 : -1,
        speed: 1.45 / d,
        phase: i * 1.3,
        scale: 0.88 + (i % 5) * 0.05,
      });
      placed++;
    }
  }

  // 2. Pedestrian streets & foreshore walks (t === 4, non-bridge)
  for (let rIdx = 0; rIdx < roads.length && walkers.length < 440; rIdx++) {
    const r = roads[rIdx];
    if (r.t !== 4 || r.b) continue;
    const pts = r.p;
    if (!pts || pts.length < 2) continue;
    for (let i = 0; i < pts.length - 1 && walkers.length < 440; i++) {
      const [x1, z1] = pts[i];
      const [x2, z2] = pts[i + 1];
      const d = Math.hypot(x2 - x1, z2 - z1);
      if (d < 14 || d > 160) continue;
      if (!inBounds(x1, z1) || !inBounds(x2, z2)) continue;
      if (getElevation(x1, z1) < 1.8 || getElevation(x2, z2) < 1.8) continue;
      if (crossesBasinOrObstacle(x1, z1, x2, z2)) continue;
      walkers.push({
        x1, z1, x2, z2,
        t: ((rIdx + i) * 0.21) % 1,
        dir: (rIdx + i) % 2 === 0 ? 1 : -1,
        speed: 1.4 / d,
        phase: (rIdx + i) * 0.9,
        scale: 0.9 + (rIdx % 4) * 0.04,
      });
    }
  }

  // 3. CBD and suburban footpaths (t <= 2, non-bridge)
  for (let rIdx = 0; rIdx < roads.length && walkers.length < 640; rIdx += 2) {
    const r = roads[rIdx];
    if (r.b || r.t > 2 || isMotorway(r)) continue;
    const pts = r.p;
    if (!pts || pts.length < 2) continue;
    const swOffset = getRoadWidth(r) * 0.5 + 1.05;
    for (let i = 0; i < pts.length - 1 && walkers.length < 640; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const dist = Math.hypot(bx - ax, bz - az);
      if (dist < 22 || dist > 200) continue;
      const ux = (bx - ax) / dist, uz = (bz - az) / dist;
      const nx = -uz, nz = ux;
      const trim = 6.0;
      const side = (rIdx + i) % 2 === 0 ? 1 : -1;
      const x1 = ax + ux * trim + nx * swOffset * side;
      const z1 = az + uz * trim + nz * swOffset * side;
      const x2 = bx - ux * trim + nx * swOffset * side;
      const z2 = bz - uz * trim + nz * swOffset * side;
      const walkLen = dist - trim * 2;
      if (walkLen < 9 || !isWalkableSegment(x1, z1, x2, z2)) continue;
      walkers.push({
        x1, z1, x2, z2,
        t: ((rIdx + i) * 0.23) % 1,
        dir: side,
        speed: 1.5 / walkLen,
        phase: (rIdx + i) * 0.9,
        scale: 0.88 + (rIdx % 4) * 0.05,
      });
    }
  }

  const count = walkers.length;
  if (count === 0) return { group, pedestrianCount: 0, updatePedestrians: () => {} };

  for (const w of walkers) {
    const d = Math.hypot(w.x2 - w.x1, w.z2 - w.z1);
    w.level = Math.abs(getElevation(w.x2, w.z2) - getElevation(w.x1, w.z1)) < d * 0.05;
  }
  const people = createPeople(walkers, WARDROBE);
  group.add(people.group);

  const isCalm = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const lastEye = new THREE.Vector3(Infinity, 0, 0);
  let elapsed = 0;
  let hasInitialized = false;
  let lastActiveLimit = -1;

  function updatePedestrians(dt, playing = true, dayFactor = 1.0, eye = lastEye) {
    const moving = playing && !isCalm();
    const activeRatio = 0.28 + 0.72 * dayFactor;
    const activeLimit = Math.floor(count * activeRatio);
    const camEye = eye || lastEye;
    if (!moving && hasInitialized && activeLimit === lastActiveLimit && camEye.distanceToSquared(lastEye) < 25) return;
    hasInitialized = true;
    lastActiveLimit = activeLimit;
    if (eye) lastEye.copy(eye);
    if (moving) elapsed += dt;
    people.begin(camEye, elapsed);

    for (let i = 0; i < activeLimit; i++) {
      const w = walkers[i];
      if (moving) {
        w.t += dt * w.speed * w.dir;
        if (w.t >= 1) { w.t = 1; w.dir = -1; }
        else if (w.t <= 0) { w.t = 0; w.dir = 1; }
      }
      const x = w.x1 + (w.x2 - w.x1) * w.t;
      const z = w.z1 + (w.z2 - w.z1) * w.t;
      const y = Math.max(2.4, getElevation(x, z)) + 0.22;
      const heading = Math.atan2((w.x2 - w.x1) * w.dir, (w.z2 - w.z1) * w.dir);
      people.place(i, x, y, z, heading, w.scale * 1.12);
    }
    people.finish();
  }

  return { group, pedestrianCount: count, updatePedestrians };
}
