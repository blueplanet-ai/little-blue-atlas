import * as THREE from 'three';
import { inMap, PIER39_DECK, LANDMARKS, getRoadWidth, latLonToXZ } from './config.js';
import { createRoadIndex } from './spatial.js';
import { createPeople } from './people.js';

// Bright, casual clothes
const WARDROBE = {
  hat: 'sun',
  mix: ['casual', 'backpacker', 'summer', 'casual', 'dress', 'hat', 'casual', 'coat', 'summer', 'dogWalker', 'casual', 'backpacker', 'dress', 'pram', 'coat', 'hat'],
  tops: [0xd1493e, 0x2d6d8e, 0xe8a838, 0x3b7a57, 0x5c4b8a, 0xf0ede6, 0x34414e, 0xd96b8c, 0xc76d3b, 0x4b87a8, 0x9fc3b5, 0x8a8f96],
  bottoms: [0x3d5878, 0x26364d, 0x2c3742, 0xb79f79, 0x6c7079, 0x5d7898, 0x4a4238],
  accents: [0xf07a2b, 0x1f2a36, 0xe9dcc0, 0xc7393a, 0x2e7d74, 0x6f4d33],
};

/**
 * Animated San Francisco pedestrians strictly confined to:
 * 1. Real raised OSM concrete sidewalks (exact roadWidth/2 + 0.95m curb offset, trimmed back from intersections)
 * 2. Genuine pedestrian plazas (Ferry Building promenade, Pier 39 boardwalk, Coit Tower Plaza, Portsmouth Sq)
 * 3. Real OpenStreetMap park interiors
 * Every walker path is checked against a shared spatial road-asphalt index so zero pedestrians walk in car lanes.
 */
export function buildPedestrians(roadsData, getElevation, parksData = null, sharedRoadIndex = null, pierIndex = null, obstacleIndex = null) {
  const group = new THREE.Group();
  group.name = 'PedestriansGroup';

  const inBounds = (x, z) => inMap(x, z, 10);

  const roads = roadsData?.roads || [];
  const roadIndex = sharedRoadIndex || createRoadIndex(roadsData, inBounds);
  const isOnRoadAsphalt = (x, z) => roadIndex.isOnRoadAsphalt(x, z, 0.55);

  function isWalkablePoint(x, z) {
    if (getElevation(x, z) >= 0.7) return true;
    return Boolean(pierIndex && pierIndex.isOnPier(x, z));
  }

  function isWalkableSegment(x1, z1, x2, z2) {
    if (!inBounds(x1, z1) || !inBounds(x2, z2)) return false;
    const mx = (x1 + x2) * 0.5;
    const mz = (z1 + z2) * 0.5;
    if (!isWalkablePoint(x1, z1) || !isWalkablePoint(x2, z2) || !isWalkablePoint(mx, mz)) return false;
    if (isOnRoadAsphalt(x1, z1) || isOnRoadAsphalt(x2, z2) || isOnRoadAsphalt(mx, mz)) return false;
    // Also check quarter points for longer segments
    const q1x = x1 + (x2 - x1) * 0.25, q1z = z1 + (z2 - z1) * 0.25;
    const q3x = x1 + (x2 - x1) * 0.75, q3z = z1 + (z2 - z1) * 0.75;
    if (isOnRoadAsphalt(q1x, q1z) || isOnRoadAsphalt(q3x, q3z)) return false;
    if (obstacleIndex) {
      if (obstacleIndex.isBlocked(x1, z1, 0.3) || obstacleIndex.isBlocked(x2, z2, 0.3) || obstacleIndex.isBlocked(mx, mz, 0.3)) return false;
      if (obstacleIndex.isBlocked(q1x, q1z, 0.3) || obstacleIndex.isBlocked(q3x, q3z, 0.3)) return false;
    }
    return true;
  }

  // Pier 39's deck is higher than the plain piers around it, so people there stand on the deck itself
  const pier39 = LANDMARKS.find((l) => l.id === 'pier-39');
  const p39 = latLonToXZ(pier39.lat, pier39.lon);
  const p39Cos = Math.cos(PIER39_DECK.bearing);
  const p39Sin = Math.sin(PIER39_DECK.bearing);
  const pier39ToWorld = (lx, lz) => [p39.x + lx * p39Cos + lz * p39Sin, p39.z - lx * p39Sin + lz * p39Cos];
  function isOnPier39Deck(x, z) {
    const dx = x - p39.x;
    const dz = z - p39.z;
    const lx = dx * p39Cos - dz * p39Sin;
    const lz = dx * p39Sin + dz * p39Cos;
    if (lz >= PIER39_DECK.south || lz <= PIER39_DECK.north) return false;
    if (lz > 90) return Math.abs(lx) < 23;
    if (lz > -76) return Math.abs(lx) < PIER39_DECK.halfWidth;
    return lx > -48 && lx < 44;
  }

  // Things to walk around at the Pier 39 entrance, as [x, z, radius] on the deck:
  // flower beds, information kiosk, sea lion statue, Christmas tree, circular plaza fountain
  const pier39Fixtures = [[-14, 126.5, 2.9], [14, 121, 2.9], [14, 126.5, 2.9], [13.5, 114.5, 3.4], [-14, 119, 3.8], [0, 112, 3.6], [0, 123, 4.1]]
    .map(([lx, lz, r]) => [...pier39ToWorld(lx, lz), r]);
  function crossesPier39Fixture(x1, z1, x2, z2) {
    const dx = x2 - x1;
    const dz = z2 - z1;
    return pier39Fixtures.some(([fx, fz, r]) => {
      const u = THREE.MathUtils.clamp(((fx - x1) * dx + (fz - z1) * dz) / (dx * dx + dz * dz), 0, 1);
      return Math.hypot(x1 + dx * u - fx, z1 + dz * u - fz) < r;
    });
  }

  const walkers = [];

  // Strollers along the full Pier 39 promenade, between the two rows of shops
  for (let i = 0; i < 44; i++) {
    const lane = ((i * 37) % 100) / 100 * 13 - 6.5;
    const from = 84 - ((i * 53) % 100) / 100 * 140;
    const [x1, z1] = pier39ToWorld(lane, from);
    const [x2, z2] = pier39ToWorld(lane * 0.8, from - 36);
    walkers.push({
      x1, z1, x2, z2,
      onDeck: true,
      t: (i * 0.173) % 1,
      dir: i % 2 === 0 ? 1 : -1,
      speed: 1.5 / 36,
      phase: i * 1.3,
      scale: 0.88 + (i % 5) * 0.05,
    });
  }

  // Bay End strollers: Alcatraz northern overlook, beveled Sea Lion Viewing Area, and Carousel approach
  const bayEndPaths = [
    // Northern Alcatraz overlook promenade (6, kept strictly clear of pergola posts at z = -160.5 ± 1.7)
    [-20, -163.8, 18, -163.8], [-18, -164.4, 16, -164.4], [-10, -163.6, 10, -163.6],
    [18, -164.2, -18, -164.2], [12, -157.8, -14, -157.8], [-22, -157.4, -4, -157.4],
    // Beveled Sea Lion Viewing Area boardwalk (6, strictly inside the [-48,-138] -> [-28,-166] bevel)
    [-44, -138, -32, -156], [-43, -140, -33, -155], [-41, -138, -30, -155],
    [-45, -135, -39, -147], [-38, -149, -28, -159], [-43.5, -142, -30, -158],
    // Carousel courtyard approach (6, clear of Bay Plunge at x = -11.2, z = -97.5)
    [-5.5, -78, -5.5, -104], [5.5, -78, 5.5, -104], [-2.5, -80, -2.5, -103],
    [2.5, -82, 2.5, -103], [-6.2, -96, 6.2, -96], [0, -78, 0, -105],
  ];
  bayEndPaths.forEach(([ax, az, bx, bz], i) => {
    const [x1, z1] = pier39ToWorld(ax, az);
    const [x2, z2] = pier39ToWorld(bx, bz);
    const d = Math.hypot(x2 - x1, z2 - z1);
    walkers.push({
      x1, z1, x2, z2,
      onDeck: true,
      t: (i * 0.21) % 1,
      dir: i % 2 === 0 ? 1 : -1,
      speed: 1.45 / Math.max(8, d),
      phase: i * 1.15,
      scale: 0.9 + (i % 4) * 0.04,
    });
  });

  // Embarcadero Pedestrian Overpass Skybridge walkers (deck slab top = baseY + top + 5.1 + 0.34)
  const skybridgeY = PIER39_DECK.baseY + PIER39_DECK.top + 5.44;
  for (let i = 0; i < 8; i++) {
    const ox = -22.5 + ((i % 3) - 1) * 0.9;
    const [x1, z1] = pier39ToWorld(ox, 128);
    const [x2, z2] = pier39ToWorld(ox, 208);
    walkers.push({
      x1, z1, x2, z2,
      floorY: skybridgeY,
      t: (i * 0.13) % 1,
      dir: i % 2 === 0 ? 1 : -1,
      speed: 1.55 / 80,
      phase: i * 1.4,
      scale: 0.9 + (i % 3) * 0.05,
    });
  }

  // Open parts of three big squares, as [x from, x to, z from, z to] turned to the street grid.
  // `floors` holds a spot on each level courtyard and its height above the ground there;
  // without it, people follow the ground.
  const squares = [
    { id: 'union-square', count: 30, areas: [[-20, 20, -35, -21], [-20, 20, 25, 37]] },
    { lat: 37.77939, lon: -122.41763, count: 44, areas: [[-52, 46, -24, -13], [-52, 46, 13, 24]] }, // Civic Center Plaza
    { id: 'ghirardelli-square', count: 22, areas: [[-19, 19, -16, -12], [-19, 19, 9, 14]], terraceLifts: [0.55, 2.55] },
  ];
  const gridCos = Math.cos(0.156);
  const gridSin = Math.sin(0.156);
  for (const sq of squares) {
    const place = sq.id ? LANDMARKS.find((l) => l.id === sq.id) : sq;
    const c = latLonToXZ(place.lat, place.lon);
    const toWorld = (lx, lz) => [c.x + lx * gridCos + lz * gridSin, c.z - lx * gridSin + lz * gridCos];
    const ghirBaseY = sq.terraceLifts ? Math.max(1.2, getElevation(c.x, c.z) - 1.0) : null;
    const floorYs = sq.terraceLifts?.map((lift) => ghirBaseY + lift);
    for (let i = 0; i < sq.count; i++) {
      const [xa, xb, za, zb] = sq.areas[i % 2];
      const pick = (n, from, to) => from + (((i + 1) * n) % 100) / 100 * (to - from);
      const [x1, z1] = toWorld(pick(37, xa, xb), pick(61, za, zb));
      const [x2, z2] = toWorld(pick(71, xa, xb), pick(23, za, zb));
      const d = Math.hypot(x2 - x1, z2 - z1);
      if (d < 5) continue;
      walkers.push({
        x1, z1, x2, z2,
        floorY: floorYs?.[i % 2],
        t: (i * 0.173) % 1,
        dir: i % 2 === 0 ? 1 : -1,
        speed: 1.5 / d,
        phase: i * 1.3,
        scale: 0.88 + (i % 5) * 0.05,
      });
    }
  }
  const added = walkers.length; // the limits below apply to everyone else

  // 1. Pedestrian-only landmark plazas (tight radii + strict off-asphalt filtering)
  const plazas = [
    { lat: 37.7955, lon: -122.3939, radius: 28, count: 65 }, // Ferry Building Promenade & Plaza
    { lat: 37.8087, lon: -122.4098, radius: 38, count: 80 }, // Pier 39 Boardwalk
    { lat: 37.7944, lon: -122.4050, radius: 24, count: 48 }, // Portsmouth Square (Chinatown)
    { lat: 37.8024, lon: -122.4058, radius: 26, count: 42 }, // Coit Tower Plaza
    { lat: 37.7955, lon: -122.3958, radius: 34, count: 55 }, // Embarcadero Plaza / Sue Bierman Park
  ];

  for (const pl of plazas) {
    const c = latLonToXZ(pl.lat, pl.lon);
    let placed = 0;
    for (let i = 0; i < pl.count * 3 && placed < pl.count; i++) {
      const a1 = (i * 2.39996) % (Math.PI * 2);
      const r1 = 4 + ((i * 37) % 100) / 100 * pl.radius;
      const a2 = a1 + 0.55 + ((i * 13) % 10) * 0.08;
      const r2 = 4 + ((i * 53) % 100) / 100 * pl.radius;
      const x1 = c.x + Math.cos(a1) * r1;
      const z1 = c.z + Math.sin(a1) * r1;
      const x2 = c.x + Math.cos(a2) * r2;
      const z2 = c.z + Math.sin(a2) * r2;
      const d = Math.hypot(x2 - x1, z2 - z1);
      if (d < 8) continue;
      if (!isWalkableSegment(x1, z1, x2, z2)) continue;
      if (crossesPier39Fixture(x1, z1, x2, z2)) continue;
      walkers.push({
        x1, z1, x2, z2,
        plaza39: Math.hypot(c.x - p39.x, c.z - p39.z) < 200,
        onPier: Boolean(pierIndex && pierIndex.isOnPier((x1 + x2) * 0.5, (z1 + z2) * 0.5)),
        t: (i * 0.173) % 1,
        dir: i % 2 === 0 ? 1 : -1,
        speed: 1.5 / d,
        phase: i * 1.3,
        scale: 0.88 + (i % 5) * 0.05,
      });
      placed++;
    }
  }

  // 2. Real OSM Park Strollers (Washington Sq, Sue Bierman Park, Salesforce Park, etc.)
  const parks = parksData?.parks || [];
  for (let pIdx = 0; pIdx < parks.length && walkers.length < 360 + added; pIdx++) {
    const pts = parks[pIdx].p;
    if (!pts || pts.length < 3) continue;
    let cx = 0, cz = 0;
    for (const [px, pz] of pts) { cx += px; cz += pz; }
    cx /= pts.length;
    cz /= pts.length;
    if (!inBounds(cx, cz) || getElevation(cx, cz) < 0.8) continue;
    for (let k = 0; k < Math.min(4, pts.length); k++) {
      const [vx, vz] = pts[k];
      const x1 = cx + (vx - cx) * 0.45;
      const z1 = cz + (vz - cz) * 0.45;
      const x2 = cx + (vx - cx) * 0.15;
      const z2 = cz + (vz - cz) * 0.15;
      const d = Math.hypot(x2 - x1, z2 - z1);
      if (d < 7 || !isWalkableSegment(x1, z1, x2, z2)) continue;
      walkers.push({
        x1, z1, x2, z2,
        t: (pIdx * 0.29 + k * 0.19) % 1,
        dir: k % 2 === 0 ? 1 : -1,
        speed: 1.4 / d,
        phase: (pIdx + k) * 1.1,
        scale: 0.9 + (k % 3) * 0.05,
      });
    }
  }

  // 3. True Sidewalk Walkers placed directly on the raised concrete sidewalk strips (roadWidth/2 + 0.95m)
  for (let rIdx = 0; rIdx < roads.length && walkers.length < 660 + added; rIdx += 2) {
    const r = roads[rIdx];
    const pts = r.p;
    if (!pts || pts.length < 2) continue;
    const roadW = getRoadWidth(r);
    const swOffset = roadW * 0.5 + 0.95; // lands right on the concrete sidewalk strip

    for (let i = 0; i < pts.length - 1 && walkers.length < 660 + added; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const dist = Math.hypot(bx - ax, bz - az);
      if (dist < 22 || dist > 220) continue;

      const ux = (bx - ax) / dist;
      const uz = (bz - az) / dist;
      const nx = -uz;
      const nz = ux;

      // Trim 6.5m from both ends so pedestrians stay on the sidewalk and never step into intersections
      const trim = 6.5;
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
        speed: 1.55 / walkLen,
        phase: (rIdx + i) * 0.9,
        scale: 0.88 + (rIdx % 4) * 0.05,
      });
    }
  }

  const count = walkers.length;
  if (count === 0) return { group, updatePedestrians: () => {} };

  // Prams and dogs only go where the path is close to level, as they reach ahead of the person
  for (const w of walkers) {
    const d = Math.hypot(w.x2 - w.x1, w.z2 - w.z1);
    w.level = w.onDeck || w.floorY !== undefined || Math.abs(getElevation(w.x2, w.z2) - getElevation(w.x1, w.z1)) < d * 0.05;
  }
  const people = createPeople(walkers, WARDROBE);
  group.add(people.group);

  const lastEye = new THREE.Vector3(Infinity, 0, 0);
  let elapsed = 0;
  let hasInitialized = false;
  let lastActiveLimit = -1;

  function updatePedestrians(dt, playing, dayFactor, eye) {
    const activeRatio = 0.28 + 0.72 * dayFactor;
    const activeLimit = Math.floor(count * activeRatio);
    if (!playing && hasInitialized && activeLimit === lastActiveLimit && eye.distanceToSquared(lastEye) < 25) return;
    hasInitialized = true;
    lastActiveLimit = activeLimit;
    lastEye.copy(eye);
    if (playing) elapsed += dt;
    people.begin(eye, elapsed);

    for (let i = 0; i < activeLimit; i++) {
      const w = walkers[i];
      if (playing) {
        w.t += dt * w.speed * w.dir;
        if (w.t >= 1) { w.t = 1; w.dir = -1; }
        else if (w.t <= 0) { w.t = 0; w.dir = 1; }
      }

      const x = w.x1 + (w.x2 - w.x1) * w.t;
      const z = w.z1 + (w.z2 - w.z1) * w.t;
      const y = w.floorY !== undefined ? w.floorY
        : w.onDeck || (w.plaza39 && isOnPier39Deck(x, z)) ? PIER39_DECK.baseY + PIER39_DECK.top
        : w.onPier ? 2.42 : Math.max(0.85, getElevation(x, z)) + 0.42;
      const heading = Math.atan2((w.x2 - w.x1) * w.dir, (w.z2 - w.z1) * w.dir);
      people.place(i, x, y, z, heading, w.scale * 1.15);
    }
    people.finish();
  }

  return { group, pedestrianCount: count, updatePedestrians };
}
