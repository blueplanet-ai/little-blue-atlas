import * as THREE from 'three';
import { WORLD_WIDTH, WORLD_DEPTH, getRoadWidth, latLonToXZ } from './config.js';
import { createRoadIndex } from './spatial.js';

/**
 * Animated Paris pedestrians on pavements, squares (Trocadéro, Champ de Mars, Tuileries,
 * Louvre, Place de la Concorde, Parvis Notre-Dame), parks, and Seine quays.
 */
export function buildPedestrians(roadsData, getElevation, parksData = null, sharedRoadIndex = null, _pierIndex = null) {
  const group = new THREE.Group();
  group.name = 'PedestriansGroup';

  const maxX = WORLD_WIDTH / 2 - 12;
  const maxZ = WORLD_DEPTH / 2 - 12;
  const inBounds = (x, z) => Math.abs(x) <= maxX && Math.abs(z) <= maxZ;

  const roads = roadsData?.roads || [];
  const roadIndex = sharedRoadIndex || createRoadIndex(roadsData, inBounds);
  const isOnRoadAsphalt = (x, z) => roadIndex.isOnRoadAsphalt(x, z, 0.5);

  function isWalkableSegment(x1, z1, x2, z2) {
    if (!inBounds(x1, z1) || !inBounds(x2, z2)) return false;
    const mx = (x1 + x2) * 0.5, mz = (z1 + z2) * 0.5;
    if (getElevation(x1, z1) < 1.6 || getElevation(x2, z2) < 1.6 || getElevation(mx, mz) < 1.6) return false;
    if (isOnRoadAsphalt(x1, z1) || isOnRoadAsphalt(x2, z2) || isOnRoadAsphalt(mx, mz)) return false;
    const q1x = x1 + (x2 - x1) * 0.25, q1z = z1 + (z2 - z1) * 0.25;
    const q3x = x1 + (x2 - x1) * 0.75, q3z = z1 + (z2 - z1) * 0.75;
    if (isOnRoadAsphalt(q1x, q1z) || isOnRoadAsphalt(q3x, q3z)) return false;
    return true;
  }

  const walkers = [];

  // 1. Iconic Paris pedestrian squares, promenades & gardens
  const squares = [
    { lat: 48.8562, lon: 2.2974, radius: 55, count: 65 }, // Champ de Mars
    { lat: 48.8620, lon: 2.2886, radius: 34, count: 55 }, // Trocadéro Esplanade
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
      if (d < 8 || !isWalkableSegment(x1, z1, x2, z2)) continue;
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
      if (getElevation(x1, z1) < 1.6 || getElevation(x2, z2) < 1.6) continue;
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

  const headGeo = new THREE.SphereGeometry(0.40, 7, 6);
  const torsoGeo = new THREE.CylinderGeometry(0.30, 0.40, 1.12, 6);
  const legGeo = new THREE.BoxGeometry(0.42, 0.92, 0.34);

  const headMat = new THREE.MeshStandardMaterial({ color: 0xf1c7a6, roughness: 0.8 });
  const torsoMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 });
  const legMat = new THREE.MeshStandardMaterial({ color: 0x2c3440, roughness: 0.9 });

  const headInst = new THREE.InstancedMesh(headGeo, headMat, count);
  const torsoInst = new THREE.InstancedMesh(torsoGeo, torsoMat, count);
  const legInst = new THREE.InstancedMesh(legGeo, legMat, count);

  const coatColors = [
    0x2c3748, 0x8f3338, 0xc7a77b, 0x3a4d3f, 0x4c445c,
    0xe8e2d8, 0x252b34, 0xb85c6b, 0x6b5140, 0x3b607a,
  ];
  const tmpCol = new THREE.Color();
  for (let i = 0; i < count; i++) {
    tmpCol.setHex(coatColors[i % coatColors.length]);
    torsoInst.setColorAt(i, tmpCol);
  }
  if (torsoInst.instanceColor) torsoInst.instanceColor.needsUpdate = true;
  group.add(headInst, torsoInst, legInst);

  const dummy = new THREE.Object3D();
  let elapsed = 0;
  let hasInitialized = false;
  let lastActiveLimit = -1;

  function updatePedestrians(dt, playing, dayFactor) {
    const activeRatio = 0.28 + 0.72 * dayFactor;
    const activeLimit = Math.floor(count * activeRatio);
    if (!playing && hasInitialized && activeLimit === lastActiveLimit) return;
    hasInitialized = true;
    lastActiveLimit = activeLimit;
    if (playing) elapsed += dt;

    for (let i = 0; i < count; i++) {
      if (i >= activeLimit) {
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        headInst.setMatrixAt(i, dummy.matrix);
        torsoInst.setMatrixAt(i, dummy.matrix);
        legInst.setMatrixAt(i, dummy.matrix);
        continue;
      }
      const w = walkers[i];
      if (playing) {
        w.t += dt * w.speed * w.dir;
        if (w.t >= 1) { w.t = 1; w.dir = -1; }
        else if (w.t <= 0) { w.t = 0; w.dir = 1; }
      }
      const x = w.x1 + (w.x2 - w.x1) * w.t;
      const z = w.z1 + (w.z2 - w.z1) * w.t;
      const y = Math.max(1.8, getElevation(x, z)) + 0.34;
      const heading = Math.atan2((w.x2 - w.x1) * w.dir, (w.z2 - w.z1) * w.dir);
      const bob = playing ? Math.abs(Math.sin(elapsed * 7.5 + w.phase)) * 0.14 : 0;
      const s = w.scale * 1.12;

      dummy.position.set(x, y + 0.46 * s, z);
      dummy.rotation.set(0, heading, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      legInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x, y + (1.38 + bob) * s, z);
      dummy.updateMatrix();
      torsoInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x, y + (2.26 + bob) * s, z);
      dummy.updateMatrix();
      headInst.setMatrixAt(i, dummy.matrix);
    }

    headInst.instanceMatrix.needsUpdate = true;
    torsoInst.instanceMatrix.needsUpdate = true;
    legInst.instanceMatrix.needsUpdate = true;
  }

  return { group, pedestrianCount: count, updatePedestrians };
}
