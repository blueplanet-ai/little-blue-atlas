import * as THREE from 'three';
import { WORLD_WIDTH, WORLD_DEPTH, getRoadWidth, latLonToXZ } from './config.js';
import { createRoadIndex } from './spatial.js';
import { createPeople } from './people.js';
import { FORECOURT_LIFT, PALACE_RINGS, PIECES, fromTrocadero, isTrocaderoAxis, isTrocaderoDrop, isTrocaderoForecourt, trocaderoSurface } from './trocadero_ground.js';

// More coats and scarves, in quieter colours, and berets
const WARDROBE = {
  hat: 'beret',
  mix: ['coat', 'casual', 'hat', 'coat', 'dress', 'casual', 'backpacker', 'coat', 'casual', 'hat', 'dogWalker', 'dress', 'casual', 'coat', 'pram', 'summer'],
  tops: [0x2c3748, 0x8f3338, 0xc7a77b, 0x3a4d3f, 0x4c445c, 0xe8e2d8, 0x252b34, 0xb85c6b, 0x6b5140, 0x3b607a, 0xa9adb0],
  bottoms: [0x2c3440, 0x1e222a, 0x3a4c66, 0x8b7a62, 0x55565c],
  accents: [0xb3262e, 0x1d2230, 0xd8b46a, 0x7a4a2e, 0xe5ded0, 0x35566e],
};

/**
 * Animated Paris pedestrians on pavements, squares (Trocadéro, Champ de Mars, Tuileries,
 * Louvre, Place de la Concorde, Parvis Notre-Dame), parks, and Seine quays.
 */
export function buildPedestrians(roadsData, getElevation, parksData = null, sharedRoadIndex = null, _pierIndex = null, basins = [], obstacleIndex = null) {
  const group = new THREE.Group();
  group.name = 'PedestriansGroup';

  const maxX = WORLD_WIDTH / 2 - 12;
  const maxZ = WORLD_DEPTH / 2 - 12;
  const inBounds = (x, z) => Math.abs(x) <= maxX && Math.abs(z) <= maxZ;

  const roads = roadsData?.roads || [];
  const roadIndex = sharedRoadIndex || createRoadIndex(roadsData, inBounds);
  const isOnRoadAsphalt = (x, z) => roadIndex.isOnRoadAsphalt(x, z, 0.5);
  const isBlocked = (x, z) => Boolean(obstacleIndex && obstacleIndex.isBlocked(x, z, 0.45));

  const palace = Object.values(PALACE_RINGS).flat().map((ring) => ring.map(([x, z]) => fromTrocadero(x, z)));
  function insideRing(x, z, o) {
    let inside = false;
    for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
      const [ax, az] = o[i];
      const [bx, bz] = o[j];
      if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
    }
    return inside;
  }
  function isInBasin(x, z) {
    return basins.some(({ o }) => insideRing(x, z, o));
  }
  function crossesBasin(x1, z1, x2, z2) {
    const steps = Math.ceil(Math.hypot(x2 - x1, z2 - z1) / 2);
    for (let i = 0; i <= steps; i++) {
      const x = x1 + ((x2 - x1) * i) / steps;
      const z = z1 + ((z2 - z1) * i) / steps;
      if (isInBasin(x, z) || isBlocked(x, z)) return true;
    }
    return false;
  }

  /** At the Trocadéro: over the edge of a terrace or stair, or through the palace. */
  function crossesTrocaderoWall(x1, z1, x2, z2) {
    const steps = Math.ceil(Math.hypot(x2 - x1, z2 - z1) / 0.5);
    let [px, pz] = [x1, z1];
    for (let i = 0; i <= steps; i++) {
      const x = x1 + ((x2 - x1) * i) / steps;
      const z = z1 + ((z2 - z1) * i) / steps;
      if (isTrocaderoDrop(getElevation, px, pz, x, z, 0.5)) return true;
      if (palace.some((ring) => insideRing(x, z, ring))) return true;
      [px, pz] = [x, z];
    }
    return false;
  }

  function isWalkableSegment(x1, z1, x2, z2) {
    if (!inBounds(x1, z1) || !inBounds(x2, z2)) return false;
    if (crossesTrocaderoWall(x1, z1, x2, z2)) return false;
    const mx = (x1 + x2) * 0.5, mz = (z1 + z2) * 0.5;
    if (getElevation(x1, z1) < 1.6 || getElevation(x2, z2) < 1.6 || getElevation(mx, mz) < 1.6) return false;
    if (isOnRoadAsphalt(x1, z1) || isOnRoadAsphalt(x2, z2) || isOnRoadAsphalt(mx, mz)) return false;
    if (isBlocked(x1, z1) || isBlocked(x2, z2) || isBlocked(mx, mz)) return false;
    const q1x = x1 + (x2 - x1) * 0.25, q1z = z1 + (z2 - z1) * 0.25;
    const q3x = x1 + (x2 - x1) * 0.75, q3z = z1 + (z2 - z1) * 0.75;
    if (isOnRoadAsphalt(q1x, q1z) || isOnRoadAsphalt(q3x, q3z)) return false;
    if (isBlocked(q1x, q1z) || isBlocked(q3x, q3z)) return false;
    return true;
  }

  const walkers = [];

  // 1. Iconic Paris pedestrian squares, promenades & gardens
  const squares = [
    { lat: 48.8562, lon: 2.2974, radius: 55, count: 65 }, // Champ de Mars
    { lat: 48.86232, lon: 2.28817, radius: 40, count: 60 }, // Trocadéro terrace, between the pavilions
    { lat: 48.86206, lon: 2.28858, radius: 24, count: 36 }, // Trocadéro terrace, by the view
    { lat: 48.86176, lon: 2.28903, radius: 26, count: 12 }, // Trocadéro court
    { lat: 48.8635, lon: 2.3275, radius: 60, count: 60 }, // Jardin des Tuileries
    { lat: 48.8610, lon: 2.3358, radius: 42, count: 55 }, // Louvre Cour Napoléon
    { lat: 48.8534, lon: 2.3484, radius: 28, count: 48 }, // Parvis Notre-Dame
    { lat: 48.8656, lon: 2.3212, radius: 34, count: 40 }, // Place de la Concorde
  ];

  for (const sq of squares) {
    const c = latLonToXZ(sq.lat, sq.lon);
    let placed = 0;
    for (let i = 0; i < sq.count * 3 && placed < sq.count; i++) {
      const a1 = (i * 2.39996) % (Math.PI * 2);
      const r1 = 5 + (((i * 37) % 100) / 100) * sq.radius;
      const a2 = a1 + 0.55 + ((i * 13) % 10) * 0.08;
      const r2 = 5 + (((i * 53) % 100) / 100) * sq.radius;
      const x1 = c.x + Math.cos(a1) * r1, z1 = c.z + Math.sin(a1) * r1;
      const x2 = c.x + Math.cos(a2) * r2, z2 = c.z + Math.sin(a2) * r2;
      const d = Math.hypot(x2 - x1, z2 - z1);
      if (d < 8 || !isWalkableSegment(x1, z1, x2, z2) || crossesBasin(x1, z1, x2, z2)) continue;
      walkers.push({
        x1, z1, x2, z2,
        t: (i * 0.173) % 1,
        dir: i % 2 === 0 ? 1 : -1,
        speed: 1.5 / d,
        phase: i * 1.3,
        scale: 0.88 + (i % 5) * 0.05,
      });
      placed++;
    }
  }

  // People standing at the front edge of the Trocadéro terrace looking at the Eiffel Tower, plus souvenir sellers
  const trocStanders = [
    // Spectators along the front parapet (z = 43.6), looking toward the Eiffel Tower (+z)
    [-36, 43.6, 0, 1], [-30, 43.7, 0.1, 1], [-21, 43.6, 0, 1], [-14.5, 43.7, -0.05, 1],
    [-12.8, 43.7, 0.08, 1], [-6.5, 43.6, 0, 1], [-4.8, 43.7, -0.05, 1], [1.2, 43.6, 0, 1],
    [3.0, 43.7, 0.06, 1], [9.5, 43.6, -0.08, 1], [16.5, 43.7, 0, 1], [18.2, 43.7, -0.04, 1],
    [28.5, 43.6, 0.05, 1], [35.5, 43.7, -0.05, 1],
    // Souvenir sellers standing beside their cloths & forecourt stalls
    [-34.5, 39.2, 0, 1], [-23.5, 39.5, 0, 1], [22.5, 39.3, 0, 1], [33.0, 39.1, 0, 1],
    [-38.0, -63.0, 0.1, 1], [34.0, -63.0, -0.1, 1],
  ];
  for (const [k, [lx, lz, dx, dz]] of trocStanders.entries()) {
    const [x1, z1] = fromTrocadero(lx, lz);
    const [x2, z2] = fromTrocadero(lx + dx * 0.05, lz + dz * 0.05);
    walkers.push({
      x1, z1, x2, z2,
      t: 0,
      dir: 1,
      speed: 0,
      phase: k * 1.13,
      scale: 0.90 + (k % 4) * 0.04,
      level: false, // no prams or dogs for stationary terrace spectators/vendors
    });
  }

  // People on the long Trocadéro stairs, two on each flight, clear of its side walls
  for (const [k, s] of PIECES.filter((q) => q.along && q.steps > 10).entries()) {
    for (const [n, f] of [0.3, 0.7].entries()) {
      const across = s.along === 'x' ? s.z0 + (s.z1 - s.z0) * f : s.x0 + (s.x1 - s.x0) * f;
      const [a, b] = s.along === 'x'
        ? [fromTrocadero(s.x0 + 0.3, across), fromTrocadero(s.x1 - 0.3, across)]
        : [fromTrocadero(across, s.z0 + 0.3), fromTrocadero(across, s.z1 - 0.3)];
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      walkers.push({
        x1: a[0], z1: a[1], x2: b[0], z2: b[1],
        t: (k * 0.31 + n * 0.45) % 1,
        dir: n ? 1 : -1,
        speed: 0.9 / d,
        phase: k * 1.7 + n,
        scale: 0.9 + (k % 4) * 0.04,
      });
    }
  }

  // 2. Pedestrian streets & Seine quays (`t === 4` and not bridges)
  for (let rIdx = 0; rIdx < roads.length && walkers.length < 520; rIdx++) {
    const r = roads[rIdx];
    if (r.t !== 4 || r.b) continue;
    const pts = r.p;
    if (!pts || pts.length < 2) continue;
    for (let i = 0; i < pts.length - 1 && walkers.length < 520; i++) {
      const [x1, z1] = pts[i];
      const [x2, z2] = pts[i + 1];
      const d = Math.hypot(x2 - x1, z2 - z1);
      if (d < 14 || d > 160) continue;
      if (!inBounds(x1, z1) || !inBounds(x2, z2)) continue;
      if (getElevation(x1, z1) < 1.6 || getElevation(x2, z2) < 1.6 || crossesTrocaderoWall(x1, z1, x2, z2)) continue;
      walkers.push({
        x1, z1, x2, z2,
        t: ((rIdx + i) * 0.21) % 1,
        dir: (rIdx + i) % 2 === 0 ? 1 : -1,
        speed: 1.45 / d,
        phase: (rIdx + i) * 0.9,
        scale: 0.9 + (rIdx % 4) * 0.04,
      });
    }
  }

  // 3. Boulevard pavements (trottoirs)
  for (let rIdx = 0; rIdx < roads.length && walkers.length < 740; rIdx += 3) {
    const r = roads[rIdx];
    if (r.b || r.t > 2) continue;
    const pts = r.p;
    if (!pts || pts.length < 2) continue;
    const swOffset = getRoadWidth(r) * 0.5 + 1.05;
    for (let i = 0; i < pts.length - 1 && walkers.length < 740; i++) {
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
        speed: 1.55 / walkLen,
        phase: (rIdx + i) * 0.9,
        scale: 0.88 + (rIdx % 4) * 0.05,
      });
    }
  }

  const count = walkers.length;
  if (count === 0) return { group, pedestrianCount: 0, updatePedestrians: () => {} };

  // Prams and dogs only go where the path is close to level, as they reach ahead of the person
  for (const w of walkers) {
    const d = Math.hypot(w.x2 - w.x1, w.z2 - w.z1);
    w.level = w.speed > 0 && Math.abs(getElevation(w.x2, w.z2) - getElevation(w.x1, w.z1)) < d * 0.05;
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
      // Pavements lie a little above the ground; the Trocadéro's paving is the ground
      const y = trocaderoSurface(x, z) ?? Math.max(1.8, getElevation(x, z)) + (isTrocaderoForecourt(x, z) ? FORECOURT_LIFT : isTrocaderoAxis(x, z) ? 0.04 : 0.34);
      const heading = Math.atan2((w.x2 - w.x1) * w.dir, (w.z2 - w.z1) * w.dir);
      people.place(i, x, y, z, heading, w.scale * 1.12);
    }
    people.finish();
  }

  return { group, pedestrianCount: count, updatePedestrians };
}
